// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203d, main a3908b1 + #1726, 魔法少女ノ魔女裁判 new game on fresh data): no line of the game
   was hidden, from the first on, until a manual 校准当前句 was saved. hook-events of that run, at the title screen, before any line:
     12:45:47.954 render mode switched in place custom -> embed
     12:45:47.955 check unverified 隐藏已开启，约 3 秒后从下一句开始生效
     12:45:47.957 stream from the Seed call site Naninovel:RevealableText.SetTextValue …
     12:45:49.377 render mode switched in place embed -> read
     12:45:49.378 replacement disabled; reason=reader-profile; selected=7ffbbdea7510:49d036:0
   and read from then on. No line of the controller stands between the two switches: it was not the controller that went to read.
   'reader-profile' is what the hook layer tells the bridge when the saved settings say hookProfile 'read' (core/hook-native.cjs).
   The reader page keeps a copy of the settings, the route among them, and sends the whole copy when it saves (galConfigure). This
   game's dialogue stream is given by its Seed, so the hide is switched on at the title screen, while the page is still applying the
   new work's settings; its save, with the copy from before the switch, put 'read' back behind the controller.
   The real HookNative, HookControl, GameStyleSync, GalNative.save and the reader service's message handler run here; only the bridge
   process is not started. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs'),{HookControl}=require('../core/hook-control.cjs'),{GameStyleSync}=require('../core/game-style-sync.cjs'),{GalNative,cleanGal}=require('../core/gal-native.cjs'),Profiles=require('../core/profiles/index.cjs'),{Reader}=require('../services/reader.cjs');
const FIRST='――ここは牢獄だ。',SECOND='桜羽エマは周囲の悪意に耳を塞ぎたかった。';
const STORY={id:'7ffbbdea7510:49d036:0',selected:true,embeddable:true,name:'Naninovel:RevealableText.SetTextValue',code:'EHMXF2@Elringus.Naninovel.Runtime:Naninovel.UI:RevealableText:SetTextValue:1:JIT:UNITY'};

function rig(t,input){
 t.mock.timers.enable({apis:['setTimeout']});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-page-save-route-'));fs.writeFileSync(path.join(dir,'GameStyleProbe.exe'),'fixture');
 let now=1000;const events=[],bridge=[],hooks=new HookNative({native:dir,hook:dir,logs:path.join(dir,'logs')},m=>events.push(m),()=>{},()=>now);
 clearInterval(hooks.timer);hooks.trace=()=>{};hooks.send=v=>bridge.push(v);
 hooks.state={...hooks.state,hookActive:true,receivedText:false,hookThreads:[STORY]};hooks.profile=Profiles.profileFor(input);
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>child.emit('exit',0);
 const state={bound:true,gameProcessId:123,gameStarted:'1',gameHwnd:'456',coverEnabled:true,processAttached:true},style=new GameStyleSync({native:dir,config:dir},m=>events.push(m),()=>child);
 /* the settings of a new user: hiding wanted, the route still 'read' until a stream that can be hidden is there */
 const preferences=cleanGal({hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook',autoGameStyle:true,gameProcess:'manosaba'});
 /* GalNative with its real save(): the controller and the page both save through it */
 const host=Object.assign(Object.create(GalNative.prototype),{hooks,styleSync:style,state,preferences,folder:dir,stopped:false,onEvent:m=>events.push(m),notify(){},send(){},placement:{current:null,configure(){}}});
 const control=host.controller=new HookControl(host,()=>now);control.running=true;control.plan='read';
 Object.assign(hooks,{ownTextFn:()=>false,compositedFn:()=>false,process:{stdin:{writable:false}},pid:123,started:'1'});
 hooks.configure(preferences,state);style.configure(preferences,state);
 t.after(()=>{control.finishStyleSync(false,true);style.stop();child.stdout.end();child.stdin.end();fs.rmSync(dir,{recursive:true,force:true});});
 const reader={active:()=>true,gal:host};
 return {host,hooks,control,bridge,events,
  /* the page's copy of the settings, as it stands at this moment (web/reader/modules/gal.js keeps the whole object) */
  pageCopy:()=>({...host.preferences}),
  pageSaves:settings=>Reader.prototype.message.call(reader,{type:'galConfigure',settings}),
  pagePreviews:settings=>Reader.prototype.message.call(reader,{type:'galPreview',settings}),
  line:text=>{now+=1600;hooks.emitSource(text,'live');style.observe(text);control.source(text);},
  tick:ms=>{now+=ms;t.mock.timers.tick(ms);},
  /* what the player sees: the bridge hides a line while its last switch is 'enable' */
  hiding:()=>bridge.filter(v=>v.type==='enable'||v.type==='disable').at(-1)?.type==='enable',
  switchedOff:()=>bridge.filter(v=>v.type==='disable').map(v=>v.reason)};
}
const MANOSABA={exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'};

test('魔法少女ノ魔女裁判, new game: the page saves its settings after the hide was switched on at the title screen; the lines stay hidden',async t=>{
 const r=rig(t,MANOSABA);assert.equal(r.hooks.profile.gameKey,'magical-girl-witch-trials');
 const before=r.pageCopy();assert.equal(before.hookProfile,'read'); // the page's copy at 12:45:47.9, the route not yet embed
 r.bridge.length=0;r.control.start('embed',true);                     // 12:45:47.954 the Seed gave the story stream
 assert.equal(r.hiding(),true,'hiding is on at the title screen');assert.equal(r.host.preferences.hookProfile,'embed');
 r.tick(1400);
 await r.pageSaves({...before,japaneseSize:30});                      // 12:45:49.377 the page saves the new work's settings
 assert.equal(r.host.preferences.japaneseSize,30,'the page\'s own setting is saved');
 assert.equal(r.hiding(),true,'hiding is still on after the page saved');
 assert.equal(r.host.preferences.hookProfile,'embed','the route is still the controller\'s');
 r.line(FIRST);assert.equal(r.hiding(),true,'the first line is hidden');
 r.tick(3000);r.line(SECOND);assert.equal(r.hiding(),true,'the second line is hidden');
 assert.deepEqual(r.switchedOff(),[],'the bridge was never told to stop replacing');
});

test('the other ways the page hands settings over keep the route as well (preview)',async t=>{
 const r=rig(t,MANOSABA),before=r.pageCopy();
 r.bridge.length=0;r.control.start('embed',true);
 await r.pagePreviews({...before,japaneseSize:28});
 assert.equal(r.hiding(),true);assert.deepEqual(r.switchedOff(),[]);
});

test('the controller still changes the route: stopping the hide from the panel goes to read',t=>{
 const r=rig(t,MANOSABA);r.control.start('embed',true);assert.equal(r.hiding(),true);
 r.control.start('read');
 assert.equal(r.host.preferences.hookProfile,'read');assert.equal(r.hiding(),false);
});
