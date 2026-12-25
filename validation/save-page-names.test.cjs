// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 3days（三天）实机：点 SAVE 打开存档页，台词收起了；存档格上的章节名「１６日目覚めよと呼ぶ声なし」被当成选项，阅读层为它回到
   画面上，1.5 秒后「选项」没了，那句台词却留在存读档页上，接着点 LOAD 的那一下被它吃掉。没有画面、没有命中区，点击才归游戏。
   文字和先后照实机记录（引擎的 window=0 比章节名晚 48 毫秒）。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{Immersion}=require('../core/immersion.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=gdi ',BODY=P+'body=1 at=0 canvas=800,600 size=24 color=ffffffff pen=81,470,24;105,470,24;129,470,24 text=朝だ。';
const UNSEEDED=Profiles.profileFor({engine:'gdi',exe:'game.exe'}),NAME='１６日目覚めよと呼ぶ声なし',OTHER='１５日目夜の声';
function play(t){
 const g=live(t,UNSEEDED,{client:[800,600]}),h=g.hook;let now=1e6;h.now=()=>now;const seen={reader:true,line:true};
 const im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean'){seen.reader=m.dialogVisible;seen.line=m.dialogVisible&&m.choiceOnly!==true;}},()=>now);
 im.configure({immersion:true,dialogDetection:'marker'});im.awayWithoutLine=()=>Profiles.get(UNSEEDED,'hide.awayWithoutLine',false)===true;
 const feed=s=>{const n=g.events.length;B.receive(h,P+s);for(const m of g.events.slice(n))if(m.type==='hookDialog')im.engine(m.visible,m.engine,m.settled===true);};
 B.receive(h,BODY);im.source('朝だ。','gdi','live');now+=5000;
 const options=(texts,missed=[])=>{h.choice??=h.newChoiceCapture();h.choiceOptions=h.choiceDisplayOptions=[NAME,OTHER];
  h.choiceBoxes({status:texts.length?'found':'miss',items:texts.map((text,i)=>({text,x0:150,x1:388,y0:157+i*60,y1:177+i*60})),missed,sw:800,sh:600});im.choices(!!h.state.hookChoices);};
 return {h,im,seen,feed,options,wait:ms=>{now+=ms;im.tick();}};
}
test('存档页的章节名不是选项：阅读层不回来',t=>{
 const g=play(t);
 g.h.auxText({text:NAME+'2026/12/2517:450',sourceName:'MultiByteToWideChar'});g.wait(48);g.feed('window=0');assert.equal(g.seen.reader,false);
 g.wait(1400);g.options([NAME,OTHER]);assert.equal(g.seen.reader,false,'存档页上什么都不画，点击全归游戏');
 g.wait(3000);g.feed('window=1');g.wait(300);assert.equal(g.seen.line,true,'关掉存档页，那句回来');
});
test('文字窗口收着时出现过选项，选项没了：那句台词不跟着冒出来',t=>{
 const g=play(t);g.feed('window=0');g.wait(1400);
 g.options([NAME,OTHER]);assert.deepEqual(g.seen,{reader:true,line:false},'没有日期就不知道是存档页：照旧当选项');
 g.wait(1500);g.options([],[NAME,OTHER]);assert.deepEqual(g.seen,{reader:false,line:false});
 g.feed('window=1');g.wait(300);assert.equal(g.seen.line,true);
});
test('窗口还在时，台词里说到日期不影响选项',t=>{
 const g=play(t);g.h.auxText({text:'2026/12/25の記録',sourceName:'TextOutA'});g.options([NAME,OTHER]);assert.ok(g.h.state.hookChoices);assert.equal(g.seen.line,true);
});
