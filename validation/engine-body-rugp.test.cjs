// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* rUGP（マブラヴ（Muv-Luv）等）：没校准过的游戏以前只有写空字形一条路，字形早在引擎自己的缓存里，三句之后就放弃隐藏，原文一直留着。
   引擎侧（native/megulithook/RugpBody.h，自测 selftest/rugpbody.cpp）报的记录在这里走到阅读层。通用的部分在 engine-body-own-stream.test.cjs */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const unseeded=()=>Profiles.profileFor({engine:'rUGP (age)',exe:'game.exe',layoutReady:'rugp'});
const body=(m,x,y,text)=>`ToMe_DRAWRUN engine=rugp body=${m} at=0 canvas=1024,600 size=24 color=ffffffff pen=${[...text].map((_,i)=>`${x+i*24},${y},24`).join(';')} text=${text}`;
test('满屏日记：一页好几句，后一句来了前面的都还在原位；清页才一起收走',t=>{
 const g=live(t,unseeded(),{client:[1024,600]}),lines=[['十月二十二日。',40],['目が覚めた。',70],['いつもの朝だ。',100]];
 lines.forEach(([text,y],i)=>{
  B.receive(g.hook,body(i+1,40,y,text));
  assert.deepEqual(g.page().lines.map(l=>[l.text,...l.rects[0].slice(0,2)]),lines.slice(0,i+1).map(([s,top])=>[s,40,top]));
 });
 B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=3');
 assert.deepEqual(g.page().lines,[]);
});
test('有种子的两部照旧：不向引擎侧要求藏正文',()=>{
 for(const id of ['muv-luv','muv-luv-alternative']){
  const seed=JSON.parse(read(`The Seed/rugp/${id}/game.json`)),p=Profiles.profileFor({engine:'rugp',exe:'D:/g/Known.exe',officialGame:seed.settings});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/body=1/);
 }
});
test('观察器编进 32 位钩子，在识别引擎时启动',()=>{
 assert.match(read('native/megulithook/build-x86.cmd'),/RugpBody\.h RugpBodySig\.h/);
 assert.match(read('native/megulithook/enginecontrol.cpp'),/^ {4}RugpBody::Arm\(\);/m);
 assert.match(read('native/HookBridge.cs'),/ToMe_DRAWRUN engine=\([a-z|]*\|rugp\) \(\?:body\|shown\|typing/,'桥要放行它的记录');
});
