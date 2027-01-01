// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 Fate/stay night REMASTERED, first play: a sentence read for the first time stood there without readings for 0.2 to 0.9 s, then all of them
   appeared at once. The page asked the service for the words only when it had the sentence, and had to wait for the way there and back. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const LINES=['闇を弾く声で、彼女は言った。','心臓を串刺しにせんと迫る。'];

/* -> frames that showed kanji without its reading (bare) and with it (both); ahead: the service's words come before the sentence does */
async function read(t,ahead,rows){
 const reader=await openReader(t);if(!reader)return null;
 const out=await reader.page.evaluate(async({LINES,ahead,rows,profile})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms)),out=[];
  const read={心臓:'しんぞう',串刺し:'くしざし',彼女:'かのじょ',闇:'やみ',弾:'はじ',声:'こえ',言:'い',迫:'せま'};
  const words=text=>{const o=[];for(let i=0;i<text.length;){const w=Object.keys(read).find(k=>text.startsWith(k,i))||text[i];o.push({surface:w,reading:read[w]||w,pos:'名詞',source:'SudachiDict Full'});i+=w.length;}return o;};
  let asked=0;b.localTokenize=async text=>{asked||=performance.now();await wait(20);return words(text);};
  send({gameProfile:profile});send({bound:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});
  b.applyGalPreferences({furigana:true,rubyScale:.5,typewriter:true,autoScale:false},{persist:false});await wait(600);
  for(const [i,text] of LINES.entries()){
   const rects=[...text].map((_,k)=>[100+k*40,200,40,40]),id='g:'+(i+1);asked=0;
   send({type:'textPlace',id,engine:'gpu',text,rects,emBox:1,client:[1088,640]});
   if(rows)send({type:'textPlacePage',awake:true,armed:true,engineRows:true,ownRows:true,client:[1088,640],lines:[{id,text,rects,emBox:1}]});
   if(ahead)send({type:'lineTokens',text,tokens:words(text)});
   const from=performance.now();send({hookActive:true,hookSource:text,hookSequence:i+1,hookSourceOrigin:'live'});
   let bare=0,both=0;const seen=n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true});
   while(performance.now()-from<700){await new Promise(r=>requestAnimationFrame(r));
    const kanji=[...document.querySelectorAll('.sentence-text .char-token')].filter(c=>/[一-龯]/.test(c.textContent)&&seen(c));if(!kanji.length)continue;
    if(kanji.every(c=>c.closest('.megulit-ruby-base[data-megulit-reading]')))both++;else bare++;}
   out.push({wait:asked?Math.round(asked-from):null,bare,both});
  }
  return out;
 },{LINES,ahead,rows,profile:Profiles.profileFor({engine:'未知引擎',exe:'game.exe',layoutReady:true})});
 assert.deepEqual(reader.errors,[]);return out;
}
for(const rows of [true,false])test(`words sent ahead of the sentence: no frame shows its kanji without readings (${rows?'a page of rows':'one line'})`,{timeout:60000},async t=>{
 const r=await read(t,true,rows);if(!r)return;
 for(const line of r)assert.deepEqual([line.bare,line.both>0],[0,true],JSON.stringify(r));
});
/* 2027-01-02 (うたわれるもの, マブラヴ（Muv-Luv）): and when the words are not split yet: the characters wait for that, 0.1 s at the most */
for(const rows of [true,false])test(`words split after the sentence came: no frame shows its kanji without readings (${rows?'a page of rows':'one line'})`,{timeout:60000},async t=>{
 const r=await read(t,false,rows);if(!r)return;
 for(const line of r)assert.deepEqual([line.bare,line.both>0],[0,true],JSON.stringify(r));
});
test('the service splits a line as soon as its text is known, also one that waits for its draw',async()=>{
 const {HookNative}=require('../core/hook-native.cjs'),{Reader}=require('../services/reader.cjs');
 const coming=[],hooks={profile:{},lineComing:t=>coming.push(t),undrawn:()=>true,state:{},trace(){},now:()=>0};
 const proof=require('../core/drawn-proof.cjs'),waits=proof.waits;proof.waits=()=>true;
 try{HookNative.prototype.deliverSource.call(hooks,'　闇を弾く声で、彼女は言った。','live');}finally{proof.waits=waits;}
 assert.deepEqual(coming,['　闇を弾く声で、彼女は言った。']);
 const sent=[],asked=[];
 const reader={gal:{preferences:{furigana:true}},prefs:()=>({}),emit:(e,d)=>sent.push(d),runtime:{learning:()=>({installed:()=>true,request:async(c,a,l,o)=>{asked.push([c,a.text,o]);return [{surface:'闇'}];}})}};
 Reader.prototype.readAhead.call(reader,coming[0]);await new Promise(r=>setTimeout(r,20));
 assert.deepEqual(asked,[['tokenize_text',LINES[0],{names:true}]]);
 assert.deepEqual(sent,[{type:'lineTokens',text:LINES[0],tokens:[{surface:'闇'}]}]);
 reader.gal.preferences.furigana=false;Reader.prototype.readAhead.call(reader,coming[0]);await new Promise(r=>setTimeout(r,20));assert.equal(asked.length,1,'furigana off: nothing is split');
});
