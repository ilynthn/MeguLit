// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 Fate/stay night REMASTERED, first play: a sentence read for the first time stood there without readings for 0.2 to 0.9 s, then all of them
   appeared at once. The page asked the service for the words only when it had the sentence, and had to wait for the way there and back. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs'),Profiles=require('../core/profiles/index.cjs');
const LINES=['闇を弾く声で、彼女は言った。','心臓を串刺しにせんと迫る。','セイバーは、闇を弾く声で言った。'];

/* -> frames that showed kanji without its reading (bare) and with it (both); ahead: the service's words come before the sentence does */
async function read(t,ahead,rows,{typewriter=true,takes=20}={}){
 const reader=await openReader(t);if(!reader)return null;
 const out=await reader.page.evaluate(async({LINES,ahead,rows,typewriter,takes,profile})=>{
  const b=window.__megulitChinese,send=window.playLine,wait=ms=>new Promise(r=>setTimeout(r,ms)),out=[];
  const read={心臓:'しんぞう',串刺し:'くしざし',彼女:'かのじょ',闇:'やみ',弾:'はじ',声:'こえ',言:'い',迫:'せま'};
  const words=text=>{const o=[];for(let i=0;i<text.length;){const w=Object.keys(read).find(k=>text.startsWith(k,i))||text[i];o.push({surface:w,reading:read[w]||w,pos:'名詞',source:'SudachiDict Full'});i+=w.length;}return o;};
  let asked=0,answered=0,questions=[];b.localTokenize=async text=>{asked||=performance.now();questions.push(text);await wait(takes);answered||=performance.now();return words(text);};
  send({gameProfile:profile});send({bound:true,hookActive:true,interfaceMode:'translation'});b.textPlaceMode({on:true,game:'1'});
  b.applyGalPreferences({furigana:true,rubyScale:.5,typewriter,autoScale:false},{persist:false});await wait(600);
  for(const [i,text] of LINES.entries()){
   const rects=[...text].map((_,k)=>[100+k*40,200,40,40]),id='g:'+(i+1);asked=0;answered=0;questions=[];
   send({type:'textPlace',id,engine:'gpu',text,rects,emBox:1,client:[1088,640]});
   if(rows)send({type:'textPlacePage',awake:true,armed:true,engineRows:true,ownRows:true,client:[1088,640],lines:[{id,text,rects,emBox:1}]});
   if(ahead)send({type:'lineTokens',text,tokens:words(text)});
   const from=performance.now();send({hookActive:true,hookSource:text,hookSequence:i+1,hookSourceOrigin:'live'});
   let bare=0,both=0,first=0,early=0,late=0;const seen=n=>n.checkVisibility({opacityProperty:true,visibilityProperty:true});
   while(performance.now()-from<700){await new Promise(r=>requestAnimationFrame(r));
    const there=[...document.querySelectorAll('.sentence-text .char-token')].filter(seen),kanji=there.filter(c=>/[一-龯]/.test(c.textContent));if(text.startsWith([...there].map(c=>c.textContent).join('')))first||=there.length;if(!kanji.length)continue;
    if(kanji.every(c=>c.closest('.megulit-ruby-base[data-megulit-reading]')))both++;else{bare++;if(performance.now()-asked<40)early++;if(answered&&answered<performance.now()-1)late++;}}
   out.push({wait:asked?Math.round(asked-from):null,took:asked?Math.round(answered-asked):null,early,late,questions:questions.filter(q=>q===text).length,bare,both,first,all:text.length});
  }
  return out;
 },{LINES,ahead,rows,typewriter,takes,profile:Profiles.profileFor({engine:'未知引擎',exe:'game.exe',layoutReady:true})});
 assert.deepEqual(reader.errors,[]);return out;
}
for(const rows of [true,false])test(`words sent ahead of the sentence: no frame shows its kanji without readings (${rows?'a page of rows':'one line'})`,{timeout:60000},async t=>{
 const r=await read(t,true,rows);if(!r)return;
 for(const line of r)assert.deepEqual([line.bare,line.both>0],[0,true],JSON.stringify(r));
});
/* the characters wait 50 ms for their readings (READINGS_MS). An answer that came in that time: no frame without them. One that took longer, a slow machine: no
   frame without them before the 50 ms are over (the clock starts up to 10 ms before the question), and one at the most once the answer is there */
function inTime(line,r){
 assert.ok(line.both>0,JSON.stringify(r));
 if(line.took<=44)assert.equal(line.bare,0,JSON.stringify(r));
 assert.equal(line.early,0,'shown before its time '+JSON.stringify(r));assert.ok(line.late<=1,'the answer was there '+JSON.stringify(r));
}
/* 2027-01-02 (うたわれるもの, マブラヴ（Muv-Luv）): and when the words are not split yet: the characters wait for that, 0.1 s at the most */
for(const rows of [true,false])test(`words split after the sentence came: no frame shows its kanji without readings (${rows?'a page of rows':'one line'})`,{timeout:60000},async t=>{
 const r=await read(t,false,rows);if(!r)return;
 for(const line of r)inTime(line,r);
});
/* the row was told, and its words asked for, before the reader had the sentence; then the same sentence was asked for again, and its characters were shown while
   the second answer was on its way, the first one long there */
for(const rows of [true,false])test(`a sentence is split once, and the answer is used at once (${rows?'a page of rows':'one line'})`,{timeout:60000},async t=>{
 const r=await read(t,false,rows,{takes:38});if(!r)return;
 for(const line of r){assert.equal(line.questions,1,JSON.stringify(r));inTime(line,r);}
});
/* マブラヴ（Muv-Luv）: 「タケルちゃん、」 stood there alone for 0.2 s, the rest of the sentence, which the game had drawn with it, waited for its readings */
test('a page of rows: a sentence drawn at once comes whole, not its first kana alone',{timeout:60000},async t=>{
 const r=await read(t,false,true);if(!r)return;
 for(const line of r.slice(1)){inTime(line,r);if(line.took<=44)assert.equal(line.first,line.all,JSON.stringify(r));}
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
 /* as the page has it, its leading blank too: sent without it, the page's sentence did not match and was asked for again */
 assert.deepEqual(asked,[['tokenize_text',coming[0],{names:true}]]);
 assert.deepEqual(sent,[{type:'lineTokens',text:coming[0]},{type:'lineTokens',text:coming[0],tokens:[{surface:'闇'}]}]);
 reader.gal.preferences.furigana=false;Reader.prototype.readAhead.call(reader,coming[0]);await new Promise(r=>setTimeout(r,20));assert.equal(asked.length,1,'furigana off: nothing is split');
});
/* 2027-01-02: a splitter that takes longer than a sentence can wait (a slow machine: 0.5 s and more after each click) is asked before the click */
test('the sentence on the screen is the script\'s: the next one is split while it is read',async()=>{
 const {ScriptLineSync}=require('../core/script-line-sync.cjs'),{Reader}=require('../services/reader.cjs');
 const texts=['　闇を弾く声で、彼女は言った。','「心臓を」','　串刺しにせんと迫る。','　彼女は逃げた。'];
 const sync=new ScriptLineSync([{records:[...texts.map((text,i)=>({id:'r'+i,kind:'narration',text,index:i}))]}]),asked=[];
 const reader=Object.assign(Object.create(Reader.prototype),{root:require('node:path').join(__dirname,'no-such-root'),folder:'',active:()=>true,gal:{send(){},hooks:{scriptSync:sync}},runtime:{config:()=>({}),learning:()=>null,services:()=>({gameEvent:async()=>{}})},
  immersion:{currentText:'',source(){},bind(){}},pendingLines:[],readAhead:t=>asked.push(t),emit(){},prefs:()=>({scriptPrefetch:false}),targetLanguage:()=>'zh'});
 const say=(text,more)=>{asked.length=0;reader.event({hookSource:text,hookSourceOrigin:'live',...more});return [...asked];};
 sync.observe(texts[0]);
 assert.deepEqual(say(texts[0]),[texts[1]]);
 assert.deepEqual(say(texts[0],{hookSourcePreview:true}),[],'a skipped line');
 assert.deepEqual(say('闇を弾く声で、彼女は言った。'),[],'the game does not show the script as it is written: what comes next is not known to the character');
});
