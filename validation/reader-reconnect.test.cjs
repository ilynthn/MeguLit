// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-reconnect-'));
process.env.MEGULIT_WORK=process.env.MEGULIT_ROOT=root;
process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {HookNative}=require('../core/hook-native.cjs'),{Reader}=require('../services/reader.cjs');
const tape=file=>fs.readFileSync(path.join(__dirname,'helpers',file),'utf8').trim().split(/\r?\n/).map(row=>JSON.parse(row).m);
const [first,second,third]=tape('choice-replay/clannad.jsonl').filter(x=>x.type==='hookSource');
const drawings=tape('krkr-bgi-replay/joouhachi-engine-lines.jsonl').filter(x=>x.type==='hookEngineLine');
const draw=n=>drawings.find(m=>m.line===n&&m.phase==='end');
const flat=s=>s.replace(/\s+/g,'');
function setup(t){
 t.mock.timers.enable({apis:['setTimeout','Date'],now:100000});
 const dir=fs.mkdtempSync(path.join(root,'bridge-'));
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 const events=[],children=[],wire=[],page={galStatus(){}};
 const document={documentElement:{},body:{classList:{toggle(){}}},head:{append(){}},createElement:()=>({}),querySelectorAll:()=>[],querySelector:()=>null};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules/hook-reader.js'),'utf8'),
  {window:{__megulitChinese:page},document,Date,MutationObserver:class{observe(){}},setTimeout,clearTimeout,requestAnimationFrame(){}});
 const spawn=()=>{
  const c=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null,
   say(m){c.stdout.write(JSON.stringify(m)+'\n');},
   die(code=1){c.exitCode=code;c.emit('exit',code);c.emit('close',code);}});
  c.stdin.on('data',line=>wire.push(JSON.parse(String(line))));
  c.stdin.on('finish',()=>{if(c.exitCode===null)c.die(0);});
  children.push(c);return c;
 };
 const h=new HookNative({native:dir,hook:dir,logs:dir},m=>{events.push(m);page.galStatus(m);},spawn);
 clearInterval(h.timer);h.trace=()=>{};
 t.after(()=>h.stop());
 const prefs={hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true};
 const target={bound:true,gameProcessId:123,gameStarted:'639000000000000001',gameHwnd:'789',processName:'Game'};
 h.configure(prefs,target);
 return {h,prefs,target,wire,children,events,page,tick(ms){t.mock.timers.tick(ms);h.tick();},
  get bridge(){return children.at(-1);},shown:()=>events.filter(m=>m.hookSource).map(m=>m.hookSource)};
}
test('recorded selected stream: same live redraw stays one line, disconnect withdraws the line, choices and held skip',t=>{
 const r=setup(t);
 r.bridge.say(first);r.tick(900);r.bridge.say(first);
 assert.deepEqual(r.shown(),[first.text]);
 r.h.notify({hookChoices:{items:[{text:'はい'}]}});
 r.h.skipHeld(true);r.bridge.say(second);r.bridge.die();
 assert.equal(r.page.hookReaderStatus().chars,0);
 assert.equal(r.events.at(-1).hookSource,null);
 assert.equal(r.h.state.hookChoices,null);
 r.tick(1000);r.bridge.say(third);
 assert.deepEqual(r.shown(),[first.text,third.text]);
 assert.equal(r.prefs.hookHide,true);
 assert.equal(r.prefs.hookProfile,'embed');
});
test('history, heartbeat and retired stdout cannot establish a current page after a bridge loss',t=>{
 const r=setup(t),old=r.bridge;
 old.say(first);old.die();r.tick(1000);r.events.length=0;
 r.bridge.say({...first,origin:'history'});
 r.bridge.say({type:'hookHeartbeat',processAttached:true,streamSelected:true,receivedText:true});
 old.say(second);
 assert.deepEqual(r.shown(),[]);
 assert.equal(r.page.hookReaderStatus().chars,0);
 r.bridge.say(third);
 assert.deepEqual(r.shown(),[third.text]);
 assert.ok(r.wire.some(m=>m.type==='rescan'));
});
test('a new live callback may confirm the identical text even after a new bridge reused the source',t=>{
 const r=setup(t);r.bridge.say(first);const seq=r.h.state.hookSequence;
 r.bridge.die();r.tick(1000);r.events.length=0;
 r.bridge.say(first);
 assert.deepEqual(r.shown(),[first.text]);
 assert.ok(r.h.state.hookSequence>seq);
});
test('recorded engine draw: a queued end from the old bridge cannot paint during backoff or a page turn',t=>{
 const r=setup(t);
 r.bridge.say(draw(1));r.bridge.die();r.tick(1000);
 assert.deepEqual(r.shown(),[]);
 r.bridge.say({...draw(3),line:1});r.tick(410);
 assert.deepEqual(r.shown().map(flat),[flat(draw(3).text)]);
 r.bridge.say(draw(1));r.bridge.say({...draw(3),phase:'begin',text:'',nvl:true,same:false});r.tick(410);
 assert.deepEqual(r.shown().map(flat),[flat(draw(3).text)]);
});
test('a new PID birth or explicit stop retires pending engine draws without reviving the previous page',async t=>{
 const r=setup(t);r.bridge.say(draw(1));
 r.h.configure(r.prefs,{...r.target,gameStarted:'639000000000000002'});
 await r.h.stopPending;r.tick(1000);
 assert.deepEqual(r.shown(),[]);
 r.bridge.say(draw(3));await r.h.stop();r.tick(60000);
 assert.deepEqual(r.shown(),[]);assert.equal(r.children.length,2);
});
test('fast forwarding, then a lost bridge and a release cannot flush a previous burst over the next page',t=>{
 const r=setup(t);r.bridge.say(first);r.h.skipHeld(true);r.bridge.say(second);
 r.bridge.die();r.tick(1000);r.events.length=0;
 r.h.skipHeld(false);r.tick(1000);
 assert.deepEqual(r.shown(),[]);
 r.bridge.say(third);assert.deepEqual(r.shown(),[third.text]);
});
test('history never replenishes the retry budget and a terminal failure clears text and offers manual recovery',t=>{
 const r=setup(t);r.bridge.say(first);
 for(let i=0;i<6;i++){
  if(i)r.bridge.say({...first,origin:'history'});
  r.bridge.die();r.tick(31000);
 }
 assert.equal(r.children.length,6);
 assert.equal(r.events.at(-1).hookReselectState,'connectionFailed');
 assert.equal(r.page.hookReaderStatus().chars,0);
 assert.equal(r.h.reprobeText(),'waiting');
 assert.equal(r.children.length,7);
});
test('a delayed translation and guard, including a reused request id and source, cannot cross a lost bridge',async t=>{
 const r=setup(t),{h,bridge}=r,pending=[],events=[],painted=[];
 bridge.say(first);
 const gal={hooks:h,state:h.state,send(){},preferences:{furigana:false},compositor:{text:(_,value)=>painted.push(value)}};
 const reader=Object.assign(Object.create(Reader.prototype),{
  gal,root,runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}}),libraryOnly:()=>false,emit:(_,m)=>events.push(m)},
  pendingLines:[],immersion:{choices(){},bind(){}},visualIdentity:'123|639000000000000001',latest:0,
  targetLanguage:()=> 'zh',requestOptions:()=>({}),baseOptions:()=>({}),localTranslation:()=>'',embedCached:()=>{},
  chainTranslate:()=>new Promise(resolve=>pending.push(resolve))
 });
 const old=reader.message({id:4,text:first.text});
 await reader.message({type:'translateGuard',text:first.text,visibleSerial:4});
 bridge.die();reader.event(r.events.at(-1));r.tick(1000);r.bridge.say(first);
 const fresh=reader.message({id:4,text:first.text});
 pending[2]({text:'新译文'});
 assert.equal((await fresh).replies.at(-1).args[1],'新译文');
 pending[0]({text:'过期译文'});pending[1]({text:'过期补译'});
 assert.deepEqual((await old).replies,[]);
 assert.deepEqual(painted,['新译文']);
 assert.ok(!events.some(m=>m.method==='deliverBackfill'));
});

test('a reloaded reader can restore only a confirmed line from its live game and cannot inherit a pending request',async t=>{
 const r=setup(t);r.bridge.say(first);
 const {h,target}=r,gal={state:{...target,...h.state},process:{exitCode:null},hooks:h,preferences:{}};
 const reader=Object.assign(Object.create(Reader.prototype),{gal,root,runtime:{libraryOnly:()=>false,learning:()=>({status:()=>({})})},
  active:()=>true,emit(){},latest:0,requestOptions:()=>({}),targetLanguage:()=> 'zh',localTranslation:()=>'',embedCached:()=>{}});
 const load=async()=> (await reader.message({type:'loadGalPreferences'})).replies.find(m=>m.method==='galStatus').args[0];
 const pending=Promise.withResolvers();reader.translate=()=>pending.promise;
 const old=reader.message({id:7,text:first.text});
 assert.ok(reader.attach({pid:8,hwnd:'987'}).attached);
 assert.equal((await load()).hookSource,first.text);
 pending.resolve('过时的回复');assert.deepEqual((await old).replies,[]);
 for(const changed of [{gameStarted:'639000000000000002'},{hookSequence:0},{hookSourceOrigin:'history'},{hookSourcePreview:true},{error:'READER_NATIVE_EXITED'}]){
  gal.state={...target,...h.state,...changed};assert.equal((await load()).hookSource,null,JSON.stringify(changed));
 }
 // The game's first line can arrive before its window is bound; it is not sent again.
 gal.state={...target,...h.state,bound:false};
 assert.equal((await load()).hookSource,first.text);
 for(const letGo of ['unbinding','rebinding','retiredWindow']){
  gal[letGo]={};assert.equal((await load()).hookSource,null,letGo);delete gal[letGo];
 }
 gal.state={...target,...h.state};h.skipHeld(true);r.bridge.say(second);
 assert.equal((await load()).hookSource,null);
 h.skipHeld(false);r.bridge.die();assert.equal((await load()).hookSource,null);
});
test('a new live line or a disconnect during a preferences read wins over the delayed restore callback',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../web/reader/bootstrap.js'),'utf8')
  .replace(/^import .+;\r?\n/gm,'').replace("await import('./word-status.js')","await Promise.resolve()");
 const {NOTICE:coverExclusiveNotice}=await import('../web/cover-exclusive-notice.js');
 const values=[],status={},reply=Promise.withResolvers(),loading=Promise.withResolvers();
 let receive;
 const internal={transformCallback(fn){receive=m=>fn({payload:m});return 1;},async invoke(command,args){
  if(command!=='service')return {};
  const {request:r}=args;
  if(r.message?.type==='loadGalPreferences'){loading.resolve();return reply.promise;}
  return r.action==='home'?{preferences:{}}:{};
 }};
 class Storage{setItem(){}}
 const noop=()=>{},window={__TAURI_INTERNALS__:internal,__megulitChinese:{galStatus(m){if('hookSource' in m)values.push(m.hookSource);}}};
 const context={window,Storage,localStorage:new Storage(),modules:[],document:{querySelector:()=>status,documentElement:{style:{setProperty(){}}},body:{}},
  MutationObserver:class{observe(){}},addEventListener:noop,dispatchEvent:noop,installHostRegions:noop,installGameUiScan:noop,warmFonts:noop,coverExclusiveNotice,
  installLookupDismiss:noop,installLearningNotice:noop,installPermissionCard:noop,installHostTransport:noop,withOldNames:v=>v,restoreState:noop,onStateChange:noop,hostRegionMessage:v=>v};
 const boot=vm.runInNewContext('(async()=>{"use strict";'+source+'})()',context);
 await loading.promise;
 receive({type:'hook',hookSource:null,hookActive:false});
 receive({type:'hook',hookSource:second.text,hookSequence:1});
 reply.resolve({replies:[{method:'galStatus',args:[{type:'restore',hookSequence:1,hookSource:first.text}]}]});
 await boot;assert.equal(window.__MEGULIT_READER_READY__,true,status.textContent);
 assert.deepEqual(values,[null,second.text]);
});
test('a delayed source already queued for delivery cannot overwrite a newer bridge even with the same line number',t=>{
 const r=setup(t),old={...first,bridgeSerial:r.h.serial};
 r.bridge.die();r.tick(1000);r.bridge.say(third);r.events.length=0;
 r.h.deliverSource(first.text,'live','text',1,old);
 r.h.emitSource(first.text,'live','text',1,old);
 assert.deepEqual(r.shown(),[]);
});

test('losing a hook withdraws placed hit boxes, then identical geometry is published again',t=>{
 const {GalNative}=require('../core/gal-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
 const r=setup(t),out=[];
 const g=Object.assign(Object.create(GalNative.prototype),{hooks:r.h,preferences:r.prefs,state:r.target,
  controller:{apply(){}},send(){},onEvent(){},placement:new OverlayPlacement({send:m=>out.push(m)})});
 g.placement.configure(r.prefs,r.target);
 const boxes={type:'hookCharRects',engine:'krkr',hidden:true,line:1,text:'空',sw:800,sh:600,rects:[[80,420,24,24]]};
 g.hookEvent(boxes);r.bridge.die();g.hookEvent(r.events.at(-1));g.hookEvent(boxes);
 assert.deepEqual(out.filter(m=>m.type==='textPlace').map(m=>m.clear?'clear':m.text),['空','clear','空']);
});
test('a live connection without new dialogue reports the existing timeout and accepts a later verified redraw',t=>{
 const r=setup(t);
 r.bridge.say(first);r.bridge.die();r.tick(1000);
 const beat=()=>r.bridge.say({type:'hookHeartbeat',processAttached:true,streamSelected:true,receivedText:true});
 for(let i=0;i<4;i++){beat();r.tick(10000);}
 assert.equal(r.h.state.hookReselectState,'timedOut');assert.equal(r.h.state.receivedText,false);
 r.bridge.say(third);
 assert.equal(r.h.state.hookSource,third.text);assert.equal(r.h.state.hookReselectState,'recovered');
 assert.equal(r.children.length,2);
});
