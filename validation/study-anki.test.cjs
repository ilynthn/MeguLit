// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'study-anki-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=sandbox;
test.after(()=>fs.rmSync(sandbox,{recursive:true,force:true,maxRetries:5}));
const {Anki}=require('../core/anki.cjs');

const legacy={ankiDeck:'My Japanese',ankiModel:'MeguLit'};
const sample=(studyLanguage='en-US')=>({studyLanguage,base:'run',surface:'ran',lemmaReading:'ɹʌn',reading:'ɹæn',
  forms:['ran','running'],inflection:'inflection',meaning:'奔跑',pos:'v',sentence:'I ran.',dictionary:'English'});
function recorder(){
  const anki=new Anki(()=>assert.fail('No real Anki connection'));
  const models=new Map([[legacy.ankiModel,{fields:['Word','Pitch'],templates:['日本語']}]]);
  const decks=[legacy.ankiDeck],notes=new Map(),calls=[];
  let serial=70;
  const old={noteId:1,modelName:legacy.ankiModel,deckName:legacy.ankiDeck,fields:{Word:'行'},interval:41};
  notes.set(1,structuredClone(old));
  anki.call=async(config,action,p={})=>{
    calls.push({action,...p});
    assert.ok(!p.query?.includes(legacy.ankiDeck),'must never search the old Japanese deck');
    assert.ok(!p.query?.includes('note:"MeguLit"'),'must not search the original model');
    if(action==='modelNames')return [...models.keys()];
    if(action==='deckNames')return [...decks];
    if(action==='createModel'){
      assert.notEqual(p.modelName,legacy.ankiModel);
      models.set(p.modelName,{fields:p.inOrderFields,templates:p.cardTemplates.map(t=>t.Name),spec:p});
      return {name:p.modelName};
    }
    if(action==='createDeck'){assert.notEqual(p.deck,legacy.ankiDeck);decks.push(p.deck);return 12;}
    if(action==='modelFieldNames')return models.get(p.modelName)?.fields;
    if(action==='modelTemplates')return Object.fromEntries(models.get(p.modelName).templates.map(name=>[name,{}]));
    if(action==='storeMediaFile')return p.filename;
    if(action==='findNotes')return [...notes.values()].filter(n=>n.tags?.some(tag=>tag.startsWith('megulit::')&&p.query.includes(tag))
      &&p.query.includes('note:"'+n.modelName+'"')&&p.query.includes('deck:"'+n.deckName+'"')).map(n=>n.noteId);
    if(action==='notesInfo')return p.notes.map(id=>{
      const note=notes.get(id);
      return {...note,fields:Object.fromEntries(Object.entries(note.fields).map(([k,value])=>[k,{value}])),cards:[id]};
    });
    if(action==='cardsInfo')return p.cards.map(cardId=>({cardId,deckName:notes.get(cardId).deckName}));
    if(action==='addNote'){
      const id=++serial;
      notes.set(id,structuredClone({...p.note,noteId:id,interval:10}));
      return id;
    }
    if(action==='updateNoteFields'){
      assert.notEqual(p.note.id,1);
      Object.assign(notes.get(p.note.id).fields,p.note.fields);return null;
    }
    assert.fail('unexpected Anki write or call: '+action);
  };
  return {anki,models,decks,notes,calls,old};
}

test('new study notes isolate three decks and models without preparing, updating or relinking Japanese notes',async()=>{
  const {anki,models,decks,notes,old,calls}=recorder();
  const en=await anki.sync(sample(),legacy,null,{translation:'我跑了',assistLanguage:'zh-Hans'});
  const ko=await anki.sync({...sample('ko'),base:'먹다',surface:'먹었어요',reading:'머거써요',lemmaReading:'먹따',forms:['먹어'],inflection:'먹었어요 → 먹다',meaning:'吃'},legacy);
  const zh=await anki.sync({...sample('zh-Hant'),base:'銀行',surface:'銀行',reading:'yín háng',lemmaReading:'yín háng',traditional:'銀行',simplified:'银行',meaning:'bank'},legacy);
  assert.equal(new Set(decks).size,4);
  assert.equal(models.size,4);
  assert.deepEqual(notes.get(1),old);
  const [a,b,c]=[en,ko,zh].map(r=>notes.get(r.id));
  assert.deepEqual([a.fields.Word,a.fields.Surface,a.fields.IPA,a.fields.SurfaceIPA],['run','ran','ɹʌn','ɹæn']);
  assert.match(a.fields.Forms,/running/);
  assert.equal(a.fields.AssistLanguage,'zh-Hans');
  assert.equal(a.fields.SentenceTranslation,'我跑了');
  assert.deepEqual([b.fields.Pronunciation,b.fields.SurfacePronunciation],['먹따','머거써요']);
  assert.match(b.fields.Conjugation,/먹었어요/);
  assert.deepEqual([c.fields.Pinyin,c.fields.Traditional,c.fields.Simplified],['yín háng','銀行','银行']);
  for(const note of [a,b,c]){
    const {fields,spec}=models.get(note.modelName);
    assert.deepEqual(Object.keys(note.fields).sort(),[...fields].sort());
    const {Front,Back}=spec.cardTemplates[0];
    assert.doesNotMatch(fields.join(' ')+Front+Back,/Furigana|WordReading|Pitch|Kana|weblio/i);
    assert.match(Back,/\{\{(?:IPA|Pronunciation|Pinyin)\}\}/);
    for(const field of (Front+Back).matchAll(/\{\{[#^/]?([A-Za-z]+)\}\}/g))assert.ok(fields.includes(field[1]),field[1]);
  }
  assert.equal(calls.filter(c=>c.action==='createModel').length,3);
  assert.equal(calls.filter(c=>c.action==='createDeck').length,3);
});

// Expand the standard Anki conditional sections sent to createModel. Only
// substitute field content after resolving sections so data stays literal.
function render(template,fields){
  const sections=/\{\{([#^])(\w+)\}\}([\s\S]*?)\{\{\/\2\}\}/g;
  while(/\{\{[#^]/.test(template)){
    const next=template.replace(sections,(_,op,key,content)=>Boolean(fields[key])===(op==='#')?content:'');
    assert.notEqual(next,template,'unclosed conditional section');
    template=next;
  }
  return template.replace(/\{\{(?:text:)?(\w+)\}\}/g,(_,key)=>{assert.ok(Object.hasOwn(fields,key),key);return fields[key];});
}
test('study card answers separate headword pronunciation, forms and sentence readings',async t=>{
  let chromium;
  try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core');}
  const browser=await chromium.launch({channel:'msedge',headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:720,height:540},javaScriptEnabled:false});
  await page.route('**/*',route=>route.abort());
  const {BACK,CSS,fields,extraFields}=require('../core/anki.cjs');
  const sentence='彼女は家に走った。';
  const japanese=render(BACK,{...Object.fromEntries([...fields,...extraFields].map(key=>[key,''])),
    Word:'走る',WordReading:'はしる',Sentence:sentence,SentenceTranslation:'她跑回家了。',
    SentenceFurigana:require('../core/example-ruby.cjs').exampleCardHtml(sentence,[],{pairs:[['走','はし']]})});
  await page.setContent('<!doctype html><style>'+CSS+'</style><body class="card">'+japanese+'</body>');
  const sizes=await page.evaluate(()=>['.tm-reading','.tm-jp','.tm-jp rt','.tm-tr'].map(
    selector=>parseFloat(getComputedStyle(document.querySelector(selector)).fontSize)));
  assert.deepEqual(sizes,[30,24,12,21],'Japanese headword reading, example, furigana and translation');
  const {anki,notes,models}=recorder();
  async function answer(word,translation='',assistLanguage='zh'){
    const {id}=await anki.sync(word,legacy,null,{translation,assistLanguage});
    const {modelName,fields}=notes.get(id),spec=models.get(modelName).spec;
    const back=render(spec.cardTemplates[0].Back,fields);
    await page.setContent('<!doctype html><meta charset="utf-8"><style>'+spec.css+'</style><body class="card">'+back+'</body>');
    await page.evaluate(()=>document.fonts.ready);
    return page.locator('.tm-card').evaluate(card=>{
      const example=card.querySelector('.tm-ex'),text=node=>node?.innerText.trim()||'';
      const detail=example?.nextElementSibling;
      const size=node=>node?parseFloat(getComputedStyle(node).fontSize):0;
      const reading=card.querySelector('.tm-reading');
      return {word:text(card.querySelector('.tm-word')),reading:text(reading),detail:text(detail),text:text(card),
        exampleSize:size(example?.querySelector('.tm-jp')),detailSize:size(detail?.firstElementChild||detail),
        readingSize:size(reading),formsSize:size(reading?.querySelector('.tm-forms')),
        fits:card.scrollWidth<=card.clientWidth};
    });
  }
  for(const [lang,word,reading,forms,detail] of [
    ['English',{...sample('en'),sentence:'She ran home.'},'/ɹʌn/','ran · running','ran /ɹæn/'],
    ['Korean',{studyLanguage:'ko',base:'먹다',surface:'먹었어요',lemmaReading:'먹따',reading:'머거써요',
      forms:['먹어','먹습니다','먹어'],inflection:'먹었어요 → 먹다',sentence:'밥을 먹었어요.',meaning:'吃'},
      '[먹따]','먹어 · 먹습니다 · 먹었어요','먹었어요 [머거써요] → 먹다']
  ])await t.test(lang+' pronunciation, forms, and context',async()=>{
    const a=await answer(word,'译文');
    assert.deepEqual([a.readingSize,a.exampleSize,a.detailSize],sizes.slice(0,3),'match the Japanese reading and example sizes');
    assert.deepEqual(a.reading.split(/\n+/),[reading,forms]);
    assert.ok(a.formsSize>0&&a.formsSize<a.readingSize);
    assert.equal(a.detail,detail);
    assert.ok(a.fits);
  });
  await t.test('Chinese keeps the clicked spelling and shows only a distinct alternative',async()=>{
    for(const [surface,variant,base=surface] of [['銀行','[简] 银行'],['银行','[繁] 銀行'],['工作',''],['銀行','[简] 银行','银行']]){
      const same=surface==='工作';
      const a=await answer({studyLanguage:'zh',surface,base,reading:same?'gōng zuò':'yín háng',
        simplified:same?surface:'银行',traditional:same?surface:'銀行',meaning:'definition',
        sentence:'例文'+surface+'。'},'Translation','en');
      assert.equal(a.word,surface);
      assert.deepEqual([a.readingSize,a.exampleSize],sizes.slice(0,2));
      assert.equal(a.text.split(surface).length-1,2,'only the headword and the original sentence');
      assert.equal(a.reading,same?'gōng zuò':'yín háng '+variant);
      assert.match(a.detail,/Translation/,'no redundant line between the example and its translation');
    }
  });
  await t.test('missing readings and unchanged forms leave no empty punctuation or self reference',async()=>{
    const a=await answer({studyLanguage:'en',surface:'go',base:'go',meaning:'去',sentence:'Go!'});
    assert.doesNotMatch(a.text,/\/\/|\[\]| · |→/);
    const b=await answer({studyLanguage:'ko',surface:'집',base:'집',reading:'집',meaning:'家',sentence:'집에 가요.'});
    assert.doesNotMatch(b.text,/집 → 집/);
  });
});

test('the earlier Korean and Chinese model layouts keep their exact field sets and schedules',async()=>{
  const {target}=require('../core/study-anki.cjs');
  for(const [word,last] of [
    [{studyLanguage:'ko',base:'먹다',surface:'먹었어요',inflection:'먹었어요 → 먹다',forms:['먹어'],meaning:'吃'},'Conjugation'],
    [{studyLanguage:'zh',base:'銀行',surface:'銀行',simplified:'银行',traditional:'銀行',meaning:'bank'},'Traditional']
  ]){
    const {anki,models,notes,decks,calls}=recorder();
    const p=target(legacy,word.studyLanguage),fields=p.fields.slice(0,p.fields.indexOf(last)+1);
    models.set(p.config.ankiModel,{fields,templates:[p.name]});
    decks.push(p.config.ankiDeck);
    const first=await anki.sync(word,legacy);
    const next=await anki.sync({...word,meaning:'revised'},legacy);
    const note=notes.get(first.id);
    assert.equal(next.id,first.id);
    assert.equal(note.interval,10);
    assert.deepEqual(Object.keys(note.fields),fields);
    if(word.studyLanguage==='ko')assert.equal(note.fields.Conjugation,'먹었어요 → 먹다 · 먹어');
    assert.equal(calls.some(c=>/^(create|delete|updateModel|modelFieldAdd)/.test(c.action)),false);
    fields[fields.length-1]='Unrelated';
    await assert.rejects(anki.sync(word,legacy),{code:'STUDY_ANKI_CONFLICT'});
    assert.equal(note.fields.Meaning,'revised');
  }
});

test('a re-save updates only its owned language note and keeps scheduling, scoped audio and translation apart',async()=>{
  const {anki,notes,calls,old}=recorder();
  const sampleVoice={data:Buffer.from('fake recording').toString('base64'),ext:'.ogg'};
  const opts={gameTitle:'Alpha',translation:'我跑了',assistLanguage:'zh',screenshot:'image',
    gameAudio:true,scriptVoice:true,sentenceAudio:sampleVoice};
  const first=await anki.sync(sample(),legacy,null,opts);
  const note=notes.get(first.id);
  assert.match(note.fields.SentenceAudio,/megulit_g_/);
  const name=note.fields.SentenceAudio;
  const second=await anki.sync({...sample('en-GB'),meaning:'run <strong>fast</strong>'},legacy,null,
    {gameTitle:'Alpha',assistLanguage:'ja',translation:'走った'});
  assert.equal(second.id,first.id);
  assert.equal(second.updated,true);
  assert.equal(note.interval,10);
  assert.equal(note.fields.SentenceAudio,name);
  assert.match(note.fields.Meaning,/&lt;strong&gt;/);
  assert.equal(note.fields.SentenceTranslation,'走った');
  await anki.sync(sample(),legacy,null,{gameTitle:'Alpha',assistLanguage:'ko',clearSentenceAudio:true});
  assert.equal(note.fields.SentenceAudio,'');
  assert.equal(note.fields.SentenceTranslation,'');
  assert.ok(note.fields.Screenshot);
  await anki.sync({...sample(),sentence:'I ran away.'},legacy,null,{gameTitle:'Beta'});
  assert.equal(note.fields.Screenshot,'');
  await anki.sync({...sample(),surface:'run',reading:'ɹʌn',sentence:''},legacy,null,{});
  assert.equal(note.fields.Sentence,'I ran away.');
  assert.deepEqual([note.fields.Surface,note.fields.SurfaceIPA],['ran','ɹæn']);
  assert.deepEqual(notes.get(1),old);
  assert.equal(calls.filter(c=>c.action==='createModel').length,1);
  assert.equal(calls.filter(c=>c.action==='createDeck').length,1);
});
test('existing deck, model, marker, unexpected note and incompatible user settings stop before any note write',async()=>{
  const {target}=require('../core/study-anki.cjs'),p=target(legacy,'en');
  for(const reason of ['deck','fields','model','config','marker','language','ambiguous']){
    const {anki,models,decks,notes,calls,old}=recorder();
    let config=legacy;
    if(reason==='deck')decks.push(p.config.ankiDeck);
    else if(reason==='config')config={...legacy,ankiModel:p.config.ankiModel};
    else if(reason==='fields'||reason==='model')models.set(p.config.ankiModel,
      {fields:reason==='fields'?['Word']:p.fields,templates:reason==='fields'?[p.name]:['Custom']});
    else{
      const initial=await anki.sync(sample(),legacy);
      const note=notes.get(initial.id);
      if(reason==='language')note.fields.StudyLanguage='ko';
      if(reason==='marker')note.fields.StudyKey='changed';
      if(reason==='ambiguous')notes.set(92,{...note,noteId:92});
    }
    const before=structuredClone(notes);
    calls.length=0;
    await assert.rejects(anki.sync(sample(),config,{data:'voice'}),{code:'STUDY_ANKI_CONFLICT'},reason);
    assert.equal(calls.some(c=>['addNote','updateNoteFields','storeMediaFile','createDeck','createModel'].includes(c.action)),false,reason);
    assert.deepEqual(notes,before);
    assert.deepEqual(notes.get(1),old);
  }
});
test('an interrupted add, media upload or update never clears or recreates a prior note and a retry succeeds',async()=>{
  for(const stop of ['createDeck','addNote','storeMediaFile','updateNoteFields']){
    const {anki,notes,calls}=recorder();
    if(stop==='storeMediaFile'||stop==='updateNoteFields')await anki.sync(sample(),legacy);
    const before=structuredClone(notes),call=anki.call;
    anki.call=async(c,action,params)=>{if(action===stop)throw Error('offline');return call(c,action,params);};
    await assert.rejects(anki.sync({...sample(),sentence:'Now.'},legacy,{data:'audio'}),/offline/);
    assert.deepEqual(notes,before);
    assert.equal(anki.pending.size,0);
    anki.call=call;
    const result=await anki.sync({...sample(),sentence:'Now.'},legacy);
    assert.equal(notes.size,2);
    assert.equal(notes.get(result.id).fields.Sentence,'Now.');
    assert.equal(calls.some(c=>/^delete|^gui|modelFieldAdd|updateModel/.test(c.action)),false);
  }
});
test('concurrent requests share model creation and exactly repeated clicks issue a single add',async()=>{
  const {anki,calls}=recorder();
  const [first,again,other]=await Promise.all([anki.sync(sample(),legacy),anki.sync(sample(),legacy),
    anki.sync({...sample(),base:'walk',surface:'walked'},legacy)]);
  assert.equal(first.id,again.id);assert.notEqual(first.id,other.id);
  assert.equal(calls.filter(c=>c.action==='createModel').length,1);
  assert.equal(calls.filter(c=>c.action==='createDeck').length,1);
  assert.equal(calls.filter(c=>c.action==='addNote').length,2);
});
test('reviews of the same spelling and reading stay in their own language even across old unlinked notes',async t=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-sync-'));
  const db=require('../services/store.cjs').openStore(root);
  t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
  const {AnkiSync,link,studyLanguages}=require('../services/anki-sync.cjs');
  const {identity}=require('../core/study-dictionary.cjs');
  const entry=identity('zh-Hant',{spellings:['行'],readings:['xíng'],source:'cedict',pos:[],definitions:['walk']});
  const insert=db.prepare('INSERT INTO vocabulary(id,spelling,reading,status,original,definitions,created_at) VALUES(?,?,?,?,?,?,?)');
  insert.run(1,'行','xíng',4,'{}','[]',1);
  insert.run(entry.id,'行','xíng',0,JSON.stringify({entry}),'[]',2);
  link(db,entry.id,99);
  assert.deepEqual(studyLanguages(db),['zh']);
  const sync=(studyLanguage,notes)=>new AnkiSync({db,config:{},anki:{stats:async()=>notes},studyLanguage}).run();
  const note={word:'行',reading:'xíng',status:2,reviews:[1000],noteId:99,studyKey:entry.studyKey,studyLanguage:'zh-Hant'};
  assert.equal((await sync('zh',[{...note,studyKey:'d'.repeat(64)}])).linked,0);
  assert.equal((await sync('en',[note])).linked,0);
  assert.equal((await sync('',[note])).linked,0);
  assert.equal((await sync('zh',[note])).reviews,1);
  assert.equal((await sync('zh',[note])).reviews,0);
  const rows=()=>db.prepare('SELECT id,status FROM vocabulary ORDER BY id').all().map(r=>[r.id,r.status]);
  assert.deepEqual(rows(),[[1,4],[entry.id,2]]);
  await sync('',[{word:'行',reading:'xíng',status:3,noteId:44,reviews:[2300]}]);
  assert.deepEqual(rows(),[[1,3],[entry.id,2]]);
  assert.deepEqual(db.prepare('SELECT word_id,note_id FROM anki_links ORDER BY word_id').all().map(i=>[i.word_id,i.note_id]),[[1,44],[entry.id,99]]);
});


function readerRig(t,root=fs.mkdtempSync(path.join(sandbox,'reader-'))){
  const db=require('../services/store.cjs').openStore(root),lib=require('../core/study-dictionary.cjs');
  const file=path.join(root,'runtime','dictionaries','study',lib.filename);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const entries=new (require('node:sqlite').DatabaseSync)(file);
  try{
    const index=lib.writer(entries);
    index.add('en','oewn',{word:'run',pos:'v',definitions:[{gloss:'move quickly',ili:'i12345'}]});
    index.equivalent('i12345',['跑']);
    index.form('en','ran','run','','v');
    index.add('en','cmudict',{word:'run',phones:'R AH1 N'});
    index.add('en','cmudict',{word:'ran',phones:'R AE1 N'});
    for(const [pinyin,definition] of [['xing2','go'],['hang2','line']])
      index.add('zh','cedict',{word:'行',traditional:'行',pinyin,definitions:[definition]});
    index.finish();
  }finally{entries.close();}
  const {Reader}=require('../services/reader.cjs');
  const game=path.join(root,'game'),gameExe=path.join(game,'game.exe');
  fs.mkdirSync(game);
  const clip=Buffer.concat([Buffer.from('OggS'),Buffer.alloc(40,9)]);
  fs.writeFileSync(path.join(game,'first.ogg'),clip);
  db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run('sample','Sample',gameExe);
  const fake=recorder(),spoken=[];
  const languagePair=['en','ja'],config={...legacy,ankiAudio:true,ankiGameMedia:true,ankiVoiceIsolate:false};
  const runtime={root,folder:path.join(root,'data','config'),studyAnki:fake.anki,libraryOnly:()=>false,emit(){},
    launchChoice:{id:'sample',mode:'learn',languages:languagePair},config:()=>config,
    services:()=>assert.fail('Unexpected Japanese speech'),learning:()=>assert.fail('Unexpected Japanese dictionary')};
  const reader=runtime.reader=new Reader(runtime);
  const original='走った。',text='I ran.';
  const state={hookActive:true,hookSequence:5,hookSource:original,hookScriptReading:true,hookScriptId:'line-5',
    hookScriptFields:{kind:'dialogue',text:original,id:'line-5',voice:'first.ogg'}};
  reader.gameId='sample';reader.gameExe=gameExe;
  reader.gal={hooks:{state,semanticBinding:{id:'kirikiri',exe:gameExe}},gameFrame:async()=>'image',gameMedia:async()=>null};
  reader.studySpeech={synthesize:async(value,tag)=>{spoken.push([value,tag]);return {data:'tts'};}};
  reader.prepareMiningModel=()=>assert.fail('must not update an existing Japanese model');
  reader.studyLine={original,text,languages:languagePair,displayLanguage:'en',hookSequence:5,state:'ready',
    assist:{text:original,source:'script'}};
  const args={text,start:2,end:5,studyLanguage:'en',hookSequence:5,translation:'stale',
    studyLine:{original,text,hookSequence:5}};
  t.after(()=>{
    runtime.studyLearning?.close();db.close();require('../services/game-voice.cjs')._reset();
    if(root!==sandbox)fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
  });
  return {...fake,config,reader,db,state,runtime,spoken,args,clip};
}

test('adding a Japanese dictionary card during English study links the chosen Japanese entry to Anki',async t=>{
  const {reader,runtime,config,db}=readerRig(t);
  require('../services/anki-sync.cjs').schema(db);
  config.ankiAudio=false;
  const entry={id:115,spellings:['走る'],readings:['はしる'],definitions:['run']};
  runtime.learning=()=>({
    word:async()=>({surface:'走る',base:'走る',reading:'はしる',pitch:[]}),
    request:async()=>({entries:[{...entry,id:114},entry]})
  });
  reader.prepareMiningModel=async()=>{};
  t.mock.method(Anki.prototype,'sync',async()=>({id:5501}));
  const result=await reader.v4('anki',{dictionary:true,text:'走る',start:0,end:2,entryId:115});
  assert.equal(result.id,5501);
  const row=db.prepare('SELECT spelling,reading,word_id,note_id FROM vocabulary JOIN anki_links ON word_id=vocabulary.id').get();
  assert.deepEqual(row&&[row.spelling,row.reading,row.word_id,row.note_id],['走る','はしる',115,5501]);
  assert.equal(result.wordMined,true);
});

test('看影视时 Anki 没开：卡连同原声和截图先存着，Anki 开了原样补发',async t=>{
  const {reader,runtime,config}=readerRig(t),root=reader.root;t.after(()=>require('../services/card-queue.cjs').of(root).stop());
  config.ankiAudio=false;
  runtime.learning=()=>({word:async()=>({surface:'走る',base:'走る',reading:'はしる',pitch:[]}),request:async()=>({entries:[]})});
  reader.prepareMiningModel=async()=>{};
  let open=false;const sent=[];
  t.mock.method(Anki.prototype,'sync',async(word,_,__,extra)=>{if(!open)throw Object.assign(Error('closed'),{code:'ANKI_UNREACHABLE'});sent.push([word.sentence,extra.sentenceAudio.data,extra.screenshot]);return {id:7001};});
  const captured={audio:'UklGRg==',image:'data:image/jpeg;base64,/9j/'};
  const make=()=>reader.v4('anki',{dictionary:true,text:'走る',start:0,end:2,sentence:'走るよ',captured,source:{kind:'video'}});
  const kept=await make();
  assert.ok(kept.queued);assert.equal(kept.waiting,1);assert.equal(kept.sentenceAudioSource,'video');
  const card=JSON.parse(fs.readFileSync(path.join(root,'data','anki-queue',kept.queued+'.json'),'utf8'));
  assert.deepEqual([card.word.sentence,card.extra.sentenceAudio.data,card.extra.screenshot],['走るよ',captured.audio,captured.image]);
  open=true;await make();
  assert.deepEqual(sent,[['走るよ',captured.audio,captured.image]]);
});

test('a lookup that remains open across a line advance mines exactly the captured upper text, lower language and recording',async t=>{
  const {reader,db,state,spoken,args,clip,calls,notes}=readerRig(t);
  const lookup=await reader.invoke('lookup_exact',args);
  const {id}=await reader.v4('ankiScreenshot',{});
  state.hookSequence=6;
  state.hookSource='別の台詞';
  state.hookScriptFields={kind:'dialogue',text:state.hookSource,id:'line-6'};
  reader.studyLine={...reader.studyLine,text:'Another line.',original:state.hookSource,hookSequence:6,assist:{text:'別の台詞'}};
  const result=await reader.v4('anki',{...args,entryId:lookup.entries[0].id,screenshotId:id});
  assert.equal(result.sentenceAudioSource,'game');
  assert.equal(result.wordMined,true);
  const note=notes.get(result.id);
  assert.deepEqual([note.fields.Sentence,note.fields.SentenceTranslation,note.fields.Game,note.fields.AssistLanguage],
    ['I ran.','走った。','Sample','ja']);
  assert.deepEqual([note.fields.IPA,note.fields.SurfaceIPA],['ɹʌn','ɹæn']);
  assert.deepEqual(spoken,[['run','en']]);
  assert.deepEqual(Buffer.from(calls.find(c=>c.filename?.startsWith('megulit_g_')).data,'base64'),clip);
  const row=db.prepare('SELECT spelling,reading,original FROM vocabulary').get();
  assert.equal(row.spelling,'run');assert.equal(row.reading,'ɹʌn');
  assert.equal(JSON.parse(row.original).entry.studyKey,note.fields.StudyKey);
  const example=db.prepare('SELECT text,translation,original FROM examples').get();
  assert.equal(example.text,'I ran.');assert.equal(example.translation,'走った。');
  assert.equal(JSON.parse(example.original).voice.ref,'first');
  assert.equal(db.prepare('SELECT text FROM saved_sentences').get().text,'I ran.');
  assert.equal(db.prepare('SELECT word_id FROM anki_links').get().word_id,lookup.entries[0].id);
  await assert.rejects(reader.v4('anki',args),/STUDY_LINE_EXPIRED/);
  assert.equal(calls.filter(c=>c.action==='addNote').length,1);
});
test('the main dictionary uses the selected pronunciation even while a different learning language is active',async t=>{
  const {runtime,db,notes,spoken}=readerRig(t,sandbox);
  const {dispatch}=require('../services/bridge.cjs');
  const studyLanguage='zh-Hans',query='行';
  const rows=await dispatch({action:'dictionary',source:'local',studyLanguage,query},runtime);
  const mine=entryId=>dispatch({action:'dictionary_anki',word:query,entryId,studyLanguage},runtime);
  const a=await mine(rows[1].entryId),b=await mine(rows[0].entryId);
  assert.notEqual(a.id,b.id);
  const fields=notes.get(a.id).fields;
  assert.deepEqual([fields.Word,fields.Pinyin,fields.Meaning],['行','háng','line']);
  assert.equal(notes.get(b.id).fields.Pinyin,'xíng');
  assert.deepEqual([fields.Sentence,fields.SentenceAudio,fields.Screenshot,fields.Game],['','','','']);
  assert.deepEqual(spoken,[['行','zh-Hans'],['行','zh-Hans']]);
  assert.equal(db.prepare('SELECT count(*) n FROM vocabulary').get().n,2);
  assert.equal(db.prepare('SELECT count(*) n FROM saved_sentences').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM examples').get().n,0);
});
test('a failed Anki request, unverified upper text and stale UI language leave the word book untouched',async t=>{
  const {reader,anki,db,args,notes}=readerRig(t);
  const first=reader.studyLine;
  reader.studyLine={...first,state:'unverified',displayLanguage:'ja'};
  await assert.rejects(reader.v4('anki',{...args,studyLanguage:'ja'}),/STUDY_LANGUAGE_UNKNOWN/);
  reader.studyLine=first;
  await assert.rejects(reader.v4('anki',{...args,studyLanguage:'ja'}),/STUDY_LINE_EXPIRED/);
  anki.call=async()=>{throw Error('offline');};
  await assert.rejects(reader.v4('anki',args),/offline/);
  for(const table of ['vocabulary','examples','saved_sentences'])assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0);
  assert.equal(notes.size,1);
});


test('reader and library review stats only include matching linked language notes, with no Japanese retry',async t=>{
  const {reader,args,notes,db}=readerRig(t);
  const result=await reader.v4('anki',args),fields=notes.get(result.id).fields;
  const sample={noteId:result.id,studyKey:fields.StudyKey,studyLanguage:'en',word:'run',status:3,reviews:[1000]};
  const calls=[];
  t.mock.method(Anki.prototype,'stats',async c=>{
    calls.push(c.ankiDeck);
    return c.ankiDeck===legacy.ankiDeck?[]:[sample,{...sample,noteId:result.id+1},{...sample,studyKey:'0'.repeat(64)}];
  });
  const out=await reader.v4('ankiStats',{linked:[result.id,result.id+1]});
  assert.deepEqual(out,[sample]);
  assert.equal(new Set(calls).size,2);
  const {handle}=require('../services/anki-actions.cjs');
  const sync=()=>handle(db,reader.root,{action:'anki_sync'},reader.runtime,{
    require:require('node:module').createRequire(require.resolve('../services/anki-actions.cjs')),path,
    store:{readJSON:()=>legacy}});
  const first=await sync();
  assert.equal(first.linked,1);
  assert.equal(first.reviews,1);
  assert.equal((await sync()).reviews,0);
  assert.equal(db.prepare('SELECT status FROM vocabulary').get().status,3);
});
test('real reader sends only the displayed event identity to manual save and Anki and receives the bound note',async t=>{
  const {reader,args,notes,db}=readerRig(t);
  const rig=await require('./helpers/study-reader.cjs').openReader(t,r=>{
    if(r.type==='learningRequest'||r.type==='v4'&&['word','load','prefetch','speak','ankiScreenshot','anki'].includes(r.action)||
        ['sentenceSave','sentenceState'].includes(r.type))return reader.message(r);
    return {replies:[]};
  });
  if(!rig)return;
  const {page,send,calls,errors}=rig;
  const studyLine=reader.studyLine;
  await send({hookSource:args.text,hookActive:true,hookSequence:5,hookSourceOrigin:'hook',hookRecovering:true,studyLine});
  await page.locator('.megulit-hook-reader .sentence-text .char-token').nth(3).click({timeout:4000});
  const card=page.locator('.megulit-selection-card');
  assert.equal(await card.locator('.megulit-word-heading strong').textContent({timeout:3000}),'run');
  const keep=card.locator('.megulit-save-sentence-button');
  await keep.click({timeout:3000});
  await page.waitForFunction(()=>window.__megulitChinese.savedSentences.isSaved('I ran.')===true,null,{timeout:3000});
  assert.deepEqual(calls.find(c=>c.type==='sentenceSave').studyLine,args.studyLine);
  const button=card.locator('.megulit-anki-button');
  await button.click({timeout:3000});
  await page.waitForFunction(()=>document.querySelector('.megulit-anki-button')?.dataset.state==='done',null,{timeout:4000});
  const submitted=calls.find(c=>c.type==='v4'&&c.action==='anki').args;
  assert.deepEqual(submitted.studyLine,args.studyLine);
  assert.equal(submitted.studyLanguage,'en');
  assert.equal(notes.size,2);
  assert.equal(db.prepare('SELECT count(*) n FROM saved_sentences').get().n,1);
  assert.deepEqual(errors,[]);
});
