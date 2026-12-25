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
