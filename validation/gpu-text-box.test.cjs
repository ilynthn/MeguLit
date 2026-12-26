// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 a Direct3D 11 game nobody calibrated: its text is drawn from the game's own glyph sheet. The GPU layer could not read the
   sheet's quads (native/gpuhide/selftest/host.cpp d3d11-index), and once it could, the reader's line stayed over the game's menu, the
   markup of a reading and the pieces of a wave dash were drawn as characters. The learner's half is native/gpuhide/selftest/redraw.cpp. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const {seededFor}=require('./helpers/kirikiri-seeded.cjs');
const KEYS={hide:['gpuIndexRead','gpuDrawBatches','gpuHoldLine','gpuFollowText','gpuPageAdds','gpuTargetMap','twoDotLine'],source:['bracketRuby','boxLineWave']};
function game(profile){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gpu-text-box-')),events=[];
 const hook=new HookNative({native:dir,hook:dir,logs:dir},e=>events.push(e),()=>{},()=>1000);clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};
 hook.profile=profile;return {hook,events};
}
const uncalibrated=()=>Profiles.profileFor({engine:'unknown',exe:'C:/g/game.exe'});

test('on for a game nobody calibrated; a seeded game and the kernel tell the bridge nothing',t=>{
 const {hook}=game(uncalibrated());t.after(()=>hook.stop());
 const told=p=>{hook.profile=p;const b=hook.bridgeProfile();return Object.values(KEYS).flat().filter(k=>b[k]===true);};
 assert.deepEqual(told(uncalibrated()),Object.values(KEYS).flat());
 for(const p of [Profiles.apply(Profiles.profileFor({}),{},'test'),...['kirikiri','nscripter','bgi','siglus'].map(seededFor)])assert.deepEqual(told(p),[]);
});

test('the reader\'s line goes and comes back with the game\'s text box, and no line is taken for art meanwhile',async t=>{
 const {hook:h,events}=game(uncalibrated()),child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();
 t.after(()=>{h.process=null;h.stop();});
 for(const f of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(h.folder,f),'test');
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 h.spawn=()=>child;h.wanted=true;const target={pid:424243,hwnd:'123',name:'game.exe',started:'1797256526000'};h.target=target;
 h.preferences={hookHide:true,hookProfile:'custom',hookAutoStart:true,bindEnabled:true};
 h.windowState={bound:true,gameProcessId:424243,gameHwnd:'123',processName:'game.exe',gameStarted:'1797256526000',clientWidth:1280,clientHeight:720};
 h.start(target);
 for(const visible of [false,true])child.stdout.write(JSON.stringify({type:'hookGpuBox',visible})+'\n');
 await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(events.filter(e=>e.type==='hookDialog').map(e=>[e.engine,e.visible,e.settled]),[['gpu',false,true],['gpu',true,true]]);
 assert.notEqual(h.engineDialog,true,'the window state of an engine is left alone');
});

test('a reading in brackets belongs to its word, the pieces of a wave dash are read as the dash',t=>{
 const on=game(uncalibrated()).hook,off=game(Profiles.apply(Profiles.profileFor({}),{},'test')).hook;t.after(()=>{on.stop();off.stop();});
 const {extractSourceRuby,bracketRuby}=require('../core/source-ruby.cjs');
 assert.deepEqual(extractSourceRuby(bracketRuby('[躰*カラダ]ガ‥‥[1*2]')),{text:'躰ガ‥‥[1*2]',ruby:[['躰','カラダ']]});
 assert.equal(on.stripHookAnnotations('[躰*カラダ]ガ♪└─┐└┐'),'躰ガ♪～～～～～');
 for(const text of ['[躰*カラダ]ガ♪└─┐└┐','└ 一つだけ'])assert.equal(off.stripHookAnnotations(text),text);
});

/* 2026-12-25 实机（OpenGL 小说，回标题后接着玩）：文字框不在的时候场景检查还拿标题画面当底子，接着玩的那一页一出来就被当成盖在台词上的页面，
   下一句没读，屏上又冒出旧句 */
test('显卡层说文字框不在，场景检查就知道；框回来以后不再拿中间的画面去比',()=>{
 const {GalNative}=require('../core/gal-native.cjs');
 const sent=[],gal=Object.assign(Object.create(GalNative.prototype),{send:m=>sent.push(m),artScan(){},onEvent(){}});
 const h=gal.hooks=new HookNative({},m=>gal.visualEvent(m));h.trace=()=>{};
 const last=()=>sent.filter(m=>m.type==='visualActivity').at(-1),box=visible=>gal.visualEvent({type:'hookDialog',engine:'gpu',visible,settled:true,reason:'window'});
 box(false);assert.equal(last()?.covered,true);gal.visualEvent({choiceGroup:true});assert.equal(last().covered,true,'标题上的按钮不算文字框回来');
 box(true);assert.equal(last().covered,undefined);assert.equal(last().paused,false);
 box(false);gal.visualEvent({type:'bound',bound:true});box(true);assert.equal(last().covered,undefined,'换一个游戏从头来');
 gal.visualEvent({type:'hookDialog',engine:'kirikiri',visible:false});assert.equal(last().covered,undefined,'别的引擎照旧');
 clearTimeout(gal.artScanTimer);
});
