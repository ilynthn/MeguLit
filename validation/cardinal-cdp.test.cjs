// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{EventEmitter,once}=require('node:events');
const {Conn,launch,endProfileProcesses}=require('../services/cardinal/cdp.cjs');
class Socket extends EventTarget{
 constructor(){super();queueMicrotask(()=>this.dispatchEvent(new Event('open')));}
 send(){}
 close(){this.dispatchEvent(new Event('close'));}
}
test('the replay observes painted menu text without forcing layout of transparent controls',async()=>{
 const browser=await launch();
 try{
  const {page}=browser;
  page.route(()=>({headers:{'content-type':'text/html; charset=utf-8'},body:
   '<p>台詞</p><dialog open style="opacity:0"><form style="content-visibility:hidden"><span>設定</span></form></dialog>'}));
  await page.goto('https://replay.invalid/');
  await page.addScriptTag({path:require.resolve('../web/reader/replay-probe.js')});
  const observations=await page.evaluate(()=>{
   const field=document.querySelector('dialog span'),rect=field.getBoundingClientRect.bind(field);
   let reads=0;
   field.getBoundingClientRect=()=>{reads++;return rect();};
   const labels=()=>window.__replayProbe().glyphs.map(g=>g.text);
   const hidden=labels(),hiddenReads=reads;
   field.closest('form').style.contentVisibility='visible';
   field.closest('dialog').style.opacity='1';
   return {hidden,hiddenReads,painted:labels()};
  });
  assert.deepEqual(observations.hidden,['台詞']);
  assert.equal(observations.hiddenReads,0,'transparent controls must not request geometry');
  assert.deepEqual(observations.painted,['台詞','設定']);
 }finally{await browser.close();}
});
test('a replay samples visible siblings across an opacity change without laying out invisible text',async()=>{
 const browser=await launch();
 try{
  const {page}=browser;
  page.route(()=>({headers:{'content-type':'text/html; charset=utf-8'},body:
   '<main><p>一</p><section style="opacity:0"><span>二</span><span>三</span></section></main>'}));
  await page.goto('https://replay.invalid/');
  await page.addScriptTag({path:require.resolve('../web/reader/replay-probe.js')});
  const result=await page.evaluate(()=>{
   let reads=0;
   for(const text of document.querySelectorAll('span')){
    const rect=text.getBoundingClientRect.bind(text);
    text.getBoundingClientRect=()=>{reads++;return rect();};
   }
   const probe=()=>window.__replayProbe().glyphs.map(g=>[g.text,g.opacity,g.rect.h>0]);
   const initial=probe(),hiddenReads=reads;
   document.querySelector('section').style.opacity='0.6';
   return {initial,hiddenReads,visible:probe()};
  });
  assert.deepEqual(result.initial,[['一',1,true]]);
  assert.equal(result.hiddenReads,0);
  assert.deepEqual(result.visible,[['一',1,true],['二',0.6,true],['三',0.6,true]]);
 }finally{await browser.close();}
});
test('a routed navigation can load within its own timeout after the ordinary command deadline',async()=>{
 const browser=await launch();
 try{
  const page=browser.page;
  page.c.commandMs=100;
  page.route(async()=>{
   await new Promise(resolve=>setTimeout(resolve,250));
   return {body:'<title>Replay ready</title>',headers:{'content-type':'text/html'}};
  });
  await page.goto('https://replay.invalid/',10000);
  page.c.commandMs=15000;
  assert.equal(await page.evaluate(()=>document.title),'Replay ready');
 }finally{await browser.close();}
});
test('a ready replay can read the dialogue while an optional image still holds window.load', async () => {
 const browser = await launch();
 const {page} = browser;
 const ready = Promise.withResolvers(), image = Promise.withResolvers();
 try {
  await page.exposeFunction('readerReady', ready.resolve);
  page.route(url => {
   if (url.endsWith('/pending.png')) return image.promise;
   return {headers:{'content-type':'text/html'}, body:`<!doctype html>
    <img src="/pending.png"><p id="line"></p><script>
    document.addEventListener('DOMContentLoaded', () => {
     document.querySelector('#line').textContent = 'Replay dialogue';
     window.readerReady();
    });
    </script>`};
  });
  await page.goto('https://replay.invalid/', 5000, ready.promise);
  assert.deepEqual(await page.evaluate(() => [document.readyState, document.querySelector('#line').textContent]),
   ['interactive', 'Replay dialogue']);
 } finally {
  image.resolve('abort');
  await browser.close();
 }
});
test('real Conn removes a command when WebSocket.send throws synchronously',async()=>{
 class Broken extends Socket{send(){throw Error('send failed');}}
 const conn=new Conn('ws://unit',{WebSocketCtor:Broken,connectMs:30,commandMs:30});await conn.ready;
 await assert.rejects(conn.send('Page.enable'),/send failed/);assert.equal(conn.calls.size,0);conn.close();assert.equal(conn.closed,true);
});
test('real Conn bounds a hung command and rejects all pending commands on close',async()=>{
 const conn=new Conn('ws://unit',{WebSocketCtor:Socket,connectMs:30,commandMs:15});await conn.ready;
 await assert.rejects(conn.send('Runtime.evaluate'),/command timeout/);assert.equal(conn.calls.size,0);
 const pending=Promise.allSettled([conn.send('one'),conn.send('two')]);conn.ws.close();const results=await pending;
 assert.ok(results.every(r=>r.status==='rejected'&&/closed/.test(r.reason.message)));assert.equal(conn.calls.size,0);conn.close();
});
test('a connection closing before open and a never-opening connection settle their ready promises',async()=>{
 class EarlyClose extends EventTarget{constructor(){super();queueMicrotask(()=>this.dispatchEvent(new Event('close')));}close(){}}
 class Hung extends EventTarget{close(){}}
 for(const WebSocketCtor of [EarlyClose,Hung]){
  const conn=new Conn('ws://unit',{WebSocketCtor,connectMs:15});await assert.rejects(conn.ready,/closed|connect timeout/);assert.equal(conn.closed,true);
 }
});
/* pageAfter: ms before Edge lists its first page; enableDelay: ms before the page answers Page.enable */
function environment(stage,{exitDelay=0,neverExit=false,cleanupFails=false,pageAfter=0,enableDelay=0}={}){const born=Date.now();
 const child=new EventEmitter();child.pid=123456;child.exitCode=null;
 const state={spawned:0,killed:0,removed:[],made:0,sockets:[],closed:false};const profile=path.resolve('virtual-cardinal-profile');
 const terminate=()=>{state.killed++;if(!neverExit)setTimeout(()=>{child.exitCode=0;state.closed=true;child.emit('close',0);},exitDelay);};child.kill=()=>{terminate();return true;};
 class BrowserSocket extends EventTarget{
  constructor(url){super();this.url=url;state.sockets.push(this);queueMicrotask(()=>{if(stage==='connect-fail'&&!url.includes('/browser/'))this.dispatchEvent(new Event('error'));else if(stage!=='connect-hang'&&!(stage==='close-connect-hang'&&url.includes('/browser/')))this.dispatchEvent(new Event('open'));});}
  send(data){const m=JSON.parse(data);if(stage==='init-hang'&&!this.url.includes('/browser/'))return;
   if(m.method==='Browser.close'){if(stage==='close-hang')return;if(stage!=='ack-only')queueMicrotask(()=>{child.exitCode=0;state.closed=true;child.emit('close',0);});}
   const answer=()=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(stage==='init-reject'&&!this.url.includes('/browser/')?{id:m.id,error:{message:'injected init failure'}}:{id:m.id,result:{}})}));
   if(m.method==='Page.enable'&&enableDelay)setTimeout(answer,enableDelay);else queueMicrotask(answer);}
  close(){this.dispatchEvent(new Event('close'));}
 }
 const io={WebSocket:BrowserSocket,signalProcess:()=>true,endProfileProcesses:async()=>({ended:[],left:[]}),
  fs:{mkdtempSync(){state.made++;return profile;},readFileSync(){return stage==='start-fail'?'':'1234\n/devtools/browser/one';},rmSync(dir){state.removed.push(dir);assert.equal(path.resolve(dir),profile);if(cleanupFails)throw Error('profile locked');}},
  spawn(_exe,args,options){state.spawned++;assert.ok(args.includes('--headless=new'));assert.ok(args.includes('--window-position=-32000,-32000'),'under node --test the browser window is kept off the desktop');assert.equal(options.windowsHide,true);if(stage==='spawn-throw')throw Error('spawn rejected');return child;},
  fetch:async()=>stage==='target-hang'?new Promise(()=>{}):{json:async()=>Date.now()-born<pageAfter?[{type:'browser'}]:[{type:'page',webSocketDebuggerUrl:'ws://unit/page/one'}]},
  sleep:()=>new Promise(r=>setTimeout(r,1))};
 return {io,state,child,options:{executable:'virtual-edge.exe',timeouts:{startup:15,target:15,connect:15,command:15,init:25,close:15,exit:60,cleanupAttempts:2}}};
}
test('every failure after profile creation kills the spawned process and cleans only its owned profile',async()=>{
 for(const stage of ['spawn-throw','start-fail','target-hang','connect-fail','connect-hang','init-reject','init-hang']){
  const env=environment(stage,{exitDelay:5});await assert.rejects(launch(env.options,env.io),/spawn rejected|CARDINAL_BROWSER|connect|init failure|command timeout|INIT_TIMEOUT/);
  assert.equal(env.state.removed.length,1,stage);assert.equal(env.state.made,1);
  if(stage!=='spawn-throw'){assert.equal(env.state.killed,1,stage);assert.equal(env.state.closed,true,stage+' cleanup awaited child close');}
 }
});
/* CI (altt-box-width-live, busy runner): Edge listed its first page only after the 5 s the launcher used to allow (CARDINAL_BROWSER_TARGET).
   The default now waits for the page within the start budget. */
test('an Edge that lists its first page after more than 5 s still launches with the default page wait',{timeout:20000},async()=>{
 const env=environment('ok',{pageAfter:5600});const {target,...timeouts}=env.options.timeouts;
 const browser=await launch({...env.options,timeouts},env.io);
 await browser.close();assert.equal(env.state.removed.length,1);
});
/* CI: a fresh page on a busy runner answered Page.enable after the ordinary command deadline; the page-init budget applies instead */
test('page set-up commands may take the whole page-init budget, not only the ordinary command deadline',async()=>{
 const env=environment('ok',{enableDelay:120});
 const browser=await launch({...env.options,timeouts:{...env.options.timeouts,command:15,init:2000}},env.io);
 await browser.close();assert.equal(env.state.removed.length,1);
});
test('a caller-owned profile is preserved when page initialization rejects',async()=>{
 const env=environment('init-reject');await assert.rejects(launch({...env.options,userDataDir:'caller-owned-profile'},env.io),/init failure/);
 assert.equal(env.state.killed,1);assert.equal(env.state.made,0);assert.deepEqual(env.state.removed,[]);
});
test('close is idempotent, bounded after a hung Browser.close, and waits for the child close event',async()=>{
 const env=environment('close-hang',{exitDelay:20});const browser=await launch(env.options,env.io);
 await Promise.all([browser.close(),browser.close()]);assert.equal(env.state.killed,1);assert.equal(env.state.closed,true);assert.equal(env.state.removed.length,1);
});
test('close uses the connected page when Edge no longer accepts a new DevTools connection',async()=>{
 const env=environment('close-connect-hang',{neverExit:true});
 const browser=await launch(env.options,env.io);
 await browser.close();
 assert.equal(env.state.sockets.length,1);
 assert.equal(env.state.killed,0);
 assert.equal(env.state.closed,true);
 assert.equal(env.state.removed.length,1);
});
test('close can still reach the browser after the page disconnects',async()=>{
 const env=environment('ok');
 const browser=await launch(env.options,env.io);
 env.state.sockets[0].close();
 await browser.close();
 assert.match(env.state.sockets[1].url,/\/browser\//);
 assert.equal(env.state.killed,0);
 assert.equal(env.state.removed.length,1);
});
test('an unclosed process or locked owned profile produces an explicit cleanup failure',async()=>{
 const stuck=environment('init-reject',{neverExit:true});await assert.rejects(launch(stuck.options,stuck.io),/init failure; cleanup: CARDINAL_BROWSER_EXIT_TIMEOUT/);assert.equal(stuck.state.killed,1);assert.deepEqual(stuck.state.removed,[],'an unconfirmed process still owns its profile');
 const locked=environment('init-reject',{cleanupFails:true});await assert.rejects(launch(locked.options,locked.io),/init failure; cleanup: CARDINAL_PROFILE_CLEANUP/);assert.equal(locked.state.removed.length,2);
});

test('a late child close does not let an already-rejected close pretend the profile was cleaned',async()=>{
 const env=environment('close-hang',{exitDelay:35});env.options.timeouts.exit=10;const browser=await launch(env.options,env.io);
 const closing=browser.close();await assert.rejects(closing,error=>error.cleanupFailure.processClosed===false&&error.cleanupFailure.browserPid===123456&&/virtual-cardinal-profile/.test(error.cleanupFailure.profile));
 assert.equal(env.state.closed,false);assert.deepEqual(env.state.removed,[]);
 await new Promise(r=>setTimeout(r,45));assert.equal(env.state.closed,true);
 await assert.rejects(browser.close(),/EXIT_TIMEOUT/);assert.deepEqual(env.state.removed,[],'terminal cleanup failure remains explicit, with the owned path retained');
});


test('a browser that exited before close releases its profile without targeting its old PID',async()=>{
 for(const field of ['exitCode','signalCode']){
  const env=environment('close-hang');
  const browser=await launch(env.options,env.io);
  env.child[field]=field==='exitCode'?0:'SIGTERM';
  env.child.emit('exit',env.child.exitCode,env.child.signalCode);
  await browser.close();
  assert.equal(env.state.killed,0);
  assert.equal(env.state.removed.length,1);
 }
});

test('a startup failure preserves its original error when the child has already exited',async()=>{
 const env=environment('start-fail');
 env.child.exitCode=0;
 await assert.rejects(launch(env.options,env.io),{message:'CARDINAL_BROWSER_START'});
 assert.equal(env.state.killed,0);
 assert.equal(env.state.removed.length,1);
});

test('a missing PID after Browser.close is confirmed even while child notifications are pending',async()=>{
 const env=environment('ack-only',{neverExit:true});
 const probes=[];
 env.io.signalProcess=(pid,signal)=>{
  probes.push([pid,signal]);
  throw Object.assign(Error('process not found'),{code:'ESRCH'});
 };
 env.child.kill=()=>{env.state.killed++;return false;};
 const browser=await launch(env.options,env.io);
 await browser.close();
 assert.deepEqual(probes,[[browser.pid,0]]);
 assert.equal(env.state.killed,0);
 assert.equal(env.state.removed.length,1);
});

test('an inconclusive PID probe and failed termination preserve the owned profile',async()=>{
 const env=environment('ack-only',{neverExit:true});
 env.io.signalProcess=()=>{throw Object.assign(Error('permission denied'),{code:'EPERM'});};
 env.child.kill=()=>false;
 const browser=await launch(env.options,env.io);
 await assert.rejects(browser.close(),error=>error.cleanupFailure?.processClosed===false);
 assert.deepEqual(env.state.removed,[]);
});

test('a browser that ignores Browser.close is ended by its own process handle, not a taskkill that can time out',async()=>{
 const env=environment('ack-only');
 let taskkills=0;
 // The CI runner case: Edge was still shutting down and taskkill /T ran out of time without ending it.
 env.io.spawnSync=()=>{taskkills++;return {error:{code:'ETIMEDOUT'}};};
 const browser=await launch(env.options,env.io);
 await browser.close();
 assert.equal(taskkills,0);
 assert.equal(env.state.killed,1);
 assert.equal(env.state.closed,true);
 assert.equal(env.state.removed.length,1);
});

/* CI 12-18 (danganronpa-draw): Edge's browser process had exited, yet another Edge process still held a file in the profile
   (EBUSY on component_crx_cache\*.tmp) through every removal retry. Here a real process with the profile on its command line, like
   every Edge process, keeps its working folder inside the profile, which Windows will not delete while that process runs. The
   profile path has Chinese and Japanese in it, as a player's temp folder can. */
test('a profile process that outlives the browser process is ended before the profile is removed',{skip:process.platform!=='win32',timeout:30000},async()=>{
 const env=environment('ok');let profile='',leftover=null,started=false;const removals=[],listed=[];
 const running=()=>leftover.exitCode==null&&leftover.signalCode==null;
 env.io.fs={
  mkdtempSync(prefix){profile=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'用户-ユーザー-'+path.basename(prefix)));
   leftover=spawn(process.execPath,['-e','process.stdout.write("ready");setInterval(()=>{},1e6)','--','--user-data-dir='+profile],{cwd:profile,stdio:['ignore','pipe','ignore'],windowsHide:true});
   leftover.stdout.once('data',()=>{started=true;});return profile;},
  // Edge "starts" once the leftover runs inside the profile
  readFileSync(){return started?'1234\n/devtools/browser/one':'';},
  rmSync(...args){removals.push(running());return fs.rmSync(...args);}};
 env.io.endProfileProcesses=async(dir,ms)=>{const result=await endProfileProcesses(dir,ms);listed.push(result);return result;};
 try{
  const browser=await launch({...env.options,timeouts:{...env.options.timeouts,startup:15000}},env.io);
  await browser.close();
  assert.equal(removals[0],true,'the leftover process was still running at the first removal');
  assert.deepEqual(listed,[{ended:[leftover.pid],left:[]}],'the leftover process was found by its profile path and ended');
  assert.equal(fs.existsSync(profile),false,'the profile is removed');
  if(running())await once(leftover,'exit');
 }finally{
  if(leftover&&leftover.exitCode==null&&leftover.signalCode==null){leftover.kill();await once(leftover,'exit');}
  if(profile)fs.rmSync(profile,{recursive:true,force:true,maxRetries:20});
 }
});
