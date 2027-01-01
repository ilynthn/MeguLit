// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (cloud run: 35 to 70 ms of empty box more than the game's own on every line of the games that clear their page first). The reader's
   window was put away 140 ms after the page was cleared; the next line, on the page already, waited for it to be put up again.
   Real Immersion and the real Reader.syncDialogSurface; what is asserted is what the bridge is told to do with the window. */
const test=require('node:test'),assert=require('node:assert/strict');
const {Immersion}=require('../core/immersion.cjs'),{Reader}=require('../services/reader.cjs');
function rig(t,enabled=true){
 const told=[];let now=100000;t.mock.timers.enable({apis:['setTimeout']});
 const reader={closed:false,gal:{send:m=>{if(m.type==='dialogVisibility')told.push(m.visible?'line':m.waiting===true?'waiting':'away');}}};
 reader.syncDialogSurface=Reader.prototype.syncDialogSurface;
 reader.immersion=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')reader.syncDialogSurface();},()=>now);
 reader.immersion.configure({immersion:enabled,dialogDetection:'hook'});
 return {told,im:reader.immersion,pass(ms){now+=ms;t.mock.timers.tick(ms);}};
}
const reask=r=>{r.im.emit({dialogVisible:false});};
const cleared=im=>im.set(false,'hook','hook');
test('the page cleared, the next line 1.7 s later: the window stays up for it',t=>{
 const r=rig(t);r.im.source('「あ。」');cleared(r.im);assert.equal(r.told.at(-1),'waiting');
 r.pass(1700);assert.equal(r.told.at(-1),'waiting');
 r.im.set(true,'','line');assert.equal(r.told.at(-1),'line');
 r.pass(10000);assert.equal(r.told.at(-1),'line','the wait that is over puts nothing away');
});
test('no next line: the window is put away after four seconds',t=>{
 const r=rig(t);r.im.source('「あ。」');cleared(r.im);r.pass(3900);assert.equal(r.told.at(-1),'waiting');r.pass(200);assert.equal(r.told.at(-1),'away');
});
test('the engine puts its own text window away between two lines: the same, whatever the immersion switch says',t=>{
 const r=rig(t,false);r.im.source('「あ。」');r.im.engine(false,'krkr',true);assert.equal(r.told.at(-1),'waiting');
});
for(const [what,why,source] of [['a changed scene','scene changed 100%','scene'],['a page of the game over the line','a page of the game over the line','window'],['a skip','skip','input']])
 test(what+' puts the window away at once',t=>{const r=rig(t);r.im.source('「あ。」');r.pass(5000);
  if(source==='scene')r.im.scene(false,why);else if(source==='window')r.im.window(false,why,true);else r.im.set(false,why,source);
  assert.equal(r.told.at(-1),'away');});
/* 2026-12-25 (cloud run: a line of one character came 160 ms late). A page of the game was over the line, the next line brought the reader back, and
   nobody ever said that the text window was: from then on the window went away between any two lines. */
test('the text window was away once and a line has been shown since: the window waits for the next line again',t=>{
 const r=rig(t);r.im.source('「あ。」');r.pass(5000);r.im.window(false,'a page of the game over the line',true);assert.equal(r.told.at(-1),'away');
 r.im.source('「い。」');r.pass(800);r.im.tick();assert.equal(r.told.at(-1),'line');
 r.pass(5000);cleared(r.im);assert.equal(r.told.at(-1),'waiting');
 r.im.window(false,'a page of the game over the line',true);r.pass(200);r.im.set(false,'hook','hook');r.im.set(true,'','line');cleared(r.im);assert.equal(r.told.at(-1),'waiting');
 r.im.window(false,'a page of the game over the line',true);reask(r);assert.equal(r.told.at(-1),'away','a page that is there now still puts it away');
});
/* 2027-01-01 (Fate/stay night REMASTERED（命运之夜）, a save loaded after a restart): the wait mark of the title's question went, a minute passed until
   the save was there, and the window put away under it took 0.9 s to come up again at the first sentence. */
test('no line of this run yet: the window stays up, however long the title and the loading take',t=>{
 const r=rig(t);r.im.bind('1|7|a');r.im.source('');r.im.set(false,'marker','marker');assert.equal(r.told.at(-1),'waiting');
 r.pass(60000);assert.equal(r.told.at(-1),'waiting','the first sentence finds the window there');assert.ok(!r.told.includes('away'));
 r.im.source('「あ。」');r.im.set(true,'','line');assert.equal(r.told.at(-1),'line');
 r.pass(5000);cleared(r.im);r.pass(4100);assert.equal(r.told.at(-1),'away','from the first line on the wait is four seconds again');
 r.im.bind('2|8|b');r.im.set(true,'','line');cleared(r.im);r.pass(60000);assert.equal(r.told.at(-1),'waiting','the next start of the game');
});
test('no line of this run yet: a page of the game and a changed scene still put the window away at once',t=>{
 for(const away of [im=>im.scene(false,'scene changed 100%'),im=>im.window(false,'a page of the game over the line',true)]){
  const r=rig(t);r.im.bind('1|7|a');cleared(r.im);assert.equal(r.told.at(-1),'waiting');r.im.set(true,'','line');away(r.im);assert.equal(r.told.at(-1),'away');t.mock.timers.reset();}
});
/* What the bridge really says when a game is bound (GalWindowBridge.cs): named first in the normal interface, bound=false; then the mode, with bound=true and no
   name. The real Reader.event: the run has to be told from the one before by that. */
test('a second start of the game, as the bridge reports it: the window stays up for its first line too',t=>{
 const r=rig(t),reader=Object.assign(Object.create(Reader.prototype),{active:()=>true,emit(){},logVisibility(){},sendDialogConfig(){},visualIdentity:'',immersion:r.im,gal:{state:{},send(){}},
  runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}})}});
 const start=(pid,birth)=>{reader.gamePid=pid;reader.gameBirth=birth;
  reader.event({type:'bound',bound:false,interfaceMode:'normal',gameProcessId:pid,gameStarted:birth,gameHwnd:'1'+pid,processName:'game'});
  reader.event({type:'mode',bound:true,interfaceMode:'translation'});};
 start(7,'100');r.im.source('「あ。」');r.im.set(true,'','line');cleared(r.im);r.pass(4100);assert.equal(r.told.at(-1),'away');
 reader.event({type:'bound',bound:false,message:'the window is gone'});
 start(8,'200');r.im.set(false,'marker','marker');r.pass(60000);assert.equal(r.told.at(-1),'waiting','the title and the loading of the second start');
 r.im.source('「い。」');r.im.set(true,'','line');cleared(r.im);r.pass(4100);assert.equal(r.told.at(-1),'away');
});
