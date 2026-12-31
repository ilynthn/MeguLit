// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 a card made while Anki is closed, syncing or gone half way must not be lost: it is kept with its voice and picture, goes to
   Anki in order and once, and leaves only when Anki has it. AnkiConnect is a stand-in here; no Anki is started or reached. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Anki,fields,extraFields}=require('../core/anki.cjs'),{openStore}=require('../services/store.cjs'),{Reader}=require('../services/reader.cjs');
const realFetch=globalThis.fetch;

/* as much of AnkiConnect as a card needs. down: closed · busy: open without a collection · dropAfter: the action is done, its answer is lost */
function fakeAnki(){
 const state={down:false,busy:false,dropAfter:'',refuse:'',forgets:false,decks:new Set(['Default']),models:new Set(['MeguLit']),notes:new Map(),media:new Map(),order:[]};
 const model=[...fields,...extraFields];
 const tagged=query=>[...state.notes.values()].filter(note=>note.tags.some(tag=>query.includes('tag:'+tag)||query.includes('"tag:'+tag))).map(note=>note.id);
 const actions={version:()=>6,modelNames:()=>[...state.models],modelFieldNames:()=>model,modelTemplates:()=>({}),modelStyling:()=>({css:''}),deckNames:()=>[...state.decks],createDeck:({deck})=>{state.decks.add(deck);return 1;},
  findNotes:({query})=>/tag:/.test(query)?tagged(query.replace(/\\/g,'')):[],
  storeMediaFile:({filename,data})=>{state.media.set(filename,data);return filename;},
  notesInfo:({notes})=>notes.map(id=>state.notes.has(id)&&!state.forgets?{noteId:id,modelName:'MeguLit',fields:Object.fromEntries(Object.entries(state.notes.get(id).fields).map(([k,value])=>[k,{value}])),cards:[id]}:{}),
  addNote:({note})=>{const id=1000+state.notes.size;state.notes.set(id,{id,...note});state.order.push(note.fields.Word);return id;},
  updateNoteFields:({note})=>{Object.assign(state.notes.get(note.id).fields,note.fields);return null;}};
 state.fetch=async(url,options)=>{
  if(state.down)throw Object.assign(TypeError('fetch failed'),{cause:{code:'ECONNREFUSED'}});
  const {action,params}=JSON.parse(options.body),answer=(result,error=null)=>({ok:true,json:async()=>({result,error})});
  if(state.busy&&action!=='version')return answer(null,'collection is not available');
  if(state.refuse&&action==='addNote')return answer(null,state.refuse);
  if(!actions[action])throw Error('unexpected '+action);
  const result=actions[action](params);
  if(state.dropAfter===action){state.dropAfter='';throw Object.assign(TypeError('fetch failed'),{cause:{code:'ECONNRESET'}});}
  return answer(result);
 };
 return state;
}
function rig(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-card-queue-')),anki=fakeAnki();
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 const configFile=path.join(root,'data','config','v4-preferences.json'),config={ankiDeck:'日本語',ankiModel:'MeguLit',ankiVoiceIsolate:false};
 fs.writeFileSync(configFile,JSON.stringify(config));
 const dbs=[];globalThis.fetch=anki.fetch;t.after(()=>{globalThis.fetch=realFetch;for(const db of dbs)db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});
 /* required when a test opens the queue, so a test that goes through the card button fails on older code for the lost card */
 const word=(base,reading,sentence)=>({surface:base,base,reading,sentence,meaning:'m',pitch:[]});
 return {root,anki,config,configFile,word,store:()=>{const db=openStore(root);dbs.push(db);return db;},open:()=>new (require('../services/card-queue.cjs').CardQueue)(root),files:()=>fs.readdirSync(path.join(root,'data','anki-queue'))};
}

/* the card button's own path (Reader.v4), as the page calls it */
function reader(root,db,config){
 const learning={word:async args=>({sentence:args.text,base:'会う',surface:'会え',reading:'あう',meaning:'meet',pitch:[]})};
 return Object.assign(Object.create(Reader.prototype),{root,gameId:null,runtime:{config:()=>config,learning:()=>learning,emit(){}},sentenceTranslation:()=>({translation:'',translationSource:''}),
  invoke:async()=>({entries:[{id:9,spellings:['会う'],readings:['あう']}]})});
}
test('+ Anki with Anki closed: the card is kept, reaches Anki after a restart, and the word is linked to its note',async t=>{
 const {root,anki,configFile,store}=rig(t),config={ankiDeck:'日本語',ankiModel:'MeguLit',ankiGameMedia:false,ankiAudio:false};
 fs.writeFileSync(configFile,JSON.stringify(config));
 const db=store(),page=reader(root,db,config),replies=[];anki.down=true;
 for(const {method,args} of (await page.message({type:'v4',id:1,action:'anki',args:{entryId:9,text:'また会えたね',start:2,end:4}})).replies)if(method==='v4Deliver')replies.push(args);
 assert.equal(replies[0][2],'','the page is not told that the card failed');
 assert.ok(replies[0][1].queued);assert.equal(replies[0][1].waiting,1);assert.equal(replies[0][1].wordMined,true,'the word book has the word at once');
 assert.equal(anki.notes.size,0);
 anki.down=false;
 const queue=new(require('../services/card-queue.cjs').CardQueue)(root);
 assert.equal(queue.status().waiting,1,'still there after a restart');
 await queue.flush();
 assert.deepEqual([...anki.notes.values()].map(n=>[n.deckName,n.fields.Word,n.fields.Sentence]),[['日本語::游戏','会う','また会えたね']]);
 assert.equal(queue.status().waiting,0);
 assert.deepEqual({...db.prepare('SELECT word_id,note_id FROM anki_links').get()},{word_id:9,note_id:1000});
 assert.equal(JSON.parse(db.prepare('SELECT original FROM vocabulary WHERE id=9').get().original).noteId,1000);
});
test('kept cards go in the order they were made, with their voice and picture, and leave the folder only then',async t=>{
 const {root,anki,config,word,open,files}=rig(t),queue=open();anki.down=true;
 const voice=Buffer.from('OggS voice').toString('base64'),picture=Buffer.from('picture').toString('base64');
 await queue.save(word('一','いち','一つ'),config,null,{sentenceAudio:{data:voice,ext:'.ogg'},gameAudio:true,screenshot:picture});
 await queue.save(word('二','に','二つ'),config,null,{});
 await queue.save(word('三','さん','三つ'),config,null,{});
 await queue.flush();assert.equal(files().length,3,'nothing leaves while Anki is closed');
 anki.busy=true;anki.down=false;await queue.flush();
 assert.deepEqual([queue.status().waiting,queue.status().refused.length],[3,0],'an Anki that is syncing has not refused anything');
 anki.busy=false;await open().flush();
 assert.deepEqual(anki.order,['一','二','三']);assert.deepEqual(files(),[]);
 assert.ok([...anki.media.values()].includes(voice)&&[...anki.media.values()].includes(picture));
 const first=anki.notes.get(1000).fields;assert.match(first.SentenceAudio,/megulit_g_/);assert.match(first.Screenshot,/<img/);
 assert.ok(fs.existsSync(path.join(root,'data','cache','anki-media')),'MeguLit keeps its own copy of the voice, as for any card');
});
test('Anki goes away right after writing a card: the card is sent again and there is still one note',async t=>{
 const {anki,config,word,open}=rig(t),queue=open();anki.dropAfter='addNote';
 assert.ok((await queue.save(word('走る','はしる','走った'),config,null,{})).queued);
 assert.equal(anki.notes.size,1);
 await queue.flush();
 assert.equal(anki.notes.size,1);assert.equal(queue.status().waiting,0);
});
test('a card Anki does not confirm stays',async t=>{
 const {anki,config,word,open}=rig(t),queue=open();anki.down=true;
 await queue.save(word('走る','はしる','走った'),config,null,{});
 anki.down=false;anki.forgets=true;await queue.flush();assert.equal(queue.status().waiting,1);
 anki.forgets=false;await queue.flush();assert.equal(queue.status().waiting,0);assert.equal(anki.notes.size,1);
});
test('the same word again while Anki is closed: the later sentence is the one that arrives, also when the later one went straight in',async t=>{
 const {anki,config,word,open}=rig(t),queue=open();anki.down=true;
 await queue.save(word('走る','はしる','一'),config,null,{});await queue.save(word('走る','はしる','二'),config,null,{});
 assert.equal(queue.status().waiting,1);
 anki.down=false;await queue.save(word('走る','はしる','三'),config,null,{});await queue.flush();
 assert.deepEqual([...anki.notes.values()].map(n=>n.fields.Sentence),['三']);
});
test('a card that goes through takes the waiting ones along',async t=>{
 const {anki,config,word,open}=rig(t),queue=open();anki.down=true;
 await queue.save(word('一','いち','一つ'),config,null,{});anki.down=false;
 await queue.save(word('二','に','二つ'),config,null,{});await queue.flushing;
 assert.deepEqual(anki.order.sort(),['一','二']);assert.equal(queue.status().waiting,0);
});
test('what Anki refuses stays with its reason, holds nothing up, and can be sent again with the settings of now or deleted',async t=>{
 const {anki,config,configFile,word,open}=rig(t),queue=open();anki.down=true;
 const gone={...config,ankiModel:'自分のカード'};
 await queue.save(word('一','いち','一つ'),gone,null,{});await queue.save(word('二','に','二つ'),config,null,{});
 anki.down=false;await queue.flush();
 assert.deepEqual(anki.order,['二']);
 const [card]=queue.status().refused;assert.equal(card.word,'一');assert.equal(card.code,'MODEL');assert.match(card.reason,/笔记类型不存在/);
 await queue.flush();assert.equal(open().status().refused.length,1,'not tried again by itself, and still there after a restart');
 assert.equal((await queue.retry(card.id)).refused.length,0);assert.deepEqual(anki.order,['二','一']);
 /* refused while Anki is open: the reason is told at once and the card is kept as well */
 anki.refuse='deck was not found: 日本語';
 const error=await queue.save(word('三','さん','三つ'),config,null,{}).then(()=>null,e=>e);
 assert.match(error.message,/deck was not found/);assert.equal(error.kept,true);
 const [left]=queue.status().refused;assert.equal(queue.remove(left.id).refused.length,0);assert.equal(open().status().refused.length,0);
 assert.ok(fs.existsSync(configFile));
});
test('a kept card going in while the user makes the same card again: one note',async t=>{
 const {anki,config,word,open}=rig(t),queue=open();anki.down=true;
 await queue.save(word('会う','あう','一度目'),config,null,{});anki.down=false;
 /* both have looked for the card before either has made it, unless one waits for the other */
 const real=globalThis.fetch;
 const slow=async(...args)=>{if(/"(?:findNotes|addNote)"/.test(args[1].body))await new Promise(r=>setTimeout(r,20));return real(...args);};
 globalThis.fetch=slow;
 const making=queue.save(word('会う','あう','二度目'),config,null,{},{client:new Anki((...args)=>fetch(...args))}),sending=queue.flush();
 await Promise.all([making,sending]);globalThis.fetch=real;
 assert.equal(anki.notes.size,1);assert.equal([...anki.notes.values()][0].fields.Sentence,'二度目');
 assert.deepEqual(queue.status(),{waiting:0,refused:[]});
});
test('a word that can make no card is not kept',async t=>{
 const {config,open}=rig(t),queue=open();
 await assert.rejects(queue.save({surface:'？',reading:''},config,null,{}),/没有确定读音/);assert.equal(queue.status().waiting+queue.status().refused.length,0);
});
test('a file that does not read is left where it is and does not stop the others',async t=>{
 const {root,anki,config,word,open}=rig(t);anki.down=true;await open().save(word('一','いち','一つ'),config,null,{});
 const broken=path.join(root,'data','anki-queue','00000000000001-broken.json');fs.writeFileSync(broken,'{"half');
 anki.down=false;const queue=open();assert.equal(queue.status().waiting,1);await queue.flush();
 assert.deepEqual(anki.order,['一']);assert.equal(fs.readFileSync(broken,'utf8'),'{"half');
});
test('a news card goes to the deck news cards already have, and the review page is told how many wait',async t=>{
 const {root,anki,configFile,store}=rig(t),runtime={config:()=>JSON.parse(fs.readFileSync(configFile,'utf8'))};anki.down=true;
 assert.ok((await require('../services/daily.cjs').anki(root,runtime,{term:'選挙',reading:'せんきょ',sentence:'選挙がある',link:'https://example.test/1',title:'n'})).queued);
 const db=store();
 const status=await require('../services/anki-actions.cjs').handle(db,root,{action:'anki_status'},{ankiProcess:()=>({})},{require:id=>require(id.replace(/^\.\//,'../services/').replace(/^\.\.\/core/,'../core')),path,store:require('../services/store.cjs'),findAnki:async()=>''});
 assert.equal(status.connected,false);assert.deepEqual(status.queue,{waiting:1,refused:[]});
 anki.down=false;await require('../services/card-queue.cjs').of(root).flush();
 assert.equal([...anki.notes.values()][0].deckName,'日本語::新闻','nobody new gets megulit_news');
 anki.decks.add('megulit_news');await require('../services/daily.cjs').anki(root,runtime,{term:'投票',reading:'とうひょう',sentence:'投票に行く',link:'https://example.test/1',title:'n'});
 assert.equal([...anki.notes.values()][1].deckName,'megulit_news');
});
