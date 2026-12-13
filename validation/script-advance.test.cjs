// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {HookNative}=require('../core/hook-native.cjs'),{profileFor}=require('../core/profiles/index.cjs');
const {Matcher}=require('../services/original-text.cjs');
const A='　青い空。',B='　週の始まりは晴れだった。';
function repeat({on=true,script=[A,B],age=200,stream='main',replyText,replaced=true,other={},origin='live',selected=true}={}){
 let now=10000;
 const seen=[],h=new HookNative({native:__dirname,hook:__dirname},e=>{if(e.hookSource)seen.push(e.hookSource);},()=>{},()=>now);
 clearInterval(h.timer);h.trace=()=>{};
 h.setProfile(profileFor({engine:'bgi',official:{page:{recoverScriptAdvance:on}}}));
 const name='EmbedBGI',code='selected-code';
 h.state={...h.state,hookActive:true,hookThreads:[{id:'main',selected,name,code}]};
 h.enabled=true;h.selectedId='main';h.sourceStream=code;
 if(script){
  const index=new Matcher(script,script);
  h.originalText={kind:'patch',pageNext:(a,b)=>index.pageNext(a,b)};
 }
 const send=(text,from='live',delay=14000)=>{
  now+=delay;
  h.writeback={text:(replyText||text).trim(),serial:h.serial,sequence:h.state.hookSequence,at:now-age,replaced,stream,...other};
  h.emitSource(text,from,'',0,{type:'hookSource',sourceCode:code,sourceName:name,bridgeSerial:h.serial,hookActive:true,text});
 };
 send(A);send(B);send(A);send(A,'live',250);send(B,origin);send(B,origin);
 return seen;
}
test('BGI 读档后重新走到相邻台词，只交付一次已经藏住的下一句',()=>{
 assert.deepEqual(repeat(),[A,B,A,B]);
 assert.equal(profileFor({engine:'bgi'}).page.recoverScriptAdvance,false);
 assert.equal(require('../core/profiles/domains.cjs').layerOf('page.recoverScriptAdvance'),'version');
});
test('缺少原版顺序、同流新回执或显式版本授权时仍过滤上一句重绘',()=>{
 for(const options of [{on:false},{script:null},{script:[A,'何かが光った。',B]},{stream:'side'},{selected:false},
  {age:5000},{age:-1},{replyText:A},{replaced:false},{other:{sequence:99}},{other:{serial:-1}},{origin:'history'}])
  assert.deepEqual(repeat(options),[A,B,A],JSON.stringify(options));
});
