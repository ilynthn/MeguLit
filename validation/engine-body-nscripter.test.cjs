// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子的 NScripter 游戏：一段字超过一行时，以前只报第一行的起点，右边按画布宽截，阅读层自己折行、字号也不对，同一页
   前面的句子跟着消失。现在引擎照常折行，每个字画到哪一格就报哪一格，阅读层画在那些格子里，引擎清页时整页收走。
   这里走真实的 HookNative → OverlayPlacement，断言阅读层画什么；记录行由 native/megulithook/NScripterBody.h 发出
   （selftest/nscriptergame.cpp 用同样的记录断言）。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=nscripter ',HEAD='canvas=640,461 size=26 color=ffffffff pen=';
const UNSEEDED=Profiles.profileFor({engine:'nscripter',exe:'nscr.exe'});
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*26},${y},26`).join(';');
const at=l=>l.rects.map(r=>r.slice(0,2));

test('一段字折成两行、第二行缩进：每个字画在引擎折好的格子里，读音跟着自己的字',t=>{
 const g=live(t,UNSEEDED,{client:[640,461]});
 feed(g,'ruby=1 at=0 n=2 text=そら',`body=1 at=0 ${HEAD}${row(4,24,54)};${row(2,50,84)} text=宇宙から来た`);
 const p=g.page();
 assert.deepEqual(p.lines.map(l=>l.text),['宇宙から来た']);
 assert.deepEqual(at(p.lines[0]),[[24,54],[50,54],[76,54],[102,54],[50,84],[76,84]]);
 assert.equal(p.lines[0].rects[0][3],26,'字高是游戏的字号');
 assert.deepEqual(g.hook.sourceRuby.get('宇宙から来た'),[['宇宙','そら',0]]);
});
test('同一页接着往下写：前面的句子留在原位，引擎清页时整页收走',t=>{
 const g=live(t,UNSEEDED,{client:[640,461]});
 feed(g,`body=1 at=0 ${HEAD}${row(3,24,24)} text=朝だ。`,`body=2 at=0 ${HEAD}${row(3,24,54)} text=夢だ。`);
 assert.deepEqual(g.page().lines.map(l=>[l.text,...at(l)[0]]),[['朝だ。',24,24],['夢だ。',24,54]]);
 feed(g,'cleared=2');assert.deepEqual(g.page().lines,[]);
});
test('游戏逐字打字时跟着出字，但打了一半的字不进台词记录；整段到了才是一句',t=>{
 const g=live(t,UNSEEDED,{client:[640,461]});
 feed(g,`typing=1 at=0 ${HEAD}24,24,26 text=朝`,`typing=1 at=1 ${HEAD}50,24,26 text=だ`);
 assert.deepEqual(g.events.filter(m=>m.type==='hookCharRects').map(m=>[m.typing===true,m.text]),[[true,'朝'],[true,'朝だ']]);
 feed(g,`body=1 at=0 ${HEAD}${row(3,24,24)} text=朝だ。`);
 const lines=g.events.filter(m=>m.type==='hookCharRects');
 assert.equal(new Set(lines.map(m=>m.line)).size,1,'打字时和整段是同一句');assert.notEqual(lines.at(-1).typing,true);
});
/* 云端 S03：格子宽 21、字号 22 的字体，打字时按 21 画，整句一到又变成 22，注音跟着变 */
test('打字时的字号就是整句的字号，不等打完再变',t=>{
 const g=live(t,UNSEEDED,{client:[640,461]}),wide=(w,y)=>w.map((x,i)=>`${24+i*22},${y},${x}`).join(';'),size=()=>{const l=g.page().lines.at(-1);return l.emBox?l.emBox*l.rects[0][3]:l.rects.map(r=>r[2]).sort((a,b)=>a-b)[l.rects.length>>1];};
 feed(g,`body=1 at=0 ${HEAD}${wide([22,22,22],24)} text=朝だ。`);
 feed(g,`typing=2 at=0 ${HEAD}${wide([21],54)} text=夢`);const first=size();
 feed(g,`typing=2 at=1 ${HEAD}46,54,21 text=だ`);const next=size();
 feed(g,`body=2 at=0 ${HEAD}${wide([21,21,21],54)} text=夢だ。`);
 assert.deepEqual([first,next].map(Math.round),[22,22]);assert.equal(Math.round(size()),22);
});
/* 云端 S03：打完的一句按每批十个字报整句，头一批把后面已经打出的字顶掉，闪一下再出来 */
for(const engine of ['nscripter','cmvs'])test(engine+' 整句分几批报来：已经打出的字留着，只往后长',t=>{
 const g=live(t,Profiles.profileFor({engine,exe:'game.exe',layoutReady:engine}),{client:[640,461]}),say=(kind,at,text)=>B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} ${kind}=1 at=${at} ${HEAD}${row(text.length,24+at*26,24)} text=${text}`);
 const seen=()=>g.sent.filter(m=>m.type==='textPlacePage').map(m=>m.lines[0]?.text.length??0);
 [...'朝だ、雨だ'].forEach((c,i)=>say('typing',i,c));
 say('body',0,'朝だ');say('body',2,'、雨');say('body',4,'だ');
 const n=seen();assert.ok(n.length>=5,JSON.stringify(n));assert.deepEqual(n,[...n].sort((a,b)=>a-b),'字数只增不减：'+n);
 assert.equal(g.page().lines[0].text,'朝だ、雨だ');
 const lines=g.events.filter(m=>m.type==='hookCharRects'&&!m.typing);assert.equal(new Set(lines.map(m=>m.line)).size,1);assert.equal(lines.at(-1).text,'朝だ、雨だ');
});
test('打出来的字和整句对不上时以整句为准',t=>{
 const g=live(t,UNSEEDED,{client:[640,461]});
 feed(g,`typing=1 at=0 ${HEAD}${row(3,24,24)} text=夜は長`,`body=1 at=0 ${HEAD}${row(2,24,24)} text=朝だ`);
 assert.equal(g.page().lines[0].text,'朝だ');
});
test('记录经过桥真的走到阅读层',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+`body=1 at=0 ${HEAD}${row(2,24,24)} text=夜。`]),['夜。']);
});
test('关了隐藏，或者有种子的うみねこのなく頃に（海猫鸣泣之时）EP1：逐字记录不接管，照原来的显示方式',t=>{
 const off=live(t,UNSEEDED,{hiding:false});feed(off,`body=1 at=0 ${HEAD}${row(2,24,24)} text=夜。`);assert.deepEqual(off.sent,[]);
 const seeded=Profiles.profileFor({exeSha256:'7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034'});
 assert.equal(B.asked(seeded),false);
});
test('原位画的选项把点击交给游戏自己的选项；有种子的不变',()=>{
 assert.equal(UNSEEDED.input.choicesToGame,true);
 assert.equal(Profiles.profileFor({exeSha256:'7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034'}).input.choicesToGame,false);
});
test('认出这个版本的画字位置之后才免校准；没认出的照旧先校准',()=>{
 assert.notEqual(UNSEEDED.hide.preflight,false);
 const ready=Profiles.profileFor({engine:'nscripter',exe:'nscr.exe',layoutReady:'nscripter'});
 assert.match(ready.layers,/engine-uncalibrated-ready/);assert.equal(ready.hide.preflight,false);assert.equal(ready.hide.drawsHidden,true);
});
/* 2026-12-25 云端实测 S04：整段分几条记录来，第一条只有前十个字，已经打出 30 个字的一句退回 10 个字，二三十毫秒后又补全 */
test('打完字后整段分几条到：已经显示的字不会退回去再补',t=>{
 const g=live(t,UNSEEDED,{client:[640,461]}),text='可愛い。だがやると怒られ',pens=row(12,24,24).split(';');
 [...text].forEach((c,i)=>feed(g,`typing=1 at=${i} ${HEAD}${pens[i]} text=${c}`));
 const n=g.events.length;
 feed(g,`body=1 at=0 ${HEAD}${pens.slice(0,10).join(';')} text=${text.slice(0,10)}`,`body=1 at=10 ${HEAD}${pens.slice(10).join(';')} text=${text.slice(10)}`);
 assert.deepEqual(g.events.slice(n).filter(m=>m.type==='hookCharRects').map(m=>m.text),[text]);assert.deepEqual(g.page().lines.map(l=>l.text),[text]);
});
