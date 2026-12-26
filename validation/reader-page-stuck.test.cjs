// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 真愛の百合は赤く染まる（真爱的百合染上红色），虚拟机里第一次打开：阅读页报过 ready 之后整页停住 5 分钟以上，后台照报 ready，
   原文一直藏着，屏幕上一个字都没有。这里断言：页面不应答，游戏的字在限定时间内还回来；页面换新、好了之后再藏；换两次还不行就一直还着；
   休眠、外壳自己忙、旧外壳不会问，都不算页面卡住。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-page-stuck-'));
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;
fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
const {Runtime}=require('../services/runtime.cjs'),{HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));

/* a runtime with a game whose text is hidden while the page is up */
function play(t,host){
 const at=name=>{const d=path.join(root,name);fs.mkdirSync(d,{recursive:true});return d;},native=at('native'),hook=at('hook');
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:{write:()=>true,on(){}},kill(){}});
 const h=new HookNative({native,hook,logs:at('logs')},()=>{},()=>child);clearInterval(h.timer);
 const events=[],rt=new Runtime(root,(event,data)=>{events.push(event);host?.(event,data);});
 t.after(()=>{rt.readerWatch?.stop();try{h.stop?.();}catch{}});
 h.setProfile(Profiles.profileFor({engine:'kirikiri'}),{engine:'kirikiri'});h.ownTextFn=()=>true;h.readerPageReady=()=>rt.readerReady===true;
 Object.defineProperty(h,'layoutWaits',{value:false});
 rt.reader={gamePid:process.pid,gal:{hooks:h},stop:async()=>{}};
 h.configure({hookAutoStart:true,bindEnabled:true,hookHide:true,hookProfile:'embed',textRenderer:'custom'},{bound:true,coverEnabled:true,gameProcessId:process.pid,gameStarted:'1234567890123',gameHwnd:'1',processName:'game'});
 return {rt,events,count:name=>events.filter(e=>e===name).length,hidden:()=>h.enabled===true};
}
/* the page and its host on a clock of our own; page: what becomes of a question */
function clocked(t){
 t.mock.timers.enable({apis:['setTimeout']});let now=1000,page='answers',load=0;t.mock.method(performance,'now',()=>now);
 const say=(n,stage)=>g.rt.call({action:'reader_alive',n,stage});
 const g=play(t,(event,data)=>{if(event!=='reader-ask'||page==='no host')return;
  if(page!=='host busy')queueMicrotask(()=>{say(data.n,'asked');if(page==='answers')say(data.n,'answered');});});
 const flush=()=>new Promise(r=>setImmediate(r));
 return {...g,set:p=>{page=p;},flush,
  async pass(seconds){for(let i=0;i<seconds*4;i++){now+=250;t.mock.timers.tick(250);await flush();}},
  async sleep(seconds){now+=seconds*1000;t.mock.timers.tick(1000);await flush();},
  async loaded(){page='answers';load+=1000;await g.rt.readerHealth({phase:'loading:one',page:load,order:1});await g.rt.readerHealth({phase:'ready',page:load,order:2});}};
}
test('a page that stops answering: the text is given back, the page is replaced, and the text is hidden again once the new page is up',async t=>{
 const g=clocked(t);await g.loaded();assert.equal(g.hidden(),true);
 await g.pass(60);assert.equal(g.hidden(),true,'a page that answers');assert.equal(g.count('reader-replace'),0);
 assert.ok(g.count('reader-ask')<=25,'asked every 2-3 s, not more: '+g.count('reader-ask'));
 g.set('stuck');await g.pass(9);assert.equal(g.hidden(),false,'given back');assert.equal(g.rt.readerStatus().ready,false);
 await g.pass(4);assert.equal(g.count('reader-replace'),1);
 await g.loaded();assert.equal(g.hidden(),true,'the new page is up');
 await g.pass(20);assert.equal(g.hidden(),true);assert.equal(g.count('reader-replace'),1);
});
test('a page that answers after all is taken back without being replaced',async t=>{
 const g=clocked(t);await g.loaded();await g.pass(5);
 g.set('stuck');await g.pass(4);let n=0;while(g.hidden()&&n++<20)await g.pass(.25);assert.equal(g.hidden(),false);
 const asked=g.rt.readerWatch.asking;g.set('answers');await g.rt.call({action:'reader_alive',n:asked,stage:'answered'});
 assert.equal(g.hidden(),true);await g.pass(20);assert.equal(g.count('reader-replace'),0);
});
test('two new pages at most; after them the game keeps its text; a page that did well for a minute gives the tries back',async t=>{
 const g=clocked(t);await g.loaded();
 for(let i=1;i<=2;i++){g.set('stuck');await g.pass(13);assert.equal(g.count('reader-replace'),i);await g.loaded();assert.equal(g.hidden(),true);await g.pass(5);}
 g.set('stuck');await g.pass(60);assert.equal(g.count('reader-replace'),2);assert.equal(g.hidden(),false,'the original stays');
 const log=fs.readdirSync(path.join(root,'logs')).map(n=>path.join(root,'logs',n)).filter(f=>fs.statSync(f).isFile());
 await Promise.all(log.map(f=>require('../core/log-sink.cjs').settled(f)));
 assert.match(log.map(f=>fs.readFileSync(f,'utf8')).join('\n'),/replaced twice already/);
 await g.loaded();await g.pass(70);g.set('stuck');await g.pass(13);assert.equal(g.count('reader-replace'),3);
});
test('no false alarm: the computer slept, the host is busy itself or cannot ask, no game is played',async t=>{
 const g=clocked(t);await g.loaded();await g.pass(5);
 g.set('stuck');await g.pass(3);await g.sleep(3600);g.set('answers');
 await g.rt.call({action:'reader_alive',n:g.rt.readerWatch.asking,stage:'answered'});await g.pass(10);assert.equal(g.hidden(),true,'slept');
 for(const page of ['host busy','no host']){g.set(page);await g.pass(120);assert.equal(g.hidden(),true,page);}
 g.set('stuck');g.rt.reader.gamePid=0;const asked=g.count('reader-ask');await g.pass(60);
 assert.ok(g.count('reader-ask')<=asked+1,'nothing is asked without a game');assert.equal(g.count('reader-replace'),0);
});

/* the real page in headless Edge, its main thread in an endless loop */
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
test('the reader page itself in an endless loop: the text is back within ten seconds and hidden again on the new page',{skip:!findBrowser()&&'Edge not installed',timeout:180000},async t=>{
 const {openAppPage}=require('./helpers/edge-page-ready.cjs'),{startWeb}=require('./library-views-perf.cjs');
 const web=await startWeb({call(){}});t.after(()=>new Promise(r=>web.close(r)));
 let browser=null,load=0;t.after(()=>browser?.close());
 const open=async()=>{browser=await launch({viewport:{width:1280,height:720}});
  await browser.page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
   if(r.action==='home')return {preferences:{language:'zh'},games:[]};if(r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
  await openAppPage(browser.page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
  await g.rt.readerHealth({phase:'ready',page:++load,order:1});};
 const g=play(t,(event,data)=>{
  if(event==='reader-ask'){const say=stage=>g.rt.call({action:'reader_alive',n:data.n,stage});browser.page.c.send('Runtime.evaluate',{expression:'1'},600000).then(()=>say('answered'),()=>{});say('asked');}
  if(event==='reader-replace')Promise.resolve(browser.close()).then(open);});
 const until=async(want,ms)=>{const end=Date.now()+ms;while(g.hidden()!==want&&Date.now()<end)await new Promise(r=>setTimeout(r,50));return g.hidden()===want;};
 await open();assert.equal(g.hidden(),true);
 await new Promise(r=>setTimeout(r,6000));assert.equal(g.hidden(),true,'the page answers');
 browser.page.c.send('Runtime.evaluate',{expression:'for(;;);'},600000).catch(()=>{});
 assert.equal(await until(false,10000),true,'the game shows its own text');
 assert.equal(await until(true,90000),true,'hidden again on the new page');assert.equal(g.count('reader-replace'),1);
});
