// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 ファタモルガーナの館（海市蜃楼之馆），全新装好后的第一次启动：后台停了 20 秒，页面等一条日志的回话没等到，停在
   loading:embed-layout 11 分钟；原文已经藏了，框里什么都没有。这里断言：回话不来页面照样加载完；页面没好时游戏的字留着；
   页面停住了会重新加载。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ready-gate-'));
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;
fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
const {Runtime}=require('../services/runtime.cjs'),{HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5}));

async function boot(answer){
 const names=await import('../web/reader/storage-names.js'),status={textContent:''},values=new Map(),sent=[],loaded=[];
 class Storage{get length(){return values.size;}key(i){return [...values.keys()][i];}getItem(k){return values.get(k)||null;}setItem(k,v){values.set(k,String(v));}}
 const internal={transformCallback:()=>1,invoke:(command,args)=>{const r=args?.request;if(r?.action==='reader_health'){sent.push(r);return answer(r);}
  return Promise.resolve(command!=='service'?null:r.action==='home'?{preferences:{}}:r.action==='reader_bootstrap'?{native:{},engines:{}}:r.action==='ui_state'?{}:{saved:true});}};
 const window={__TAURI_INTERNALS__:internal,addEventListener(){}},nothing=()=>{};
 const document={addEventListener(){},querySelector:s=>s==='.megulit-selection-card'?null:status,createElement:()=>({}),head:{append(s){loaded.push(s.src);setImmediate(()=>s.onload());}},documentElement:{style:{setProperty(){}}},body:{}};
 const source=fs.readFileSync(path.join(__dirname,'../web/reader/bootstrap.js'),'utf8').replace(/^import .+;\r?\n/gm,'').replace("await import('./word-status.js')",'await Promise.resolve()');
 const context={window,document,localStorage:new Storage(),Storage,modules:['one','two','three'],...names,installGameUiScan:nothing,warmFonts:()=>0,coverExclusiveNotice:'',installHostTransport:nothing,installLookupDismiss:nothing,installLearningNotice:nothing,
  installPermissionCard:nothing,hostRegionMessage:m=>m,installHostRegions:nothing,MutationObserver:class{observe(){}},setTimeout,clearTimeout,addEventListener(){},removeEventListener(){},dispatchEvent(){},Response,URL};
 vm.runInNewContext('(async()=>{"use strict";'+source+'})()',context);
 for(let i=0;i<200&&!window.__MEGULIT_READER_READY__;i++)await new Promise(r=>setTimeout(r,5));
 return {ready:window.__MEGULIT_READER_READY__===true,sent,loaded,status:status.textContent};
}
test('the page finishes loading when no answer to its own log notes ever comes',async()=>{
 const r=await boot(()=>new Promise(()=>{}));
 assert.deepEqual(r.loaded,['modules/one.js','modules/two.js','modules/three.js']);
 assert.equal(r.ready,true,r.status);
 assert.deepEqual(r.sent.map(m=>m.phase),['loading:one','loading:two','loading:three','ready']);
 assert.deepEqual(r.sent.map(m=>m.order),[1,2,3,4],'numbered: requests overtake each other');
});

function live(){const events=[],rt=new Runtime(root,(event,data)=>events.push([event,data]));return {rt,events};}
test('a note that was overtaken does not take a ready page back; the page loaded after it counts again',async()=>{
 const {rt}=live();
 await rt.readerHealth({phase:'ready',page:1000,order:4});
 await rt.readerHealth({phase:'loading:three',page:1000,order:3});
 assert.equal(rt.readerReady,true);
 await rt.readerHealth({phase:'loading:one',page:2000,order:1});
 assert.equal(rt.readerReady,false);
});
test('a page that stands at one module is loaded again, twice at most; one that goes on or is up is left alone',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {rt,events}=live(),reloads=()=>events.filter(([e])=>e==='reader-reload').length,wait=()=>{t.mock.timers.tick(20000);t.mock.timers.tick(5000);};
 rt.readerHealth({phase:'loading:one'});t.mock.timers.tick(19000);
 rt.readerHealth({phase:'loading:two'});t.mock.timers.tick(19000);
 assert.equal(reloads(),0,'it goes on');
 t.mock.timers.tick(1000);t.mock.timers.tick(5000);assert.equal(reloads(),1);
 rt.readerHealth({phase:'loading:one'});wait();assert.equal(reloads(),2);
 rt.readerHealth({phase:'loading:one'});wait();assert.equal(reloads(),2);
 rt.readerHealth({phase:'ready'});wait();wait();assert.equal(reloads(),2);
});

/* a hook bridge that takes everything and says nothing */
function hooks(t){const at=name=>{const d=path.join(root,name);fs.mkdirSync(d,{recursive:true});return d;},native=at('native'),hook=at('hook');
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:{write:()=>true,on(){}},kill(){}});
 const h=new HookNative({native,hook,logs:at('logs')},()=>{},()=>child);clearInterval(h.timer);t.after(()=>{try{h.stop?.();}catch{}});return h;}
for(const [name,input] of [['ファタモルガーナの館',{engine:'kirikiri',title:'ファタモルガーナの館',name:'fata_jp.exe'}],['a BGI game',{engine:'bgi'}],['a YU-RIS game',{engine:'yuris'}],['an AliceSoft game',{engine:'alicesoft'}],['an NScripter game',{engine:'nscripter'}]])
 test(name+': its text is hidden only while the reader page is up',t=>{
  const h=hooks(t);
  h.setProfile(Profiles.profileFor(input),input);h.ownTextFn=()=>true;let up=false;h.readerPageReady=()=>up;
  /* measured already: a calibration keeps the original for reasons of its own */Object.defineProperty(h,'layoutWaits',{value:false});
  const prefs={hookAutoStart:true,bindEnabled:true,hookHide:true,hookProfile:'embed',textRenderer:'custom'},state={bound:true,coverEnabled:true,gameProcessId:process.pid,gameStarted:'1234567890123',gameHwnd:'1',processName:'game'};
  const hides=()=>[h.enabled===true,h.hidingWanted===true,h.sourceHideWanted()>0];
  h.configure(prefs,state);
  assert.deepEqual(hides(),[false,false,false],'nobody draws the line: the game keeps it');
  up=true;h.reapplyConfig();assert.equal(h.enabled,true,'the page is up');
  up=false;h.reapplyConfig();assert.deepEqual(hides(),[false,false,false],'the page loads again: given back');
 });
