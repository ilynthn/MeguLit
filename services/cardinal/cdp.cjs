// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Cardinal's hidden reader host (2026-11-21): a headless Microsoft Edge (Chromium, the engine of the app's WebView2) driven over the
   DevTools protocol with Node's own WebSocket, so the replay runs on a player's PC without Playwright or any download. No window is
   ever shown (--headless), it inherits the replay process's lowered priority, its profile is a temporary folder removed afterwards,
   and close() ends the whole process tree. Only what services/cardinal/driver.cjs needs: request routing (Fetch), a binding the
   page calls (Runtime.addBinding), init scripts, evaluate, console / page errors. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,execFile}=require('node:child_process');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* Ends the processes whose command line names the profile folder and waits until they are gone -> {ended:[pid], left:[pid]}.
   Edge passes --user-data-dir to every process it starts (its crash handler gets --database=<profile>\Crashpad), so this finds the
   ones still running after the browser process has ended. Wait-Process waits on the process object itself: a terminated process
   already answers process.kill(pid,0) with ESRCH while Windows still holds its files and folders open. The script runs through an
   asynchronous execFile and never blocks the event loop. Only Windows refuses to delete a folder a process still uses. */
const endProfileProcessesScript=`[Console]::OutputEncoding=[Text.Encoding]::UTF8
$d=$env:MEGULIT_CARDINAL_PROFILE
$p=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $env:MEGULIT_CARDINAL_HOST -and $_.CommandLine -and $_.CommandLine.IndexOf($d,[StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue })
$p | Stop-Process -Force -ErrorAction SilentlyContinue
$p | Wait-Process -Timeout $env:MEGULIT_CARDINAL_WAIT -ErrorAction SilentlyContinue
$p | ForEach-Object { $_.Refresh(); "$($_.Id) $([int]$_.HasExited)" }`;
function endProfileProcesses(dir,ms){
 if(process.platform!=='win32')return Promise.resolve({ended:[],left:[]});
 const env={...process.env,MEGULIT_CARDINAL_PROFILE:dir,MEGULIT_CARDINAL_HOST:String(process.pid),MEGULIT_CARDINAL_WAIT:String(Math.max(1,Math.ceil(ms/1000)))};
 return new Promise((resolve,reject)=>execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',endProfileProcessesScript],{env,windowsHide:true},(error,stdout)=>{if(error)return reject(error);
  const rows=String(stdout).split(/\r?\n/).map(line=>line.trim().split(' ')).filter(row=>row.length===2);
  resolve({ended:rows.filter(row=>row[1]==='1').map(row=>+row[0]),left:rows.filter(row=>row[1]!=='1').map(row=>+row[0])});}));
}
/* Edge first (every Windows 10/11 has it), then Chrome; MEGULIT_CARDINAL_BROWSER overrides */
function findBrowser(env=process.env){const list=[env.MEGULIT_CARDINAL_BROWSER];
 for(const base of [env['ProgramFiles(x86)'],env.ProgramFiles,env.LOCALAPPDATA].filter(Boolean)){list.push(path.join(base,'Microsoft','Edge','Application','msedge.exe'));list.push(path.join(base,'Google','Chrome','Application','chrome.exe'));}
 return list.find(f=>f&&fs.existsSync(f))||'';}
function bounded(promise,ms,message){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));}
class Conn{
 constructor(url,{WebSocketCtor=globalThis.WebSocket,connectMs=10000,commandMs=15000}={}){this.id=0;this.calls=new Map();this.handlers=new Map();this.closed=false;this.commandMs=commandMs;this.ws=new WebSocketCtor(url);
  this.ready=new Promise((resolve,reject)=>{let settled=false;const timer=setTimeout(()=>this.close(Error('cdp connect timeout')),connectMs);
   this.settleReady=error=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve();};
   this.ws.addEventListener('open',()=>this.settleReady(),{once:true});});
  this.ready.catch(()=>{});
  this.ws.addEventListener('error',()=>this.close(Error('cdp connect failed')),{once:true});
  this.ws.addEventListener('message',ev=>{let m;try{m=JSON.parse(String(ev.data));}catch{return;}
   if(m.id&&this.calls.has(m.id)){const c=this.calls.get(m.id);this.calls.delete(m.id);clearTimeout(c.timer);m.error?c.rej(Error(m.error.message||'cdp error')):c.res(m.result||{});return;}
   for(const fn of this.handlers.get(m.method)||[])try{fn(m.params||{});}catch{}});
  this.ws.addEventListener('close',()=>this.fail(Error('cdp closed')));}
 fail(error){if(this.closed)return;this.closed=true;this.settleReady(error);for(const c of this.calls.values()){clearTimeout(c.timer);c.rej(error);}this.calls.clear();}
 send(method,params={},timeout=this.commandMs){if(this.closed)return Promise.reject(Error('cdp closed'));const id=++this.id;return new Promise((res,rej)=>{
  const timer=setTimeout(()=>{if(!this.calls.delete(id))return;rej(Error('cdp command timeout: '+method));},timeout);this.calls.set(id,{res,rej,timer});
  try{this.ws.send(JSON.stringify({id,method,params}));}catch(error){clearTimeout(timer);this.calls.delete(id);rej(error);}});}
 on(method,fn){if(!this.handlers.has(method))this.handlers.set(method,[]);this.handlers.get(method).push(fn);}
 close(error=Error('cdp closed')){this.fail(error);try{this.ws.close();}catch{}}
}

class Page{
 constructor(conn){this.c=conn;this.bindings=new Map();this.listeners={console:[],pageerror:[],response:[]};this.router=null;this.loaded=null;
  conn.on('Fetch.requestPaused',p=>this.paused(p));
  conn.on('Runtime.bindingCalled',p=>this.binding(p));
  conn.on('Runtime.consoleAPICalled',p=>{const text=(p.args||[]).map(a=>a.value!==undefined?String(a.value):a.description||'').join(' ');for(const fn of this.listeners.console)fn({type:()=>p.type==='warning'?'warning':p.type,text:()=>text});});
  conn.on('Runtime.exceptionThrown',p=>{const d=p.exceptionDetails||{};const e=Error(d.exception?.description||d.text||'page error');for(const fn of this.listeners.pageerror)fn(e);});
  conn.on('Page.loadEventFired',()=>{const l=this.loaded;this.loaded=null;l?.();});}
 on(kind,fn){(this.listeners[kind]||(this.listeners[kind]=[])).push(fn);}
 /* ms: how long each of these first commands may take. A fresh page on a busy machine answered Page.enable after more than the
    ordinary 15 s command deadline (CI); launch gives them its whole page-init budget, which bounds init as a whole anyway */
 async init(viewport,ms=this.c.commandMs){await this.c.send('Page.enable',{},ms);await this.c.send('Runtime.enable',{},ms);await this.c.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]},ms);
  await this.c.send('Emulation.setDeviceMetricsOverride',{width:viewport.width,height:viewport.height,deviceScaleFactor:1,mobile:false},ms);
  await this.addInitScript(()=>{window.__cdpCalls=new Map();window.__cdpSeq=0;window.__cdpDone=(id,ok,v)=>{const c=window.__cdpCalls.get(id);if(!c)return;window.__cdpCalls.delete(id);ok?c.res(v):c.rej(Error(v));};},ms);}
 /* handler(url, request) -> {status, body, headers} | 'abort' | null (continue) */
 route(handler){this.router=handler;}
 async paused(p){const u=p.request?.url||'';let r=null;try{r=this.router?await this.router(u,p.request):null;}catch{r={status:500,body:''};}
  try{if(r==='abort'){await this.c.send('Fetch.failRequest',{requestId:p.requestId,errorReason:'Aborted'});return;}
   if(r){const body=Buffer.isBuffer(r.body)?r.body:Buffer.from(String(r.body??''));const headers=Object.entries(r.headers||{}).map(([name,value])=>({name,value:String(value)}));
    for(const fn of this.listeners.response)fn({status:()=>r.status||200,url:()=>u});
    await this.c.send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:r.status||200,responseHeaders:headers,body:body.toString('base64')});return;}
   await this.c.send('Fetch.continueRequest',{requestId:p.requestId});}catch{}}
 async exposeFunction(name,fn){const b='__cdpBinding_'+name;this.bindings.set(b,fn);await this.c.send('Runtime.addBinding',{name:b});
  await this.addInitScript('window['+JSON.stringify(name)+']=(...args)=>new Promise((res,rej)=>{const id=++window.__cdpSeq;window.__cdpCalls.set(id,{res,rej});window['+JSON.stringify(b)+'](JSON.stringify({id,args}));});');}
 async binding(p){const fn=this.bindings.get(p.name);if(!fn)return;let call;try{call=JSON.parse(p.payload);}catch{return;}let ok=true,v;try{v=await fn(...call.args);}catch(e){ok=false;v=String(e&&e.message||e);}
  try{await this.c.send('Runtime.evaluate',{expression:'window.__cdpDone('+call.id+','+ok+','+JSON.stringify(v===undefined?null:v)+')',contextId:p.executionContextId});}catch{}}
 addInitScript(fnOrSource,ms){const source=typeof fnOrSource==='function'?'('+fnOrSource+')();':String(fnOrSource);return this.c.send('Page.addScriptToEvaluateOnNewDocument',{source},ms);}
 async goto(url,timeout=30000,ready){
  const loaded=ready??new Promise(resolve=>{this.loaded=resolve;});
  try{
   const navigate=this.c.send('Page.navigate',{url},timeout).then(result=>{
    if(result.errorText)throw Error(result.errorText);
   });
   await bounded(Promise.all([navigate,loaded]),timeout,'cdp page navigation timeout');
  }finally{this.loaded=null;}
 }
 /* fn: a function (called with arg) or an expression string */
 async evaluate(fn,arg,timeout){const expression=typeof fn==='function'?'('+fn+')('+(arg===undefined?'':JSON.stringify(arg))+')':String(fn);
  const r=await this.c.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},timeout);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text||'evaluate failed');return r.result?.value;}
 async waitForFunction(fn,arg,{timeout=30000}={}){const until=Date.now()+timeout;for(;;){try{if(await this.evaluate(fn,arg))return true;}catch{}if(Date.now()>until)throw Error('waitForFunction timeout');await sleep(100);}}
 addScriptTag({path:file}){return this.evaluate(fs.readFileSync(file,'utf8')+'\n;true');}
}
/* -> {page, close()} */
async function launch({executable=findBrowser(),viewport={width:1920,height:1080},userDataDir,timeouts={}}={},dependencies={}){if(!executable)throw Error('CARDINAL_NO_BROWSER');
 const io={fs,spawn,signalProcess:process.kill,endProfileProcesses,fetch:globalThis.fetch,sleep,...dependencies},/* target: how long Edge may take, after writing its DevTools port, to list its first page. It was 5 s, and a busy CI runner
    took longer (CARDINAL_BROWSER_TARGET); the list is watched until the page is there, within the same budget as the start */
 limits={startup:30000,target:30000,connect:10000,command:15000,init:30000,close:2000,exit:2000,cleanupAttempts:20,...timeouts};
 const owned=!userDataDir,dir=userDataDir||io.fs.mkdtempSync(path.join(os.tmpdir(),'megulit-cardinal-edge-'));const ownedPath=owned?path.resolve(dir):null;
 const args=['--headless=new','--remote-debugging-port=0','--user-data-dir='+dir,'--no-first-run','--no-default-browser-check','--disable-extensions','--disable-gpu','--mute-audio','--disable-sync','--disable-background-networking','--disable-component-update','--disable-default-apps','--disable-features=Translate,msEdgeSidebarV2,msImplicitSignin,EdgeCollections','--hide-scrollbars','--window-size='+viewport.width+','+viewport.height,'about:blank'];
 /* Under node --test the host's Windows "animation effects" must not decide what a page shows: the GitHub Windows runner has them
    off, so Edge reported prefers-reduced-motion: reduce there and animations that play on every desk never started (12-03..12-07,
    13 CI failures). A test that wants reduce still sets it with Emulation.setEmulatedMedia. Cardinal on a player's PC follows the OS. */
 /* Also under node --test only: the window is placed far off the desktop. On a developer's PC the new headless mode was seen to
    paint its windows on the real screen, a run of browser tests one after another over whatever the person was doing. A player's
    replay keeps Edge's own position, so what a page reads from window.screenX is unchanged there. */
 if(process.env.NODE_TEST_CONTEXT)args.splice(-1,0,'--force-prefers-no-reduced-motion','--window-position=-32000,-32000');
 let child=null,conn=null,port=0,browserPath='',ended=false,spawnError=null,disposal=null;let finishExit;const exited=new Promise(resolve=>finishExit=resolve);
 const connect=url=>new Conn(url,{WebSocketCtor:io.WebSocket||globalThis.WebSocket,connectMs:limits.connect,commandMs:limits.command});
 const noteExit=()=>{ended=true;finishExit();};
 const hasExited=()=>ended||child&&(child.exitCode!=null||child.signalCode!=null);
 /* child.kill is TerminateProcess on Windows, issued from this process. It ends the browser process only: Edge's other processes
    notice and exit on their own, and one of them can keep a profile file open after the browser is gone (CI 12-18: EBUSY on
    component_crx_cache\*.tmp for the whole cleanup retry). cleanup ends those itself (endProfileProcesses). The former
    taskkill /T /F, run synchronously, hit its time limit on CI while Edge was still shutting down: it blocked the event loop for
    that whole time and ended nothing. */
 const kill=()=>{
  if(!child||hasExited()||!child.pid)return 'already exited';
  try{return child.kill('SIGKILL')?'SIGKILL sent':'SIGKILL failed';}catch(error){return error.code||error.message;}
 };
 const waitExit=async()=>{
  if(hasExited())return true;
  try{await bounded(exited,limits.exit,'CARDINAL_BROWSER_EXIT_TIMEOUT');return true;}catch{
   if(hasExited())return true;
   // Node may still have a pending child notification. Signal 0 checks the PID without terminating it.
   try{io.signalProcess(child.pid,0);}catch(error){return error.code==='ESRCH';}
   return false;
  }
 };
 /* A failed removal means some process still holds a file in the profile: end the profile's leftover processes once, then retry */
 const cleanup=async()=>{if(!owned)return;let left=null;
  for(let i=0;i<limits.cleanupAttempts;i++){try{if(path.resolve(dir)!==ownedPath)throw Error('CARDINAL_PROFILE_PATH_CHANGED');io.fs.rmSync(dir,{recursive:true,force:true});return;}catch(error){
   if(i+1===limits.cleanupAttempts)throw Error('CARDINAL_PROFILE_CLEANUP: '+error.message+(left?.length?'; still running: '+left.join(','):''));
   if(left)await io.sleep(250);else try{({left}=await io.endProfileProcesses(ownedPath,limits.exit));}catch(listError){throw Error('CARDINAL_PROFILE_CLEANUP: '+error.message+'; profile processes: '+listError.message);}}}};
 const dispose=graceful=>{if(disposal)return disposal;disposal=(async()=>{
  let closeResult='not requested',killResult='not needed';
  if(graceful&&!hasExited()){
   let control=conn;
   try{
    // The page session can send browser-wide commands. Reconnect only if the page is gone.
    if(control.closed&&browserPath){
     control=connect('ws://127.0.0.1:'+port+browserPath);
     await bounded(control.ready,limits.close,'cdp browser close connection timeout');
    }
    await control.send('Browser.close',{},limits.close);
    closeResult='acknowledged';
   }catch(error){closeResult=error.message;}finally{control.close();}
  }else conn?.close();
  if(child&&!hasExited()&&(!graceful||!await waitExit())){
   killResult=kill();
   if(!await waitExit()){
    const error=Error('CARDINAL_BROWSER_EXIT_TIMEOUT pid='+child.pid+' profile='+dir+'; Browser.close: '+closeResult+'; termination: '+killResult);
    error.cleanupFailure={browserPid:child.pid,profile:dir,processClosed:false,reason:'exit-timeout'};throw error;
   }
  }
  try{await cleanup();}catch(error){error.cleanupFailure={browserPid:child?.pid||null,profile:dir,processClosed:true,reason:'profile-cleanup'};throw error;}})();return disposal;};
 try{
  child=io.spawn(executable,args,{stdio:'ignore',windowsHide:true});
  child.once('exit',noteExit);child.once('close',noteExit);child.once('error',error=>{spawnError=error;if(!child.pid)noteExit();});
  const until=Date.now()+limits.startup;while(Date.now()<until){try{const [p,b]=io.fs.readFileSync(path.join(dir,'DevToolsActivePort'),'utf8').split(/\r?\n/);if(+p){port=+p;browserPath=b;break;}}catch{}if(hasExited()||spawnError)break;await io.sleep(100);}
  if(!port)throw Error('CARDINAL_BROWSER_START'+(spawnError?': '+spawnError.message:''));
  let target=null;const targetUntil=Date.now()+limits.target;while(Date.now()<targetUntil&&!target){try{const remaining=Math.max(1,Math.min(1000,targetUntil-Date.now()));const response=await bounded(io.fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(remaining)}),remaining,'cdp target timeout');const list=await bounded(response.json(),remaining,'cdp target JSON timeout');target=list.find(t=>t.type==='page');}catch{}if(!target)await io.sleep(100);}
  if(!target)throw Error('CARDINAL_BROWSER_TARGET');
  conn=connect(target.webSocketDebuggerUrl);await conn.ready;const page=new Page(conn);await bounded(page.init(viewport,limits.init),limits.init,'CARDINAL_PAGE_INIT_TIMEOUT');
  return {page,pid:child.pid,close:()=>dispose(true)};
 }catch(error){try{await dispose(false);}catch(cleanupError){const combined=Error(error.message+'; cleanup: '+cleanupError.message,{cause:error});combined.cleanupFailure=cleanupError.cleanupFailure;throw combined;}throw error;}
}
module.exports={launch,findBrowser,Conn,endProfileProcesses};
