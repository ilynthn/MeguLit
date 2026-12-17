// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 (player, 魔法少女ノ魔女裁判 (Steam, Unity Naninovel), first launch with security software holding the hook back): the game's own
   line 「日を追うごとにいじめの空気は過熱し、心臓は鉛のように重くなっていった。」 stayed on screen and MeguLit drew a second, larger copy with
   furigana just under it, the two overlapping. With no hook line the art scan (ocrReadLines, on by default) reads the whole picture after
   5 s; without a hook line it cannot tell the dialogue box from a title card (dialogSeen needs the hook's text), so the game's dialogue
   became a reader line drawn on the reader's line place, over the original nothing could hide. A Naninovel line comes from the printer
   hook, so the picture only ever shows the original that hook hides: the Naninovel engine layer takes no OCR line. Other engines keep
   the recognition fallback unchanged. */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs');
const Profiles=require('../core/profiles/index.cjs');

function rig(profile){
 let now=1000;const timers=[],events=[];
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);
 h.trace=()=>{};h.send=()=>{};h.profile=profile;
 const realSet=global.setTimeout,realClear=global.clearTimeout;
 global.setTimeout=(fn,ms)=>{const t={at:now+(ms||0),fn,unref(){}};timers.push(t);return t;};
 global.clearTimeout=t=>{const i=timers.indexOf(t);if(i>=0)timers.splice(i,1);};
 const run=t=>{for(;;){timers.sort((a,b)=>a.at-b.at);const n=timers[0];if(!n||n.at>t)break;timers.shift();now=n.at;try{n.fn();}catch{}}now=Math.max(now,t);};
 const lines=()=>events.filter(e=>typeof e?.hookSource==='string'&&e.hookSource).map(e=>e.hookSource);
 return {h,run,lines,done:()=>{global.setTimeout=realSet;global.clearTimeout=realClear;},at:()=>now};
}
/* the game's dialogue box as the art scan reads it: two rows in the lower band of a 1920x1080 client, no hook line known (dialogSeen false) */
const ROWS=[{text:'日を追うごとにいじめの空気は過熱し、',x:380,y:820,w:880,h:48},{text:'心臓は鉛のように重くなっていった。',x:380,y:890,w:850,h:48}];
const TEXT=ROWS.map(r=>r.text).join('');
function readDialogueBox(r){
 /* the scan sends the group again on its next read; the reading has settled */
 for(const at of [2000,2400]){r.run(at);r.h.ocrLine({type:'artText',source:'ocr',id:4242,text:TEXT,visible:true,rows:ROWS,sw:1920,sh:1080,dialogSeen:false,others:0});}
 r.run(6000);
}

test('魔法少女ノ魔女裁判: before the hook is attached, the visible dialogue is not drawn a second time',()=>{
 const profile=Profiles.profileFor({engine:'unity',exe:'C:/Games/manosaba_game/manosaba.exe',title:'魔法少女ノ魔女裁判'});
 assert.equal(profile.gameKey,'magical-girl-witch-trials');assert.match(String(profile.layers),/engine-naninovel/);
 const r=rig(profile);try{
  readDialogueBox(r);
  assert.deepEqual(r.lines(),[],'the game\'s own line on the picture becomes no MeguLit line while nothing can hide it');
 }finally{r.done();}
});

test('any Naninovel game, Seed or not, takes the same rule from the engine layer',()=>{
 const profile=Profiles.profileFor({engine:'Unity (Naninovel)',exe:'C:/Games/some-naninovel/Game.exe'});
 assert.match(String(profile.layers),/engine-naninovel/);
 const r=rig(profile);try{readDialogueBox(r);assert.deepEqual(r.lines(),[]);}finally{r.done();}
});

test('other engines keep picture recognition as the fallback reader line',()=>{
 const profile=Profiles.profileFor({engine:'Unity',exe:'C:/Games/plain-unity/Game.exe'});
 assert.doesNotMatch(String(profile.layers),/naninovel/);
 const r=rig(profile);try{readDialogueBox(r);assert.deepEqual(r.lines(),[TEXT]);}finally{r.done();}
});
