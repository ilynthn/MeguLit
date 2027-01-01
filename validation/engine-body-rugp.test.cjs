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
/* マブラヴ（Muv-Luv）的日记页：24 px 的比例字体，汉字占 25 px，假名 15 到 25 px，数字 17 px。下面的字宽是实机记录里的 */
const WIDE={ど:22,う:18,し:19,よ:21,'～':25,'、':17,'。':17,死:25,ぬ:25,気:25,で:22,勉:25,強:25,て:22,や:25,る:21,ん:24,だ:23,か:25,ら:20,'！':25,寝:25,'２':17,'５':17,月:25,日:25,'（':13,雨:25,'）':13};
test('比例字体：一页上每一行都按引擎报的字号画，不跟着这一行碰巧有哪些字变大变小',t=>{
 const g=live(t,unseeded(),{client:[1024,600]}),rows=['２月２５日（雨）','どうしよ～、どうしよ～。','死ぬ気で勉強してやるんだから！','寝る！！'];
 rows.forEach((text,i)=>{
  let x=88;const pen=[...text].map(c=>{const at=`${x},${24+i*28},${WIDE[c]}`;x+=WIDE[c];return at;}).join(';');
  B.receive(g.hook,`ToMe_DRAWRUN engine=rugp body=${i+1} at=0 canvas=1024,600 size=24 color=ffffffff pen=${pen} text=${text}`);
 });
 /* emBox: the size the letters are drawn at, as a part of the game's 24 px box */
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.emBox]),rows.map(text=>[text,1]));
});
test('有种子的两部照旧：不向引擎侧要求藏正文',()=>{
 for(const id of ['muv-luv','muv-luv-alternative']){
  const seed=JSON.parse(read(`The Seed/rugp/${id}/game.json`)),p=Profiles.profileFor({engine:'rugp',exe:'D:/g/Known.exe',officialGame:seed.settings});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/body=1/);
 }
});
test('一问一答里同一个人又说了一遍「…………」：是新的一句，不是上上句重画，原文已经藏了就得画出来',async t=>{
 const g=live(t,unseeded(),{client:[1024,600]}),said=['【純夏】「…………」','【武】「わかってるな？」','【純夏】「…………」'];
 for(const [i,text] of said.entries()){
  if(i)B.receive(g.hook,`ToMe_DRAWRUN engine=rugp cleared=${i}`);
  B.receive(g.hook,body(i+1,400,544,text));g.hook.deliverSource(text,'live');await new Promise(r=>setTimeout(r,1000));
 }
 const read=g.events.map(m=>m.hookSource).filter(Boolean);
 assert.equal(read.length,3,JSON.stringify(read));assert.match(read[2],/…………/);
 g.hook.deliverSource(said[1],'live');assert.equal(g.events.map(m=>m.hookSource).filter(Boolean).length,3,'真是上一句重画的照旧不算');
});
test('只按名字认得、程序是另一版的（重装、再版）：引擎侧说找到了版面就照没校准过的走，它要在被要求之前先说',t=>{
 const game={engine:'rugp',vndbId:'v92',title:'マブラヴ',exe:'D:/g/Other.exe',exeSha256:'7'.repeat(64)};
 assert.doesNotMatch(ED.krkrControlText(ED.settings(Profiles.profileFor(game))),/body=1/);
 const p=Profiles.profileFor({...game,layoutReady:'rugp'});
 assert.match(p.layers,/seed-other-build\+engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(p)),/srcHide=1.* body=1/);
 const {hook}=live(t,Profiles.profileFor(game)),run=hook.constructor.runOf(424243,'1');let made=0;
 hook.setProfile(Profiles.profileFor(game),game,run);const set=hook.setProfile;hook.setProfile=function(...v){made++;return set.apply(this,v);};
 for(let i=0;i<3;i++)B.ready(hook,'rugp');
 assert.match(hook.profile.layers,/engine-uncalibrated-ready/,'游戏已经在跑：收到就换');assert.equal(made,1);
 const watch=read('native/megulithook/RugpBody.h').split('WINAPI Watch(')[1];
 assert.ok(watch.indexOf('EngineBody::Ready("rugp", true)')<watch.indexOf('EngineBody::Control()'),'先说找到了，再看有没有要求');
});
test('观察器编进 32 位钩子，在识别引擎时启动',()=>{
 assert.match(read('native/megulithook/build-x86.cmd'),/RugpBody\.h RugpBodySig\.h/);
 assert.match(read('native/megulithook/enginecontrol.cpp'),/^ {4}RugpBody::Arm\(\);/m);
 assert.match(read('native/HookBridge.cs'),/ToMe_DRAWRUN engine=\([a-z|]*\|rugp(?:\|[a-z]+)*\) \(\?:body\|shown\|typing/,'桥要放行它的记录');
});
