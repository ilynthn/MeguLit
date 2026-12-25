// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25（Artemis 云端实测）：引擎读不全的一句，游戏的原文已经藏掉，引擎又没有报位置。上一句的页面刚清空，阅读层以为这句由游戏画，
   屏幕上只剩译文。原文藏了就必须有日文：过了等位置的时间，这句画在上一句站的地方。游戏自己画着的句子仍然只由游戏画。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),{readerPage,live}=require('./helpers/engine-body-live.cjs');
const {receive}=require('../core/unity-lines.cjs');
const UNSEEDED=Profiles.profileFor({engine:'artemis',exe:'D:/g/Unknown.exe',layoutReady:'artemis'}),SEEDED=require('./helpers/kirikiri-seeded.cjs').seededFor('artemis');
const cells=(page,text)=>['ToMe_UNITYLINE cells','line',page,1,1920,1080,34,'ffffff',0,text.length,[...text].map((c,i)=>[440+34*i,808,34,34,c.codePointAt(0).toString(16)].join(',')+';').join('')].join('\t');
const first='海辺に舞う蝶なんて、初めて見た。',second='これはもう、に勝るとも劣らない。';
const come=(g,text)=>g.place.lineCame(text);
const feed=(blank)=>(g,...lines)=>{g.place.replaced=()=>blank;for(const l of lines)if(l.startsWith('ToMe'))receive(g.hook,l);else come(g,l);};
const steps=[{lines:[cells(1,first)],read:first},{lines:['ToMe_UNITYLINE gone\tline\t1','ToMe_UNITYLINE lost',second],read:second}];

test('原文藏掉、引擎没报位置的一句：日文画在上一句的位置，不是只剩译文',{timeout:90000},async t=>{
 const r=await readerPage(t,UNSEEDED,feed(true),steps);if(!r)return;
 assert.deepEqual(r.out.map(o=>o.text),[first,second],JSON.stringify(r));
 assert.deepEqual(r.out[1].fonts,r.out[0].fonts,'字号和上一句一样');
});
test('没有藏掉的一句由游戏自己画，阅读层不重画一遍',{timeout:90000},async t=>{
 const r=await readerPage(t,UNSEEDED,feed(false),steps);if(!r)return;
 assert.equal(r.out[1].text,'',JSON.stringify(r));
});
test('位置随后到了就照位置画；有种子的游戏照旧',async t=>{
 const pages=async(profile,late)=>{const g=live(t,profile);g.hook.enabled=true;g.place.replaced=()=>true;receive(g.hook,cells(1,first));receive(g.hook,'ToMe_UNITYLINE gone\tline\t1');
  g.place.rowsPaged=true;come(g,second);if(late)receive(g.hook,cells(2,second));const n=g.sent.length;await new Promise(r=>setTimeout(r,900));return g.sent.slice(n).filter(m=>m.type==='textPlacePage'&&m.lines===null).length;};
 assert.equal(await pages(UNSEEDED,true),0);assert.equal(await pages(SEEDED,false),0);assert.equal(await pages(UNSEEDED,false),1);
});
