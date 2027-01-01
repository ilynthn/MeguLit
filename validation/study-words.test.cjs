// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-15 学习 › 单词 now uses the game page's 关联单词 layout (detail-collect.js mountWords, scope 'all') over every game:
   study_words sums the lines met in all games, names each line's game, keeps words saved without a line, and marks 常查单词
   (lookup counts; looked-up surfaces never saved come back as lookup-only rows). Status picker and delete sit in the detail
   column; rows load in batches. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-study-words-'));process.env.MEGULIT_WORK=process.env.MEGULIT_ROOT=root;
const {dispatch}=require('../services/bridge.cjs'),{openStore}=require('../services/store.cjs');
const web=f=>fs.readFileSync(path.join(__dirname,'..','web',f),'utf8');
test.after(()=>{try{fs.rmSync(root,{recursive:true,force:true});}catch{}});
fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
{const db=openStore(root);
 db.prepare("INSERT INTO games(id,title) VALUES('g1','First Game'),('g2','Second Game')").run();
 const word=db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,status,created_at,original) VALUES(?,?,?,?,?,'{}')");
 word.run('船','ふね','["船"]',0,100);word.run('遠ざかる','とおざかる','["远去"]',3,200);word.run('孤独','こどく','["孤独"]',1,300);
 const ex=db.prepare("INSERT INTO examples(word_id,game_id,text,highlight_start,highlight_end,created_at,original) VALUES(?,?,?,?,?,?,'{}')");
 ex.run(1,'g1','古い船だ',2,3,1000);ex.run(1,'g2','船が来る',0,1,2000);ex.run(1,'g2','また船',2,3,3000);ex.run(2,'g1','遠ざかる音',0,4,1500);
 const look=db.prepare("INSERT INTO lookup_events(surface,occurred_at,operation_id) VALUES(?,?,?)");
 let n=0;for(const s of ['船','船','船','水没','水没'])look.run(s,4000+n,'op'+(n++));
 db.close();}

test('study_words covers every game: ×N summed, lines name their game, unsaved look-ups kept apart',async()=>{
 const data=await dispatch({action:'study_words'});
 assert.equal(data.counts.total,3);
 assert.deepEqual(data.counts.byStatus,{0:1,1:1,3:1});
 const by=Object.fromEntries(data.words.map(w=>[w.spelling,w]));
 assert.equal(by['船'].met,3,'lines from both games');
 assert.equal(by['船'].first.game,'First Game');assert.equal(by['船'].latest.game,'Second Game');assert.equal(by['船'].latest.gameId,'g2');
 assert.equal(by['孤独'].met,0,'a saved word without a line still shows');
 assert.deepEqual(data.words.map(w=>w.spelling),['船','遠ざかる','孤独'],'most recently met first, unmet by save time');
 assert.equal(by['船'].lookups,3);assert.equal(by['遠ざかる'].lookups,undefined);
 assert.equal(data.lookupOnly.length,1);assert.equal(data.lookupOnly[0].spelling,'水没');assert.equal(data.lookupOnly[0].lookupOnly,true);
 assert.match(String(data.lookupOnly[0].id),/^q:/,'lookup-only ids never collide with word ids');
});

test('学习 › 单词 mounts the shared 关联单词 component, not a copy',()=>{
 const app=web('app.js');
 assert.match(app,/if\(subtab==='words'\)\{let data;try\{data=await api\('study_words',\{studyLanguage:await chooseLanguage\(\)\}\)/);
 assert.match(app,/mountWords\(target,\{scope:'all'/);
 assert.match(app,/onStatus:/);assert.match(app,/onDelete:\(word,done\)=>confirmDelete\(word,\{onDone:done\}\)/);
 assert.match(app,/'game_detail','study_words'/,'quick action');
 const dc=web('detail-collect.js');
 assert.match(dc,/\['often',t\.often,oftenCount\]/,'常查单词 is a filter next to 全部 / 新词 / 学习中 / 已掌握');
 assert.match(dc,/function appendRows\(\)/,'rows are added in batches');
 assert.match(dc,/while\(next>=state\.shown-8&&state\.shown<list\.length\)appendRows\(\)/,'stepping near the end loads the next batch');
 assert.match(dc,/data-status/);assert.match(dc,/data-del/);assert.match(dc,/data-game/);
 assert.doesNotMatch(dc,/>\s*0\d\s*</,'no 01/02 numbering');
 assert.match(web('detail-collect.css'),/:is\(\.game-detail-content,\.study-words/,'same styles on both pages');
});

test('words list: click-only switching, same height on every row, native wheel scroll',()=>{
 const dc=web('detail-collect.js'),words=dc.slice(dc.indexOf('export function mountWords'),dc.indexOf('/* =================================================================== sentences'));
 assert.doesNotMatch(words,/addEventListener\('mouseover'/,'hover never changes the current word');
 assert.doesNotMatch(words,/addEventListener\('wheel'/,'the wheel is not intercepted');
 assert.doesNotMatch(words,/悬停预览|hover to preview|ホバーでプレビュー/);
 const css=web('detail-collect.css');
 assert.match(css,/\.esr-vp\{[^}]*overflow-y:auto;overscroll-behavior:contain/);
 assert.doesNotMatch(css,/\.esr-row\.is-cur\{padding-top/,'no extra ruby room on the current row only');
 assert.doesNotMatch(css,/\.esr-row:focus-visible\{padding-bottom/);
});

test('词典 results (MOJi and local) use the same layout: mountEntries, click to switch, no card list',()=>{
 const app=web('app.js'),dict=app.slice(app.indexOf('function dictionary(target)'),app.indexOf('/* 2026-11-13 Anki review HUD'));
 assert.match(dict,/mountEntries\(box,\{items,source:lastOnline\?onlineSource:'local'/);
 assert.match(dict,/loadDetail:lastOnline&&onlineSource==='moji'/);assert.match(dict,/reading_save_word/);
 assert.doesNotMatch(dict,/openDetail|dict-entry/,'the old full-width cards are gone');
 assert.match(dict,/id="moji-account"/);assert.match(dict,/value="moji"/);assert.match(dict,/value="local"/);
 const dc=web('detail-collect.js'),ent=dc.slice(dc.indexOf('export function mountEntries'),dc.indexOf('/* =================================================================== sentences'));
 assert.doesNotMatch(ent,/'mouseover'|'wheel'/);assert.match(ent,/pron\|\|firstReading/,'ruby from the dictionary reading without the accent mark');
 assert.match(web('detail-collect.css'),/\.study-words,\.dict-entries\)/);
});

test('词典 「加入 Anki」 uses its own example and never borrows game media or saves a game line',async t=>{
 const {Reader}=require('../services/reader.cjs'),{Anki}=require('../core/anki.cjs');
 const request={action:'dictionary_anki',word:'海',sentence:'海が見える。',translation:'能看见大海。'};
 await assert.rejects(dispatch(request),/PERSISTENT_RUNTIME_REQUIRED/);
 const sent=[],lookups=[],media=[];
 const entry={id:501,spellings:['海'],readings:['うみ'],definitions:['sea']};
 const runtime={root,folder:path.join(root,'data','config'),config:()=>({ankiGameMedia:true,ankiAudio:false}),
  learning:()=>({word:async(args,id,options)=>{
   lookups.push([args.text,args.start,args.end,options.names]);
   return {surface:args.text,base:args.text,reading:'うみ',sentence:'previous game',pitch:[]};
  }})};
 runtime.reader=Object.assign(new Reader(runtime),{gameId:'g1',prepareMiningModel:async()=>{},
  gal:{hooks:{state:{hookSource:'previous game',hookSequence:4}},gameMedia:async()=>{media.push('game');}},
  invoke:async action=>{assert.equal(action,'lookup_exact');return {entries:[entry]};}});
 t.mock.method(Anki.prototype,'sync',async(word,config,audio,extra)=>{
  sent.push({word,audio,extra});return {id:2001};
 });
 const first=await dispatch(request,runtime);
 const second=await dispatch({action:'dictionary_anki',word:'海',studyLanguage:'ja'},runtime);
 assert.deepEqual(lookups,[['海',0,1,false],['海',0,1,false]]);
 assert.deepEqual(sent.map(({word,extra})=>[word.sentence,extra.translation,extra.translationSource]),
  [[request.sentence,request.translation,'dictionary'],['','','']]);
 assert.deepEqual(media,[]);
 for(const {audio,extra} of sent){
  assert.equal(extra.gameTitle,'');
  assert.ok(!audio&&!extra.gameAudio&&!extra.sentenceAudio&&!extra.screenshot);
 }
 for(const result of [first,second]){
  assert.equal(result.wordMined,true);
  assert.ok(!result.sentenceSaved&&!result.mediaWarning);
 }
 const db=openStore(root);
 try{
  assert.equal(db.prepare('SELECT spelling FROM vocabulary WHERE id=?').get(entry.id).spelling,'海');
  assert.deepEqual(db.prepare('SELECT text FROM examples WHERE word_id=?').all(entry.id),[]);
  assert.deepEqual(db.prepare('SELECT text FROM saved_sentences WHERE text IN (?,?,?)').all(request.word,request.sentence,'previous game'),[]);
 }finally{db.close();}
});

test('词典 「加入 Anki」 goes through the in-game card path without game context',async t=>{
 const {Reader}=require('../services/reader.cjs'),{Anki}=require('../core/anki.cjs');
 const word='港',entry={id:9,spellings:[word],readings:['みなと']},notes=[],media=[];
 const request={action:'dictionary_anki',word};
 await assert.rejects(dispatch(request),/PERSISTENT_RUNTIME_REQUIRED/);
 const runtime={config:()=>({ankiGameMedia:true,ankiAudio:false,ankiVoiceIsolate:false}),
  learning:()=>({word:async args=>({surface:args.text,reading:'みなと',sentence:args.text,pitch:[]})})};
 const reader=runtime.reader=Object.assign(Object.create(Reader.prototype),{root,runtime,gameId:'g1',
  gal:{hooks:{state:{hookActive:true,hookSource:word,hookSequence:1}},gameFrame:async()=>'cGljdHVyZQ==',
   gameMedia:async()=>({matched:true,audio:{data:require('./helpers/recordings.cjs').ogg().toString('base64')}})},
  prepareMiningModel:async()=>{},invoke:async()=>({entries:[entry]}),sentenceTranslation:()=>({translation:'',translationSource:''})});
 t.mock.method(Anki.prototype,'prepareModel',async()=>({available:['Word','Sentence','SentenceTranslation','Game','Screenshot','SentenceAudio'],owned:true}));
 t.mock.method(Anki.prototype,'call',async(config,action,params)=>{
  if(action==='createDeck')return 1;
  if(action==='findNotes')return [];
  if(action==='storeMediaFile'){media.push(params.filename);return params.filename;}
  if(action==='addNote'){notes.push(params.note.fields);return 100+notes.length;}
  throw Error('Unexpected Anki request '+action);
 });
 const db=openStore(root);t.after(()=>db.close());
 const window={id:1,owner:'fixture'};
 if(process.platform==='darwin')t.mock.method(require('../services/macos/capture.cjs'),'gameFrame',reader.gal.gameFrame);
 const {id:screenshotId}=await reader.v4('ankiScreenshot',{},window);
 for(const [sentence,translation] of [['',''],['港に着く','抵达港口']]){
  await dispatch({...request,sentence,translation,screenshotId},runtime);
  const card=notes.at(-1);
  assert.equal(card.Word,word);
  assert.equal(card.Sentence,sentence);
  assert.equal(card.SentenceTranslation,translation);
  assert.equal(card.Game,'');
  assert.equal(card.Screenshot,'');
  assert.equal(card.SentenceAudio,'');
  assert.deepEqual(media,[]);
  assert.equal(db.prepare('SELECT spelling FROM vocabulary WHERE id=?').get(entry.id).spelling,word);
  assert.equal(db.prepare('SELECT count(*) n FROM examples WHERE word_id=?').get(entry.id).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM saved_sentences').get().n,0);
 }
 // The same active line really does supply both media to an in-game card.
 await reader.v4('anki',{text:word,start:0,end:1,entryId:entry.id,screenshotId},window);
 assert.match(notes.at(-1).Screenshot,/megulit_p_/);
 assert.match(notes.at(-1).SentenceAudio,/megulit_g_/);
});

test('the detail-collect module still parses as an ES module',async()=>{
 const {pathToFileURL}=require('node:url');const mod=await import(pathToFileURL(path.join(__dirname,'..','web','detail-collect.js')));
 assert.equal(typeof mod.mountWords,'function');
});
