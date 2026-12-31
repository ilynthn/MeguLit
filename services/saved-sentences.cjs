'use strict';
/* Saved sentences (学习 → 句子): the one write path into saved_sentences, shared by the app bridge and the reader.
   One row per game + original text. source: 'manual' (收藏句子 in the drag-selection card) or 'auto' (left behind
   when a word from the line went to Anki). A manual save upgrades an auto row; an auto save never downgrades.
   Account sync picks rows up by diffing the table (services/account.cjs). */
const {bookIdOf,bookTitleOf}=require('./learning-books.cjs');
const SOURCES=['manual','auto'];
const clean=v=>String(v??'').replace(/\r\n?/g,'\n').trim();
/* Synced rows keep the title in original until that game is added on this PC. */
const pendingTitle="CASE WHEN game_id IS NULL AND json_valid(original) THEN json_extract(original,'$.game') END";
const localGame=`game_id IS ? AND COALESCE(${pendingTitle},'')='' AND ${bookIdOf('')} IS NULL`;
const scope=bookId=>bookId?`${bookIdOf('')}=?`:localGame;
function findExample(db,wordId,text,gameId,bookId){
 return db.prepare(`SELECT id FROM examples WHERE word_id=? AND text=? AND ${scope(bookId)} ORDER BY id LIMIT 1`).get(wordId,text,bookId||gameId||null);
}
function migrate(db){
 /* 2026-12-08 (perf): a line's translation, a sentence's saved state and the history page look sentences up by their text
    (history-view.cjs dialogueEntry: once per shown line, two tables). Without these indexes each look-up read the whole table;
    1000 history lines took about a second. */
 /* examples by text and game: the look-up compares both, and with examples_by_game (store.games' learned-word count,
    visible-learning.cjs) beside it a text-only index lost to it and history scanned the game's examples again */
 db.exec('CREATE INDEX IF NOT EXISTS saved_sentences_by_text ON saved_sentences(text);DROP INDEX IF EXISTS examples_by_text;CREATE INDEX IF NOT EXISTS examples_by_text_game ON examples(text,game_id);');
 const marker=db.prepare("SELECT 1 FROM meta WHERE key='novel-sentence-sources-v1'");
 const needsSource=()=>!db.prepare('PRAGMA table_info(saved_sentences)').all().some(c=>c.name==='source');
 if(marker.get()&&!needsSource())return;
 db.exec('BEGIN IMMEDIATE');
 try{
  if(needsSource())db.exec("ALTER TABLE saved_sentences ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'");
  if(marker.get()){db.exec('COMMIT');return;}
  const rows=db.prepare(`SELECT x.id,x.text,x.translation,x.created_at,x.anki_note_id,n.id bookId,n.title bookTitle
   FROM novel_excerpts x JOIN novels n ON n.id=x.novel_id WHERE json_valid(x.anki_note_id)
   AND json_extract(x.anki_note_id,'$.sentenceId') IS NOT NULL ORDER BY x.id`).all();
  const old=db.prepare('SELECT game_id,original FROM saved_sentences WHERE id=?');
  const link=db.prepare("UPDATE novel_excerpts SET anki_note_id=json_set(anki_note_id,'$.sentenceId',?) WHERE id=?");
  const update=db.prepare("UPDATE saved_sentences SET original=json_patch(original,?) WHERE id=?");
  for(const row of rows){
   const id=Number(JSON.parse(row.anki_note_id).sentenceId);
   if(!Number.isSafeInteger(id))continue;
   const linked=old.get(id);
   if(!linked)continue;
   let existing;try{existing=JSON.parse(linked.original);}catch{continue;}
   if(existing?.bookId===row.bookId)continue;
   if(!linked.game_id&&!existing?.game&&!existing?.bookId){
    update.run(JSON.stringify({bookId:row.bookId,bookTitle:row.bookTitle}),id);
   }else{
    const sentence=save(db,{...row,source:'manual'},row.created_at*1000);
    link.run(sentence.id,row.id);
   }
  }
  db.exec(`WITH owners AS (
   SELECT x.text,MIN(n.id) id,MIN(n.title) title FROM novel_excerpts x JOIN novels n ON n.id=x.novel_id
   GROUP BY x.text HAVING COUNT(DISTINCT n.id)=1
  )
  UPDATE examples AS e SET original=json_set(e.original,'$.bookId',o.id,'$.bookTitle',o.title)
  FROM owners o WHERE e.text=o.text AND e.game_id IS NULL AND json_valid(e.original)
   AND json_extract(e.original,'$.from')='reading' AND json_extract(e.original,'$.game') IS NULL
   AND ${bookIdOf('e.')} IS NULL`);
  db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('novel-sentence-sources-v1','1');
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}
function find(db,gameId,text,bookId){
 text=clean(text);if(!text)return null;
 return db.prepare(`SELECT id,game_id,text,translation,created_at,source FROM saved_sentences WHERE text=? AND ${scope(bookId)} ORDER BY id LIMIT 1`).get(text,bookId||gameId||null)||null;
}
function save(db,{gameId,bookId,bookTitle,text,translation,source,studyLanguage}={},now=Date.now()){
 text=clean(text);translation=clean(translation);source=SOURCES.includes(source)?source:'manual';
 if(!text||text.length>3000||translation.length>3000)throw Error('INVALID_SENTENCE');
 gameId=!bookId&&gameId?String(gameId):null;
 const found=find(db,gameId,text,bookId);
 if(found){
  if(translation&&!found.translation){db.prepare('UPDATE saved_sentences SET translation=? WHERE id=?').run(translation,found.id);found.translation=translation;}
  if(source==='manual'&&found.source!=='manual'){db.prepare("UPDATE saved_sentences SET source='manual' WHERE id=?").run(found.id);found.source='manual';}
  return {...found,saved:true,created:false};
 }
 const created_at=Math.floor(now/1000);
 const id=Number(db.prepare('INSERT INTO saved_sentences(game_id,text,translation,created_at,original,source) VALUES(?,?,?,?,?,?)').run(gameId,text,translation,created_at,JSON.stringify({source:'reader',...(bookId?{bookId,bookTitle}:{}),...(studyLanguage&&{studyLanguage})}),source).lastInsertRowid);
 return {id,game_id:gameId,text,translation,created_at,source,saved:true,created:true};
}
/* root given: the sentence's scene picture (sentence-scenes.cjs) goes too once no other sentence uses it */
function remove(db,{id,gameId,bookId,text}={},{root}={}){
 const drop=n=>{
  const row=db.prepare(`SELECT game_id,original,${bookIdOf('')} book_id FROM saved_sentences WHERE id=?`).get(n);
  if(!row)return false;
  db.exec('SAVEPOINT sentence_remove');
  try{
   db.prepare('DELETE FROM saved_sentences WHERE id=?').run(n);
   if(row.book_id)db.prepare(`DELETE FROM novel_excerpts WHERE novel_id=? AND json_valid(anki_note_id)
    AND json_extract(anki_note_id,'$.sentenceId')=?`).run(row.book_id,n);
   db.exec('RELEASE sentence_remove');
  }catch(error){db.exec('ROLLBACK TO sentence_remove; RELEASE sentence_remove');throw error;}
  if(root){const scenes=require('./sentence-scenes.cjs'),scene=scenes.sceneOf(row.original);if(scene)scenes.release(db,root,row.game_id,scene);require('./saved-line-voice.cjs').release(root,row.original);}
  return true;
 };
 if(id!==undefined&&id!==null&&id!==''){const n=Number(id);if(!Number.isSafeInteger(n))throw Error('INVALID_SENTENCE');return {deleted:drop(n),saved:false};}
 const found=find(db,gameId?String(gameId):null,text,bookId);if(!found)return {deleted:false,saved:false};
 drop(found.id);return {deleted:true,saved:false,id:found.id};
}
function state(db,{gameId,bookId,text}={}){const found=find(db,gameId?String(gameId):null,text,bookId);return {saved:!!found,id:found?.id??null,source:found?.source||''};}
// The selected span may include okurigana omitted from the saved headword.
function sentenceSpelling(text,word,start,end,entryFor){
 const base=word.spelling;
 if(!base||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||!/[\p{Script=Han}々]$/u.test(base))return base;
 const chars=[...text];if(end>chars.length)return base;
 const surface=chars.slice(start,end).join('');
 const tail=surface.slice(base.length);
 if(!surface.startsWith(base)||!/^[ぁ-ゖ]+$/u.test(tail))return base;
 const reading=require('../core/furigana.js').kana(word.reading);
 if(reading.length<=tail.length||!reading.endsWith(tail))return base;
 // A suffix match alone also accepts particles (国に / くに). Require the same dictionary entry.
 try{
  const entry=entryFor(word.id);
  if(!Array.isArray(entry?.spellings)||!entry.spellings.includes(base)||!entry.spellings.includes(surface)||!Array.isArray(entry.readings))return base;
  return require('../core/learning-native.cjs').validReadings(entry,surface).includes(reading)?surface:base;
 }catch{return base;} // A damaged import must not prevent listing the other sentences.
}

/* 学习 → 句子: newest first, each with the words sent to Anki / the word list from that line (examples.text) */
function list(db,{source,language}={}){
 const lib=require('./learning-language.cjs');language=lib.valid(language);if(language)lib.install(db);
 const filter=[SOURCES.includes(source)&&'s.source=?',language&&`learning_text(s.original,s.text)='${language}'`].filter(Boolean).map((one,i)=>(i?' AND ':' WHERE ')+one).join('');
 const rows=db.prepare(`SELECT s.id,s.game_id,s.text,s.translation,s.created_at,s.source,s.original,
   ${bookIdOf('s.')} book_id,COALESCE(n.title,${bookTitleOf('s.')},g.title) title,COALESCE(n.status='active',0) book_available,n.languages
   FROM visible_saved_sentences s LEFT JOIN games g ON s.game_id=g.id LEFT JOIN novels n ON n.id=${bookIdOf('s.')}`+filter+' ORDER BY s.created_at DESC,s.id DESC LIMIT 1000').all(...(SOURCES.includes(source)?[source]:[]));
 const words=db.prepare(`SELECT v.id,v.spelling,v.reading,e.title,e.highlight_start,e.highlight_end FROM
  (SELECT id,word_id,highlight_start,highlight_end,${pendingTitle} title FROM visible_examples WHERE text=? AND game_id IS ? AND ${bookIdOf('')} IS ?) e
  JOIN visible_vocabulary v ON v.id=e.word_id ORDER BY e.id`);
 // Inspect only plausible variants. Older imports may lack a snapshot, so consult
 // the existing index without loading the full dictionary on the sentences page.
 const original=db.prepare('SELECT original FROM visible_vocabulary WHERE id=?');
 let index;
 function entryFor(id){
  let entry;
  try{entry=JSON.parse(original.get(id)?.original||'{}')?.entry;}catch{}
  if(entry)return entry;
  if(index===undefined)index=require('../core/jmdict-index.cjs').open();
  return index?.entries.get(id);
 }
 /* 2026-11-13 scene {file,hash,at}|null and source, the same fields as game_detail's sentences (the 学习 › 句子 hero and strip show the frame) */
 const {sceneOf}=require('./sentence-scenes.cjs');
 return rows.map(({original,...r})=>{
  let title='';if(r.game_id==null)try{title=String(JSON.parse(original)?.game||'').trim().toLowerCase();}catch{}
  const matches=new Map();
  for(const {title:game,highlight_start:start,highlight_end:end,...word} of words.all(r.text,r.game_id,r.book_id)){
   if(String(game||'').trim().toLowerCase()!==title)continue;
   const spelling=sentenceSpelling(r.text,word,start,end,entryFor);
   if(!matches.has(word.id)||spelling!==word.spelling)matches.set(word.id,{...word,spelling});
  }
  return {...r,source:r.source||'manual',scene:sceneOf(original),words:[...matches.values()]};
 });
}
module.exports={save,remove,state,find,findExample,list,migrate,SOURCES,localGame};
