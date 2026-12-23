'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');

function fakeCdp(t,refuseClose){
 t.mock.method(globalThis,'fetch',async()=>({json:async()=>[{type:'page',webSocketDebuggerUrl:'ws://127.0.0.1:12345/page'}]}));
 let socket;const methods=[];
 class Socket extends EventTarget{
  constructor(){super();socket=this;this.readyState=1;queueMicrotask(()=>this.onopen());}
  send(raw){
   const {id,method}=JSON.parse(raw);methods.push(method);
   if(method==='Browser.close'){if(refuseClose)throw Error('socket lost');return;}
   queueMicrotask(()=>this.onmessage({data:JSON.stringify({id,result:{}})}));
  }
  close(){this.readyState=3;this.onclose?.();this.dispatchEvent(new Event('close'));}
 }
 const prior=globalThis.WebSocket;globalThis.WebSocket=Socket;t.after(()=>{globalThis.WebSocket=prior;});
 return {methods,get socket(){return socket;}};
}

async function layoutBrowser(t,{refuseClose=false,launcherExited=false,ports=[12345],children=[],onExit}={}){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-cdp-stop-'));
 t.after(()=>fs.rmSync(profile,{recursive:true,force:true}));
 const original=process.env.MEGULIT_EDGE;process.env.MEGULIT_EDGE=process.execPath;
 t.after(()=>{if(original==null)delete process.env.MEGULIT_EDGE;else process.env.MEGULIT_EDGE=original;});
 t.mock.method(cp,'spawn',()=>{
  assert.ok(ports.length,'unbounded browser retry');
  const child=Object.assign(new(require('node:events').EventEmitter)(),{exitCode:launcherExited?0:null,signalCode:null,killed:false,kill(){this.killed=true;this.signalCode='SIGTERM';this.emit('exit',null,this.signalCode);return true;}});
  if(children.length)assert.equal(children.at(-1).killed,true,'the previous browser must stop before retrying');
  fs.writeFileSync(path.join(profile,'DevToolsActivePort'),ports.shift()+'\n');
  if(onExit)child.once('exit',()=>onExit(profile));
  children.push(child);
  return child;
 });
 const cdp=fakeCdp(t,refuseClose);
 const file=require.resolve('./library-views-perf.cjs');delete require.cache[file];
 const browser=await require(file).startEdge(profile);
 browser.profile=profile;
 return {browser,child:children.at(-1),methods:cdp.methods,socket:cdp.socket};
}

test('a restricted DevTools port is replaced before the page is requested',async t=>{
 const children=[];
 const {browser}=await layoutBrowser(t,{ports:[5060,6669,12345],children,refuseClose:true});
 await browser.stop();
 assert.equal(children.length,3);
 assert.ok(children.every(child=>child.killed));
});

test('a run of restricted DevTools ports fails after three stopped browsers',async t=>{
 const children=[];
 await assert.rejects(layoutBrowser(t,{ports:[5060,6000,6669],children}),/EDGE_RESTRICTED_PORT/);
 assert.equal(children.length,3);
 assert.ok(children.every(child=>child.killed));
});

test('retrying a restricted port leaves a different debug port alone',async t=>{
 let file;
 const onExit=profile=>{file=path.join(profile,'DevToolsActivePort');fs.writeFileSync(file,'54321\n');};
 await assert.rejects(layoutBrowser(t,{ports:[5060],onExit}),/EDGE_PROFILE_ALREADY_HAS_DEBUG_PORT/);
 assert.equal(fs.readFileSync(file,'utf8'),'54321\n');
});

test('stopping a layout test closes its browser even if the launcher has exited',async t=>{
 const {browser,child,methods,socket}=await layoutBrowser(t,{launcherExited:true});
 const done=browser.stop(),again=browser.stop();
 assert.equal(methods.filter(m=>m==='Browser.close').length,1);
 assert.equal(done,again);
 let stopped=false;done.then(()=>{stopped=true;});await Promise.resolve();assert.equal(stopped,false);
 socket.close();await done;assert.equal(stopped,true);assert.equal(child.killed,false);
});

test('stopping still releases the launcher if the browser channel cannot send',async t=>{
 const {browser,methods,child}=await layoutBrowser(t,{refuseClose:true});
 await browser.stop();assert.ok(methods.includes('Browser.close'));assert.equal(child.killed,true);
});

test('an unresponsive browser cannot hold teardown open',async t=>{
 const {browser,child}=await layoutBrowser(t);
 t.mock.timers.enable({apis:['setTimeout']});
 const done=browser.stop();assert.equal(child.killed,false);
 t.mock.timers.tick(3000);await done;assert.equal(child.killed,true);
});

test('a dropped socket does not hide a launcher that is still running',async t=>{
 const {browser,child,socket}=await layoutBrowser(t);t.mock.timers.enable({apis:['setTimeout']});
 const done=browser.stop();socket.close();assert.equal(child.killed,false);
 t.mock.timers.tick(3000);await done;assert.equal(child.killed,true);
});

test('an existing debug port is left alone',async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-cdp-stop-'));
 t.after(()=>fs.rmSync(profile,{force:true,recursive:true}));
 fs.writeFileSync(path.join(profile,'DevToolsActivePort'),'54321\n');
 const spawned=t.mock.method(cp,'spawn',()=>{throw Error('unexpected launch');});
 const file=require.resolve('./library-views-perf.cjs');delete require.cache[file];
 await assert.rejects(require(file).startEdge(profile),/EDGE_PROFILE_ALREADY_HAS_DEBUG_PORT/);
 assert.equal(spawned.mock.callCount(),0);
 assert.equal(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8'),'54321\n');
});

test('the launcher may exit normally after the browser disconnects',async t=>{
 const {browser,child,socket}=await layoutBrowser(t);t.mock.timers.enable({apis:['setTimeout']});
 const done=browser.stop();socket.close();t.mock.timers.tick(100);
 child.exitCode=0;child.emit('exit',0);await done;assert.equal(child.killed,false);
});

test('stopping waits for a file of the profile that another program still has open',{skip:process.platform!=='win32',timeout:30000},async t=>{
 const {browser,socket}=await layoutBrowser(t,{launcherExited:true}),profile=browser.profile;
 const file=path.join(profile,'History');fs.writeFileSync(file,'x');
 const held=fs.openSync(file,'r');
 let released=false;setTimeout(()=>{released=true;fs.closeSync(held);},600);
 const done=browser.stop();socket.close();await done;
 assert.equal(released,true,'stop() returned while the file was still open');
 assert.equal(fs.readFileSync(file,'utf8'),'x','the profile keeps its name and its files');
 fs.rmSync(profile,{recursive:true});
});

test('the profile can be removed after a disconnected browser leaves a worker holding a file',
 {skip:process.platform!=='win32',timeout:30000},async t=>{
 const {once}=require('node:events'),net=require('node:net');
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-profile-owner-'));
 const profile=path.join(temp,path.basename(temp)),exe=path.join(temp,'Fixture.exe');
 let connection;
 const pipe=net.createServer(client=>{connection=client;});
 const original=process.env.MEGULIT_EDGE;
 t.after(async()=>{
  if(original==null)delete process.env.MEGULIT_EDGE;else process.env.MEGULIT_EDGE=original;
  connection?.end();
  await new Promise(resolve=>pipe.close(resolve));
  fs.rmSync(temp,{recursive:true,force:true});
 });
 const listening=once(pipe,'listening');
 pipe.listen('\\\\.\\pipe\\'+path.basename(profile));
 await listening;
 const compiler=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
 cp.execFileSync(compiler,['/nologo','/out:'+exe,path.join(__dirname,'helpers','LayoutProfileLock.cs')],{windowsHide:true});
 process.env.MEGULIT_EDGE=exe;
 const cdp=fakeCdp(t);
 const file=require.resolve('./library-views-perf.cjs');delete require.cache[file];
 const browser=await require(file).startEdge(profile);
 const locked=path.join(profile,'Default','DualEngine','busy.tmp');
 assert.throws(()=>fs.unlinkSync(locked),{code:'EBUSY'});
 const done=browser.stop();
 cdp.socket.close();
 await done;
 fs.rmSync(profile,{recursive:true});
 assert.equal(fs.existsSync(profile),false);
});
