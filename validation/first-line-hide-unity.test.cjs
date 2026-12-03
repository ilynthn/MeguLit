// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203a): the first line of a new work stayed in the original under the reader's line in
   魔法少女ノ魔女裁判 and 星空鉄道とシロの旅. hook-events of that run: the dialogue stream is found, then at once
   `render mode switched in place embed -> read`, `check baseline …`, and 2 s later `preflight give way capped at 2000 ms: hiding and
   replacement restored`. That pause is 新作品自动校准: it shows the original to measure it. A Unity window's DC keeps the picture of
   its first read (#1674), so the automatic read measured nothing, and these hides act when the game sets a line's text, so the
   line set during the pause stayed. The real HookNative, HookControl and GameStyleSync run here; only the bridge process and the
   probe process are not started. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs'),{HookControl}=require('../core/hook-control.cjs'),{GameStyleSync}=require('../core/game-style-sync.cjs'),Profiles=require('../core/profiles/index.cjs');
const FIRST='桜羽エマは周囲の悪意に耳を塞ぎたかった。',SECOND='けれど囚人のように見えない鎖で繋がれ、それすらも許されない。';
function rig(t,input){
 t.mock.timers.enable({apis:['setTimeout']});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-first-line-'));fs.writeFileSync(path.join(dir,'GameStyleProbe.exe'),'fixture');
 let now=1000;const events=[],bridge=[],hooks=new HookNative({native:dir,hook:dir,logs:path.join(dir,'logs')},m=>events.push(m),()=>{},()=>now);
 clearInterval(hooks.timer);hooks.trace=()=>{};hooks.send=v=>bridge.push(v);
 hooks.state={...hooks.state,hookActive:true,receivedText:true,hookThreads:[{id:'s:1',selected:true,embeddable:true,name:'TMP_Text',code:'EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY'}]};
 hooks.profile=Profiles.profileFor(input);
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>child.emit('exit',0);
 const state={bound:true,gameProcessId:123,gameStarted:'1',gameHwnd:'456',coverEnabled:true},style=new GameStyleSync({native:dir,config:dir},m=>events.push(m),()=>child);
 const host={hooks,styleSync:style,state,preferences:{hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook',autoGameStyle:true},onEvent:m=>events.push(m),notify(){},send(){},placement:{current:null}};
 // GalNative.save hands the saved preferences to the hook layer; the controller's start() relies on that.
 host.save=p=>{host.preferences=p;hooks.configure(p,state);};
 const control=new HookControl(host,()=>now);
 Object.assign(hooks,{ownTextFn:()=>false,compositedFn:()=>false,process:{stdin:{writable:false}},pid:123,started:'1'});
 hooks.configure(host.preferences,state);style.configure(host.preferences,state);
 t.after(()=>{control.finishStyleSync(false,true);style.stop();child.stdout.end();child.stdin.end();fs.rmSync(dir,{recursive:true,force:true});});
 const line=text=>{now+=1600;hooks.emitSource(text,'live');style.observe(text);control.source(text);};
 /* what the player sees: the bridge hides a line while its last switch is 'enable'; the reader steps aside on gameStyleReveal */
 const hiding=()=>bridge.filter(v=>v.type==='enable'||v.type==='disable').at(-1)?.type==='enable';
 const aside=()=>events.filter(m=>'gameStyleReveal' in m).at(-1)?.gameStyleReveal===true;
 return {hooks,control,style,events,bridge,line,hiding,aside,tick:ms=>{now+=ms;t.mock.timers.tick(ms);}};
}
const unityWorks=[
 ['魔法少女ノ魔女裁判',{exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'},'magical-girl-witch-trials'],
 ['星空鉄道とシロの旅',{exeSha256:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9'},'hoshizora-tetsudou-to-shiro-no-tabi'],
 ['a Unity game without a Seed',{engine:'unity'},null],
];
for(const [name,input,gameKey] of unityWorks){
 test(name+': the dialogue stream of a new work is found and its first line is hidden, the hide is never paused',t=>{
  const r=rig(t,input);if(gameKey)assert.equal(r.hooks.profile.gameKey,gameKey);assert.equal(r.hooks.profile.engine,'unity');
  r.bridge.length=0;r.control.start('embed',true); // HookControl.apply: an embeddable stream appeared, 隐藏原文 on
  assert.equal(r.hiding(),true,'hiding is on before the first line');
  r.line(FIRST);
  assert.equal(r.hiding(),true,'the first line is hidden');assert.equal(r.aside(),false,'the reader draws the first line');
  assert.deepEqual(r.bridge.filter(v=>v.type==='disable'),[],'the bridge was never told to let a line through');
  r.tick(2500);r.line(SECOND);
  assert.equal(r.hiding(),true);assert.equal(r.control.styleCalibration,false);
  assert.equal(r.events.some(m=>['revealing','sampling','measuring'].includes(m.gameStyleState)),false,'no automatic calibration ran');
 });
 test(name+': a hide that was already on is not paused when the first line of a new work arrives',t=>{
  const r=rig(t,input);r.control.start('embed',true);r.control.styleCalibrationIdentity='';
  r.line(FIRST);
  assert.equal(r.hiding(),true);assert.equal(r.aside(),false);assert.equal(r.control.styleCalibration,false);
 });
 test(name+': switching 隐藏 back on does not show a line first',t=>{
  const r=rig(t,input);r.control.start('embed',true);r.line(FIRST);
  r.control.host.state.coverEnabled=false;r.control.modeChanged();r.control.host.state.coverEnabled=true;r.control.modeChanged();
  assert.equal(r.hooks.preflight,false);
 });
}
test('a game whose window the automatic read can see still calibrates a new work on its first line (CLANNAD, SiglusEngine)',t=>{
 const r=rig(t,{exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'});assert.equal(r.hooks.profile.gameKey,'clannad');
 r.control.start('embed',true);
 assert.equal(r.control.styleCalibration,true,'新作品自动校准 began');assert.equal(r.hiding(),false,'the original is shown to be measured');
 r.line(FIRST);assert.equal(r.aside(),true,'the reader steps aside while the original is measured');
});
test('新作品自动校准 switched off by the user: no pause on any engine',t=>{
 const r=rig(t,{exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'});r.control.host.preferences.autoGameStyle=false;
 r.control.start('embed',true);r.line(FIRST);
 assert.equal(r.hiding(),true);assert.equal(r.aside(),false);
});
test('the profile key: on by default, off for the Unity engine layer and what inherits it',()=>{
 assert.equal(Profiles.profileFor({}).capture.automaticRead,true);
 assert.equal(Profiles.profileFor({engine:'kirikiri'}).capture.automaticRead,true);
 assert.equal(Profiles.profileFor({engine:'unity'}).capture.automaticRead,false);
 assert.equal(Profiles.profileFor({exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'}).capture.automaticRead,false);
});
