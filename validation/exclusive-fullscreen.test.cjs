// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 穢翼のユースティア（秽翼的尤斯蒂娅），Alt+Enter 切到独占全屏：游戏盖住了阅读层，原文又一直藏着，屏幕上一个字都没有。
   这里断言：被盖住时每个引擎都把原文还给游戏，出来再藏；提示每次启动说一次，中英日都有。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-exclusive-')),was={root:process.env.MEGULIT_ROOT,work:process.env.MEGULIT_WORK};
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;
const {Reader}=require('../services/reader.cjs'),{HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
test.after(()=>{for(const [k,v] of [['MEGULIT_ROOT',was.root],['MEGULIT_WORK',was.work]])if(v===undefined)delete process.env[k];else process.env[k]=v;fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});

/* the reader with a game bound, its page up and the bridge's messages coming in */
function playing(t,input,{coverFrame=false}={}){
 const at=name=>{const d=path.join(root,name);fs.mkdirSync(d,{recursive:true});return d;},native=at('native'),hook=at('hook');
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:{write:()=>true,on(){}},kill(){}});
 const h=new HookNative({native,hook,logs:at('logs')},()=>{},()=>child);clearInterval(h.timer);t.after(()=>{try{h.stop?.();}catch{}});
 h.setProfile(Profiles.profileFor(input),input);h.ownTextFn=()=>true;Object.defineProperty(h,'layoutWaits',{value:false});
 const told=[],reader=Object.assign(Object.create(Reader.prototype),{root,gamePid:7,gameBirth:'1',immersion:null,emit:(e,d)=>{if(e==='cover-exclusive')told.push(d);},logVisibility(){},syncDialogSurface(){},
  runtime:{readerReady:true,config:()=>({}),emit(){},services:()=>({gameEvent:async()=>{}}),readerInput(){}},gal:{hooks:h,preferences:{coverFrame},state:{coverEnabled:true}},active:()=>true});
 const source=fs.readFileSync(path.join(__dirname,'../services/reader.cjs'),'utf8'),gate=/hooks\.readerPageReady=\(\)=>([^;]+);/.exec(source)[1];
 h.readerPageReady=new Function('return ()=>'+gate).call(reader);
 h.configure({hookAutoStart:true,bindEnabled:true,hookHide:true,hookProfile:'embed',textRenderer:'custom'},{bound:true,coverEnabled:true,gameProcessId:process.pid,gameStarted:'1234567890123',gameHwnd:'1',processName:'game'});
 return {h,reader,told,covers:on=>Reader.prototype.event.call(reader,{type:'coverExclusive',on})};
}
for(const [name,input] of [['穢翼のユースティア',{engine:'bgi',title:'穢翼のユースティア',name:'BGI.exe'}],['a KiriKiri game',{engine:'kirikiri'}],['a YU-RIS game',{engine:'yuris'}],['an NScripter game',{engine:'nscripter'}],['an AliceSoft game',{engine:'alicesoft'}]])
 test(name+': covered by exclusive full screen the game shows its own text; back in its window it is hidden again',t=>{
  const {h,covers}=playing(t,input);assert.equal(h.enabled,true);
  covers(true);assert.deepEqual([h.enabled,h.hidingWanted===true,h.sourceHideWanted()>0],[false,false,false]);
  h.reapplyConfig();assert.equal(h.enabled,false,'it stays so while the game covers the reader');
  covers(false);assert.equal(h.enabled,true);
 });

test('the main window is told once per start of a game, and only if the reader was on show',t=>{
 const {reader,told,covers}=playing(t,{engine:'bgi'});
 covers(true);covers(false);covers(true);assert.deepEqual(told,[{frame:false,run:'7|1'}]);
 covers(false);reader.gamePid=8;reader.gameBirth='2';covers(true);assert.deepEqual(told.map(d=>d.run),['7|1','8|2']);
 covers(false);reader.gamePid=9;reader.gal.state.coverEnabled=false;covers(true);assert.equal(told.length,2,'Alt+H: the player put the reader away');
});

test('the notice is said when the player is back at MeguLit, in three languages, once for each start',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../web/cover-exclusive-notice.js'),'utf8').replace(/export /g,'');
 for(const [lang,says] of [['zh',/独占全屏.*窗口或无边框.*原位显示/],['en',/exclusive full screen.*windowed or borderless.*in place/],['ja',/排他フルスクリーン.*ウィンドウかボーダーレス.*元の位置/]]){
  const waits=[],said=[];let heard;
  new Function('window','document','addEventListener','opts',src+';listenCoverExclusive(opts);')({__TAURI_INTERNALS__:{transformCallback:f=>(heard=f,1)}},{hasFocus:()=>false},(_,f)=>waits.push(f),{invoke:async()=>{},toast:m=>said.push(m),locale:()=>lang});
  const back=()=>waits.splice(0).forEach(f=>f()),one={payload:{frame:false,run:'7|1'}};
  heard(one);heard(one);assert.deepEqual(said,[]);back();heard(one);back();
  assert.equal(said.length,1);assert.match(said[0],says);
  heard({payload:{frame:false,run:'8|2'}});back();assert.equal(said.length,2);
 }
});
