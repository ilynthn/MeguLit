// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 Malie 和 NeXAS 游戏：以前原文藏不住、阅读层画到窗口外、点词点不中。引擎文件的未校准层打开
   draw.sourceHide（只有正文）和 draw.engineBody：消息窗的字不画，每个字的位置由引擎报出来，阅读层从第一句起画在那里。
   这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容；记录行由 native/megulithook/MalieBody.h、NexasBody.h 发出
   （selftest/enginebody.cpp 用同样的格式断言）。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const {seededInput}=require('./helpers/kirikiri-seeded.cjs');
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*24},${y},24`).join(';');
const body=(id,pen,text,at=0)=>`body=${id} at=${at} canvas=1280,720 size=24 color=ffffffff pen=${pen} text=${text}`;
for(const [engine,exe,stream] of [['malie','malie.exe','MeguLitBody'],['nexas','game.exe','MeguLitBody']]){
 const profile=Profiles.profileFor({engine,exe}),P=`ToMe_DRAWRUN engine=${engine} `;
 const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
 test(engine+'：控制文件只要求藏正文并上报位置，消息窗自己的文字流从第一句起就是台词',()=>{
  assert.match(profile.layers,/engine-uncalibrated/);
  assert.match(ED.krkrControlText(ED.settings(profile)),/^#cfg roles=0 embed=0 zh=1 srcHide=1 body=1\r\n/);
  const h=Object.create(HookNative.prototype);h.profile=profile;h.profileInput={};h.state={};
  assert.equal(h.bridgeProfile().bodyStream,stream);
  const header=fs.readFileSync(path.join(__dirname,'..','native','megulithook',(engine==='malie'?'Malie':'Nexas')+'Body.h'),'utf8');
  assert.ok(header.includes('BodyStream::Name'),'the native hook has this name');
 });
 test(engine+'：有种子的游戏不打开',()=>{
  const p=seededInput({engine});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.equal(p.draw.engineBody,false);assert.equal(p.draw.sourceHide,0);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=| srcHide=[1-9]/);
 });
 test(engine+'：引擎说认得这个版本以后，藏原文前不用先测位置',()=>{
  assert.equal(Profiles.get(profile,'hide.preflight',null),null);
  const p=Profiles.profileFor({engine,exe,layoutReady:engine});assert.equal(p.hide.preflight,false);assert.equal(p.hide.drawsHidden,true);
 });
 test(engine+'：每个字画在引擎排的位置上，读音跟着自己的字；下一段加在下面，清页时整页收走',t=>{
  const g=live(t,profile);
  feed(g,'ruby=1 at=0 n=2 text=そら',body(1,row(4,140,520)+';'+row(2,140,560),'宇宙から来た'));
  assert.equal(g.page().engineRows,true);
  assert.deepEqual(g.page().lines[0].rects.map(r=>r.slice(0,2)),[[140,520],[164,520],[188,520],[212,520],[140,560],[164,560]]);
  assert.deepEqual(g.hook.sourceRuby.get('宇宙から来た'),[['宇宙','そら',0]]);
  feed(g,body(2,row(2,140,600),'夜。'));
  assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0][1]]),[['宇宙から来た',520],['夜。',600]]);
  feed(g,'cleared=2');assert.deepEqual(g.page().lines,[]);
 });
 /* 2026-12-25 云端实测（NeXAS，喊叫时对话框会晃）：同一句说第二遍时换了位置，以前丢掉不用 */
 test(engine+'：窗口晃完停在别处，同一句再说一遍位置：字跟过去，中间不收走，读音还在',t=>{
  const g=live(t,profile),text='宇宙から来た少女は、夜の海辺で歌っていた。',n=[...text].length,both=(x,y)=>[body(1,row(16,x,y),text.slice(0,16)),body(1,row(n-16,x,y+40),text.slice(16),16)];
  feed(g,'ruby=1 at=0 n=2 text=そら',...both(140,520));const before=g.sent.length;
  feed(g,...both(146,512));
  const pages=g.sent.slice(before).filter(m=>m.type==='textPlacePage');
  assert.deepEqual(pages.map(p=>p.lines.map(l=>[l.text,...l.rects[0].slice(0,2)])),[[[text,146,512]]]);
  assert.deepEqual(g.hook.sourceRuby.get(text),[['宇宙','そら',0]]);
 });
 /* 2026-12-25 虚拟机实测（この青空に約束を― Refine，只有中文）：连着三句没有日文，原文还给游戏；阅读层还拿着上一句那一页，
    先按那一页排，「这句是游戏自己画的」不起作用，每句都叠成两份 */
 test(engine+'：原文还给游戏以后，手里那一页也收走，后面的句子只剩游戏自己画的',t=>{
  const g=live(t,profile);feed(g,body(1,row(2,140,520),'夜。'));assert.equal(g.page().lines.length,1);
  const before=g.sent.length;g.place.sourceShown('「喂！」',true);
  assert.deepEqual(g.sent.slice(before).filter(m=>m.type==='textPlacePage').map(m=>m.lines),[null]);
  const last=g.sent.at(-1);assert.equal(last.type,'textPlace');assert.equal(last.visible,true);assert.equal(last.text,'「喂！」');
  feed(g,body(2,row(2,140,520),'朝。'));assert.deepEqual(g.page().lines.map(l=>l.text),['朝。']);
 });
 test(engine+'：停顿以后接着打出来的后半句，接在同一行上，读音还在',t=>{
  const g=live(t,profile);feed(g,'ruby=1 at=0 n=2 text=そら',body(1,row(3,140,520),'宇宙…'));
  feed(g,'ruby=1 at=3 n=1 text=うみ',body(1,row(2,212,520),'海。',3));
  assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects.length]),[['宇宙…海。',5]]);
  assert.deepEqual(g.hook.sourceRuby.get('宇宙…海。'),[['宇宙','そら',0],['海','うみ',3]]);
 });
 test(engine+'：没在隐藏原文时什么都不画',t=>{
  const g=live(t,profile,{hiding:false});feed(g,body(1,row(2,100,80),'夜。'));assert.deepEqual(g.sent,[]);
 });
 test(engine+'：桥转发的记录真的走到阅读层',async t=>{
  assert.deepEqual(await throughBridge(t,profile,[P+body(1,row(2,100,80),'夜。')]),['夜。']);
 });
}
test('BALDR SKY（BALDR SKY）的种子与原来一字不差：不藏、不报位置',()=>{
 const seed=require('../core/profiles/games/baldr-sky.cjs'),p=Profiles.profileFor({engine:'nexas',exe:'BALDRSKY.exe',title:seed.title||'BALDR SKY'});
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.equal(p.draw.engineBody,false);assert.equal(p.draw.sourceHide,0);
});
