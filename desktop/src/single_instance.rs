// SPDX-License-Identifier: GPL-3.0-or-later
//! One independent desktop host per installation, with local reopen/exit requests.
use std::{path::{Path,PathBuf},time::{SystemTime,UNIX_EPOCH,Duration,Instant},sync::atomic::Ordering};
use serde_json::json;
use tauri::Manager;
fn fingerprint(root:&Path)->u64{
 let canonical=std::fs::canonicalize(root).unwrap_or_else(|_|root.to_owned());
 let mut h=14695981039346656037u64;for b in norm(&canonical).bytes(){h^=b as u64;h=h.wrapping_mul(1099511628211);}h
}
#[cfg(windows)]
#[link(name="kernel32")]
extern "system"{
 fn CreateMutexW(attrs:*const std::ffi::c_void,owner:i32,name:*const u16)->*mut std::ffi::c_void;
 fn OpenMutexW(access:u32,inherit:i32,name:*const u16)->*mut std::ffi::c_void;
 fn GetLastError()->u32;
 fn CloseHandle(h:*mut std::ffi::c_void)->i32;
 fn OpenProcess(access:u32,inherit:i32,pid:u32)->*mut std::ffi::c_void;
 fn TerminateProcess(h:*mut std::ffi::c_void,code:u32)->i32;
 fn WaitForSingleObject(h:*mut std::ffi::c_void,ms:u32)->u32;
 fn QueryFullProcessImageNameW(h:*mut std::ffi::c_void,flags:u32,name:*mut u16,size:*mut u32)->i32;
 fn CreateToolhelp32Snapshot(flags:u32,pid:u32)->*mut std::ffi::c_void;
 fn Process32FirstW(h:*mut std::ffi::c_void,entry:*mut ProcessEntry)->i32;
 fn Process32NextW(h:*mut std::ffi::c_void,entry:*mut ProcessEntry)->i32;
}
#[cfg(windows)]
#[repr(C)]
struct ProcessEntry{size:u32,usage:u32,pid:u32,heap:usize,module:u32,threads:u32,parent:u32,priority:i32,flags:u32,exe:[u16;260]}
/* E476 (player report 2026-11-12: could not find the first download, downloaded MeguLit again, and the new copy kept saying
   "Alt+T is taken or two MeguLit are open"): the single-instance mutex is per installation folder, so a copy in another
   folder kept running unseen (tray, closed window) with Alt+T and its helpers. The copy the player opens now wins: every
   other installation's MeguLit.exe is asked to exit through its own command file, ended if it does not within 4 s, and
   the helper programs still running from that folder (GalWindowBridge, HookBridge, node, python...) are ended too. Only
   processes whose program file lies inside another MeguLit folder (one that holds MeguLit.exe) are touched. */
#[cfg(windows)]
pub(crate) fn processes()->Vec<(u32,String)>{unsafe{
 let mut list=Vec::new();let snap=CreateToolhelp32Snapshot(0x2,0);if snap.is_null()||snap as isize==-1{return list;}
 let mut e:ProcessEntry=std::mem::zeroed();e.size=std::mem::size_of::<ProcessEntry>() as u32;
 let mut ok=Process32FirstW(snap,&mut e)!=0;
 while ok{let n=e.exe.iter().position(|c|*c==0).unwrap_or(260);list.push((e.pid,String::from_utf16_lossy(&e.exe[..n]).to_lowercase()));ok=Process32NextW(snap,&mut e)!=0;}
 CloseHandle(snap);list
}}
#[cfg(windows)]
fn process_image(pid:u32)->std::io::Result<PathBuf>{unsafe{
 let h=OpenProcess(0x1000,0,pid);if h.is_null(){return Err(std::io::Error::last_os_error());}
 let mut buffer=vec![0u16;32768];let mut size=buffer.len() as u32;
 let result=if QueryFullProcessImageNameW(h,0,buffer.as_mut_ptr(),&mut size)!=0{
     Ok(PathBuf::from(String::from_utf16_lossy(&buffer[..size as usize])))
 }else{Err(std::io::Error::last_os_error())};
 CloseHandle(h);result
}}
#[cfg(windows)]
pub(crate) fn image_of(pid:u32)->Option<PathBuf>{process_image(pid).ok()}
#[cfg(windows)]
fn end_pid(pid:u32,wait_ms:u32)->bool{unsafe{
 let h=OpenProcess(0x0001|0x00100000,0,pid);if h.is_null(){return false;}
 if wait_ms>0&&WaitForSingleObject(h,wait_ms)==0{CloseHandle(h);return true;}
 let ended=TerminateProcess(h,1)!=0;if ended{WaitForSingleObject(h,3000);}CloseHandle(h);ended
}}
fn norm(p:&Path)->String{let s=p.to_string_lossy().replace('/',"\\").to_lowercase();s.trim_start_matches("\\\\?\\").trim_end_matches('\\').to_string()}
#[cfg(windows)]
pub(crate) fn same_path(a:&Path,b:&Path)->bool{norm(a)==norm(b)}
#[cfg(windows)]
pub(crate) fn recorded_host(root:&Path,exe:&Path)->Option<u32>{
 checked_recorded_host(root,exe).ok().flatten()
}
#[cfg(windows)]
pub(crate) fn checked_recorded_host(root:&Path,exe:&Path)->std::io::Result<Option<u32>>{
 let bytes=match std::fs::read(root.join("cache/desktop-instance.json")){
     Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Ok(None),
     result=>result?,
 };
 #[derive(serde::Deserialize)] struct Record{pid:u32}
 let pid=serde_json::from_slice::<Record>(&bytes)?.pid;
 if pid==std::process::id(){return Ok(None);}
 match process_image(pid){
     Ok(path)=>Ok(same_path(&path,exe).then_some(pid)),
     Err(e) if e.raw_os_error()==Some(87)=>Ok(None), // ERROR_INVALID_PARAMETER: PID no longer exists
     Err(e)=>Err(e),
 }
}
#[cfg(windows)]
pub(crate) fn activate_owner(root:&Path,pid:u32)->bool{
 // The stored root is the spelling the existing host used for its per-install show event.
 let Some(record)=std::fs::read(root.join("cache/desktop-instance.json")).ok()
     .and_then(|v|serde_json::from_slice::<serde_json::Value>(&v).ok()) else{return false};
 let Some(owner_root)=record["root"].as_str().map(Path::new) else{return false};
 if record["pid"].as_u64()!=Some(u64::from(pid)) || std::fs::canonicalize(root).ok()
     .zip(std::fs::canonicalize(owner_root).ok()).is_none_or(|(a,b)|!same_path(&a,&b)){return false;}
 show_running(owner_root) || (send(owner_root,"show").is_ok() && wait_consumed(owner_root,Duration::from_secs(3)))
}
#[cfg(windows)]
pub fn retire_other_installations(root:&Path){
 let own=norm(&root.canonicalize().unwrap_or_else(|_|root.to_path_buf()));let me=std::process::id();
 let mut others:Vec<PathBuf>=Vec::new();
 for (pid,name) in processes(){
  if pid==me||name!="megulit.exe"{continue;}
  let Some(image)=image_of(pid)else{continue};let Some(dir)=image.parent()else{continue};
  if norm(dir)==own{continue;}
  let _=send(dir,"exit");
  let ended=end_pid(pid,4000);
  log(root,"other-installation",json!({"pid":pid,"root":dir,"ended":ended}));
  if !others.iter().any(|o|norm(o)==norm(dir)){others.push(dir.to_path_buf());}
 }
 if others.is_empty(){return;}
 std::thread::sleep(Duration::from_millis(300));
 for (pid,_) in processes(){
  if pid==me{continue;}
  let Some(image)=image_of(pid)else{continue};let path=norm(&image);
  if let Some(dir)=others.iter().find(|o|{let d=norm(o);path.starts_with(&(d+"\\"))}){let ended=end_pid(pid,0);log(root,"other-installation-helper",json!({"pid":pid,"image":image,"root":dir,"ended":ended}));}
 }
}
#[cfg(not(windows))]
pub fn retire_other_installations(_root:&Path){}
#[cfg(windows)]
pub struct Lease(*mut std::ffi::c_void);
#[cfg(windows)]
impl Drop for Lease{fn drop(&mut self){unsafe{CloseHandle(self.0);}}}
#[cfg(not(windows))]
pub struct Lease;
pub enum Acquisition{Owner(Lease),Forwarded,NotRunning}
fn command_file(root:&Path)->PathBuf{root.join("cache/desktop-command.json")}
fn send(root: &Path, command: &str) -> Result<(), String> {
    let cache = root.join("cache");
    std::fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
    let nonce = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();
    let mut value = json!({"command": command, "nonce": nonce.to_string()});
    if command == "exit" { value["target"] = json!(owner_pid(root)); }
    let tmp = cache.join(format!("desktop-command-{}.tmp", std::process::id()));
    let file = command_file(root);
    std::fs::write(&tmp, value.to_string()).map_err(|e| e.to_string())?;
    std::fs::rename(tmp, file).map_err(|e| e.to_string())
}
// E426 A player closed MeguLit, clicked the exe again and nothing opened until a reboot: the old host still held the
// installation mutex but no longer read commands (no window, hung, or stuck while exiting), so every launch forwarded
// "show" into the void and quit. The owner now deletes each command it handles. A launch whose command is not taken
// within the grace period ends that stale host (only when its image is this same executable), logs it to
// logs/instance.log and takes ownership itself.
pub fn acquire(root:&Path,command:Option<&str>)->Result<Acquisition,String>{acquire_with(root,command,Duration::from_millis(3000))}
fn acquire_with(root:&Path,command:Option<&str>,grace:Duration)->Result<Acquisition,String>{
 for attempt in 0..2{
  if let Some(owner)=try_acquire(root,command)?{if attempt>0{log(root,"took-over",json!({}));}return Ok(owner);}
  if wait_consumed(root,grace){return Ok(Acquisition::Forwarded);}
  if command==Some("exit")||attempt==1{log(root,"stale-owner-left",json!({"command":command}));break;}
  let pid=owner_pid(root);
  let ended=match pid{Some(pid)=>end_stale(pid),None=>Err("OWNER_PID_UNKNOWN".into())};
  log(root,"stale-owner",json!({"owner":pid,"ended":ended.is_ok(),"error":ended.as_ref().err()}));
  let _=std::fs::remove_file(command_file(root));
  if ended.is_err(){break;}
  let deadline=Instant::now()+Duration::from_secs(5);
  while Instant::now()<deadline&&mutex_held(root){std::thread::sleep(Duration::from_millis(100));}
 }
 Ok(Acquisition::Forwarded)
}
/* 维护者 11-30「以后不再询问」/ 12-01「默认以管理员身份运行」：普通权限的普通启动交给管理员实例。
   - elevated-task.json 记下的 exe 就是本 exe：运行计划任务 \MeguLit\MeguLit-Elevated（不再确认）
   - 还没有计划任务、用户也没关掉（data/elevation-off.json）：runas 重开自己（Windows 确认一次），点「否」记下关闭，照常普通启动
   12-01 评审：
   - 本进程不提前退出，等它打开的管理员实例退出后以同一个退出码退出。开机自启、测试包启动器、别的程序等的是它们启动的这个进程，
     中途退出会被当成 MeguLit 已经退了
   - 只有正式安装位置（卸载项 InstallLocation，services/uninstall.cjs）的实例自动提权。side-by-side 的测试版和副本
     （MEGULIT_SIDE_BY_SIDE=1 或 MEGULIT_TEST_BUILD）照常普通运行：runas 和计划任务都带不过去环境变量，提权后的实例会当自己是
     正式版，关掉别的 MeguLit，并改写全机共用的计划任务 */
#[cfg(windows)]
#[link(name="shell32")]
extern "system"{fn IsUserAnAdmin()->i32;fn ShellExecuteExW(info:*mut ShellExecuteInfo)->i32;}
#[cfg(windows)]
#[link(name="kernel32")]
extern "system"{fn GetExitCodeProcess(h:*mut std::ffi::c_void,code:*mut u32)->i32;}
#[cfg(windows)]
#[link(name="advapi32")]
extern "system"{fn RegGetValueW(key:isize,sub:*const u16,value:*const u16,flags:u32,kind:*mut u32,data:*mut u16,size:*mut u32)->i32;}
#[cfg(windows)]
#[repr(C)]
struct ShellExecuteInfo{size:u32,mask:u32,hwnd:*mut std::ffi::c_void,verb:*const u16,file:*const u16,params:*const u16,dir:*const u16,show:i32,instance:*mut std::ffi::c_void,id_list:*mut std::ffi::c_void,class:*const u16,class_key:*mut std::ffi::c_void,hotkey:u32,icon:*mut std::ffi::c_void,process:*mut std::ffi::c_void}
pub fn elevated()->bool {
 #[cfg(windows)] { unsafe { IsUserAnAdmin() != 0 } }
 #[cfg(not(windows))] { false }
}
fn separate_copy()->bool{std::env::var("MEGULIT_SIDE_BY_SIDE").map(|v|v=="1").unwrap_or(false)||std::env::var("MEGULIT_TEST_BUILD").map(|v|!v.trim().is_empty()).unwrap_or(false)}
fn default_elevation_for(root:&Path,exe:&Path,install_location:Option<&str>,separate:bool)->bool{
 !separate&&install_location.is_some_and(|l|norm(Path::new(l))==norm(root))&&exe.parent().is_some_and(|d|norm(d)==norm(root))
}
#[cfg(windows)]
fn install_location()->Option<String>{
 use std::os::windows::ffi::OsStrExt;
 let wide=|s:&str|std::ffi::OsStr::new(s).encode_wide().chain(Some(0)).collect::<Vec<u16>>();
 let (key,value)=(wide("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\MeguLit"),wide("InstallLocation"));
 let mut buffer=vec![0u16;1024];let mut size=(buffer.len()*2) as u32;
 let status=unsafe{RegGetValueW(0x80000001u32 as i32 as isize,key.as_ptr(),value.as_ptr(),0x2,std::ptr::null_mut(),buffer.as_mut_ptr(),&mut size)};
 if status!=0{return None;}
 let n=buffer.iter().position(|c|*c==0).unwrap_or(buffer.len());Some(String::from_utf16_lossy(&buffer[..n]))
}
#[cfg(windows)]
type Handle=*mut std::ffi::c_void;
#[cfg(windows)]
enum Started{Waitable(Handle),Forwarded,Missing}
/* Some(exit code): an administrator instance took this start; the caller exits with that code once it has ended */
#[cfg(windows)]
pub fn relaunch_elevated(root:&Path)->Option<i32>{
 if elevated()||separate_copy(){return None;}
 /* MeguLit is already open (often an administrator instance in the tray): bring it forward instead of opening another */
 if show_running(root){return Some(0);}
 let exe=std::env::current_exe().ok()?;
 let off=root.join("data").join("elevation-off.json");
 if off.exists()||!default_elevation_for(root,&exe,install_location().as_deref(),false){return None;}
 if after_closing(root,true)==Closing::Shown{return Some(0);}
 let started=match through_task(root,&exe){Some(started)=>started,None=>Started::Waitable(elevated_default(root,&exe,&off)?)};
 Some(match started{
  Started::Waitable(handle)=>{let code=wait_exit(handle);log(root,"elevated-exit",json!({"code":code}));code},
  Started::Forwarded=>0,
  Started::Missing=>{log(root,"task-instance-missing",json!({}));1},
 })
}
#[cfg(not(windows))]
pub fn relaunch_elevated(_root:&Path)->Option<i32>{None}
/* 12-01 评审：默认管理员后，MeguLit 在托盘里开着（管理员）时用户再双击图标，窗口必须出来。原来的激活通道是
   cache/desktop-command.json，安装目录锁定后普通权限的进程写不了 cache；管理员进程默认建的对象普通进程也改不了。
   所有者另建一个命名事件，显式安全描述符：交互用户可置位、中完整性标签（普通进程不受 no-write-up 拦）。
   新进程先允许所有者抢前台（双击图标的进程有前台权限），再置位事件，然后退出，不再提权 */
#[cfg(windows)]
#[link(name="kernel32")]
extern "system"{
 fn CreateEventW(attrs:*const SecurityAttributes,manual:i32,initial:i32,name:*const u16)->Handle;
 fn OpenEventW(access:u32,inherit:i32,name:*const u16)->Handle;
 fn SetEvent(h:Handle)->i32;
 fn LocalFree(p:*mut std::ffi::c_void)->*mut std::ffi::c_void;
}
#[cfg(windows)]
#[link(name="advapi32")]
extern "system"{fn ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl:*const u16,revision:u32,sd:*mut *mut std::ffi::c_void,size:*mut u32)->i32;}
#[cfg(windows)]
#[link(name="user32")]
extern "system"{fn AllowSetForegroundWindow(pid:u32)->i32;}
#[cfg(windows)]
#[repr(C)]
struct SecurityAttributes{length:u32,descriptor:*mut std::ffi::c_void,inherit:i32}
#[cfg(windows)]
const SHOW_SDDL:&str="D:(A;;GA;;;SY)(A;;GA;;;BA)(A;;0x100002;;;IU)S:(ML;;NW;;;ME)";
#[cfg(windows)]
fn show_name(root:&Path)->Vec<u16>{use std::os::windows::ffi::OsStrExt;std::ffi::OsStr::new(&format!("Local\\MeguLit-show-{:016x}",fingerprint(root))).encode_wide().chain(Some(0)).collect()}
#[cfg(windows)]
pub struct ShowRequests(Handle);
#[cfg(windows)]
unsafe impl Send for ShowRequests{}
#[cfg(windows)]
impl Drop for ShowRequests{fn drop(&mut self){unsafe{CloseHandle(self.0);}}}
#[cfg(windows)]
impl ShowRequests{fn taken(&self)->bool{unsafe{WaitForSingleObject(self.0,0)==0}}}
#[cfg(windows)]
fn show_requests(root:&Path)->Option<ShowRequests>{unsafe{
 let sddl:Vec<u16>=SHOW_SDDL.encode_utf16().chain(Some(0)).collect();let mut sd=std::ptr::null_mut();
 if ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(),1,&mut sd,std::ptr::null_mut())==0{return None;}
 let attrs=SecurityAttributes{length:std::mem::size_of::<SecurityAttributes>() as u32,descriptor:sd,inherit:0};
 let h=CreateEventW(&attrs,0,0,show_name(root).as_ptr());LocalFree(sd);
 if h.is_null(){None}else{Some(ShowRequests(h))}
}}
#[cfg(windows)]
pub fn opening_show_channel(root:&Path)->Option<ShowRequests>{
 let exe=std::env::current_exe().ok()?;
 if recorded_host(root,&exe).is_some(){return None;}
 show_requests(root)
}
#[cfg(windows)]
fn show_running(root:&Path)->bool{unsafe{
 let h=OpenEventW(0x0002,0,show_name(root).as_ptr());if h.is_null(){return false;}
 if let Some(pid)=owner_pid(root){AllowSetForegroundWindow(pid);}
 let ok=SetEvent(h)!=0;CloseHandle(h);log(root,"show-running",json!({"ok":ok}));ok
}}
/* #2835: MeguLit was closed and opened again within a second. The closing administrator instance no longer had its show
   channel but still held the mutex, which a normal process may not open, and the task runs once at a time: the new start
   ended without a window. It now waits for that process to end (stop_process in broker.rs gives the service up to 10 s),
   then starts as usual. An instance that is still opening gets its show channel meanwhile and is brought forward. */
#[cfg(windows)]
#[derive(Debug,PartialEq)]
enum Closing{Closed,Shown,Unanswered}
#[cfg(windows)]
fn after_closing(root:&Path,show:bool)->Closing{
 let own=std::env::current_exe().ok();
 let owner=||own.as_deref().and_then(|exe|recorded_host(root,exe));
 if !mutex_held(root)&&owner().is_none(){return Closing::Closed;}
 let started=Instant::now();
 let result=loop{
  if show&&show_running(root){break Closing::Shown;}
  if !mutex_held(root)&&owner().is_none(){break Closing::Closed;}
  if started.elapsed()>=Duration::from_secs(15){break Closing::Unanswered;}
  std::thread::sleep(Duration::from_millis(100));
 };
 log(root,"waited-for-closing",json!({"result":format!("{result:?}"),"ms":started.elapsed().as_millis() as u64}));
 result
}
/* --side-by-side / --test-build=<label>: a test build or copy reopened as administrator (services/elevation.cjs relaunch)
   gets back the environment runas does not carry, so it still leaves the other MeguLit alone */
pub fn copy_environment(args:&[String])->Vec<(&'static str,String)>{
 args.iter().filter_map(|a|if a=="--side-by-side"{Some(("MEGULIT_SIDE_BY_SIDE","1".to_string()))}else{a.strip_prefix("--test-build=").filter(|l|!l.trim().is_empty()).map(|l|("MEGULIT_TEST_BUILD",l.to_string()))}).collect()
}
#[cfg(windows)]
fn through_task(root:&Path,exe:&Path)->Option<Started>{
 let Ok(bytes)=std::fs::read(root.join("elevated-task.json"))else{return None};
 let text=String::from_utf8_lossy(&bytes);let text=text.trim_start_matches('\u{feff}');
 let Ok(value)=serde_json::from_str::<serde_json::Value>(text)else{return None};
 let Some(saved)=value["exe"].as_str()else{return None};
 let own=exe.canonicalize().ok();
 let saved=PathBuf::from(saved).canonicalize().ok();
 if own.is_none()||own!=saved{log(root,"task-path-mismatch",json!({}));return None;}
 let own=own?;
 // Task Scheduler ignores a second launch of a running task. Deliver the actual show request.
 if mutex_held(root){
     if show_running(root) || (send(root,"show").is_ok() && wait_consumed(root,Duration::from_secs(3))){
         return Some(Started::Forwarded);
     }
     return None;
 }
 let before=instances(&own);
 use std::os::windows::process::CommandExt;
 let ok=std::process::Command::new("schtasks").args(["/run","/tn","\\MeguLit\\MeguLit-Elevated"]).creation_flags(0x08000000).status().map(|s|s.success()).unwrap_or(false);
 log(root,"task-relaunch",json!({"ok":ok}));
 if !ok{return None;}
 Some(new_instance(&own,&before,Duration::from_secs(30)).map_or(Started::Missing,Started::Waitable))
}
#[cfg(windows)]
fn elevated_default(root:&Path,exe:&Path,off:&Path)->Option<Handle>{
 /* 已经开着一个 MeguLit（双击图标再打开）：照常转发给它，不再弹确认 */
 if mutex_held(root){return None;}
 use std::os::windows::ffi::OsStrExt;
 let wide=|s:&std::ffi::OsStr|s.encode_wide().chain(Some(0)).collect::<Vec<u16>>();
 let (op,file,params)=(wide("runas".as_ref()),wide(exe.as_os_str()),wide("--take-over".as_ref()));
 let dir=exe.parent().map(|p|wide(p.as_os_str()));
 /* SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC: keep the new process's handle to wait on */
 let mut info=ShellExecuteInfo{size:std::mem::size_of::<ShellExecuteInfo>() as u32,mask:0x40|0x100,hwnd:std::ptr::null_mut(),verb:op.as_ptr(),file:file.as_ptr(),params:params.as_ptr(),dir:dir.as_ref().map_or(std::ptr::null(),|d|d.as_ptr()),show:1,instance:std::ptr::null_mut(),id_list:std::ptr::null_mut(),class:std::ptr::null(),class_key:std::ptr::null_mut(),hotkey:0,icon:std::ptr::null_mut(),process:std::ptr::null_mut()};
 let ok=unsafe{ShellExecuteExW(&mut info)}!=0&&!info.process.is_null();
 log(root,"default-elevate",json!({"ok":ok}));
 if !ok{let _=std::fs::create_dir_all(root.join("data"));let _=std::fs::write(off,json!({"declined":true}).to_string());return None;}
 Some(info.process)
}
/* MeguLit processes running this same program file, other than this one */
#[cfg(windows)]
fn instances(own:&Path)->Vec<u32>{
 let name=own.file_name().map(|n|n.to_string_lossy().to_lowercase()).unwrap_or_default();let me=std::process::id();
 processes().into_iter().filter(|(pid,n)|*pid!=me&&*n==name&&image_of(*pid).and_then(|p|p.canonicalize().ok()).as_deref()==Some(own)).map(|(pid,_)|pid).collect()
}
/* The task gives no process handle: the instance it started is the new process of this program file. SYNCHRONIZE and
   limited query open an administrator process of the same user from a normal one. A task that started nothing within
   the period ends this start as failed instead of waiting unseen forever */
#[cfg(windows)]
fn new_instance(own:&Path,before:&[u32],within:Duration)->Option<Handle>{
 let deadline=Instant::now()+within;
 loop{
  if let Some(pid)=instances(own).into_iter().find(|pid|!before.contains(pid)){let h=unsafe{OpenProcess(0x00100000|0x1000,0,pid)};if !h.is_null(){return Some(h);}}
  if Instant::now()>=deadline{return None;}
  std::thread::sleep(Duration::from_millis(100));
 }
}
#[cfg(windows)]
fn wait_exit(handle:Handle)->i32{unsafe{
 WaitForSingleObject(handle,0xFFFFFFFF);let mut code=1u32;GetExitCodeProcess(handle,&mut code);CloseHandle(handle);code as i32
}}
/* 12-25：以前登记的计划任务按系统默认的「低于正常」优先级启动 MeguLit，之后启动的服务和游戏全都跟着低。游戏占满处理器时
   MeguLit 轮不到运行，台词晚好几分钟才到。新登记的任务已带正常优先级（services/elevation.cjs），旧任务启动的这一次在这里抬回来 */
#[cfg(windows)]
pub fn normal_priority(){
 use windows_sys::Win32::System::Threading::{GetCurrentProcess,GetPriorityClass,SetPriorityClass,BELOW_NORMAL_PRIORITY_CLASS,NORMAL_PRIORITY_CLASS};
 unsafe{let own=GetCurrentProcess();if GetPriorityClass(own)==BELOW_NORMAL_PRIORITY_CLASS{SetPriorityClass(own,NORMAL_PRIORITY_CLASS);}}
}
/* 维护者 11-30「以管理员身份重新打开」：runas 起来的新实例（--take-over）先请当前实例退出，等它放开互斥量再接手 */
pub fn take_over(root:&Path){
 if !mutex_held(root){return;}
 // A second task/runas invocation at the same privilege level is a reopen.
 // Only a verified transition from a standard host to an elevated one needs an exit.
 #[cfg(windows)]
 if !elevated() || std::env::current_exe().ok().and_then(|exe|recorded_host(root,&exe))
     .and_then(host_elevated) != Some(false) { return; }
 let sent=send(root,"exit");log(root,"take-over",json!({"sent":sent.is_ok(),"error":sent.err()}));
 let deadline=Instant::now()+Duration::from_secs(10);
 while Instant::now()<deadline&&mutex_held(root){std::thread::sleep(Duration::from_millis(100));}
}
#[cfg(windows)]
fn host_elevated(pid:u32)->Option<bool>{
 use std::os::windows::io::{AsRawHandle,FromRawHandle,OwnedHandle};
 use windows_sys::Win32::{Security::{GetTokenInformation,TokenElevation,TOKEN_ELEVATION,TOKEN_QUERY},
     System::Threading::{OpenProcessToken,PROCESS_QUERY_LIMITED_INFORMATION}};
 unsafe {
  let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
  if h.is_null(){return None}
  let host=OwnedHandle::from_raw_handle(h);
  let mut token=std::ptr::null_mut();
  if OpenProcessToken(host.as_raw_handle(),TOKEN_QUERY,&mut token)==0{return None}
  let token=OwnedHandle::from_raw_handle(token);
  let mut info=TOKEN_ELEVATION::default();let mut size=0;
  (GetTokenInformation(token.as_raw_handle(),TokenElevation,(&mut info as *mut TOKEN_ELEVATION).cast(),
    std::mem::size_of_val(&info) as u32,&mut size)!=0).then_some(info.TokenIsElevated!=0)
 }
}
fn log(root:&Path,phase:&str,detail:serde_json::Value){use std::io::Write;let _=std::fs::create_dir_all(root.join("logs"));if let Ok(mut file)=std::fs::OpenOptions::new().create(true).append(true).open(root.join("logs/instance.log")){let _=writeln!(file,"{}",json!({"at":SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64,"pid":std::process::id(),"phase":phase,"detail":detail}));}}
fn wait_consumed(root:&Path,grace:Duration)->bool{let deadline=Instant::now()+grace;loop{if !command_file(root).exists(){return true;}if Instant::now()>=deadline{return false;}std::thread::sleep(Duration::from_millis(50));}}
fn owner_pid(root:&Path)->Option<u32>{let bytes=std::fs::read(root.join("cache/desktop-instance.json")).ok()?;let value:serde_json::Value=serde_json::from_slice(&bytes).ok()?;value["pid"].as_u64().map(|v|v as u32).filter(|pid|*pid!=std::process::id())}
#[cfg(windows)]
fn mutex_name(root:&Path)->Vec<u16>{use std::os::windows::ffi::OsStrExt;std::ffi::OsStr::new(&format!("Local\\MeguLit-{:016x}",fingerprint(root))).encode_wide().chain(Some(0)).collect()}
#[cfg(windows)]
fn mutex_held(root:&Path)->bool{unsafe{let h=OpenMutexW(0x00100000,0,mutex_name(root).as_ptr());if h.is_null(){return GetLastError()==5;}CloseHandle(h);true}} // ERROR_ACCESS_DENIED: it exists, held by an administrator instance
#[cfg(not(windows))]
fn mutex_held(_root:&Path)->bool{false}
#[cfg(windows)]
fn end_stale(pid:u32)->Result<(),String>{unsafe{
 let h=OpenProcess(0x0001|0x1000|0x00100000,0,pid);if h.is_null(){return Err(format!("OWNER_OPEN_FAILED {}",std::io::Error::last_os_error()));}
 let mut buffer=vec![0u16;1024];let mut size=buffer.len() as u32;let ok=QueryFullProcessImageNameW(h,0,buffer.as_mut_ptr(),&mut size)!=0;
 let image=if ok{PathBuf::from(String::from_utf16_lossy(&buffer[..size as usize]))}else{PathBuf::new()};
 let own=std::env::current_exe().ok().and_then(|p|p.canonicalize().ok());
 if !ok||own.is_none()||image.canonicalize().ok()!=own{CloseHandle(h);return Err(format!("OWNER_IMAGE_MISMATCH {}",image.display()));}
 let ended=TerminateProcess(h,1)!=0;let error=std::io::Error::last_os_error();if ended{WaitForSingleObject(h,5000);}CloseHandle(h);
 if ended{Ok(())}else{Err(format!("OWNER_TERMINATE_FAILED {error}"))}
}}
#[cfg(not(windows))]
fn end_stale(_pid:u32)->Result<(),String>{Err("UNSUPPORTED".into())}
fn try_acquire(root:&Path,command:Option<&str>)->Result<Option<Acquisition>,String>{
 #[cfg(windows)]unsafe{
  let name=mutex_name(root);let mut handle=CreateMutexW(std::ptr::null(),0,name.as_ptr());let mut error=GetLastError();
  if handle.is_null()&&error==5{ // held by an administrator instance
   if after_closing(root,command.is_none())==Closing::Shown{return Ok(Some(Acquisition::Forwarded));}
   handle=CreateMutexW(std::ptr::null(),0,name.as_ptr());error=GetLastError();
  }
  if handle.is_null(){return Err(std::io::Error::from_raw_os_error(error as i32).to_string());}
  let exists=error==183;if exists{CloseHandle(handle);
   if command.is_none() && std::env::current_exe().ok().and_then(|exe|recorded_host(root,&exe)).is_none()
       && show_running(root){return Ok(Some(Acquisition::Forwarded));}
   if let Err(e)=send(root,command.unwrap_or("show")){
    if command.is_none()&&show_running(root){return Ok(Some(Acquisition::Forwarded));}
    return Err(e);
   }
   return Ok(None);}
  if command.is_some(){CloseHandle(handle);return Ok(Some(Acquisition::NotRunning));}let _=std::fs::remove_file(command_file(root));Ok(Some(Acquisition::Owner(Lease(handle))))
 }
 #[cfg(not(windows))]{let _=(root,command);Ok(Some(Acquisition::Owner(Lease)))}
}
/* Claim the command file by renaming it first, so a newer command written between read and delete is never lost */
fn take_command(file: &Path) -> Option<serde_json::Value> {
    let taken = file.with_extension(format!("{}.taken", std::process::id()));
    match std::fs::rename(file, &taken) {
        Ok(()) => {
            let bytes = std::fs::read(&taken).ok();
            let _ = std::fs::remove_file(taken);
            serde_json::from_slice(&bytes?).ok()
        }
        Err(error) if error.kind() == std::io::ErrorKind::PermissionDenied
            || error.raw_os_error() == Some(32) => {
            // Enabling administrator mode just made cache read-only for this owner.
            // Exit is terminal. The sender waits for our mutex to close as its acknowledgement.
            let value: serde_json::Value = serde_json::from_slice(&std::fs::read(file).ok()?).ok()?;
            (value["command"] == "exit" && value["target"].as_u64() == Some(std::process::id() as u64))
                .then_some(value)
        }
        Err(_) => None,
    }
}
pub fn watch(app:tauri::AppHandle,root:PathBuf){
 let _=std::fs::create_dir_all(root.join("cache"));let _=std::fs::write(root.join("cache/desktop-instance.json"),serde_json::to_vec(&json!({"pid":std::process::id(),"root":root})).unwrap());
 #[cfg(windows)]let shows=show_requests(&root);
 std::thread::spawn(move||{let mut last=String::new();loop{std::thread::sleep(Duration::from_millis(200));if app.state::<crate::DesktopState>().exiting.load(Ordering::SeqCst){break;}#[cfg(windows)]if shows.as_ref().is_some_and(|s|s.taken()){crate::reveal(&app);}let Some(value)=take_command(&command_file(&root))else{continue};let nonce=value["nonce"].as_str().unwrap_or("");if nonce.is_empty()||nonce==last{continue;}last=nonce.to_string();match value["command"].as_str(){Some("show")=>crate::reveal(&app),Some("exit")=>{app.state::<crate::DesktopState>().exiting.store(true,Ordering::SeqCst);app.exit(0);break;},_=>{}}}});
}
#[cfg(windows)]
#[test]
fn read_only_owner_can_take_its_exit_request() {
    use std::os::windows::fs::OpenOptionsExt;
    let root = std::env::temp_dir().join(format!("megulit-readonly-exit-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let file = root.join("desktop-command.json");
    let receive = |target| {
        let request = json!({"command":"exit", "nonce":"test", "target":target});
        std::fs::write(&file, request.to_string()).unwrap();
        // Allow reads but deny delete/rename while the owner polls, without modifying an ACL.
        let _held = std::fs::OpenOptions::new().read(true).share_mode(1).open(&file).unwrap();
        take_command(&file)
    };
    let stale = receive(0);
    let own = receive(std::process::id());
    std::fs::remove_dir_all(root).unwrap();
    assert!(stale.is_none());
    assert_eq!(own.as_ref().and_then(|v| v["command"].as_str()), Some("exit"));
}
#[cfg(test)]mod tests{use super::*;#[test]fn take_command_claims_and_removes_file(){let dir=std::env::temp_dir().join(format!("megulit-take-{}",std::process::id()));std::fs::create_dir_all(&dir).unwrap();let f=dir.join("desktop-command.json");assert!(take_command(&f).is_none());std::fs::write(&f,br#"{"command":"show","nonce":"a"}"#).unwrap();assert_eq!(take_command(&f).unwrap()["command"],"show");assert!(!f.exists());assert_eq!(std::fs::read_dir(&dir).unwrap().count(),0);std::fs::remove_dir_all(dir).unwrap();}#[test]fn installation_fingerprint_is_stable_and_case_insensitive(){assert_eq!(fingerprint(Path::new("E:/Apps/ToMe_Final")),fingerprint(Path::new("e:/apps/tome_final")));assert_ne!(fingerprint(Path::new("E:/Apps/ToMe_Final")),fingerprint(Path::new("E:/Apps/MeguLit")));}
fn consumer(file:PathBuf)->(std::sync::Arc<std::sync::atomic::AtomicBool>,std::thread::JoinHandle<Vec<String>>){let stop=std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));let flag=stop.clone();(stop,std::thread::spawn(move||{let mut seen=Vec::new();while !flag.load(Ordering::SeqCst){if let Ok(bytes)=std::fs::read(&file){if let Ok(v)=serde_json::from_slice::<serde_json::Value>(&bytes){seen.push(v["command"].as_str().unwrap_or("").to_string());let _=std::fs::remove_file(&file);}}std::thread::sleep(Duration::from_millis(20));}seen}))}
#[cfg(windows)]#[test]fn duplicate_instance_forwards_to_existing_owner_and_releases_after_drop(){let root=std::env::temp_dir().join(format!("tome-instance-{}",std::process::id()));std::fs::create_dir_all(&root).unwrap();let first=match acquire(&root,None).unwrap(){Acquisition::Owner(lease)=>lease,_=>panic!("expected owner")};let(stop,watcher)=consumer(command_file(&root));assert!(matches!(acquire_with(&root,None,Duration::from_secs(2)).unwrap(),Acquisition::Forwarded));assert!(matches!(acquire_with(&root,Some("exit"),Duration::from_secs(2)).unwrap(),Acquisition::Forwarded));stop.store(true,Ordering::SeqCst);assert_eq!(watcher.join().unwrap(),vec!["show".to_string(),"exit".to_string()]);assert!(!root.join("logs/instance.log").exists());drop(first);assert!(!mutex_held(&root));assert!(matches!(acquire(&root,Some("exit")).unwrap(),Acquisition::NotRunning));std::fs::remove_dir_all(root).unwrap();}
#[cfg(windows)]#[test]fn unanswered_owner_with_a_foreign_image_is_logged_and_left_alone(){let root=std::env::temp_dir().join(format!("tome-stale-{}",std::process::id()));std::fs::create_dir_all(root.join("cache")).unwrap();let first=match acquire(&root,None).unwrap(){Acquisition::Owner(lease)=>lease,_=>panic!("expected owner")};let mut other=std::process::Command::new("cmd.exe").args(["/c","ping","-n","6","127.0.0.1"]).stdout(std::process::Stdio::null()).spawn().unwrap();std::fs::write(root.join("cache/desktop-instance.json"),serde_json::to_vec(&json!({"pid":other.id()})).unwrap()).unwrap();assert!(matches!(acquire_with(&root,None,Duration::from_millis(200)).unwrap(),Acquisition::Forwarded));let log=std::fs::read_to_string(root.join("logs/instance.log")).unwrap();assert!(log.contains("\"stale-owner\"")&&log.contains("OWNER_IMAGE_MISMATCH"));assert!(other.try_wait().unwrap().is_none());let _=other.kill();let _=other.wait();drop(first);std::fs::remove_dir_all(root).unwrap();}
#[cfg(windows)]#[test]fn unanswered_owner_running_this_executable_is_ended_and_ownership_taken(){let _spawn=SPAWN_LOCK.lock().unwrap_or_else(|e|e.into_inner());let root=std::env::temp_dir().join(format!("tome-takeover-{}",std::process::id()));std::fs::create_dir_all(root.join("cache")).unwrap();let exe=std::env::current_exe().unwrap();let mut holder=std::process::Command::new(&exe).args(["--exact","single_instance::tests::hold_mutex_for_takeover","--ignored","--nocapture"]).env("MEGULIT_TAKEOVER_ROOT",&root).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().unwrap();let deadline=Instant::now()+Duration::from_secs(10);while !mutex_held(&root){assert!(Instant::now()<deadline,"holder never took the mutex");std::thread::sleep(Duration::from_millis(50));}std::fs::write(root.join("cache/desktop-instance.json"),serde_json::to_vec(&json!({"pid":holder.id()})).unwrap()).unwrap();let lease=match acquire_with(&root,None,Duration::from_millis(300)).unwrap(){Acquisition::Owner(lease)=>lease,_=>panic!("expected takeover")};assert!(holder.wait().unwrap().code()==Some(1));let log=std::fs::read_to_string(root.join("logs/instance.log")).unwrap();assert!(log.contains("\"ended\":true")&&log.contains("took-over"));drop(lease);std::fs::remove_dir_all(root).unwrap();}
#[test]#[ignore]fn hold_mutex_for_takeover(){let Ok(root)=std::env::var("MEGULIT_TAKEOVER_ROOT")else{return};let _lease=acquire(Path::new(&root),None).unwrap();std::thread::sleep(Duration::from_secs(30));}}
/* tests that start this test program again must not see each other's processes as the one they wait for */
#[cfg(test)]
static SPAWN_LOCK:std::sync::Mutex<()>=std::sync::Mutex::new(());
#[cfg(test)]
mod elevation_tests{
 use super::*;
 #[test]
 fn only_the_installed_copy_elevates_by_default(){
  let root=Path::new(r"C:\Users\P\AppData\Local\MeguLit");let exe=root.join("MeguLit.exe");
  assert!(default_elevation_for(root,&exe,Some(r"c:\users\p\appdata\local\megulit\"),false),"the installed location, any case or trailing separator");
  assert!(!default_elevation_for(root,&exe,Some(r"C:\Users\P\AppData\Local\MeguLit"),true),"a side-by-side test build or copy keeps its environment and stays a normal process");
  assert!(!default_elevation_for(root,&exe,Some(r"E:\Apps\MeguLit"),false),"a copy outside the installed location");
  assert!(!default_elevation_for(root,&exe,None,false),"never installed");
  assert!(!default_elevation_for(root,Path::new(r"D:\Build\MeguLit.exe"),Some(r"C:\Users\P\AppData\Local\MeguLit"),false),"MEGULIT_ROOT pointed at the install from another program file");
 }
 /* the task path: the program that started MeguLit waits on the instance the task opened and gets its exit code */
 #[cfg(windows)]
 #[test]
 fn the_starter_waits_for_the_instance_it_handed_over_to(){
  let _spawn=SPAWN_LOCK.lock().unwrap_or_else(|e|e.into_inner());
  let own=std::env::current_exe().unwrap().canonicalize().unwrap();
  let before=instances(&own);
  let started=Instant::now();
  let mut child=std::process::Command::new(&own).args(["--exact","single_instance::elevation_tests::exit_seven_after_a_while","--ignored"]).env("MEGULIT_EXIT_SEVEN","1").stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().unwrap();
  let handle=new_instance(&own,&before,Duration::from_secs(10)).expect("the new instance is found");
  assert_eq!(wait_exit(handle),7,"exits with the instance's own code");
  assert!(started.elapsed()>=Duration::from_millis(800),"returned only after the instance ended");
  assert_eq!(child.wait().unwrap().code(),Some(7));
  assert!(new_instance(&own,&instances(&own),Duration::from_millis(300)).is_none(),"nothing started: no handle");
 }
 /* MeguLit open in the tray as administrator, the user opens it again: the window comes forward, nothing is reopened */
 #[cfg(windows)]
 #[test]
 fn opening_again_brings_the_running_window_forward(){
  let root=std::env::temp_dir().join(format!("megulit-show-{}",std::process::id()));std::fs::create_dir_all(&root).unwrap();
  assert!(!show_running(&root),"nothing open: the start goes on as usual");
  let requests=show_requests(&root).expect("the owner's show channel");
  assert!(!requests.taken());
  assert!(show_running(&root),"a second start finds the open MeguLit");
  assert!(requests.taken(),"the open MeguLit is asked to show its window");assert!(!requests.taken(),"once per start");
  /* reachable from a normal process when the owner is an administrator: interactive users may set it, medium label */
  #[link(name="advapi32")]
  extern "system"{
   fn GetSecurityInfo(h:Handle,kind:u32,info:u32,owner:*mut Handle,group:*mut Handle,dacl:*mut Handle,sacl:*mut Handle,sd:*mut Handle)->u32;
   fn ConvertSecurityDescriptorToStringSecurityDescriptorW(sd:Handle,revision:u32,info:u32,out:*mut *mut u16,len:*mut u32)->i32;
  }
  let text=unsafe{
   let mut sd=std::ptr::null_mut();assert_eq!(GetSecurityInfo(requests.0,6,0x4|0x10,std::ptr::null_mut(),std::ptr::null_mut(),std::ptr::null_mut(),std::ptr::null_mut(),&mut sd),0);
   let mut out=std::ptr::null_mut();let mut len=0u32;assert!(ConvertSecurityDescriptorToStringSecurityDescriptorW(sd,1,0x4|0x10,&mut out,&mut len)!=0);
   let s=String::from_utf16_lossy(std::slice::from_raw_parts(out,len as usize));LocalFree(out.cast());LocalFree(sd);s
  };
  assert!(text.contains(";;;IU)")&&text.contains("ML;;NW;;;ME"),"{text}");
  drop(requests);
  assert!(!show_running(&root),"the channel closes with the owner");
  std::fs::remove_dir_all(root).unwrap();
 }
 /* #2835: closed and opened again at once. The administrator instance still held the installation, its show channel was
    already gone, and the new start ended without a window */
 #[cfg(windows)]
 fn refused_mutex(root:&Path)->Lease{unsafe{
  let sddl:Vec<u16>="D:(A;;GA;;;SY)".encode_utf16().chain(Some(0)).collect();let mut sd=std::ptr::null_mut();
  assert!(ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl.as_ptr(),1,&mut sd,std::ptr::null_mut())!=0);
  let attrs=SecurityAttributes{length:std::mem::size_of::<SecurityAttributes>() as u32,descriptor:sd,inherit:0};
  let h=CreateMutexW((&attrs as *const SecurityAttributes).cast(),0,mutex_name(root).as_ptr());LocalFree(sd);assert!(!h.is_null());Lease(h)
 }}
 #[cfg(windows)]
 #[test]
 fn opening_while_the_administrator_instance_closes_starts_once_it_has_closed(){
  let root=std::env::temp_dir().join(format!("megulit-closing-{}",std::process::id()));std::fs::create_dir_all(&root).unwrap();
  let closing=refused_mutex(&root);let raw=closing.0 as usize;std::mem::forget(closing);
  assert!(mutex_held(&root),"seen, but not to be opened");
  let release=std::thread::spawn(move||{std::thread::sleep(Duration::from_millis(1000));drop(Lease(raw as Handle));});
  let taken=acquire(&root,None);
  release.join().unwrap();
  match taken{Ok(Acquisition::Owner(lease))=>drop(lease),Ok(_)=>panic!("forwarded to an instance that is gone"),Err(e)=>panic!("ended without a window: {e}")}
  std::fs::remove_dir_all(root).unwrap();
 }
 /* Task Scheduler ignores a run while the task's last process is still there, so the mutex alone is not enough */
 #[cfg(windows)]
 #[test]
 fn a_closing_instance_counts_as_closed_only_when_its_process_has_ended(){
  let _spawn=SPAWN_LOCK.lock().unwrap_or_else(|e|e.into_inner());
  let root=std::env::temp_dir().join(format!("megulit-ending-{}",std::process::id()));std::fs::create_dir_all(root.join("cache")).unwrap();
  let own=std::env::current_exe().unwrap();
  let mut child=std::process::Command::new(&own).args(["--exact","single_instance::elevation_tests::exit_seven_after_a_while","--ignored"]).env("MEGULIT_EXIT_SEVEN","1").stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).spawn().unwrap();
  std::fs::write(root.join("cache/desktop-instance.json"),json!({"pid":child.id()}).to_string()).unwrap();
  assert!(!mutex_held(&root));
  assert_eq!(after_closing(&root,true),Closing::Closed);
  assert!(child.try_wait().unwrap().is_some(),"returned only after the process ended");
  std::fs::remove_dir_all(root).unwrap();
 }
 #[cfg(windows)]
 #[test]
 fn opening_while_the_administrator_instance_is_still_starting_brings_it_forward(){
  let root=std::env::temp_dir().join(format!("megulit-starting-{}",std::process::id()));std::fs::create_dir_all(&root).unwrap();
  let running=refused_mutex(&root);let owner=root.clone();
  let opens=std::thread::spawn(move||{std::thread::sleep(Duration::from_millis(500));show_requests(&owner).unwrap()});
  let taken=acquire(&root,None);
  let requests=opens.join().unwrap();
  assert!(matches!(taken,Ok(Acquisition::Forwarded)));
  assert!(requests.taken(),"asked to show its window");
  drop(running);std::fs::remove_dir_all(root).unwrap();
 }
 #[test]
 fn a_reopened_test_build_keeps_its_side_by_side_environment(){
  let args=|a:&[&str]|a.iter().map(|s|s.to_string()).collect::<Vec<_>>();
  assert_eq!(copy_environment(&args(&["MeguLit.exe","--side-by-side","--test-build=测试 版","--take-over"])),vec![("MEGULIT_SIDE_BY_SIDE","1".to_string()),("MEGULIT_TEST_BUILD","测试 版".to_string())]);
  assert!(copy_environment(&args(&["MeguLit.exe","--take-over"])).is_empty(),"the installation reopens as itself");
  assert!(copy_environment(&args(&["MeguLit.exe","--test-build="])).is_empty());
 }
 #[test]#[ignore]fn exit_seven_after_a_while(){if std::env::var("MEGULIT_EXIT_SEVEN").is_err(){return;}std::thread::sleep(Duration::from_millis(1000));std::process::exit(7);}
}
