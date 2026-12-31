// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31: a user rewrote the back of the MeguLit card in Anki; the next card MeguLit saved put MeguLit's own back over it. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {Anki,fields,extraFields,FRONT,BACK,PLAY,CSS,isReleased}=require('../core/anki.cjs'),{removeManagedReading}=require('../services/anki-model.cjs');
const sha=t=>createHash('sha256').update(t).digest('hex').slice(0,16);
/* the backs of earlier releases: before the game's name was on the card, and v1.0.0 with the field Reading */
const NO_GAME=BACK.replace(/\{\{#Game\}\}[^]*?\{\{\/Game\}\}/,'');
const FIRST=NO_GAME.replace(/<div class="tm-sec">\n\{\{#WordReading\}\}([^\n]*?)\{\{\/WordReading\}\}/,(_,row)=>'<div class="tm-sec">'+row.replace('{{WordReading}}','{{Reading}}'));
const word={surface:'言葉',reading:'ことば',sentence:'言葉を覚える'};
function collection({front=FRONT,back=BACK,css=CSS,own=[...fields,...extraFields],refuse=[]}={}){
 const state={front,back,css,fields:[...own],notes:0},writes=[],anki=new Anki();
 anki.call=async(_c,action,p={})=>{
  if(refuse.includes(action))throw Error('AnkiConnect: '+action+' refused');
  if(/^update|FieldAdd|FieldRemove/.test(action))writes.push(action);
  switch(action){
   case 'modelNames':return ['MeguLit'];
   case 'modelFieldNames':return [...state.fields];
   case 'modelFieldAdd':state.fields.push(p.fieldName);return null;
   case 'modelFieldRemove':state.fields=state.fields.filter(f=>f!==p.fieldName);for(const k of ['front','back'])state[k]=state[k].replaceAll('{{'+p.fieldName+'}}','');return null;
   case 'modelTemplates':return {'日本語':{Front:state.front,Back:state.back}};
   case 'updateModelTemplates':({Front:state.front,Back:state.back}=Object.values(p.model.templates)[0]);return null;
   case 'modelStyling':return {css:state.css};
   case 'updateModelStyling':state.css=p.model.css;return null;
   case 'findNotes':case 'notesInfo':return [];
   case 'addNote':state.notes++;return state.notes;
   default:return null;
  }};
 return {anki,state,writes};
}
const MINE=BACK+'\n<p>自分で足した行</p>';

test('a back, front or styling the user wrote is still there after the next cards',async()=>{
 const mine={front:FRONT+'<!-- mine -->',back:MINE,css:CSS+'\n.tm-word{color:teal}'},c=collection(mine);
 for(const config of [{},{ankiAutoplay:true},{}]){c.anki.upgradedModels.clear();/* MeguLit started again */await c.anki.sync(word,config,null);}
 assert.equal(c.state.notes,3,'the cards themselves are saved');
 assert.deepEqual({front:c.state.front,back:c.state.back,css:c.state.css},mine);
});

test('only the edited part is left alone; the others are brought up to date',async()=>{
 const c=collection({back:NO_GAME,css:'.card{color:red}'});await c.anki.sync(word,{},null);
 assert.equal(c.state.back,BACK);assert.equal(c.state.css,'.card{color:red}');
});

test('every version MeguLit released is brought up to date, whichever it is',async()=>{
 assert.deepEqual([sha(FIRST),sha(NO_GAME)],['f097ad3d29d9c56c','bec9eebe1b7d550f'],'the released texts, to the letter');
 for(const back of [FIRST,NO_GAME,BACK,NO_GAME.replace(/\n/g,'\r\n')+'\r\n']){
  const c=collection({back,own:fields});await c.anki.sync(word,{},null);assert.equal(c.state.back,BACK);
  await c.anki.sync(word,{ankiAutoplay:true},null);assert.equal(c.state.back,BACK+PLAY);
 }
});

test('what is given out today is on the list of released versions',()=>{
 for(const [part,text] of [['Front',FRONT],['Back',BACK],['Back',BACK+PLAY],['css',CSS]])assert.ok(isReleased(part,text),part+' changed: add its hash to RELEASED in core/anki.cjs and keep the old ones');
});

test('a card up to date is not written again, and a template that cannot be read or written stays as it was while the card is saved',async()=>{
 const same=collection();await same.anki.sync(word,{},null);assert.deepEqual(same.writes,[]);
 for(const action of ['modelTemplates','updateModelTemplates']){
  const c=collection({back:MINE.replace('自分','私'),refuse:[action]});await c.anki.sync(word,{},null);assert.match(c.state.back,/私で足した行/);assert.equal(c.state.notes,1,action);
  const old=collection({back:NO_GAME,refuse:[action]});await old.anki.sync(word,{},null);assert.equal(old.state.back,NO_GAME);assert.equal(old.state.notes,1,action);
 }
});

test('a card the user built on the old field Reading keeps the field; MeguLit\'s own old card lets it go',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-anki-kept-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const mine=FIRST+'<p>{{Reading}}</p>',c=collection({back:mine,own:[...fields,'Reading']});
 assert.equal((await removeManagedReading(root,{},c.anki)).readingRemoved,false);assert.equal(c.state.back,mine);assert.ok(c.state.fields.includes('Reading'));
 const old=collection({back:FIRST,own:[...fields,'Reading']});
 assert.equal((await removeManagedReading(root,{},old.anki)).readingRemoved,true);assert.equal(old.state.back,BACK);
});
