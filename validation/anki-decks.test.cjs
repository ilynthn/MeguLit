// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 one deck per language and, below it, one per kind of source. Cards already in Anki stay where they are, a word keeps one card
   however it is met again, and the learning pages count one language at a time. AnkiConnect is a stand-in here; no Anki is started or reached. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Anki,fields,extraFields,noteKey}=require('../core/anki.cjs'),{openStore}=require('../services/store.cjs');
const {CardQueue}=require('../services/card-queue.cjs');
const realFetch=globalThis.fetch;

/* as much of AnkiConnect as a card needs, with Anki's own reading of tag:, note: and deck: (a deck includes the ones below it) */
function fakeAnki(){
 const state={down:false,decks:new Set(['Default']),preset:new Map([['Default',1]]),models:new Map([['MeguLit',[...fields,...extraFields]]]),notes:new Map()};let serial=1000;
 const quoted=(query,name)=>query.match(new RegExp(name+':"((?:\\\\.|[^"])*)"'))?.[1].replace(/\\(.)/g,'$1');
 const actions={version:()=>6,modelNames:()=>[...state.models.keys()],modelFieldNames:({modelName})=>state.models.get(modelName),
  modelTemplates:({modelName})=>modelName==='MeguLit'?{}:{[state.templates[modelName]]:{}},modelStyling:()=>({css:''}),
  createModel:({modelName,inOrderFields,cardTemplates})=>{state.models.set(modelName,inOrderFields);(state.templates??={})[modelName]=cardTemplates[0].Name;return {};},
  deckNames:()=>[...state.decks],createDeck:({deck})=>{const levels=deck.split('::');levels.forEach((_,i)=>{const name=levels.slice(0,i+1).join('::');if(!state.decks.has(name))state.preset.set(name,1);state.decks.add(name);});return 1;},
  /* Anki's presets: a deck it makes gets Default (1) */
  getDeckConfig:({deck})=>({id:state.preset.get(deck)??1,name:'p'+(state.preset.get(deck)??1)}),setDeckConfigId:({decks,configId})=>{for(const d of decks)state.preset.set(d,configId);return true;},
  findNotes:({query})=>{const tags=[...query.matchAll(/tag:([^\s)"]+)/g)].map(m=>m[1]),deck=quoted(query,'deck'),model=quoted(query,'note');
   return [...state.notes.values()].filter(n=>(!tags.length||n.tags.some(tag=>tags.includes(tag)))&&(!deck||n.deckName===deck||n.deckName.startsWith(deck+'::'))&&(!model||n.modelName===model)).map(n=>n.id);},
  notesInfo:({notes})=>notes.map(id=>{const n=state.notes.get(id);return {noteId:id,modelName:n.modelName,tags:n.tags,fields:Object.fromEntries(Object.entries(n.fields).map(([k,value])=>[k,{value}])),cards:[id]};}),
  cardsInfo:({cards})=>cards.map(id=>({cardId:id,deckName:state.notes.get(id).deckName})),storeMediaFile:({filename})=>filename,addTags:()=>null,
  addNote:({note})=>{assert.ok(state.decks.has(note.deckName),'the deck exists before its first note');const id=++serial;state.notes.set(id,{id,...structuredClone(note)});return id;},
  updateNoteFields:({note})=>{Object.assign(state.notes.get(note.id).fields,note.fields);return null;}};
 state.fetch=async(_url,options)=>{
  if(state.down)throw Object.assign(TypeError('fetch failed'),{cause:{code:'ECONNREFUSED'}});
  const {action,params}=JSON.parse(options.body);if(!actions[action])throw Error('unexpected '+action);
  return {ok:true,json:async()=>({result:actions[action](params||{}),error:null})};
 };
 return state;
}
function rig(t,extra={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-anki-decks-')),anki=fakeAnki(),config={ankiDeck:'日本語',ankiModel:'MeguLit',ankiVoiceIsolate:false,...extra};
 const file=path.join(root,'data','config','v4-preferences.json');fs.mkdirSync(path.dirname(file),{recursive:true});
 const configure=change=>{Object.assign(config,change);fs.writeFileSync(file,JSON.stringify(config));};configure({});
 const dbs=[];globalThis.fetch=anki.fetch;t.after(()=>{globalThis.fetch=realFetch;for(const db of dbs)db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});
 const queue=new CardQueue(root);
 const save=(word,source)=>queue.save(word,config,null,{},{client:new Anki(),source});
 return {root,anki,config,configure,queue,save,deckOf:id=>anki.notes.get(id).deckName,store:()=>{const db=openStore(root);dbs.push(db);return db;}};
}
const ja=(base,reading,sentence=base+'。')=>({surface:base,base,reading,sentence,meaning:'m',pitch:[]});
const en=(base,sentence='I '+base+'.')=>({studyLanguage:'en',base,surface:base,lemmaReading:'x',reading:'x',forms:[],inflection:'',meaning:'m',pos:'v',sentence,dictionary:'English'});
const SOURCES={game:'游戏',novel:'小说',manga:'漫画',video:'影视',news:'新闻',other:'其他'};

test('every work goes to its own deck below the deck of its source and language, and the card is tagged with where it came from',async t=>{
 const {anki,save,deckOf}=rig(t);let n=0;
 for(const [kind,name] of Object.entries(SOURCES)){
  const source={kind,workId:'w1',title:'ある 作品',season:1,episode:3,time:61};n++;
  const a=await save(ja('語'+n,'ご'+n),source),b=await save(en('word'+n),source);
  const level=name+(kind==='news'||kind==='other'?'':'::ある 作品');
  assert.equal(deckOf(a.id),'日本語::'+level);assert.equal(deckOf(b.id),'MeguLit · English::'+level);
  const work=kind==='news'||kind==='other'?[]:['megulit::work::ある_作品'];
  for(const [id,code] of [[a.id,'ja'],[b.id,'en']]){const {tags}=anki.notes.get(id);
   for(const tag of ['megulit::lang::'+code,'megulit::from::'+kind,...work])assert.ok(tags.includes(tag),kind+' '+tag);
   assert.ok(tags.every(tag=>!/\s/.test(tag)));}
 }
});
test('cards from before stay where they are, untagged, and the same word from anywhere else updates them',async t=>{
 const {anki,save,deckOf}=rig(t),old=ja('会う','あう');
 anki.decks.add('日本語');anki.notes.set(1,{id:1,deckName:'日本語',modelName:'MeguLit',tags:['megulit_megumin','megulit::'+noteKey(old)],fields:{Word:'会う',WordReading:'あう',Sentence:'昔。'}});
 const tags=[...anki.notes.get(1).tags];
 for(const kind of ['game','video','news'])assert.equal((await save(ja('会う','あう','また会う。'),{kind,workId:'x',title:'x'})).id,1);
 assert.equal(anki.notes.size,1);assert.equal(deckOf(1),'日本語');assert.deepEqual(anki.notes.get(1).tags,tags);
});
test('a word met in another source keeps its one card, also after the user has moved it to a deck of their own',async t=>{
 const {anki,save,deckOf}=rig(t);
 for(const word of [ja('走る','はしる'),en('run')]){
  const {id}=await save(word,{kind:'game',workId:'g',title:'G'}),size=anki.notes.size,first=deckOf(id);
  assert.equal((await save(word,{kind:'video',workId:'v',title:'V'})).id,id);assert.equal(deckOf(id),first);
  anki.notes.get(id).deckName='自分の::苦手';
  const again=await save({...word,sentence:'new line '+word.base},{kind:'novel',workId:'n',title:'N'});
  assert.equal(again.id,id);assert.equal(anki.notes.size,size);assert.equal(deckOf(id),'自分の::苦手');
  assert.match(anki.notes.get(id).fields.Sentence,/new line/);
 }
});
test('the three ways to sort: a switch decides for new cards only',async t=>{
 const {save,deckOf,configure}=rig(t,{ankiDeckSplit:'source',ankiDeckSplitV:2}),source={kind:'video',workId:'v1',title:'My Show'};
 const a=await save(en('one'),source);configure({ankiDeckSplit:'work'});
 const b=await save(en('two'),source),c=await save(ja('三','さん'),source);configure({ankiDeckSplit:'none'});
 const d=await save(en('four'),source),e=await save(ja('五','ご'),source);
 assert.deepEqual([a,b,c,d,e].map(r=>deckOf(r.id)),['MeguLit · English::影视','MeguLit · English::影视::My Show','日本語::影视::My Show','MeguLit · English','日本語']);
 configure({ankiDeckSplit:'source'});assert.equal((await save(en('two'),source)).id,b.id,'found again whatever the setting is now');
});
test('a work keeps the deck it first got: not renamed with the title, the interface language or odd characters',t=>{
 const {place,workName}=require('../core/anki-deck.cjs'),{root}=rig(t),config={ankiDeck:'日本語',ankiDeckSplit:'work'};
 const deck=(source,locale='zh')=>place({root,config,source,locale}).deck;
 assert.equal(deck({kind:'game',workId:'g1',title:'Fate::"stay" night'}),'日本語::游戏::Fate：＂stay＂ night');
 assert.equal(deck({kind:'game',workId:'g1',title:'改名'},'en'),'日本語::游戏::Fate：＂stay＂ night');
 const long=workName('長'.repeat(200));assert.equal([...long].length,60);
 for(const title of ['::','"','a::::b',' :x: ','\\*_','a\nb']){const name=workName(title);assert.doesNotMatch(name,/::|"|\\|\*|\n|^[\s:]|[\s:]$/);}
 assert.equal(deck({kind:'game',workId:'g2',title:' : '}),'日本語::游戏','a title with nothing left has no level of its own');
});
test('the decks are named as the library names its sections, in each language',()=>{
 const {place}=require('../core/anki-deck.cjs');
 const names=kind=>['zh','en','ja'].map(locale=>place({config:{ankiDeck:'MeguLit'},source:{kind},locale}).deck.split('::')[1]);
 for(const [kind,...want] of [['game','游戏','Games','ゲーム'],['novel','小说','Novels','小説'],['manga','漫画','Comics','漫画'],['video','影视','Shows & films','アニメ・ドラマ']])assert.deepEqual(names(kind),want);
});
test('no setting puts Japanese into the deck of another language',t=>{
 const {place}=require('../core/anki-deck.cjs');
 for(const ankiDeck of ['MeguLit · English','megulit · english::影视'])assert.equal(place({config:{ankiDeck},source:{kind:'video'}}).deck,'MeguLit::影视');
});
test('by work is the default: the stored default of 1.4.49 follows it, and whatever the user picks from now on stays',async t=>{
 const {cleanV4}=require('../core/v4-config.cjs'),{Settings}=require('../services/settings.cjs'),{root}=rig(t);
 const splitOf=stored=>cleanV4(stored).ankiDeckSplit;
 /* saving any setting wrote the whole form, so a stored 'source' without the mark says nothing about a choice; the other two do */
 assert.deepEqual([{},{ankiDeckSplit:'source'},{ankiDeckSplit:'none'},{ankiDeckSplit:'work'},{ankiDeckSplit:'source',ankiDeckSplitV:2}].map(splitOf),['work','work','none','work','source']);
 const settings=new Settings(root);settings.save({scope:'anki',values:{ankiDeckSplit:'source'}});
 assert.equal(splitOf(JSON.parse(fs.readFileSync(path.join(root,'data','config','v4-preferences.json'),'utf8'))),'source','picked on the settings page after the change');
});
test('the volumes of a series share one deck; a single book has its own',t=>{
 const {store,root}=rig(t),db=store(),{cardSource}=require('../services/learning-books.cjs'),{place}=require('../core/anki-deck.cjs');
 for(const [id,title] of [['n1','漫画の話 第1巻'],['n2','漫画の話 第2巻'],['n3','こころ']])db.prepare('INSERT INTO novels(id,title,added_at) VALUES(?,?,1)').run(id,title);
 const deck=id=>place({root,config:{ankiDeck:'日本語'},source:cardSource(db,root,id)}).deck.split('::').at(-1);
 assert.deepEqual(['n1','n2','n3'].map(deck),['漫画の話','漫画の話','こころ']);
});
test('news: megulit_news goes on for whoever has it, nobody else gets it, English never',async t=>{
 const {anki,save,deckOf}=rig(t),source={kind:'news'};
 assert.equal(deckOf((await save(ja('一','いち'),source)).id),'日本語::新闻');
 anki.decks.add('megulit_news');
 assert.equal(deckOf((await save(ja('二','に'),source)).id),'megulit_news');
 assert.equal(deckOf((await save(en('three'),source)).id),'MeguLit · English::新闻');
});
test('a card that waits for Anki goes to the deck decided when it was made',async t=>{
 const {anki,save,configure,queue}=rig(t);anki.down=true;
 await save(ja('待つ','まつ'),{kind:'manga',workId:'m',title:'M'});await save(en('wait'),{kind:'video',workId:'v',title:'V'});
 configure({ankiDeck:'別',ankiDeckSplit:'none'});anki.down=false;await queue.flush();
 assert.deepEqual([...anki.notes.values()].map(n=>n.deckName),['日本語::漫画::M','MeguLit · English::影视::V']);
});
test('words, sentences and statistics keep the languages apart',t=>{
 const {store,root}=rig(t),db=store(),language=require('../services/learning-language.cjs');
 const add=db.prepare('INSERT INTO vocabulary(id,spelling,reading,definitions,status,original,created_at) VALUES(?,?,?,?,?,?,?)');
 const now=Date.now();
 add.run(1,'会う','あう','[]',1,'{}',now);add.run(2,'走る','はしる','[]',1,'{}',now);add.run(3,'run','','[]',1,JSON.stringify({entry:{studyLanguage:'en-US'}}),now);
 assert.deepEqual(language.languages(db),[{language:'ja',words:2},{language:'en',words:1}]);
 assert.deepEqual(require('../core/anki-deck.cjs').deckLanguages({ankiDeck:'日本語'},['Default','日本語','日本語::游戏','MeguLit · English','MeguLit · English::影视','megulit_news']),{日本語:'ja','MeguLit · English':'en',megulit_news:'ja'});
 const list=require('../services/game-detail.cjs').studyWords;
 const names=code=>list(db,root,{language:code}).words.map(w=>w.word||w.spelling||w.surface).sort();
 assert.deepEqual(names('en'),['run']);assert.equal(names('ja').length,2);assert.ok(!names('ja').includes('run'));
});
test('a deck made below the user\'s own takes that deck\'s preset; a deck that is there keeps its own',async t=>{
 const {anki,save,deckOf,configure}=rig(t);
 /* before 1.4.49 every card went straight into the chosen deck, which the user gave a preset of their own (new cards a day, steps) */
 configure({ankiDeckSplit:'none'});assert.equal(deckOf((await save(en('cloud'),{kind:'game'})).id),'MeguLit · English');configure({ankiDeckSplit:'source',ankiDeckSplitV:2});
 anki.decks.add('日本語');anki.preset.set('日本語',7);anki.preset.set('MeguLit · English',8);
 anki.decks.add('日本語::小说');anki.preset.set('日本語::小说',9);
 const a=await save(ja('雨','あめ'),{kind:'game',workId:'g',title:'G'}),b=await save(en('rain'),{kind:'video',workId:'v',title:'V'}),c=await save(ja('雪','ゆき'),{kind:'novel',workId:'n',title:'N'});
 assert.deepEqual([a,b,c].map(r=>deckOf(r.id)),['日本語::游戏','MeguLit · English::影视','日本語::小说']);
 assert.equal(anki.preset.get('日本語::游戏'),7,'new cards of the game deck follow the user\'s preset, not Anki\'s Default');
 assert.equal(anki.preset.get('MeguLit · English::影视'),8);
 assert.equal(anki.preset.get('日本語::小说'),9,'a deck the user had already is left alone');
});
