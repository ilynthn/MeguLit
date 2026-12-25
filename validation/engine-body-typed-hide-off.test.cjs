// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 编号 26 复审：没人校准过的 Wolf RPG Editor 游戏，引擎还在逐字打一句时关掉「隐藏游戏原文」（Alt+H）。
   native/megulithook/BodyPage.h 对还在打的这一句什么都不说（setHide 只撤已经整句报过的），这一句停下来时由游戏自己画（shown=）。
   以前阅读层留着打字时画的前两个字，盖在游戏自己画的同一句上，直到翻页：两份日文叠在一起。
   记录是 BodyPage.h 在 Wine 里实际写出的（review-26/native/typing-hideoff.cpp）。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=wolf ',H='canvas=640,480 size=24 color=ffffffff pen=';
const UNSEEDED=Profiles.profileFor({engine:'wolf',exe:'Game.exe'});
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
const rows=g=>(g.page()?.lines||[]).map(l=>l.text);

test('打到一半关掉隐藏：游戏自己画这一句时，阅读层打出来的半句收走，不叠在游戏的字上',t=>{
 const g=live(t,UNSEEDED,{client:[640,480]});
 feed(g,`typing=1 at=0 ${H}40,300,24 text=あ`,`typing=1 at=1 ${H}64,300,24 text=い`);
 assert.deepEqual(rows(g),['あい'],'隐藏时跟着打字出字');
 g.hook.hidingWanted=false;g.place.hiding=false;
 feed(g,`shown=2 at=0 ${H}40,300,24;64,300,24;88,300,24 text=あいう`);
 assert.deepEqual(rows(g),[],'游戏自己画的句子上没有阅读层的日文');
});

test('关掉隐藏那一刻就收走打了一半的句子；已经整句报过的照旧留着',t=>{
 const g=live(t,UNSEEDED,{client:[640,480]});
 feed(g,`typing=1 at=0 ${H}40,300,24 text=あ`);
 B.untype(g.hook);
 assert.deepEqual(rows(g),[]);
 const h=live(t,UNSEEDED,{client:[640,480]});
 feed(h,`typing=1 at=0 ${H}40,300,24 text=あ`,`body=1 at=0 ${H}40,300,24;64,300,24 text=あい`);
 B.untype(h.hook);
 assert.deepEqual(rows(h),['あい'],'整句是阅读层的一行，不因关隐藏收走（关隐藏时引擎另报 cleared）');
});

test('控制文件撤掉正文隐藏位的那一刻（Alt+H）收走打了一半的句子，不等这一句停下',t=>{
 const g=live(t,UNSEEDED,{client:[640,480]});
 g.hook.sourceHideWanted=()=>1;g.hook.engineDrawProfile();
 feed(g,`typing=1 at=0 ${H}40,300,24 text=あ`,`typing=1 at=1 ${H}64,300,24 text=い`);
 assert.deepEqual(rows(g),['あい']);
 g.hook.sourceHideWanted=()=>0;g.hook.engineDrawProfile();
 assert.deepEqual(rows(g),[],'引擎从这一刻起自己画这一句');
});
