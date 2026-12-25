// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 ファタモルガーナの館（海市蜃楼之馆）实录：开局黑屏和回到标题画面时，「選択ライン」「女中のテーマ…」这些图片名、音乐名被当成台词画了出来。
   Krkr2wcs 挂的是引擎抄字符串的函数，画不画的都会给；剧本里没有、画字的钩子也没给过的就不是台词。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs'),P=require('../core/profiles/index.cjs');
function rig(t,script=[]){
 const timers=[];t.mock.timers.enable({apis:['setTimeout']});
 const h=Object.create(HookNative.prototype),out=[],art=[];let now=5000;
 Object.assign(h,{profile:P.profileFor({exe:'E:/GAL/fata_jp.exe',engine:'KiriKiri'}),now:()=>now,state:{},windowState:{},trace(){},notify(){},serial:1,recentSources:[],
  codepage:{fix:(s,text)=>({text,locked:false}),mode:()=>''},languageCheck(){},japaneseGuard(){},scriptOptionsAfterLine(){},choiceCandidate(){},
  originalText:{},resolveSource:x=>script.includes(x)?{status:'exact',japanese:x}:null,artLocate:x=>art.push(x),
  foreignJapanese:()=>'',originalTextFor:x=>x,locatePage(){},pageRoute:()=>false,deliverSource(x){out.push(x);this.recentSources.push(HookNative.flat(x));}});
 const pass=ms=>{now+=ms;t.mock.timers.tick(ms);};
 return {h,out,art,pass,line:text=>h.source({text,sourceCode:'HWN0',sourceName:'Krkr2wcs',origin:'live'},''),draw:text=>{try{h.auxText({text,role:0,sourceName:'KiriKiri2'});}catch{}}};
}
const NAMES=['オープニングタイトルメニュー右から掠れ','選択ライン','女中のテーマピアノソロオープニングタイトルメニュー右から掠れ','ファタモルガーナの館歌入り'];
const STORY=['その瞬間、私は死体を見下ろしていた。','……自分の死体だ。','どこかで雨の音を聞いた。','起きてくださいな'];

test('开局黑屏：故事还没开始，剧本里没有、也没人画过的名字不当台词',t=>{
 const r=rig(t,STORY);for(const name of NAMES){r.line(name);r.pass(1500);}assert.deepEqual(r.out,[]);
 r.line(STORY[0]);assert.deepEqual(r.out,[STORY[0]],'剧本里的句子当场就来');
});
test('读了一段再回标题画面：同样不上屏；剧本里没有、但真画出来的句子（带主角名字）照常来，顺序不乱',t=>{
 const r=rig(t,STORY);for(const s of STORY){r.line(s);r.draw(s);r.pass(3000);}assert.deepEqual(r.out,STORY);
 for(const name of NAMES){r.line(name);r.pass(1500);}assert.deepEqual(r.out,STORY);
 r.line('ミシェルさん、おはようございます。');r.pass(200);r.draw('ミシェルさん、おはようございます。');r.pass(600);assert.equal(r.out.at(-1),'ミシェルさん、おはようございます。');
 r.line('ミシェルさん、こちらへどうぞ。');r.pass(100);r.draw('ミシェルさん、こちらへ');r.line(STORY[0]);assert.deepEqual(r.out.slice(-2),['ミシェルさん、こちらへどうぞ。',STORY[0]],'下一句来了，等着的那句先交');
});
test('画字的钩子听不到这部游戏的句子，或没有剧本：照旧',t=>{
 const r=rig(t,STORY);for(const s of STORY){r.line(s);r.pass(3000);}r.line('ミシェルさん、おはようございます。');assert.equal(r.out.at(-1),'ミシェルさん、おはようございます。');
 t.mock.timers.reset();const none=rig(t);none.h.originalText=null;none.line('その瞬間、私は死体を見下ろしていた。');assert.equal(none.out.length,1);
});
test('短的标题卡字可能写在图上：交给画面识别去找',t=>{const r=rig(t,STORY);r.line('館がある');r.pass(1500);assert.deepEqual([r.out,r.art],[[],['館がある']]);});
test('刚装好第一次启动：原文表还在建，剧本模型已经读好，名字照样不上屏，剧本里的句子当场就来',t=>{
 const row=(text,i)=>({id:String(i),kind:'narration',text,langs:{ja:text}}),r=rig(t);r.h.originalText=null;
 r.h.setScriptModel([{records:STORY.map(row)}]);assert.equal(r.h.scriptSync?.hasScriptLines,true);
 for(const name of NAMES){r.line(name);r.pass(1500);}assert.deepEqual(r.out,[]);
 r.line(STORY[2]);assert.deepEqual(r.out,[STORY[2]]);
 r.line('ミシェルさん、おはようございます。');assert.equal(r.out.length,2,'故事开始了、画字的钩子又听不到：剧本里没有的句子也不拦');
});
