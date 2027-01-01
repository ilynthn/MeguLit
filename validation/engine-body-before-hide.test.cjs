// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 没人校准过的游戏第一句（Light.vn 云端实录）：引擎那边已经不画这一句了，记录到的时候这边还在定差分、还没转成隐藏。
   以前记录就此丢掉，对话框空着，直到下一句。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=lightvn ',H='canvas=1280,720 size=32 color=ff000000 pen=';
const READY=Profiles.profileFor({engine:'lightvn',exe:'Game.exe',layoutReady:'lightvn'}),NONE=Profiles.profileFor({exe:'Game.exe'});
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
/* the lines the reader draws the Japanese of; one the game draws itself has only its translation under it */
const rows=g=>(g.page()?.lines||[]).filter(l=>!l.nativeCells?.every(Boolean)).map(l=>l.text),turn=()=>new Promise(r=>setImmediate(r));
const pen=t=>[...t].map((_,i)=>`${292+i*32},587,32`).join(';'),body=(n,t)=>`body=${n} at=0 ${H}${pen(t)} text=${t}`;
/* the control file asks for the hide from now on */
const hides=async g=>{g.hook.sourceHideWanted=()=>1;g.hook.engineDrawProfile();await turn();};

test('第一句在隐藏定下来之前就到了：定下来时照样画出来，不留空框',async t=>{
 const g=live(t,READY,{hiding:false});
 feed(g,`typing=2 at=0 ${H}${pen('おは')} text=おは`,body(2,'おはよ～'));
 assert.deepEqual(rows(g),[],'还没隐藏，不画');
 await hides(g);assert.deepEqual(rows(g),['おはよ～']);
 feed(g,'cleared=2',body(3,'おはよう'));assert.deepEqual(rows(g),['おはよう'],'下一句照常接上');
});
test('引擎还没认出来时到的第一句也一样',async t=>{
 const g=live(t,NONE,{hiding:false});feed(g,body(2,'おはよ～'));
 g.hook.profile=g.place.profile=READY;await hides(g);
 assert.deepEqual(rows(g),['おはよ～']);
});
test('游戏已经自己画回来、清掉，或者已经翻到下一句的，不再补画',async t=>{
 for(const after of [`shown=2 at=0 ${H}${pen('おはよ～')} text=おはよ～`,'restored=2','cleared=2']){
  const g=live(t,READY,{hiding:false});feed(g,body(2,'おはよ～'),after);await hides(g);assert.deepEqual(rows(g),[],after);}
 const g=live(t,READY,{hiding:false});let now=1000;g.hook.now=()=>now;feed(g,body(2,'おはよ～'));now+=60000;await hides(g);assert.deepEqual(rows(g),[],'很久以前的');
});
