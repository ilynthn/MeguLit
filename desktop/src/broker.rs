// SPDX-License-Identifier: GPL-3.0-or-later
use serde_json::{json,Value};
use std::{collections::HashMap,io::{BufRead,BufReader,Write},path::PathBuf,process::{Child,ChildStdin,Command,Stdio},sync::{Arc,Mutex,OnceLock,atomic::{AtomicU64,Ordering},mpsc},time::{Duration,Instant}};
#[cfg(windows)] use std::os::windows::process::CommandExt;
use tauri::{Emitter,Manager};
type Reply=Result<Value,String>;
struct Process { child:Child,input:ChildStdin,stopping:Arc<std::sync::atomic::AtomicBool>,started:Instant }
pub struct Broker { root:PathBuf,process:Mutex<Option<Process>>,pending:Arc<Mutex<HashMap<u64,mpsc::Sender<Reply>>>>,serial:AtomicU64,generation:Arc<AtomicU64> }
static BROKER:OnceLock<Broker>=OnceLock::new();
static APP:OnceLock<tauri::AppHandle>=OnceLock::new();
pub fn attach(app:tauri::AppHandle){let _=APP.set(app);}
pub fn request(root:PathBuf,request:Value)->Reply{BROKER.get_or_init(||Broker{root,process:Mutex::new(None),pending:Arc::new(Mutex::new(HashMap::new())),serial:AtomicU64::new(1),generation:Arc::new(AtomicU64::new(0))}).request(request)}
impl Broker {
 fn start(&self,slot:&mut Option<Process>)->Result<(),String>{
  if let Some(process)=slot {
   let Some(status)=process.child.try_wait().map_err(|_|"SERVICE_STATUS_FAILED")? else{return Ok(())};
   service_ended(&self.root,status,process.started.elapsed());
   *slot=None;
  }
  #[cfg(not(target_os = "macos"))]
  let mut command=Command::new(self.root.join("runtime/node.exe"));
  #[cfg(target_os = "macos")]
  let mut command=Command::new(self.root.join("runtime/node"));
  #[cfg(target_os = "macos")]
  command.env("MEGULIT_TEST_BUILD",std::env::var("MEGULIT_TEST_BUILD").ok().filter(|s|!s.trim().is_empty()).unwrap_or_else(||"macOS".into()));
  command.arg(self.root.join("services/server.cjs")).current_dir(&self.root).env("MEGULIT_ROOT",&self.root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(service_stderr(&self.root).map_or_else(Stdio::null,Stdio::from));
  #[cfg(windows)] command.creation_flags(0x08000000);
  crate::yui::mark("service-start");
  let mut child=command.spawn().map_err(|_|{crate::yui::mark("service-failed");"SERVICE_START_FAILED"})?;
  #[cfg(windows)] kill_with_app(&child);
  let input=child.stdin.take().ok_or("SERVICE_PIPE_FAILED")?;let output=child.stdout.take().ok_or("SERVICE_PIPE_FAILED")?;
  for(_,sender)in self.pending.lock().unwrap_or_else(|e|e.into_inner()).drain(){let _=sender.send(Err("SERVICE_DISCONNECTED".into()));}
  let generation=self.generation.clone();let epoch=generation.fetch_add(1,Ordering::SeqCst)+1;let pending=self.pending.clone();
  let stopping=Arc::new(std::sync::atomic::AtomicBool::new(false));
  let expected_stop=stopping.clone();let log_root=self.root.clone();
  std::thread::spawn(move||{
   let mut first_reply=true;
   for line in output_lines(BufReader::new(output),move|bytes|skipped_bytes(&log_root,bytes)){let Ok(value)=serde_json::from_str::<Value>(&line)else{continue};
    if let Some(event)=value["event"].as_str(){
     if let Some(app)=APP.get(){
      #[cfg(target_os = "macos")]
      if event=="macos-reader-source"{crate::macos_reader::deliver_source(app,&value["data"]);continue;}
      if event=="home-toggle"{let ui=app.clone();let _=app.run_on_main_thread(move||crate::toggle_home(&ui));continue;}
      if event=="reader-wanted"{crate::reader_wanted(app);continue;}
      // the window bridge ended by itself (services/reader.cjs): nothing else hides the layer, which would keep the game's clicks
      if event=="reader-hide"{if let Some(window)=app.get_webview_window("reader"){let _=app.run_on_main_thread(move||{let _=crate::window_policy::hide_reader_surface(&window);});}continue;}
      // the reader page stood still while loading (services/runtime.cjs watchPage)
      if event=="reader-reload"{if let Some(window)=app.get_webview_window("reader"){let _=window.eval("location.reload()");}continue;}
      // a page that was up is asked whether its main thread still answers, and replaced when it does not (services/page-watch.cjs)
      #[cfg(windows)]
      if event=="reader-ask"{crate::reader_page::ask(app,value["data"]["n"].as_u64().unwrap_or(0));continue;}
      #[cfg(windows)]
      if event=="reader-replace"{crate::reader_page::replace(app);continue;}
      #[cfg(windows)]
      if event=="reader-pointer-input"{crate::reader_pointer::dispatch(app,&value["data"]);continue;}
      if !deliver(&mut UNDELIVERED.lock().unwrap_or_else(|e|e.into_inner()),event,value["data"].clone(),|e,d|app.emit(e,d).is_ok()){crate::yui::mark("event-undelivered");}
     }
     continue;
    }
    if let Some(id)=value["id"].as_u64(){if let Some(sender)=pending.lock().unwrap_or_else(|e|e.into_inner()).remove(&id){if first_reply{crate::yui::mark("service-replied");first_reply=false;}let result=if value["ok"]==true{Ok(value["data"].clone())}else{Err(value["error"].as_str().unwrap_or("SERVICE_FAILED").to_string())};let _=sender.send(result);}}
   }
   let mut requests=pending.lock().unwrap_or_else(|e|e.into_inner());
   if generation.load(Ordering::SeqCst)==epoch{if !expected_stop.load(Ordering::SeqCst)&&!CLOSING.load(Ordering::SeqCst){crate::yui::mark("service-disconnected");}for(_,sender)in requests.drain(){let _=sender.send(Err("SERVICE_DISCONNECTED".into()));}}
  });
  *slot=Some(Process{child,input,stopping,started:Instant::now()});Ok(())
 }
 fn request(&self,request:Value)->Reply{
  if CLOSING.load(Ordering::SeqCst){return Err("SERVICE_CLOSING".into());}
  /* a game start answers when the game is up, has ended or was cancelled, however long that takes (services/game-readiness.cjs) */
  let unbounded=request["action"]=="launch";
  let id=self.serial.fetch_add(1,Ordering::Relaxed);let(tx,rx)=mpsc::channel();
  {let mut process=self.process.lock().map_err(|_|"SERVICE_LOCK_FAILED")?;if CLOSING.load(Ordering::SeqCst){return Err("SERVICE_CLOSING".into());}self.start(&mut process)?;
   self.pending.lock().unwrap_or_else(|e|e.into_inner()).insert(id,tx);let encoded=json!({"id":id,"request":request}).to_string()+"\n";
   if process.as_mut().unwrap().input.write_all(encoded.as_bytes()).is_err(){self.pending.lock().unwrap_or_else(|e|e.into_inner()).remove(&id);crate::yui::mark("service-disconnected");return Err("SERVICE_DISCONNECTED".into());}
  }
  if unbounded{return rx.recv().unwrap_or_else(|_|Err("SERVICE_DISCONNECTED".into()));}
  match rx.recv_timeout(Duration::from_secs(240)){Ok(result)=>result,Err(_)=>{self.pending.lock().unwrap_or_else(|e|e.into_inner()).remove(&id);crate::yui::mark("service-timeout");Err("SERVICE_TIMEOUT".into())}}
 }
}
/* The service's answers, one per line. A line with bytes that are not UTF-8 (a program or native module writing to the same pipe) used to
   end the reading for good: every later answer was lost while the service ran on (#2832, #2891). Its bad bytes are replaced and the
   reading goes on: noise is no JSON and is dropped by the caller, an answer the noise ran into still reaches whoever asked. */
fn output_lines(mut output:impl BufRead,mut unreadable:impl FnMut(usize))->impl Iterator<Item=String>{
 std::iter::from_fn(move||{
  let mut line=Vec::new();
  if output.read_until(b'\n',&mut line).ok()?==0{return None;}
  Some(String::from_utf8(line).unwrap_or_else(|error|{unreadable(error.as_bytes().len());String::from_utf8_lossy(error.as_bytes()).into_owned()}))
 })
}
/* the length only: the line itself may hold the player's text */
fn skipped_bytes(root:&std::path::Path,bytes:usize){
 let at=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis();
 if let Some(mut file)=service_stderr(root){let _=writeln!(file,"[MeguLit] {at} service output line of {bytes} bytes was not UTF-8");}
}
/* What the service last wrote before it ended by itself, and its exit code: neither was kept before, so a report said only
   service-disconnected (#2832, #2891). The feedback package takes this log. One older file is kept past 512 KB. */
fn service_stderr(root:&std::path::Path)->Option<std::fs::File>{
 let file=root.join("logs/service-stderr.log");
 std::fs::create_dir_all(root.join("logs")).ok()?;
 if std::fs::metadata(&file).is_ok_and(|m|m.len()>512*1024){let _=std::fs::rename(&file,root.join("logs/service-stderr.log.previous"));}
 std::fs::OpenOptions::new().create(true).append(true).open(file).ok()
}
fn service_ended(root:&std::path::Path,status:std::process::ExitStatus,ran:Duration){
 let code=status.code().map_or("unknown".to_string(),|code|code.to_string());
 let at=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis();
 if let Some(mut file)=service_stderr(root){let _=writeln!(file,"[MeguLit] {at} service ended by itself after at most {} s: exit code {code}",ran.as_secs());}
}
/* 2026-12-18 (an event lost on the way to the reader: a lost regionShown held its text for good). An event the webview did not take
   is kept and sent again, in order, before the next one, and logged once (service-journal event-undelivered); never dropped in
   silence. At most 256 wait: past that the oldest go. */
static UNDELIVERED:Mutex<Vec<(String,Value)>>=Mutex::new(Vec::new());
fn deliver(queue:&mut Vec<(String,Value)>,event:&str,data:Value,mut emit:impl FnMut(&str,&Value)->bool)->bool{
 queue.push((event.to_string(),data));
 let mut sent=0;for(e,d)in queue.iter(){if !emit(e,d){break;}sent+=1;}
 queue.drain(..sent);
 if queue.len()>256{let over=queue.len()-256;queue.drain(..over);}
 queue.is_empty()
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn an_undelivered_event_goes_again_before_the_next_in_order(){
  let mut queue=Vec::new();let mut seen=Vec::new();let mut up=false;
  let mut emit=|e:&str,d:&Value,up:bool,seen:&mut Vec<String>|{if up{seen.push(format!("{e}:{d}"));}up};
  assert!(!deliver(&mut queue,"reader-event",json!(1),|e,d|emit(e,d,up,&mut seen)));
  assert!(!deliver(&mut queue,"reader-event",json!(2),|e,d|emit(e,d,up,&mut seen)));
  up=true;
  assert!(deliver(&mut queue,"reader-event",json!(3),|e,d|emit(e,d,up,&mut seen)));
  assert_eq!(seen,vec!["reader-event:1","reader-event:2","reader-event:3"]);assert!(queue.is_empty());
 }
 /* #2832, #2891: the service ended by itself and no log said why. A real process, in a folder of its own. */
 #[cfg(windows)]
 #[test]fn a_service_that_ended_by_itself_leaves_its_reason_in_the_logs(){
  let root=std::env::temp_dir().join(format!("megulit-service-exit-{}",std::process::id()));
  for dir in ["runtime","services"]{std::fs::create_dir_all(root.join(dir)).unwrap();}
  let path=std::env::var_os("PATH").unwrap();
  let node=std::env::split_paths(&path).map(|dir|dir.join("node.exe")).find(|file|file.is_file()).expect("node.exe on PATH");
  if std::fs::hard_link(&node,root.join("runtime/node.exe")).is_err(){std::fs::copy(&node,root.join("runtime/node.exe")).unwrap();}
  std::fs::write(root.join("services/server.cjs"),r#"
const fs=require('fs'),ran=require('path').join(process.env.MEGULIT_ROOT,'ran');
if(!fs.existsSync(ran)){fs.writeFileSync(ran,'');console.error('FATAL ERROR: fixture ran out of memory');process.exit(7);}
require('readline').createInterface({input:process.stdin}).on('line',line=>{const {id}=JSON.parse(line);console.log(JSON.stringify({id,ok:true,data:'second'}));});
"#).unwrap();
  let broker=Broker{root:root.clone(),process:Mutex::new(None),pending:Arc::new(Mutex::new(HashMap::new())),serial:AtomicU64::new(1),generation:Arc::new(AtomicU64::new(0))};
  let first=broker.request(json!({"action":"home"}));
  let since=Instant::now();while broker.process.lock().unwrap().as_mut().unwrap().child.try_wait().unwrap().is_none(){assert!(since.elapsed()<Duration::from_secs(10));std::thread::sleep(Duration::from_millis(20));}
  let second=broker.request(json!({"action":"home"}));
  let log=std::fs::read_to_string(root.join("logs/service-stderr.log")).unwrap_or_default();
  if let Some(mut process)=broker.process.lock().unwrap().take(){let _=process.child.kill();let _=process.child.wait();}
  for _ in 0..50{if std::fs::remove_dir_all(&root).is_ok(){break;}std::thread::sleep(Duration::from_millis(100));}
  assert_eq!(first,Err("SERVICE_DISCONNECTED".into()));
  assert_eq!(second,Ok(json!("second")),"the next request gets a new service, as before");
  assert!(log.contains("fixture ran out of memory")&&log.contains("exit code 7"),"the log: {log}");
 }
 /* #2832, #2891: one line of Shift_JIS on the service's output, and no answer after it arrived. A real process again. */
 #[cfg(windows)]
 #[test]fn answers_after_a_line_that_is_not_utf8_still_arrive(){
  let root=std::env::temp_dir().join(format!("megulit-service-bytes-{}",std::process::id()));
  for dir in ["runtime","services"]{std::fs::create_dir_all(root.join(dir)).unwrap();}
  let path=std::env::var_os("PATH").unwrap();
  let node=std::env::split_paths(&path).map(|dir|dir.join("node.exe")).find(|file|file.is_file()).expect("node.exe on PATH");
  if std::fs::hard_link(&node,root.join("runtime/node.exe")).is_err(){std::fs::copy(&node,root.join("runtime/node.exe")).unwrap();}
  std::fs::write(root.join("services/server.cjs"),r#"
const {writeSync}=require('fs');
require('readline').createInterface({input:process.stdin}).on('line',line=>{const {id}=JSON.parse(line);
 writeSync(1,Buffer.from([0x82,0xa0,0x0a]));writeSync(1,JSON.stringify({id,ok:true,data:'answer '+id})+'\n');});
"#).unwrap();
  let broker=Arc::new(Broker{root:root.clone(),process:Mutex::new(None),pending:Arc::new(Mutex::new(HashMap::new())),serial:AtomicU64::new(1),generation:Arc::new(AtomicU64::new(0))});
  let (tx,rx)=mpsc::channel();let asking=broker.clone();
  std::thread::spawn(move||{let _=tx.send([asking.request(json!({"action":"home"})),asking.request(json!({"action":"home"}))]);});
  let answers=rx.recv_timeout(Duration::from_secs(20));
  let log=std::fs::read_to_string(root.join("logs/service-stderr.log")).unwrap_or_default();
  if let Some(mut process)=broker.process.lock().unwrap().take(){let _=process.child.kill();let _=process.child.wait();}
  for _ in 0..50{if std::fs::remove_dir_all(&root).is_ok(){break;}std::thread::sleep(Duration::from_millis(100));}
  assert_eq!(answers,Ok([Ok(json!("answer 1")),Ok(json!("answer 2"))]));
  assert!(log.contains("3 bytes was not UTF-8"),"the log: {log}");
 }
 #[test]fn a_webview_that_never_takes_events_keeps_only_the_newest(){
  let mut queue=Vec::new();for i in 0..300{deliver(&mut queue,"reader-event",json!(i),|_,_|false);}
  assert_eq!(queue.len(),256);assert_eq!(queue[0].1,json!(44));
 }
}
static CLOSING:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);
/* Exit must never hang on a stuck service: a request blocked in write_all on a full pipe holds the lock, and our own
   shutdown write can block the same way. Wait for the lock at most 2 s and write on a throwaway thread; if we give up,
   the job object (KILL_ON_JOB_CLOSE) ends node.exe when MeguLit exits. CLOSING stops requests from restarting node. */
static RESTARTING:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);
pub fn restart()->Result<(),String>{
 if RESTARTING.swap(true,Ordering::SeqCst){return Err("SERVICE_RESTARTING".into())}
 let result=stop_process();
 RESTARTING.store(false,Ordering::SeqCst);
 result
}
pub fn shutdown(){CLOSING.store(true,Ordering::SeqCst);let _=stop_process();}
fn stop_process()->Result<(),String>{if let Some(broker)=BROKER.get(){
 let deadline=Instant::now()+Duration::from_secs(2);
 let mut slot=loop{match broker.process.try_lock(){Ok(g)=>break g,Err(std::sync::TryLockError::Poisoned(e))=>break e.into_inner(),Err(std::sync::TryLockError::WouldBlock)=>{if Instant::now()>=deadline{return Err("SERVICE_BUSY".into());}std::thread::sleep(Duration::from_millis(20));}}};
 // Hold the slot until the old child exits. Requests arriving during a reload then
 // use the new service without replaying an action or racing two service processes.
 let Some(Process{mut child,mut input,stopping,..})=slot.take() else{return Ok(())};stopping.store(true,Ordering::SeqCst);
 std::thread::spawn(move||{let _=input.write_all(b"{\"id\":0,\"request\":{\"action\":\"__shutdown\"}}\n");});
 let deadline=Instant::now()+Duration::from_secs(8);loop{if child.try_wait().map(|s|s.is_some()).unwrap_or(true){break;}if Instant::now()>=deadline{let _=child.kill();let _=child.wait();break;}std::thread::sleep(Duration::from_millis(50));}
}Ok(())}
/* Ties the Node service to this process: when MeguLit exits or is killed, Windows closes the job and ends node.exe too. */
#[cfg(windows)]
fn kill_with_app(child:&Child){
 use std::os::windows::io::AsRawHandle;use std::ffi::c_void;
 #[repr(C)] #[derive(Default)] struct Basic{a:i64,b:i64,flags:u32,c:usize,d:usize,e:u32,f:usize,g:u32,h:u32}
 #[repr(C)] #[derive(Default)] struct Io{v:[u64;6]}
 #[repr(C)] #[derive(Default)] struct Extended{basic:Basic,io:Io,p:usize,j:usize,pp:usize,pj:usize}
 #[link(name="kernel32")] extern "system"{fn CreateJobObjectW(a:*mut c_void,n:*const u16)->*mut c_void;fn SetInformationJobObject(j:*mut c_void,class:i32,info:*const c_void,len:u32)->i32;fn AssignProcessToJobObject(j:*mut c_void,p:*mut c_void)->i32;}
 static JOB:OnceLock<usize>=OnceLock::new();
 let job=*JOB.get_or_init(||unsafe{let j=CreateJobObjectW(std::ptr::null_mut(),std::ptr::null());if j.is_null(){return 0;}let mut info=Extended::default();info.basic.flags=0x2000|0x800;/* 1.4.21 (user: MeguLit 关了游戏也被关): KILL_ON_JOB_CLOSE for the service and its helpers, BREAKAWAY_OK so a game started through MeguLit.exe --spawn-outside-job (main.rs) leaves the job and outlives MeguLit */if SetInformationJobObject(j,9,&info as *const _ as *const c_void,std::mem::size_of::<Extended>() as u32)==0{return 0;}j as usize});
 if job!=0{unsafe{AssignProcessToJobObject(job as *mut c_void,child.as_raw_handle() as *mut c_void);}}
}
