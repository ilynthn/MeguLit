// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 云端实测（RealLive）：引擎自己的文字钩子这一次没装上，选中的流是系统的取字形调用，存档页、履历的字也从这条流过来。
   存档页上三行没有假名的字让 MeguLit 判定「游戏没有日文」，阅读层从此不画日文，引擎却照旧不画原文：两边都没有字，直到重启游戏。
   引擎的消息窗由它自己读着，窗里的字才算数。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const P=Profiles.profileFor({engine:'reallive',exe:'RealLive.exe'});
const body=(n,text)=>`ToMe_DRAWRUN engine=reallive body=${n} at=0 canvas=800,600 size=24 color=ffffe010 pen=${[...text].map((_,i)=>`${64+i*25},484,25`).join(';')} text=${text}`;
const SAVES=['北国生活１日目午前中','北国生活２日目夕方頃','山間部移動中休憩所前'];
function game(t){
 const g=live(t,P,{client:[800,600]}),h=g.hook;h.pid=424243;h.preferences={hookHide:true,hookAutoStart:true};h.reapplyConfig=()=>{};
 B.ready(h,'reallive');
 return {...g,h,glyphs:text=>h.source({type:'hookSource',text,sourceName:'GetGlyphOutlineA',sourceCode:'HA8@0:gdi32.dll:GetGlyphOutlineA'},'GetGlyphOutlineA'),read:()=>g.events.filter(m=>m.hookSource).map(m=>m.hookSource)};
}
test('存档页上没有假名的几行不让阅读层停画日文，也不当成台词',t=>{
 const g=game(t);B.receive(g.h,body(1,'そう言いながら周囲を見回す。'));
 for(const s of SAVES)g.glyphs(s);
 assert.notEqual(g.h.noJapaneseSource,true);assert.ok(!g.h.state.sourceChinese&&!g.h.state.sourceForeign,'不提示「游戏是中文」');
 assert.equal(g.h.sourceHideWanted(),3);
 for(const s of SAVES)assert.ok(!g.read().includes(s),s);
});
test('还没读到第一句就先开读档页也一样',t=>{
 const g=game(t);for(const s of SAVES)g.glyphs(s);
 assert.notEqual(g.h.noJapaneseSource,true);assert.equal(g.h.sourceHideWanted(),3);
});
test('履历开着时从这条流来的字不当成新的一句，履历不被当成关了',t=>{
 const g=game(t);B.receive(g.h,body(1,'そう言いながら周囲を見回す。'));
 g.h.engineLog={open:true,engine:'reallive',timer:null};
 g.glyphs('「「おおふふくくろろポポリリ袋袋いいっっぱぱいい');
 assert.equal(g.h.engineLog?.open,true);assert.deepEqual(g.read(),[]);
});
test('窗里的那一句从这条流来照旧读，每个字来两次也认得',t=>{
 const g=game(t);B.receive(g.h,body(1,'そう言いながら周囲を見回す。'));
 assert.equal(B.offPage(g.h,'GetGlyphOutlineA','そう言いながら周囲を見回す。'),false);
 assert.equal(B.offPage(g.h,'GetGlyphOutlineA',[...'そう言いながら周囲を見回す。'].map(c=>c+c).join('')),false);
 assert.equal(B.offPage(g.h,'RealLive','北国生活１日目午前中'),false,'引擎自己的钩子不在此列');
});
test('消息窗里真的没有日文：游戏自己画，两边不会都没有字；日文回来就恢复',t=>{
 const g=game(t);['衛宮士郎在這個夜晚遇見了她','他們說聖杯戰爭已經開始了','少女站在月光下看著他們'].forEach((s,i)=>B.receive(g.h,body(i+1,s)));
 assert.equal(g.h.noJapaneseSource,true);
 for(const probing of [false,true]){g.h.probing=probing;assert.equal(g.h.sourceHideWanted(),0,'游戏照旧画它的字');}
 B.receive(g.h,body(9,'そう言いながら周囲を見回す。'));
 assert.equal(g.h.noJapaneseSource,false);assert.ok(!g.h.state.sourceChinese);assert.equal(g.h.sourceHideWanted(),3);
});
