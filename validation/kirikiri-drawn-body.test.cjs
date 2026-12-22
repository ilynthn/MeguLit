// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 source.drawnPieces (TRUE REMEMBRANCE: 「…………」 and 「ガタン、」 stand in no row the offline script reader found; the game had
   drawn them in its message layer and the reader's box stayed empty). Where the engine's own report is the line, a line the script
   model does not know is still the line. Everywhere else the kernel rule stands: with a script model, a line it does not know is shown
   only when the selected stream carried it, so a system message the game draws in its message layer (「セーブしました。」) is not read
   out as dialogue in a game that has its own seed. */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const {seeded}=require('./helpers/kirikiri-seeded.cjs');

function play(t,profile){
 t.mock.timers.enable({apis:['setTimeout']});let now=100000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());
 hook.setProfile(profile);
 hook.setScriptModel([{records:['一行目の台詞です。','二行目の台詞です。'].map((text,index)=>({text,index,kind:'narration'}))}]);
 const tick=ms=>{now+=ms;t.mock.timers.tick(ms);},box={x0:56,y0:459,x1:748,y1:459,size:22,sw:804,sh:604};
 const draw=(line,nvl,text)=>{hook.pageLine({type:'hookEngineLine',engine:'krkr',phase:'begin',line,same:false,nvl,...box,count:0,text:''});tick(100);
  hook.pageLine({type:'hookEngineLine',engine:'krkr',phase:'end',line,same:false,nvl,...box,count:[...text].length,text});tick(3000);};
 /* the text stream says nothing; the engine reports what its message layer drew, once as an ADV sentence and once on a page */
 draw(1,false,'セーブしました。');draw(2,true,'ロードしました。');
 return events.filter(m=>typeof m.hookSource==='string'&&m.hookSource).map(m=>m.hookSource);
}

test('a game with its own seed: a line the engine drew that the script model does not know is not shown',t=>{
 const profile=seeded();assert.equal(profile.source.drawnPieces,false);assert.equal(profile.source.scriptSemantics,true);
 assert.deepEqual(play(t,profile),[]);
});

test('a game nobody calibrated (source.drawnPieces): what the message layer drew is the line, known to the script or not',t=>{
 const profile=Profiles.profileFor({engine:'kirikiri'});assert.equal(profile.source.drawnPieces,true);
 assert.deepEqual(play(t,profile),['セーブしました。','ロードしました。']);
});
