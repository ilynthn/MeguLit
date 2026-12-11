// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-01 制服カノジョ3（制服女友3）, owner's 1130k run: the first line of the opening showed as
   「衣装おっけー！　ウエストぴったりでよかった～」ゆい. Utage sets the message box and then the name box (both TMP_Text.set_text on the
   same hook); HookBridge sent them as one text, 「…」\nゆい, and the Unity box took the name line for a wrap of the line. The bound
   script holds ゆい only as a speaker name: with source.scriptNameLines (the Utage engine layer) it is the speaker, not text.
   Replayed through HookNative with this game's profile and the opening rows of its real script (0001_intro). */
const test=require('node:test'),assert=require('node:assert/strict');
const {replay}=require('./helpers/hook-replay.cjs'),P=require('../core/profiles/index.cjs');
const SHA='6ea5057778ca3b2e1b87af7249a4ec18009726345d7398bc9f38959c5a359faf';
const TMP='EXHMXF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY',NAME='TMP_Text:TMP_Text:ring:String:String:String:String:String:';
const ROWS=[
 {id:'0001_intro#10.name',index:9,kind:'speaker-name',text:'ゆい'},
 {id:'0001_intro#10',index:10,kind:'dialogue',text:'「衣装おっけー！　ウエストぴったりでよかった～」',speaker:'ゆい',color:'#de4959'},
 {id:'0001_intro#26.name',index:27,kind:'speaker-name',text:'ひまり'},
 {id:'0001_intro#26',index:28,kind:'dialogue',text:'「じゃきん！！　ひま、モデルも～～～ど！！」',speaker:'ひまり',color:'#e87800'},
 {id:'0001_intro#33',index:36,kind:'narration',text:'部室備え付けの更衣室から現れたのは４人のモデルたち。',color:'#303030'},
];
const profile=engine=>P.profileFor({exe:'D:/games/seifuku3/SEIFUKU3.exe',exeSha256:SHA,engine,title:'制服カノジョ3'});
const lines=(texts,p=profile('unity'))=>{const {events}=replay(texts.map((text,i)=>({t:1000+i*4000,m:{type:'hookSource',text,sourceName:NAME,sourceCode:TMP}})),{name:'SEIFUKU3.exe',profile:p,model:[{records:ROWS}]});
 return events.filter(e=>typeof e?.hookSource==='string'&&e.hookSource).map(e=>[e.hookSource,e.hookSpeaker||'']);};

test('制服カノジョ3: the name box sent with the line is the speaker, never text after the line',()=>{
 assert.deepEqual(lines(['「衣装おっけー！　ウエストぴったりでよかった～」\nゆい','「じゃきん！！　ひま、モデルも～～～ど！！」\nひまり','部室備え付けの更衣室から現れたのは４人のモデルたち。']),[
  ['「衣装おっけー！　ウエストぴったりでよかった～」','ゆい'],
  ['「じゃきん！！　ひま、モデルも～～～ど！！」','ひまり'],
  ['部室備え付けの更衣室から現れたのは４人のモデルたち。',''],
 ]);
 assert.equal(profile('unity').source.scriptNameLines,true,'the Utage engine layer');
});

test('other engines keep the kernel default',()=>{
 assert.equal(P.profileFor({}).source.scriptNameLines,false);
 for(const e of ['unity','kirikiri','artemis','yuris'])assert.equal(P.profileFor({engine:e,exe:'D:/x/other.exe'}).source.scriptNameLines,false,e);});

test('制服カノジョ3 keeps the speaker when the library still reports an old engine',()=>{
 const old=profile('kirikiri');
 assert.deepEqual(lines([ROWS[1].text+'\nゆい'],old),[[ROWS[1].text,'ゆい']]);
});
