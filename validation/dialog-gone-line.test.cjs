// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02, an uncalibrated game read by the hook: the game put its text box away (an advance, a scene change) and our sentence stood
   on the bare picture for 0.7 to 1.4 s, until the next one. The service had said so at once (dialogVisibility, the window kept up for the next
   line), but the page took off #reader-base, which a hooked game does not use: its sentence is in the window hook-reader.js makes. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const TEXT='窓の外を見た。',rects=[...TEXT].map((_,i)=>[200+i*26,400,26,26]);

test('the game\'s text box goes: our sentence goes with it; a box cleared for a frame or two does not blink',{timeout:60000},async t=>{
 const reader=await openReader(t,m=>Number.isSafeInteger(m.id)&&typeof m.text==='string'?{replies:[{method:'deliver',args:[m.id,'译文',false,'',{target:'zh',source:'mt'}]}]}:{replies:[]});
 if(!reader)return;
 const out=await reader.page.evaluate(async({profile,TEXT,rects})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));
  b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
  const forward=window.__megulitTranslateRequest;/* the bridge: the window has the shape the page asked for */
  window.__megulitTranslateRequest=payload=>{try{const m=JSON.parse(payload);if(m.type==='galHitRegions'&&m.seq)setTimeout(()=>send({type:'regionShown',seq:m.seq}),20);}catch{}return forward(payload);};
  send({gameProfile:profile});send({bound:true,regionAck:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});
  b.applyGalPreferences({furigana:true,typewriter:false,autoScale:false},{persist:false});
  send({type:'textPlace',id:'g:1',engine:'gpu',text:TEXT,rects,emBox:1,client:[1088,640]});send({hookActive:true,hookSource:TEXT,hookSequence:1,hookSourceOrigin:'live'});
  await wait(1200);
  const painted=()=>[...document.querySelectorAll('.sentence-window :is(.char-token,.megulit-cn-output)')].filter(n=>n.textContent.trim()&&n.getBoundingClientRect().width&&n.checkVisibility({opacityProperty:true,visibilityProperty:true})).length;
  const over=async ms=>{const seen=[],t0=performance.now();while(performance.now()-t0<ms){await new Promise(r=>requestAnimationFrame(r));seen.push([Math.round(performance.now()-t0),painted()]);}return seen;};
  const before=painted();
  send({type:'dialogVisibility',visible:false,waiting:true});await wait(50);send({type:'dialogVisibility',visible:true});const blink=await over(200);
  send({type:'dialogVisibility',visible:false,waiting:true});const gone=await over(500);
  send({type:'dialogVisibility',visible:true});const back=await over(200);
  return {before,blink,gone,back};
 },{profile:Profiles.profileFor({engine:'未知引擎',exe:'game.exe'}),TEXT,rects});
 const say=JSON.stringify(out);assert.deepEqual(reader.errors,[]);
 assert.ok(out.before>=[...TEXT].length,'the sentence is on screen '+say);
 assert.ok(out.blink.every(([,n])=>n>=out.before),'50 ms without the box: nothing blinks '+say);
 assert.ok(out.gone.filter(([ms])=>ms>=200).every(([,n])=>n===0),'the box is gone: 0.2 s later nothing of ours is left '+say);
 assert.ok(out.back.filter(([ms])=>ms>=50).every(([,n])=>n>=out.before),'the box is back: so is the sentence '+say);
});
