// SPDX-License-Identifier: GPL-3.0-or-later
/* 以管理员身份运行时（正式安装的默认方式），资源管理器是普通权限，Windows 不让它的 OLE 拖放碰管理员窗口：wry 注册的
   IDropTarget 一次都不会被叫到，拖进来没有任何反应。Windows 给这种情况留的路是 WM_DROPFILES，但鼠标下面是 WebView2
   进程自己的窗口，系统不会从它往上找到我们的窗口。所以普通权限的程序在拖东西的时候，主窗口正上方多一层看不见的窗口
   收文件，松手就收起来。它只贴在主窗口上面，不会盖到别的窗口前面，也不抢焦点。
   它不能归主窗口所有：系统找收文件的窗口时会接着看所有者，主窗口上有 OLE 目标，又会被拒。收到后发 wry 本来会发的 tauri://drag-drop，页面不用分两种。
   没有以管理员身份运行、或者拖东西的程序权限不比我们低，都不动，照旧走 OLE。 */
#![cfg(windows)]
use std::{ffi::c_void,os::windows::ffi::OsStringExt,path::PathBuf,sync::atomic::{AtomicBool,AtomicIsize,Ordering}};
use windows_sys::Win32::{Foundation::{CloseHandle,HWND,POINT,RECT},Security::{GetSidSubAuthority,GetSidSubAuthorityCount,GetTokenInformation,TokenIntegrityLevel,TOKEN_MANDATORY_LABEL,TOKEN_QUERY},System::Threading::{GetCurrentProcessId,OpenProcess,OpenProcessToken,PROCESS_QUERY_LIMITED_INFORMATION}};
use windows_sys::Win32::UI::{Shell::{DefSubclassProc,DragAcceptFiles,DragFinish,DragQueryFileW,DragQueryPoint,RemoveWindowSubclass,SetWindowSubclass},WindowsAndMessaging::{ChangeWindowMessageFilterEx,CreateWindowExW,GetClassNameW,GetClientRect,GetWindow,GetWindowThreadProcessId,IsIconic,IsWindowVisible,KillTimer,SetLayeredWindowAttributes,SetTimer,SetWindowPos,ShowWindow,GW_HWNDPREV,LWA_ALPHA,MSGFLT_ALLOW,SWP_NOACTIVATE,SWP_NOZORDER,SWP_SHOWWINDOW,SW_HIDE,WM_COPYDATA,WM_DROPFILES,WM_MOUSEFIRST,WM_MOUSELAST,WM_NCDESTROY,WM_TIMER,WS_EX_LAYERED,WS_EX_NOACTIVATE,WS_EX_TOOLWINDOW,WS_POPUP}};
type EventProc=unsafe extern "system" fn(*mut c_void,u32,HWND,i32,i32,u32,u32);
#[link(name="user32")]
extern "system"{fn SetWinEventHook(min:u32,max:u32,module:*mut c_void,proc:EventProc,pid:u32,tid:u32,flags:u32)->*mut c_void;fn ClientToScreen(hwnd:HWND,at:*mut POINT)->i32;}
const CAPTURE_START:u32=0x0008;const CAPTURE_END:u32=0x0009;
/* 没有公开名字的 WM_COPYGLOBALDATA：系统靠它把文件名单搬到这个进程 */
const WM_COPYGLOBALDATA:u32=0x0049;
const DROP_SUBCLASS:usize=0x4D4C_4446;
/* SS_NOTIFY：不带它的 Static 窗口对鼠标是透明的 */
const SS_NOTIFY:u32=0x0100;
static HOME:AtomicIsize=AtomicIsize::new(0);static SHEET:AtomicIsize=AtomicIsize::new(0);
static LEAVING:AtomicBool=AtomicBool::new(false);

pub fn accept(home:&tauri::WebviewWindow){
 if !crate::single_instance::elevated(){return;}
 let Ok(handle)=home.hwnd() else{return};
 let raw=handle.0 as isize;let app=tauri::Manager::app_handle(home).clone();
 let _=home.run_on_main_thread(move||unsafe{
  let class:Vec<u16>="Static".encode_utf16().chain(Some(0)).collect();
  let sheet=CreateWindowExW(WS_EX_LAYERED|WS_EX_NOACTIVATE|WS_EX_TOOLWINDOW,class.as_ptr(),std::ptr::null(),WS_POPUP|SS_NOTIFY,0,0,0,0,std::ptr::null_mut(),std::ptr::null_mut(),std::ptr::null_mut(),std::ptr::null());
  if sheet.is_null(){return;}
  SetLayeredWindowAttributes(sheet,0,1,LWA_ALPHA);
  let data=Box::into_raw(Box::new(app));
  if SetWindowSubclass(sheet,Some(drop_proc),DROP_SUBCLASS,data as usize)==0{drop(Box::from_raw(data));return;}
  for message in [WM_DROPFILES,WM_COPYDATA,WM_COPYGLOBALDATA]{ChangeWindowMessageFilterEx(sheet,message,MSGFLT_ALLOW,std::ptr::null_mut());}
  DragAcceptFiles(sheet,1);HOME.store(raw,Ordering::Relaxed);SHEET.store(sheet as isize,Ordering::Relaxed);
  /* 0x2：不通知本进程自己的窗口 */
  SetWinEventHook(CAPTURE_START,CAPTURE_END,std::ptr::null_mut(),capture_changed,0,0,0x2);
 });
}
/* OLE 拖放从头到尾由拖东西那个程序里类名固定的一个隐藏窗口抓着鼠标 */
unsafe extern "system" fn capture_changed(_:*mut c_void,event:u32,hwnd:HWND,_:i32,_:i32,_:u32,_:u32){
 let sheet=SHEET.load(Ordering::Relaxed) as HWND;if sheet.is_null()||hwnd.is_null(){return;}
 let mut name=[0u16;32];let n=GetClassNameW(hwnd,name.as_mut_ptr(),name.len() as i32).max(0) as usize;
 if String::from_utf16_lossy(&name[..n])!="CLIPBRDWNDCLASS"{return;}
 if event==CAPTURE_END{leave(sheet);return;}
 let mut pid=0;GetWindowThreadProcessId(hwnd,&mut pid);
 if !matches!((integrity(pid),integrity(GetCurrentProcessId())),(Some(theirs),Some(ours)) if theirs<ours){return;}
 let home=HOME.load(Ordering::Relaxed) as HWND;if IsWindowVisible(home)==0||IsIconic(home)!=0{return;}
 let mut area:RECT=std::mem::zeroed();GetClientRect(home,&mut area);
 let mut at=POINT{x:0,y:0};ClientToScreen(home,&mut at);
 /* 插在主窗口前一个窗口的后面，就是主窗口正上方；前面没有窗口时是空，等于放最前。前一个就是它自己时位置已经对了 */
 LEAVING.store(false,Ordering::Relaxed);KillTimer(sheet,DROP_SUBCLASS);
 let above=GetWindow(home,GW_HWNDPREV);
 SetWindowPos(sheet,above,at.x,at.y,area.right,area.bottom,SWP_NOACTIVATE|SWP_SHOWWINDOW|if above==sheet{SWP_NOZORDER}else{0});
}
/* 松开鼠标在先，文件名单在后：马上收起来，系统就不再投递了 */
unsafe fn leave(sheet:HWND){if !LEAVING.swap(true,Ordering::Relaxed){SetTimer(sheet,DROP_SUBCLASS,500,None);}}
unsafe fn integrity(pid:u32)->Option<u32>{
 let process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);if process.is_null(){return None;}
 let mut token=std::ptr::null_mut();let opened=OpenProcessToken(process,TOKEN_QUERY,&mut token);CloseHandle(process);
 if opened==0{return None;}
 let mut space=[0u64;16];let mut size=0;
 let read=GetTokenInformation(token,TokenIntegrityLevel,space.as_mut_ptr() as *mut c_void,std::mem::size_of_val(&space) as u32,&mut size);CloseHandle(token);
 if read==0{return None;}
 let sid=(*(space.as_ptr() as *const TOKEN_MANDATORY_LABEL)).Label.Sid;
 Some(*GetSidSubAuthority(sid,(*GetSidSubAuthorityCount(sid)).saturating_sub(1) as u32))
}
unsafe extern "system" fn drop_proc(hwnd:HWND,message:u32,wparam:usize,lparam:isize,id:usize,data:usize)->isize{
 if message==WM_DROPFILES{
  let (paths,position)=dropped(wparam as *mut c_void);DragFinish(wparam as _);ShowWindow(hwnd,SW_HIDE);
  if !paths.is_empty(){use tauri::Emitter;let _=(*(data as *const tauri::AppHandle)).emit_to("main","tauri://drag-drop",serde_json::json!({"paths":paths,"position":{"x":position.0,"y":position.1}}));}
  return 0;
 }
 /* 拖动期间鼠标归拖东西的程序，这里收到鼠标消息就是拖动已经没了（比如那个程序中途退出） */
 if (WM_MOUSEFIRST..=WM_MOUSELAST).contains(&message){leave(hwnd);return 0;}
 if message==WM_TIMER&&wparam==DROP_SUBCLASS{KillTimer(hwnd,DROP_SUBCLASS);ShowWindow(hwnd,SW_HIDE);return 0;}
 if message==WM_NCDESTROY{SHEET.store(0,Ordering::Relaxed);RemoveWindowSubclass(hwnd,Some(drop_proc),id);drop(Box::from_raw(data as *mut tauri::AppHandle));}
 DefSubclassProc(hwnd,message,wparam,lparam)
}
unsafe fn dropped(list:*mut c_void)->(Vec<PathBuf>,(i32,i32)){
 let mut at=std::mem::zeroed();DragQueryPoint(list as _,&mut at);
 let paths=(0..DragQueryFileW(list as _,u32::MAX,std::ptr::null_mut(),0)).map(|i|{
  let mut name=vec![0u16;DragQueryFileW(list as _,i,std::ptr::null_mut(),0) as usize+1];
  let n=DragQueryFileW(list as _,i,name.as_mut_ptr(),name.len() as u32) as usize;
  std::ffi::OsString::from_wide(&name[..n]).into()
 }).collect();
 (paths,(at.x,at.y))
}
#[cfg(test)]
mod tests{
 use super::*;
 #[link(name="kernel32")]
 extern "system"{fn GlobalAlloc(flags:u32,bytes:usize)->*mut c_void;fn GlobalLock(h:*mut c_void)->*mut c_void;fn GlobalUnlock(h:*mut c_void)->i32;}
 /* 资源管理器给的就是这个布局：20 字节的 DROPFILES 头，后面一串以空字符隔开的宽字符路径 */
 /* 系统会给每个进程一个完整性级别；问不到的进程当作不用管 */
 #[test] fn reads_the_integrity_level_of_a_process(){unsafe{assert!(integrity(GetCurrentProcessId()).unwrap()>=0x1000);assert_eq!(integrity(0),None);}}
 #[test] fn reads_every_dropped_path_and_where_it_landed(){unsafe{
  let long=format!("C:\\{}\\巻.txt","長".repeat(300));let names=["C:\\ゲーム\\start.exe",long.as_str(),"D:\\漫画"];
  let text:Vec<u16>=names.iter().flat_map(|n|n.encode_utf16().chain(Some(0))).chain(Some(0)).collect();
  let h=GlobalAlloc(0x42,20+text.len()*2);let p=GlobalLock(h) as *mut u8;
  for (i,v) in [20i32,31,42,0,1].into_iter().enumerate(){(p as *mut i32).add(i).write_unaligned(v);}
  std::ptr::copy_nonoverlapping(text.as_ptr() as *const u8,p.add(20),text.len()*2);GlobalUnlock(h);
  let (paths,at)=dropped(h);DragFinish(h as _);
  assert_eq!(paths,names.iter().map(PathBuf::from).collect::<Vec<_>>());assert_eq!(at,(31,42));
 }}
}
