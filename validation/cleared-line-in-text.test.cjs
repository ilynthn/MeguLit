// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01, マブラヴ（Muv-Luv） (rUGP, not calibrated), a save loaded in a new run (hook-diagnostics.log 08:26:20.685 - 21.089): the game puts the line before on
   its page, clears it, and types the line of the save; 0.4 s later the text stream hands over both as one text of 47 characters. The reader took the line off its place
   and drew the two of them elsewhere. Gone on from there, the Japanese left at once and the translation stood for another second.
   The engine's records go through the real HookNative and OverlayPlacement into the shipped reader page */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs');
const {live}=require('./helpers/engine-body-live.cjs'),{openReader}=require('./helpers/study-reader.cjs');
const PROFILE=Profiles.profileFor({engine:'rUGP (age)',exe:'game.exe',layoutReady:'rugp'}),CLIENT=[1024,600];
const WAS='【純夏】「…………」',NOW='【武】「念のため確認しておくが、これが不可抗力だってのはわかってるな？」',BARE=NOW.replace('【武】','');
const {TEMP,TMP}=process.env,flat=t=>String(t).replace(/\s/g,'');
const pen=(text,from,n,x,y)=>[...text].slice(from,from+n).map((_,i)=>`${x+(from+i)%19*25},${y+Math.floor((from+i)/19)*28},25`).join(';');
const rec=(kind,serial,text,x,y,from=0,n=[...text].length)=>`ToMe_DRAWRUN engine=rugp ${kind}=${serial} at=${from} canvas=1024,600 size=24 color=ffd0d0e4 pen=${pen(text,from,n,x,y)} text=${[...text].slice(from,from+n).join('')}`;
const type=(g,serial,text,x,y)=>{[...text].forEach((_,i)=>B.receive(g.hook,rec('typing',serial,text,x,y,i,1)));B.receive(g.hook,rec('body',serial,text,x,y));};
const read=(g,text)=>g.hook.source({type:'hookSource',text,sourceName:'MeguLitBody',sourceCode:'HVXN0@19E8D0:MeguLitHook32.dll',origin:'live'},'MeguLitBody');
const said=g=>g.events.filter(m=>m.hookSource).map(m=>flat(m.hookSource));
function start(t){const g=live(t,PROFILE,{client:CLIENT});let now=1e6;g.hook.now=()=>now;g.hook.enabled=true;return Object.assign(g,{wait:ms=>{now+=ms;}});}

test('读档：上一句刚画就清掉，文本流把两句并成一条，只读还在页上的那一句',t=>{
 const g=start(t);type(g,1,WAS,411,544);g.wait(5);B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=1');type(g,2,NOW,311,516);g.wait(390);
 read(g,WAS+'\n'+NOW);
 assert.deepEqual(said(g).map(s=>s.replace('【武】','')),[BARE]);
 assert.equal(flat(g.page().lines.map(l=>l.text).join('')),NOW,'位置那一行照旧');
});
test('清掉好几句再并成一条、后面又带着半句重复：都只剩页上那一句',t=>{
 const g=start(t);type(g,1,'おはよう。',100,500);B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=1');type(g,2,WAS,411,544);B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=2');
 type(g,3,NOW,311,516);g.wait(300);read(g,'おはよう。'+WAS+NOW+NOW.slice(0,-2));
 assert.deepEqual(said(g).map(s=>s.replace('【武】','')),[BARE]);
});
test('还在页上的句子、本来就以上一句开头的句子，一个字不少',t=>{
 const page=['十月二十二日。','目が覚めた。'],g=start(t);type(g,1,page[0],40,40);type(g,2,page[1],40,70);g.wait(100);
 assert.equal(B.standingOnly(g.hook,page.join('')),page.join(''),'日记页两句都在');
 B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=2');const next='目が覚めた。もう昼だった。';type(g,3,next,40,40);
 assert.equal(B.standingOnly(g.hook,next),next);
 B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=3');type(g,4,'いつもの朝だ。',40,40);g.wait(5000);
 assert.equal(B.standingOnly(g.hook,next+'いつもの朝だ。'),next+'いつもの朝だ。','早就清掉的不算');
});

/* the page in the browser: every frame, whether the sentence and its translation are on the screen */
async function frames(t,messages,run){
 Object.assign(process.env,{TEMP,TMP});
 const reader=await openReader(t,m=>Number.isSafeInteger(m.id)&&typeof m.text==='string'?{replies:[{method:'deliver',args:[m.id,'我先确认一下，你知道这是不可抗力吧？',false,'',{target:'zh',source:'mt'}]}]}:{replies:[]});
 if(!reader)return null;
 const out=await reader.page.evaluate(async({profile,messages,run})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms));b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:c,pos:'名詞'}));
  send({gameProfile:profile});send({bound:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});b.applyGalPreferences({typewriter:false},{persist:false});await wait(200);
  const up=n=>n.textContent.trim()&&n.getBoundingClientRect().width>0&&n.checkVisibility({opacityProperty:true,visibilityProperty:true}),frames=[],t0=performance.now();let on=true;
  const look=()=>{frames.push({t:Math.round(performance.now()-t0),text:[...document.querySelectorAll('.sentence-window .sentence-text .char-token,.megulit-page-lines .megulit-page-char')].filter(up).map(n=>n.textContent).join(''),
   tr:[...document.querySelectorAll('.sentence-window .megulit-cn-output')].filter(up).map(n=>n.textContent.trim()).join('')});if(on)requestAnimationFrame(look);};requestAnimationFrame(look);
  for(const [ms,m] of messages)setTimeout(()=>send(m),ms);await wait(run);on=false;return frames;
 },{profile:PROFILE,messages,run});
 assert.deepEqual(reader.errors,[]);return out;
}
/* merged: the sentence reaches the reader with characters in front that were never on this page */
for(const merged of [false,true])test(`推进：日文和译文同一刻离开屏幕（${merged?'句子比页上那一行多几个字':'句子和页上一样'}）`,{timeout:60000},async t=>{
 const g=start(t),out=[];let n=[0,0];
 const take=at=>{for(const m of [...g.sent.slice(n[0]).filter(m=>/^textPlace/.test(m.type)),...g.events.slice(n[1]).filter(m=>m.hookSource)])out.push([at,merged&&m.hookSource?{...m,hookSource:WAS.replace('【純夏】','')+'\n'+NOW}:m]);n=[g.sent.length,g.events.length];};
 type(g,2,NOW,311,516);g.hook.deliverSource(NOW,'live');take(0);
 out.push([2900,{type:'gamePress'}]);B.receive(g.hook,'ToMe_DRAWRUN engine=rugp cleared=2');take(3000);
 const f=await frames(t,out,4600);if(!f)return;
 const before=f.filter(x=>x.t<2900).at(-1);assert.ok(before.text&&before.tr,'推进之前两样都在 '+JSON.stringify(before));
 const text=f.findLast(x=>x.text)?.t,tr=f.findLast(x=>x.tr)?.t;
 assert.ok(text<4300,'日文收走了 '+text);assert.ok(Math.abs(tr-text)<=50,`日文留到 ${text}，译文留到 ${tr}`);
});
