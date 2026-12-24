// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 1225 row 14/17, KiriKiri 2 without KAG (a free engine sample with our own ten-line script, under Wine): the hook left the game's dialogue
   out (MeguLit_DRAWSKIP) because the hide probe stayed on after the stream was hide-only, while the hide itself waited for the layout
   calibration; the game drew nothing and the reader stepped aside for it, so no Japanese was on screen. And the reader's wait for a game
   that draws again (handedBack) is for a hook that leaves text out at the source only, and ends when the layout learner gives up. */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookControl}=require('../core/hook-control.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const Profiles=require('../core/profiles/index.cjs');
const {live}=require('./helpers/engine-body-live.cjs');

function control(){
 const probes=[];let t=0;
 const h={state:{bound:true,coverEnabled:true,gameProcessId:272,gameStarted:'639337285380692740'},preferences:{hookProfile:'read',hookHide:true,hookAutoStart:true,autoGameStyle:true,hookFast:true},
  hooks:{preflight:false,enabled:false,state:{hookThreads:[]},configure(){},trace(){},select(){},probeHide(on){probes.push(on);this.probing=on;}},
  styleSync:{latest:null,status(){},request(){},begin(){}},send(){},save(p){h.preferences=p;},notify(){},onEvent(){}};
 const c=new HookControl(h);c.now=()=>t;c.plan='read';c.running=true;
 return {h,c,probes};
}
test('the hide probe ends once the selected stream is hide-only: the replacement switch decides from then on',()=>{
 const {h,c,probes}=control();
 h.hooks.state.hookThreads=[{id:'51bbbb:0:21',name:'KiriKiri2',sample:'私は少し笑って頭を下げた。',selected:true,embeddable:false,drawSkipped:0}];c.apply();
 assert.deepEqual(probes,[true],'probe on while the stream is read-only');
 h.hooks.state.hookThreads=[{id:'51bbbb:0:21',name:'KiriKiri2',sample:'電車はいつもより混んでいた。',selected:true,embeddable:true,hideOnly:true,drawSkipped:1}];c.apply();
 assert.equal(c.plan,'embed');
 assert.equal(probes.at(-1),false,'probe off: '+JSON.stringify(probes));
 assert.equal(h.hooks.probing,false);
});

/* an engine whose own stream says the line (MeguLitBody, core/engine-body.cjs ownStream): a probe started on another stream that read the
   same text ends once that stream is there, as for any embeddable stream */
test('the probe of another stream ends once the engine side\'s own stream is there (Silky\'s)',()=>{
 const probes=[],other={id:'1:2:0',code:'ENHQ4@1000:game.exe',name:'EmbedOther',embeddable:true,sample:'朝が来た。',selected:true},
  own={id:'9:0:0',code:'HVXN0@2000:hook.dll',name:'MeguLitBody',embeddable:true,hideOnly:true,sample:'朝が来た。'};
 const hooks=Object.assign(Object.create(HookNative.prototype),{profile:Profiles.profileFor({engine:'silky',exe:'game.exe',layoutReady:'silky'}),profileInput:{},
  state:{hookThreads:[other]},gamePid:()=>1,configure(){},select(){},probeHide(on){probes.push(on);this.probing=on;}});
 const state={bound:true,coverEnabled:true,processName:'game'};
 const c=new HookControl({state,hooks,preferences:{hookAutoStart:true,hookHide:true,hookProfile:'read'},send(){},notify(){},save(p){this.preferences=p;}});
 c.running=true;c.apply();
 assert.equal(hooks.preferredThread,undefined,'the other stream is not taken');
 assert.deepEqual(probes,[true],'the other stream is probed while nothing else can be used');
 hooks.state.hookThreads=[other,own];c.apply();
 assert.equal(hooks.preferredThread,own.id);
 assert.equal(probes.at(-1),false,'probe off: '+JSON.stringify(probes));
});

function native(threads){
 const n=Object.create(HookNative.prototype);
 Object.assign(n,{identity:'272|1',lineHidden:true,layoutLearn:null,state:{hookThreads:threads,hookGlyphDots:{seq:3}},notify(){},trace(){}});
 return n;
}
test('the reader waits for the game to draw again only where the hook left its text out at the source',()=>{
 const off=native([{id:'fvp',selected:true,embeddable:true,drawSkipped:0}]);off.handBack();
 assert.equal(off.handedBack,null,'no source skip: the hide gives the line back as it goes off');
 const on=native([{id:'51bbbb:0:21',selected:true,embeddable:true,hideOnly:true,drawSkipped:14}]);on.handBack();
 assert.equal(on.handedBack?.run,'272|1','source skip: the reader keeps the line until a layer sees the game draw');
});
test('a layout learner that gave up ends the wait',()=>{
 const n=native([{id:'51bbbb:0:21',selected:true,embeddable:true,hideOnly:true,drawSkipped:14}]);n.handBack();
 assert.ok(n.handedBack);
 n.serial=1;n.layoutLearn={serial:1,state:'off',waits:true,rows(){return {off:true};}};
 n.layoutRows({type:'layoutRows',source:'電車はいつもより混んでいた。',rows:null,reason:'no text',cw:640,ch:480});
 assert.equal(n.handedBack,null);
});
/* PR 2720 review (hooks, last item): an engine with no source skip, nobody calibrated, three hidden lines without places, the hide goes
   off, and no layer reports that the game draws again. The reader steps aside, as before the wait came in */
test('no source skip: after the hide went off the reader steps aside for the game\'s own text',t=>{
 const WAIT=1200,TEXT='雨の音が遠くで聞こえている。彼女は窓の外を見たまま何も言わなかった。今日は長い一日だった。';
 const LINES=Array.from({length:14},(_,i)=>TEXT.slice(i*2,i*2+6));
 t.mock.timers.reset();t.mock.timers.enable({apis:['setTimeout']});
 const input={engine:'fvp',exe:'Game.exe',layoutReady:'fvp'};
 const g=live(t,Profiles.profileFor(input)),h=g.hook;
 h.trace=()=>{};h.process={kill(){},exitCode:null};h.pid=424243;h.started='1';h.identity='424243|1';h.enabled=true;h.route='embed';
 h.send=()=>{};h.setProfile(Profiles.profileFor(input),input,h.identity);
 h.configure({hookProfile:'embed',hookHide:true,hookAutoStart:true,bindEnabled:true,maskMode:'hook'},{bound:true,gameProcessId:424243,gameStarted:'1',gameHwnd:'456',coverEnabled:true,layout:{clientWidth:1280,clientHeight:720}});
 h.preflight=false;h.enabled=true;
 let seq=0;const dots=(s,text)=>{h.glyphDots?.({state:'line',seq:s,text});h.glyphDots?.({state:'dots',seq:s,path:'ggo',dots:[...text].map((ch,i)=>({i,ch,k:'d',h:28,x:28*i,y:0}))});};
 const out=[];
 for(const l of LINES){seq++;h.layoutLine(l);if(seq<=3)dots(seq,l);t.mock.timers.tick(WAIT+300);out.push({line:seq,hideOn:h.enabled===true,aside:h.state.hookGameDraws===true,waiting:!!h.handedBack});}
 const after=out.filter(o=>!o.hideOn);
 assert.ok(after.length>=10,JSON.stringify(out));
 /* the line the hide went off on was hidden: the reader keeps that one; the game draws the ones after it */
 assert.ok(after.every(o=>!o.waiting)&&after.slice(1).every(o=>o.aside),'reader steps aside: '+JSON.stringify(after));
});
