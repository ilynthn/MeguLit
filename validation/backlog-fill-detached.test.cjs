// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* RRFZ #1176: the log fills its old lines in the background (backlog.js askMissing -> translateGuard). Those requests were written into the live
   dialogue history, so the next game line sent to an LLM had two old narration lines as its "previous" context. They are detached now. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {Reader}=require('../services/reader.cjs'),{createTranslationService}=require('../core/providers.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
// Exercise the installed callbacks, including the same dialogue resolver used
// for restored entries. No browser storage, clipboard or network is accessed.
function loadLog(rows){
 const sent=[],writes=[],bridge={};
 const key='megulit-backlog-session';
 const storage={getItem:k=>k===key?JSON.stringify(rows):null,removeItem(){},
  setItem(k,value){if(k===key)writes.push(JSON.parse(value));}};
 const context=require('node:vm').createContext({
  window:{__megulitChinese:bridge,__megulitTranslateRequest:payload=>sent.push(JSON.parse(payload))},
  document:{documentElement:{},body:{},head:{append(){}},createElement:()=>({}),querySelector:()=>null,addEventListener(){}},
  MutationObserver:class{observe(){}},localStorage:storage,sessionStorage:storage,addEventListener(){},
  setTimeout(fn){fn();return 1;},clearTimeout(){}
 });
 for(const file of ['hook-reader','backlog'])require('node:vm').runInContext(read('web/reader/modules/'+file+'.js'),context);
 return {bridge,sent,writes,entries:Array.from(bridge.backlogEntries()),ask:bridge.backlogAskMissing,translated:bridge.backlogTranslated};
}
test('a new study session keeps the restored translation, speaker, source and time on an identical line',()=>{
 const text='またね。',saved={src:text,name:'葵',scriptReading:true,tr:'See you.',origin:{source:'model'},at:123};
 const {bridge:b,writes}=loadLog([saved]);
 b.hookActive=true;b.hookSourceText=text;b.hookScriptDialogue={name:saved.name,text,scriptReading:true};
 b.studyLine={text,hookSequence:1,assist:{text:'下次见。',source:'patch'}};
 // A pair may arrive before the reader has recorded this session's first dialogue.
 b.backlogStudyAssist(b.studyLine);
 assert.equal(writes.length,0);
 b.onSourceText(text);
 b.onSourceText(text);
 b.backlogStudyAssist(b.studyLine);
 const rows=writes.at(-1);
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0],saved);
 assert.equal(rows[1].tr,'下次见。');
 assert.equal(rows[1].origin.source,'patch');
 assert.equal(rows[1].name,saved.name);
 assert.ok(rows[1].at>saved.at);
});

test('the log asks its missing lines detached with each saved speaker',()=>{
 const {sent,ask}=loadLog([{src:'また明日',name:'アカネ'},{src:'ハル\n「待って」'},{src:'今の台詞'}]);
 ask();
 assert.deepEqual(sent,[
  {type:'translateGuard',text:'「待って」',speaker:'ハル',detached:true},
  {type:'translateGuard',text:'また明日',speaker:'アカネ',detached:true}
 ]);
});
test('restored script lines keep narration and named dialogue separate from the same quoted words',()=>{
 const {sent,writes,ask,translated}=loadLog([
  {src:'「春」',tr:''},{src:'本には「春」',scriptReading:true,tr:''},
  {src:'題は「春」',scriptReading:true,name:'葵',tr:''},{src:'今の台詞'}
 ]);
 ask();
 assert.deepEqual(sent.map(m=>[m.text,m.speaker]),[['題は「春」','葵'],['本には「春」',''],['「春」','']]);
 translated('本には「春」','书中写着春',true);
 assert.deepEqual(writes[0].slice(0,3).map(e=>e.tr),['','书中写着春','']);
});
const guard=async(message)=>{
 const r=Object.create(Reader.prototype),seen=[];
 Object.assign(r,{displayLanguage:()=>'zh',gal:{hooks:{trace(){},scriptTranslation:()=>''}},runtime:{emit(){}},baseOptions:()=>({}),chainTranslate:async(t,o,extra)=>{seen.push(extra);return {text:'译:'+t};}});
 await r.message(message);await new Promise(res=>setTimeout(res,30));
 return seen[0];
};
test('translateGuard passes detached on to the chain only when asked',async()=>{
 assert.equal((await guard({type:'translateGuard',text:'雨が降り始めた。',detached:true})).detached,true);
 assert.equal((await guard({type:'translateGuard',text:'「行こう」'})).detached,false,'the visible line guard stays in the dialogue');
 assert.equal((await guard({type:'translateGuard',text:'「行こう」',detached:'yes'})).detached,false,'only true counts');
});
test('the chain hands detached to the translator without making the request quiet',async()=>{
 const r=Object.create(Reader.prototype),opts=[],events=[];
 Object.assign(r,{root:'Z:/unit-no-store',gameId:'unit',visualGeneration:1,prefs:()=>({provider:'gpt'}),zeroLatencyEnabled:()=>false,loadKeys(){},
  translator:()=>({hasKey:()=>true,translate:async(text,o)=>{opts.push(o);return 'T:'+text;}}),runtime:{emit:(n,m)=>events.push(m),local:()=>({status:()=>({installed:false})}),models:()=>({status:()=>({models:[]})})}});
 await r.chainTranslate('雨が降り始めた。',{provider:'gpt',learnerLanguage:'zh'},{detached:true});
 assert.equal(opts[0].detached,true);
 await r.chainTranslate('「行こう」',{provider:'gpt',learnerLanguage:'zh'});
 assert.equal(opts[1].detached,undefined);
});
test('a detached old line does not push the recent lines out of the next request',async()=>{
 const calls=[],translator=createTranslationService(async(url,request)=>{calls.push(JSON.parse(request.body));return {ok:true,json:async()=>({choices:[{message:{content:'译文'+calls.length}}]})};},'fixture-key');
 const o={provider:'gpt',contextEnabled:true,contextLines:4};
 for(const line of ['一行目。','二行目。','三行目。','四行目。'])await translator.translate(line,o);
 await translator.translate('ずっと前の地の文。',{...o,detached:true});
 await translator.translate('もっと前の地の文。',{...o,detached:true});
 await translator.translate('五行目。',o);
 const last=JSON.stringify(calls.at(-1).messages);
 for(const line of ['二行目。','三行目。','四行目。'])assert.ok(last.includes(line),line+' still the context');
 assert.ok(!last.includes('ずっと前の地の文。')&&!last.includes('もっと前の地の文。'),'the old narration is not');
});
/* RRFZ #1176: an older copy of a repeated line was never filled, because the newer translated copy stopped the search */
test('a fill for a repeated line skips translated copies and reaches the older empty one',()=>{
 const {entries,writes,translated}=loadLog([{src:'「はい」',tr:''},{src:'「違う」',tr:'不对'},{src:'「はい」',tr:'是的'}]);
 translated('「はい」','是的',true);
 assert.deepEqual(entries.map(e=>e.tr),['是的','不对','是的']);
 assert.equal(writes.length,1);
 translated('「はい」','好',true);
 assert.deepEqual(entries.map(e=>e.tr),['是的','不对','是的'],'keep: nothing translated is overwritten');
 translated('「はい」','好');
 assert.equal(entries[2].tr,'好','without keep the newest copy is replaced as before');
});
/* RRFZ #1289: with keep, every empty copy of a repeated line in the window is filled, not only the newest empty one */
test('a kept fill reaches every empty copy of a repeated line and saves once',()=>{
 const {entries,writes,translated}=loadLog([{src:'「はい」',tr:''},{src:'「はい」',tr:''},{src:'「違う」',tr:'不对'},{src:'「はい」',tr:'是的'},{src:'「はい」',tr:''}]);
 translated('「はい」','是',true);
 assert.deepEqual(entries.map(e=>e.tr),['是','是','不对','是的','是']);
 assert.equal(writes.length,1);
 translated('「無い」','无',true);
 assert.equal(writes.length,1,'nothing to fill, nothing saved');
});
/* 銀色、遥か（银色，遥远）: the second row of a message can arrive after the first was logged; the line that goes on is one entry of the log */
test('后半句晚到时，履历里同一句只占一条；点过才来的新句另起一条',()=>{
 const {bridge:b,writes}=loadLog([]);b.hookActive=true;
 const say=(text,continues)=>{b.hookSourceText=text;b.hookSourceContinues=continues;b.onSourceText(text);};
 say('雪月と優子さんが家に引っ越してきたのは。',0);
 say('雪月と優子さんが家に引っ越してきたのは。１年前の春休み。',20);
 say('雪月と優子さんが家に引っ越してきたのは。１年前の春休み。それから。',0);
 assert.deepEqual(writes.at(-1).map(e=>e.src),['雪月と優子さんが家に引っ越してきたのは。１年前の春休み。','雪月と優子さんが家に引っ越してきたのは。１年前の春休み。それから。']);
});
