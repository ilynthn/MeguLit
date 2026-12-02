// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 制服カノジョ3（制服女友3）, owner's 1130k run: lines of two rows reached the reader as their second row only:
   「　とびきりの表情で魅了しちゃうよ～！」」, 「　みなさんは待機しててくださいね」」, 「『制服カノジョプロジェクト』のメンバーだ。」. The Unity box
   (core/unity-source.cjs) opens a new paragraph at a row that starts with 　 or 『 and keeps the last one; in Utage these rows
   are the second row of one script line. With source.scriptWholeBox (the Utage engine layer) a box the bound script holds whole is
   that line. Replayed through HookNative with this game's profile and the opening rows of its real script (0001_intro). */
const test=require('node:test'),assert=require('node:assert/strict');
const {replay}=require('./helpers/hook-replay.cjs'),P=require('../core/profiles/index.cjs');
const SHA='6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf';
const TMP='EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY',NAME='TMP_Text:TMP_Text:ring:String:String:String:String:String:';
const MIO='「メイクもばっちり！\n　とびきりの表情で魅了しちゃうよ～！」',KOGA='「お疲れさまです。撮影機材の準備が整うまで、\n　みなさんは待機しててくださいね」';
const NARR='彼女たちは制服の魅力を世界に発信する、\n『制服カノジョプロジェクト』のメンバーだ。',ONE='部室備え付けの更衣室から現れたのは４人のモデルたち。';
const ROWS=[
 {id:'0001_intro#15',index:16,kind:'dialogue',text:MIO,speaker:'実桜',color:'#003c3c'},
 {id:'0001_intro#33',index:36,kind:'narration',text:ONE,color:'#303030'},
 {id:'0001_intro#39',index:42,kind:'narration',text:NARR,color:'#303030'},
 {id:'0001_intro#42.name',index:45,kind:'speaker-name',text:'古賀'},
 {id:'0001_intro#42',index:46,kind:'dialogue',text:KOGA,speaker:'古賀',color:'#f05000'},
];
const profile=()=>P.profileFor({exe:'D:/games/seifuku3/SEIFUKU3.exe',exeSha256:SHA,engine:'unity',title:'制服カノジョ3'});
const shown=texts=>replay(texts.map((text,i)=>({t:1000+i*4000,m:{type:'hookSource',text,sourceName:NAME,sourceCode:TMP}})),{name:'SEIFUKU3.exe',profile:profile(),model:[{records:ROWS}]})
 .events.filter(e=>typeof e?.hookSource==='string'&&e.hookSource).map(e=>e.hookSource);

test('制服カノジョ3: a two-row line reaches the reader whole, both rows',()=>{
 assert.deepEqual(shown([MIO,ONE,NARR,KOGA]),[MIO,ONE,NARR,KOGA]);
 assert.equal(profile().source.scriptWholeBox,true,'the Utage engine layer');});

test('制服カノジョ3: with the name box in the same batch, the name goes and both rows stay',()=>{
 assert.deepEqual(shown([KOGA+'\n古賀']),[KOGA]);});

test('other engines keep the kernel default (a new paragraph at an indented row)',()=>{
 assert.equal(P.profileFor({}).source.scriptWholeBox,false);
 for(const e of ['unity','kirikiri','artemis','yuris'])assert.equal(P.profileFor({engine:e,exe:'D:/x/other.exe'}).source.scriptWholeBox,false,e);
 const {UnityBox}=require('../core/unity-source.cjs'),got=[];new UnityBox(()=>0,l=>got.push(l)).feed('s','一行目。\n　二段落目。',null);
 assert.deepEqual(got,['　二段落目。']);});
