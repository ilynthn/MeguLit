// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Users, 2026-12-31: cards MeguLit puts into Anki never play by themselves, even with the deck's autoplay on. */
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {Anki,fields,BACK}=require('../core/anki.cjs');
function collection(back=BACK){
 const anki=new Anki(),calls=[],state={templates:{'日本語':{Front:'front',Back:back}},note:null};
 anki.call=async(config,action,params={})=>{calls.push(action);
  switch(action){
   case 'modelNames':return ['MeguLit','Mine'];
   case 'modelFieldNames':return [...fields,'SentenceFurigana','SentenceTranslation','SentenceAudio','Screenshot','WordReading','Game','TranslationSource'];
   case 'modelTemplates':return structuredClone(state.templates);
   case 'updateModelTemplates':Object.assign(state.templates,params.model.templates);return null;
   case 'findNotes':return [];
   case 'addNote':state.note=params.note;return 7;
   default:return null;
  }};
 return {anki,calls,state,back:()=>state.templates['日本語'].Back};
}
/* what Anki does with the back of a card: run its script over the card's players. focus: true, false, or 'soon' (Anki gives the card the
   keyboard just after turning it). phone: AnkiDroid and AnkiMobile */
async function turn(back,{hidden=false,focus=true,phone=false}={}){
 const played=[],clip=name=>({play(){played.push(name);return Promise.resolve().then(()=>this.onended());}});
 const document={hidden,hasFocus:()=>focus===true,querySelectorAll:q=>q==='.tm-play audio'?[clip('word'),clip('sentence')]:[]};
 const window=new EventTarget(),timers=[],navigator={userAgent:phone?'Mozilla/5.0 (Linux; Android 15) AnkiDroid':'Mozilla/5.0 QtWebEngine/6.9 Chrome/130 Anki'};
 for(const [,code] of back.matchAll(/<script>([^]*?)<\/script>/g))vm.runInNewContext(code,{document,window,navigator,setTimeout:f=>timers.push(f)});
 if(focus==='soon')window.dispatchEvent(new Event('focus'));
 for(let i=0;i<8;i++)await null;
 for(const f of timers)f();
 window.dispatchEvent(new Event('focus'));/* much later: Anki is opened, the card still there */
 for(let i=0;i<8;i++)await null;
 return played;
}
const word={surface:'言葉',reading:'ことば',sentence:'言葉を覚える'};

test('with the switch on, a card turned in Anki plays the word and then the sentence',async()=>{
 const c=collection();await c.anki.sync(word,{ankiAutoplay:true},{data:'QQ=='});
 assert.deepEqual(await turn(c.back()),['word','sentence']);
 assert.deepEqual(await turn(c.back(),{focus:'soon'}),['word','sentence'],'also when the button below the card was clicked');
 assert.deepEqual(await turn(c.back(),{phone:true,focus:false}),['word','sentence'],'and on a phone');
 assert.doesNotMatch(c.back().slice(BACK.length),/\{\{|\}\}/,'nothing in the script reads as an Anki field');
 assert.match(c.state.note.fields.Audio,/^<audio controls preload="none"/,'the note itself is saved as before');
});

/* measured 2026-12-31: Anki's window hidden from outside, the card still says document.hidden=false */
test('an Anki MeguLit keeps hidden stays silent, also when it is opened later',async()=>{
 const c=collection();await c.anki.sync(word,{ankiAutoplay:true},null);
 assert.deepEqual(await turn(c.back(),{hidden:false,focus:false}),[]);
 assert.deepEqual(await turn(c.back(),{hidden:true}),[]);
});

test('left alone, cards stay silent as before',async()=>{
 const c=collection();await c.anki.sync(word,{},{data:'QQ=='});
 assert.equal(c.back(),BACK);assert.deepEqual(await turn(c.back()),[]);
});

test('turning the switch changes the cards already in Anki through the template only, both ways',async()=>{
 const c=collection();
 assert.equal(await c.anki.applyAutoplay({ankiAutoplay:true}),true);assert.deepEqual(await turn(c.back()),['word','sentence']);
 assert.equal(await c.anki.applyAutoplay({ankiAutoplay:false}),true);assert.equal(c.back(),BACK);
 assert.deepEqual([...new Set(c.calls)].sort(),['modelNames','modelTemplates','updateModelTemplates'],'no note, media or schedule call');
 const own=collection('my back');
 assert.equal(await own.anki.applyAutoplay({ankiAutoplay:true}),false,'a back the player edited is not replaced by the switch');
 assert.equal(await own.anki.applyAutoplay({ankiAutoplay:true,ankiModel:'Mine'}),false,'nor another note type');
});
