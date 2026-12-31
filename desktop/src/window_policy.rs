// SPDX-License-Identifier: GPL-3.0-or-later
use std::path::Path;
// Commit on the UI thread itself. Tauri's dispatcher can return before its
// queued hide has run; the native visibility bit is the final authority.
pub fn hide_home_surface(window:&tauri::WebviewWindow)->Result<(),String>{
 if window.label()!="main"{return Err("INVALID_HOME_WINDOW".into());}
 #[cfg(windows)] unsafe{hide_native(window.hwnd().map_err(|e|e.to_string())?.0 as *mut std::ffi::c_void)?;}
 Ok(())
}
// The window bridge shows the reading layer with ShowWindow, which tao does not see: tao still has it as hidden, and its own
// hide() would do nothing. The next bridge shows it again after 重新连接 (reader_restart).
pub fn hide_reader_surface(window:&tauri::WebviewWindow)->Result<(),String>{
 if window.label()!="reader"{return Err("INVALID_READER_WINDOW".into());}
 #[cfg(windows)] unsafe{hide_native(window.hwnd().map_err(|e|e.to_string())?.0 as *mut std::ffi::c_void)?;}
 Ok(())
}
#[cfg(windows)]unsafe fn hide_native(hwnd:*mut std::ffi::c_void)->Result<(),String>{
  use std::ffi::c_void;
  #[link(name="user32")] extern "system"{fn ShowWindow(hwnd:*mut c_void,command:i32)->i32;fn IsWindowVisible(hwnd:*mut c_void)->i32;fn SetWindowPos(hwnd:*mut c_void,after:*mut c_void,x:i32,y:i32,width:i32,height:i32,flags:u32)->i32;}
  ShowWindow(hwnd,0);
  SetWindowPos(hwnd,std::ptr::null_mut(),0,0,0,0,0x97);
  if IsWindowVisible(hwnd)!=0{return Err(format!("WINDOW_STILL_VISIBLE hwnd={hwnd:p}"));}
 Ok(())
}
pub fn native_hide_self_test()->Result<(),String>{
 #[cfg(windows)]unsafe{
  use std::ffi::c_void;
  #[link(name="user32")]extern "system"{fn CreateWindowExW(ex:u32,class:*const u16,title:*const u16,style:u32,x:i32,y:i32,w:i32,h:i32,parent:*mut c_void,menu:*mut c_void,instance:*mut c_void,param:*mut c_void)->*mut c_void;fn DestroyWindow(hwnd:*mut c_void)->i32;fn IsWindowVisible(hwnd:*mut c_void)->i32;}
  let class:Vec<u16>="STATIC\0".encode_utf16().collect();let null=std::ptr::null_mut();
  // An isolated offscreen fixture belonging to this test process only.
  let hwnd=CreateWindowExW(0x80,class.as_ptr(),class.as_ptr(),0x90000000,-32000,-32000,16,16,null,null,null,null);
  if hwnd.is_null(){return Err(std::io::Error::last_os_error().to_string());}
  let was_visible=IsWindowVisible(hwnd)!=0;let result=hide_native(hwnd);DestroyWindow(hwnd);
  if !was_visible{return Err("TEST_FIXTURE_NOT_VISIBLE".into());}result?;
 }
 Ok(())
}
// Clip the actual native window, including its opaque background and frame.
// Never resize the WebView or change focus during a transition.
// E268 (user: Alt+M showed a translucent ghost frame that shrank to a bottom strip): the old region clip left the DWM
// shadow and backdrop behind. Fade the whole window, frame and shadow included, with layered alpha instead.
pub fn animate_home_surface(window:&tauri::WebviewWindow,amount:f64){
 #[cfg(windows)] unsafe{
  use std::ffi::c_void;
  #[link(name="user32")]extern "system"{fn GetWindowLongW(hwnd:*mut c_void,index:i32)->i32;fn SetWindowLongW(hwnd:*mut c_void,index:i32,value:i32)->i32;fn SetLayeredWindowAttributes(hwnd:*mut c_void,key:u32,alpha:u8,flags:u32)->i32;}
  if let Ok(handle)=window.hwnd(){let hwnd=handle.0 as *mut c_void;let style=GetWindowLongW(hwnd,-20);if style&0x80000==0{SetWindowLongW(hwnd,-20,style|0x80000);}let a=(amount.clamp(0.0,1.0)*255.0).round() as u8;SetLayeredWindowAttributes(hwnd,0,a,2);}
 }
}
// User 2026-11-14 (「很久都没见过的蓝框又出来了 顶部」): when MeguLit's UI thread stops pumping messages for 5 s, Windows
// swaps every visible window of the process for a "Ghost" window: same title and size, a basic blue caption with an x.
// The reader overlay ("MeguLit tools") spans the whole monitor, so its ghost is a blue strip over the game. Opt the
// process out before any window exists; a busy moment then just waits instead of drawing a frame.
pub fn no_ghost_windows(){
 #[cfg(windows)]unsafe{
  #[link(name="user32")]extern "system"{fn DisableProcessWindowsGhosting();}
  DisableProcessWindowsGhosting();
 }
}
pub fn close_to_tray(root:&Path)->bool{
 std::fs::read(root.join("data/preferences.json")).ok().and_then(|bytes|serde_json::from_slice::<serde_json::Value>(&bytes).ok()).and_then(|value|value["closeToTray"].as_bool()).unwrap_or(true)
}
// E270 (user: a big blue frame appeared over the game when the Alt+T menu took focus): Windows 11 draws its accent
// colour border around a focused borderless window; the full-screen reader overlay must never show one.
pub fn no_accent_border(window:&tauri::WebviewWindow){
 #[cfg(windows)]unsafe{
  use std::ffi::c_void;
  #[link(name="dwmapi")]extern "system"{fn DwmSetWindowAttribute(hwnd:*mut c_void,attribute:u32,value:*const u32,size:u32)->i32;}
  if let Ok(handle)=window.hwnd(){let no_border=0xfffffffeu32;DwmSetWindowAttribute(handle.0 as *mut c_void,34,&no_border,4);}
 }
}
// 2026-11-19: the reader overlay never shows a system frame, whoever changes its style later (desktop/src/window_chrome.rs).
// Installed on the thread that owns the window, right after it is built and before it is ever shown.
pub fn chromeless(window:&tauri::WebviewWindow){
 #[cfg(windows)]{
  if let Ok(handle)=window.hwnd(){let raw=handle.0 as isize;let _=window.run_on_main_thread(move||unsafe{crate::window_chrome::install(raw as *mut std::ffi::c_void);});}
 }
}
// Every window of the app, from the moment it exists (desktop/src/window_chrome.rs, no_key_menu): the pages share one browser
// process, so Alt tapped in any of them held all of them, the reading layer too.
#[cfg(windows)]
pub fn no_key_menu<R:tauri::Runtime>()->tauri::plugin::TauriPlugin<R>{
 tauri::plugin::Builder::new("no-key-menu").on_window_ready(|window|{
  if let Ok(handle)=window.hwnd(){let raw=handle.0 as isize;let _=window.run_on_main_thread(move||unsafe{crate::window_chrome::no_key_menu(raw as *mut std::ffi::c_void);});}
 }).build()
}
pub fn configure_home_frame(window:&tauri::WebviewWindow){
 if window.label()!="main"{return;}
 #[cfg(windows)]unsafe{
  use std::ffi::c_void;
  #[link(name="dwmapi")]extern "system"{fn DwmSetWindowAttribute(hwnd:*mut c_void,attribute:u32,value:*const u32,size:u32)->i32;}
  if let Ok(handle)=window.hwnd(){let hwnd=handle.0 as *mut c_void;let dark=1u32;let no_border=0xfffffffeu32;let native_policy=0u32;
   // Keep DWM's normal borderless compositing. Disabling it exposes a classic
   // resize frame. Tao's undecorated shadow inset is disabled on the builder.
   DwmSetWindowAttribute(hwnd,2,&native_policy,4);DwmSetWindowAttribute(hwnd,20,&dark,4);DwmSetWindowAttribute(hwnd,34,&no_border,4);
  }
 }
 round_home_frame(window);
}
// Clip the native surface, including the WebView background, rather than only
// rounding an HTML element and leaving opaque square corners behind it.
pub fn round_home_frame(window:&tauri::WebviewWindow){
 if window.label()!="main"{return;}
 #[cfg(windows)]unsafe{
  use std::ffi::c_void;
  #[repr(C)]struct Rect{left:i32,top:i32,right:i32,bottom:i32}
  #[link(name="user32")]extern "system"{fn GetWindowRect(hwnd:*mut c_void,rect:*mut Rect)->i32;fn IsZoomed(hwnd:*mut c_void)->i32;fn GetWindowRgn(hwnd:*mut c_void,rgn:*mut c_void)->i32;fn SetWindowRgn(hwnd:*mut c_void,rgn:*mut c_void,redraw:i32)->i32;fn GetDpiForWindow(hwnd:*mut c_void)->u32;fn SetWindowPos(hwnd:*mut c_void,after:*mut c_void,x:i32,y:i32,width:i32,height:i32,flags:u32)->i32;}
  #[link(name="gdi32")]extern "system"{fn CreateRoundRectRgn(left:i32,top:i32,right:i32,bottom:i32,width:i32,height:i32)->*mut c_void;fn CreateRectRgn(left:i32,top:i32,right:i32,bottom:i32)->*mut c_void;fn EqualRgn(a:*mut c_void,b:*mut c_void)->i32;fn DeleteObject(object:*mut c_void)->i32;}
  #[link(name="dwmapi")]extern "system"{fn DwmSetWindowAttribute(hwnd:*mut c_void,attribute:u32,value:*const u32,size:u32)->i32;}
  if let Ok(handle)=window.hwnd(){let hwnd=handle.0 as *mut c_void;let old=CreateRectRgn(0,0,0,0);if old.is_null(){return;}let existing=GetWindowRgn(hwnd,old);
   // Windows 11: DWM rounds and antialiases the composed surface itself
   // (DWMWA_WINDOW_CORNER_PREFERENCE=33, DWMWCP_ROUND=2) and squares it when
   // maximized. Any window region disables that, so drop it. GDI regions have
   // no partial coverage, which is what made the corners visibly jagged.
   // After a transition region is removed DWM can keep compositing square corners until the frame changes;
   // force that frame change so the rounded, antialiased corners come back immediately.
   let round=2u32;if DwmSetWindowAttribute(hwnd,33,&round,4)==0{if existing!=0{SetWindowRgn(hwnd,std::ptr::null_mut(),1);SetWindowPos(hwnd,std::ptr::null_mut(),0,0,0,0,0x37);}DeleteObject(old);return;}
   if IsZoomed(hwnd)!=0{if existing!=0{SetWindowRgn(hwnd,std::ptr::null_mut(),1);}DeleteObject(old);return;}
   let mut rect=Rect{left:0,top:0,right:0,bottom:0};if GetWindowRect(hwnd,&mut rect)==0{DeleteObject(old);return;}let width=rect.right-rect.left;let height=rect.bottom-rect.top;if width<=0||height<=0{DeleteObject(old);return;}
   let diameter=(24.0*GetDpiForWindow(hwnd).max(96) as f64/96.0).round() as i32;let rounded=CreateRoundRectRgn(0,0,width+1,height+1,diameter,diameter);if !rounded.is_null(){if existing!=0&&EqualRgn(old,rounded)!=0{DeleteObject(rounded);}else if SetWindowRgn(hwnd,rounded,1)==0{DeleteObject(rounded);}}DeleteObject(old);
  }
 }
}
// The opaque home window must never retain the startup animation's cloak,
// temporary layered alpha or a reader-shaped native region after resizing.
pub fn restore_home_surface(window:&tauri::WebviewWindow){
 if window.label()!="main"{return;}
 configure_home_frame(window);
 #[cfg(windows)] unsafe{
  use std::ffi::c_void;
  #[link(name="user32")] extern "system"{fn GetWindowLongW(hwnd:*mut c_void,index:i32)->i32;fn SetWindowLongW(hwnd:*mut c_void,index:i32,value:i32)->i32;fn SetLayeredWindowAttributes(hwnd:*mut c_void,key:u32,alpha:u8,flags:u32)->i32;fn SetWindowRgn(hwnd:*mut c_void,region:*mut c_void,redraw:i32)->i32;fn SetWindowPos(hwnd:*mut c_void,after:*mut c_void,x:i32,y:i32,width:i32,height:i32,flags:u32)->i32;}
  #[link(name="dwmapi")] extern "system"{fn DwmSetWindowAttribute(hwnd:*mut c_void,attribute:u32,value:*const u32,size:u32)->i32;}
  if let Ok(handle)=window.hwnd(){let hwnd=handle.0 as *mut c_void;let cloak=0;DwmSetWindowAttribute(hwnd,13,&cloak,4);let style=GetWindowLongW(hwnd,-20);if style&0x80000!=0{SetLayeredWindowAttributes(hwnd,0,255,2);SetWindowLongW(hwnd,-20,style&!0x80000);}SetWindowRgn(hwnd,std::ptr::null_mut(),1);SetWindowPos(hwnd,std::ptr::null_mut(),0,0,0,0,0x37);}
 }
 round_home_frame(window);
}
// Full screen of the home window (2026-12-08, 1.4.37: the window vanished and came back with a white strip the height
// of the taskbar). tao keeps WS_MAXIMIZE when a maximized window goes full screen, and it fits a maximized borderless
// window's client area, and with it the WebView, to the work area: the window covered the screen, the page did not.
// Now, on the window thread and in one go, a maximized window is restored first (as Chromium does; a borderless
// window has no restore animation), then tao's own borderless full screen covers the monitor and tells the taskbar.
// Leaving puts back the placement saved before, maximized or not, on the monitor it was on.
// Two ways in, one owner: the window_action command (novel reader, Anki review) and the page's own element full
// screen (web novel book view, PDF and reader fallbacks), see follow_page_fullscreen.
#[cfg(windows)]
static FULLSCREEN_PLACEMENT:std::sync::Mutex<Option<windows_sys::Win32::UI::WindowsAndMessaging::WINDOWPLACEMENT>>=std::sync::Mutex::new(None);
#[cfg(windows)]
pub fn set_home_fullscreen(window:&tauri::WebviewWindow,on:bool)->Result<(),String>{
 use windows_sys::Win32::UI::WindowsAndMessaging::{GetWindowPlacement,SetWindowPlacement,ShowWindow,SW_RESTORE,SW_SHOWMAXIMIZED,WINDOWPLACEMENT};
 if window.label()!="main"{return Err("INVALID_HOME_WINDOW".into());}
 // The startup island shows this HWND outside tao; tao must see it visible first or its next flag change hides it.
 restore_home_surface(window);window.show().map_err(|e|e.to_string())?;
 if window.is_minimized().map_err(|e|e.to_string())?{window.unminimize().map_err(|e|e.to_string())?;}
 let hwnd=window.hwnd().map_err(|e|e.to_string())?.0 as windows_sys::Win32::Foundation::HWND;
 let mut saved=FULLSCREEN_PLACEMENT.lock().map_err(|_|"FULLSCREEN_LOCK".to_string())?;
 if on {
  if saved.is_none(){
   let mut placement:WINDOWPLACEMENT=unsafe{std::mem::zeroed()};placement.length=std::mem::size_of::<WINDOWPLACEMENT>() as u32;
   if unsafe{GetWindowPlacement(hwnd,&mut placement)}==0{return Err("FULLSCREEN_PLACEMENT".into());}
   if placement.showCmd==SW_SHOWMAXIMIZED as u32{
    let monitor=window.current_monitor().map_err(|e|e.to_string())?;
    unsafe{ShowWindow(hwnd,SW_RESTORE);}
    // The restored rectangle can lie on another monitor; full screen covers the one the window was maximized on.
    if let Some(monitor)=monitor{if window.current_monitor().map_err(|e|e.to_string())?.map(|now|now.position()!=monitor.position()).unwrap_or(true){window.set_position(tauri::Position::Physical(*monitor.position())).map_err(|e|e.to_string())?;}}
   }
   *saved=Some(placement);
  }
  if let Err(error)=window.set_fullscreen(true){if let Some(placement)=saved.take(){unsafe{SetWindowPlacement(hwnd,&placement);}}return Err(error.to_string());}
 } else {
  window.set_fullscreen(false).map_err(|e|e.to_string())?;
  if let Some(placement)=saved.take(){unsafe{SetWindowPlacement(hwnd,&placement);}}
 }
 drop(saved);
 window.set_focus().map_err(|e|e.to_string())
}
// 2026-12-19 (owner: 一打开 MeguLit 风扇就开始疯狂转) a hidden home window (tray, a game in front, the startup island not yet
// showing it) kept a page that thought it was visible and focused: WebView2 is not told when its window is hidden, so the page's
// decorations (web/idle-gate.js) went on drawing for nobody, about a fifth of a core with the GPU process. The window itself tells
// the page: every show and hide passes WM_WINDOWPOSCHANGED, whoever asks for it (tao, ShowWindow here, the startup island's
// SetWindowPos from its own process), and the page hears home-visibility true / false.
pub const HOME_VISIBILITY_EVENT:&str="home-visibility";
#[cfg(windows)]
pub fn follow_home_visibility(home:&tauri::WebviewWindow){
 if home.label()!="main"{return;}
 let Ok(handle)=home.hwnd() else{return};
 let raw=handle.0 as isize;let app=tauri::Manager::app_handle(home).clone();
 let _=home.run_on_main_thread(move||unsafe{
  use windows_sys::Win32::UI::Shell::SetWindowSubclass;
  let data=Box::into_raw(Box::new(app));
  if SetWindowSubclass(raw as _,Some(visibility_proc),VISIBILITY_SUBCLASS,data as usize)==0{drop(Box::from_raw(data));}
 });
}
#[cfg(windows)]
const VISIBILITY_SUBCLASS:usize=0x4D4C_5631;
#[cfg(windows)]
unsafe extern "system" fn visibility_proc(hwnd:windows_sys::Win32::Foundation::HWND,message:u32,wparam:usize,lparam:isize,id:usize,data:usize)->isize{
 use tauri::Emitter;
 use windows_sys::Win32::UI::Shell::{DefSubclassProc,RemoveWindowSubclass};
 use windows_sys::Win32::UI::WindowsAndMessaging::{WINDOWPOS,WM_NCDESTROY,WM_WINDOWPOSCHANGED,SWP_HIDEWINDOW,SWP_SHOWWINDOW};
 if message==WM_WINDOWPOSCHANGED&&lparam!=0{
  let flags=(*(lparam as *const WINDOWPOS)).flags;
  if let Some(visible)=visibility_change(flags&SWP_SHOWWINDOW!=0,flags&SWP_HIDEWINDOW!=0){
   let _=(*(data as *const tauri::AppHandle)).emit_to("main",HOME_VISIBILITY_EVENT,visible);
  }
 }
 if message==WM_NCDESTROY{RemoveWindowSubclass(hwnd,Some(visibility_proc),id);drop(Box::from_raw(data as *mut tauri::AppHandle));}
 DefSubclassProc(hwnd,message,wparam,lparam)
}
/// What a WM_WINDOWPOSCHANGED tells the page: shown, hidden, or nothing (a move, a resize, a z-order change).
pub fn visibility_change(shown:bool,hidden:bool)->Option<bool>{if shown{Some(true)}else if hidden{Some(false)}else{None}}
// A page element entering full screen (requestFullscreen, Esc to leave) makes tauri-runtime-wry post tao's
// set_fullscreen as it is, which left a maximized home window maximized under the full-screen styles: the 1.4.37 report
// (style 0x15000000, WebView 1032 px high on a 1080 px screen). This handler runs on the window thread as soon as
// WebView2 reports the change, before that posted message; tao then finds the window already in the asked state.
#[cfg(windows)]
pub fn follow_page_fullscreen(home:&tauri::WebviewWindow){
 use webview2_com::ContainsFullScreenElementChangedEventHandler;
 if home.label()!="main"{return;}
 let target=home.clone();
 let _=home.with_webview(move|webview|unsafe{
  let Ok(view)=webview.controller().CoreWebView2() else{return};
  let mut token=0;
  let _=view.add_ContainsFullScreenElementChanged(&ContainsFullScreenElementChangedEventHandler::create(Box::new(move|sender,_|{
   let Some(sender)=sender else{return Ok(())};
   let mut full=Default::default();sender.ContainsFullScreenElement(&mut full)?;
   let _=set_home_fullscreen(&target,full.as_bool());
   Ok(())
  })),&mut token);
 });
}
/// v1.0.6: the home window must never stay half-faded. If a fade-out ended without the native hide
/// (hide failed, or a game exit raced the transition), clear the layered alpha whenever it is used again.
pub fn ensure_home_opaque(window:&tauri::WebviewWindow){
 if window.label()!="main"{return;}
 #[cfg(windows)] unsafe{
  use std::ffi::c_void;
  #[link(name="user32")]extern "system"{fn GetWindowLongW(hwnd:*mut c_void,index:i32)->i32;}
  if let Ok(handle)=window.hwnd(){if GetWindowLongW(handle.0 as *mut c_void,-20)&0x80000==0{return;}}else{return;}
 }
 restore_home_surface(window);
}
#[cfg(test)] mod tests{
 use super::*;
 #[cfg(windows)]#[test] fn a_window_shown_with_show_window_is_really_hidden(){native_hide_self_test().unwrap();}
 #[test] fn missing_or_invalid_preference_defaults_to_tray_without_service(){let folder=std::env::temp_dir().join(format!("tome-policy-{}",std::process::id()));std::fs::create_dir_all(folder.join("data")).unwrap();assert!(close_to_tray(&folder));std::fs::write(folder.join("data/preferences.json"),b"{invalid").unwrap();assert!(close_to_tray(&folder));std::fs::remove_dir_all(folder).unwrap();}
 #[test] fn close_preference_reads_saved_false_and_true_directly(){let folder=std::env::temp_dir().join(format!("tome-policy-values-{}",std::process::id()));std::fs::create_dir_all(folder.join("data")).unwrap();std::fs::write(folder.join("data/preferences.json"),b"{\"closeToTray\":false}").unwrap();assert!(!close_to_tray(&folder));std::fs::write(folder.join("data/preferences.json"),b"{\"closeToTray\":true}").unwrap();assert!(close_to_tray(&folder));std::fs::remove_dir_all(folder).unwrap();}
}
