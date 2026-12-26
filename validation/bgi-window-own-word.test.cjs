// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 BGI 实机：点游戏自己的「藏起窗口」以后旧句约 5 秒才消失，再点一下框回来了、句子没回来，要等下一句。原因是窗口在不在只靠画面推断，
   按过 Alt+H 之后推断的基准错了，把框回来看成框没了。引擎每次收走、放回消息窗都报 window=0 / window=1（native/megulithook/BgiBody.h
   LookAtBox，selftest/bgibody.cpp），第一句画出来之前先报一次 window=1，此后画面上「框没了」的推断不再采用。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{GalNative}=require('../core/gal-native.cjs'),{Immersion}=require('../core/immersion.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=bgi ',BODY=P+'body=1 at=0 canvas=1280,960 size=34 color=ffffffff pen=183,710,34;217,710,34;251,710,34 text=朝だ。';
const SEEDLESS=Profiles.profileFor({engine:'bgi',exe:'BGI.exe'});

for(const immersion of [true,false])test('藏起窗口：旧句马上收走；框回来：同一句马上回来，画面推断的「框没了」不再收走它（沉浸'+(immersion?'开':'关')+'）',t=>{
 const g=live(t,SEEDLESS,{client:[1280,960]}),h=g.hook;let now=1e6;
 const reader=new Immersion(()=>{},()=>now);reader.configure({immersion,dialogDetection:'marker'});reader.awayWithoutLine=()=>true;reader.boxKnown=()=>h.textBoxKnown;
 const feed=line=>{const n=g.events.length;B.receive(h,line);for(const m of g.events.slice(n))if(m.type==='hookDialog')reader.engine(m.visible,m.engine,m.settled===true);};
 const picture=m=>{if(!GalNative.prototype.staleScene.call({hooks:h,openedScene:()=>false},m))reader.window(m.visible,'window');};
 reader.source('朝だ。','bgi','live');now+=5000;feed(P+'window=1');feed(BODY);assert.equal(reader.visible,true);
 feed(P+'window=0');assert.equal(reader.visible,false,'不用等下一次看画面');
 now+=8000;feed(P+'window=1');now+=200;reader.tick();assert.equal(reader.visible,true,'不用等下一句');
 picture({type:'dialogScene',visible:false,box:true,reason:'box'});now+=5000;reader.tick();
 assert.equal(reader.visible,true,'框明明在，画面推断说没了');assert.deepEqual(g.page().lines.map(l=>l.text),['朝だ。']);
});
test('这一版没报过自己的窗口，或者换了一个游戏进程：照旧看画面',t=>{
 const g=live(t,SEEDLESS,{client:[1280,960]}),h=g.hook;
 B.receive(h,BODY);assert.equal(h.textBoxKnown,false);
 B.receive(h,P+'window=1');assert.equal(h.textBoxKnown,true);
 const pid=h.gamePid();h.gamePid=()=>pid+1;assert.equal(h.textBoxKnown,false);
});
test('别的引擎报窗口的含义没变：只有收走过才报回来，画面推断照旧采用',t=>{
 const g=live(t,Profiles.profileFor({engine:'nscripter',exe:'nscr.exe'}),{client:[800,600]});
 B.receive(g.hook,'ToMe_DRAWRUN engine=nscripter window=0');B.receive(g.hook,'ToMe_DRAWRUN engine=nscripter window=1');assert.equal(g.hook.textBoxKnown,false);
});
