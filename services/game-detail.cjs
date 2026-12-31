// SPDX-License-Identifier: GPL-3.0-or-later
const path=require('node:path'),store=require('./store.cjs'),tick=require('../core/request-cache.cjs');
/* asked two or three times per game in one home request (store.games, game-metadata wanted/pending): judged once per request
   (core/request-cache.cjs), with everything it reads in the key */
function workIdentity(root,row,original){
 return tick.once('workIdentity',JSON.stringify([root,row.executable,row.title,original]),()=>judgeWork(root,row,original));
}
function judgeWork(root,row,original){
 const library=original.library||{};
 const appid=String(library.appid||'')||require('../core/library.cjs').steamAppidFor(row.executable);
 const steamVndb=appid&&library.vndbSteamAppid===appid&&library.vndbId;
 const vndbId=original.vndbManual||steamVndb||require('./library-profile.cjs').seedVndb(root,row,original)||(!appid&&library.vndbId);
 return {appid,vndbId:String(vndbId||''),rejectLegacy:!!original.vndbManual&&library.vndbId!==vndbId};
}
function record(db,id){const row=db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row)throw Error('GAME_NOT_FOUND');let original={};try{original=JSON.parse(row.original||'{}');}catch{}return{row,original};}
function synopsisViews(root,row,original,locale,identity=workIdentity(root,row,original)){
 const policy=require('../core/synopsis-policy.cjs');
 const saved=store.readJSON(path.join(root,'data/config/synopsis.json'))[String(row.legacy_id??row.id)];
 const cached=policy.forWork(saved,identity);
 const localText=original.media?.description||original.library?.description||'';
 return policy.views(cached,locale,require('./info-source.cjs').forRoot(root,locale),localText);
}
/* 2026-11-13 关联单词 / 收录句子 tabs. One pass over this game's examples feeds both: per word how many lines met it here (×N), the first and latest
   line with its highlight, and the times it was met (for the small "met over time" strip); per saved sentence the words collected from that very
   line (their highlight ranges). JLPT level from the open JLPT list, "in Anki" from anki_links when that table exists. No per-chapter data exists. */
/* 2026-11-15 (user: 例句要附带翻译) each first / latest line carries its translation: the one kept with the example, else the saved
   sentence's, else the translation recorded when the line was read (reading_events.original). One query per source over the needed texts. */
function translate(db,lines){
 const need=new Map(),texts=new Set(),key=(source,text)=>JSON.stringify([source,text]);
 for(const line of lines){
  if(!line?.text||line.translation||line.pendingExampleId)continue;
  const id=key(line.bookId||line.gameId||'',line.text);
  if(!need.has(id))need.set(id,[]);
  need.get(id).push(line);
  texts.add(line.text);
 }
 if(!need.size)return;
 const batch=[...texts],{bookIdOf}=require('./learning-books.cjs');
 const take=sql=>{
  for(let i=0;i<batch.length&&need.size;i+=400){
   const part=batch.slice(i,i+400);
   for(const row of db.prepare(sql.replace('?L',part.map(()=>'?').join(','))).all(...part)){
    const id=key(row.owner,row.translationText);
    for(const line of need.get(id)||[])line.translation=row.translation;
    need.delete(id);
   }
  }
 };
 take(`SELECT text translationText,translation,COALESCE(${bookIdOf('')},game_id,'') owner
  FROM saved_sentences WHERE text IN(?L) AND COALESCE(translation,'')<>'' ORDER BY id DESC`);
 const translation="CASE WHEN json_valid(original) THEN json_extract(original,'$.translation') END";
 take(`SELECT text translationText,${translation} translation,COALESCE(game_id,'') owner
  FROM reading_events WHERE text IN(?L) AND COALESCE(${translation},'')<>'' ORDER BY id DESC`);
 take(`SELECT d.text translationText,d.translation,s.novel_id owner FROM novel_reading_dialogue d
  JOIN novel_reading_sessions s ON s.id=d.session_id WHERE d.text IN(?L) AND d.translation!='' ORDER BY d.id DESC`);
}
/* book: the words and sentences saved while reading a book, whose original names it (learning-books.cjs bookIdOf) */
function collected(db,id,book=false){
 const {bookIdOf}=require('./learning-books.cjs'),byE=book?`${bookIdOf('e.')}=?`:'e.game_id=?',byS=book?`${bookIdOf('')}=?`:'game_id=?';
 require('./learning-language.cjs').install(db);
 const words=db.prepare(`SELECT v.id,v.spelling,v.reading,v.definitions,v.status,v.created_at,learning_word(v.original) language,COUNT(*) met,MIN(e.created_at) first_at,MAX(e.created_at) last_at FROM examples e JOIN vocabulary v ON v.id=e.word_id WHERE ${byE} GROUP BY v.id ORDER BY last_at DESC,v.id DESC LIMIT 250`).all(id);
 const groups=db.prepare(`SELECT v.status,COUNT(DISTINCT v.id) n FROM examples e JOIN vocabulary v ON v.id=e.word_id WHERE ${byE} GROUP BY v.status`).all(id);
 const wordCounts={total:groups.reduce((a,g)=>a+g.n,0),byStatus:Object.fromEntries(groups.map(g=>[g.status,g.n]))};
 const byWord=new Map(words.map(w=>[w.id,w])),byText=new Map();
 const line=e=>({text:e.text,translation:e.translation||'',start:Number(e.highlight_start)||0,end:Number(e.highlight_end)||0,at:e.created_at,...(book?{bookId:id}:{gameId:id})});
 for(const e of db.prepare(`SELECT e.word_id,e.text,e.translation,e.highlight_start,e.highlight_end,e.created_at,v.spelling FROM examples e JOIN vocabulary v ON v.id=e.word_id WHERE ${byE} ORDER BY e.created_at,e.id`).iterate(id)){
  const w=byWord.get(e.word_id);if(w){w.first??=line(e);w.latest=line(e);(w.times??=[]).push(e.created_at);if(w.times.length>200)w.times.shift();}
  if(e.text){const list=byText.get(e.text)||[];if(list.length<12)list.push({spelling:e.spelling,start:Number(e.highlight_start)||0,end:Number(e.highlight_end)||0});byText.set(e.text,list);}
 }
 translate(db,words.flatMap(w=>[w.first,w.latest]));
 let jlpt=null;try{jlpt=require('./learning-insights.cjs').loadJlpt();}catch{}
 let anki=new Set();try{if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='anki_links'").get())anki=new Set(db.prepare('SELECT word_id FROM anki_links').all().map(r=>r.word_id));}catch{}
 for(const w of words){w.jlpt=jlpt&&w.language==='ja'?(jlpt.byForm.get(w.spelling)||jlpt.byForm.get(w.reading)||null)?.level||null:null;w.inAnki=anki.has(w.id);w.times??=[];}
 /* 2026-11-13 scene: the clean game picture kept with the sentence (sentence-scenes.cjs; read through bridge sentence_scene) or null */
 const {sceneOf}=require('./sentence-scenes.cjs');
 const sentences=db.prepare(`SELECT id,text,translation,created_at,source,original FROM saved_sentences WHERE ${byS} ORDER BY created_at DESC,id DESC LIMIT 250`).all(id).map(({original,...s})=>({...s,source:s.source||'manual',scene:sceneOf(original),words:byText.get(s.text)||[]}));
 return {words,sentences,wordCounts};
}
/* 2026-12-16 a book's page has the same 阅读记录 / 关联单词 / 收录句子 tabs as a game's (owner: one detail page for every work):
   its reading sessions, and the words and sentences saved while reading it, in the shapes game_detail gives a game */
function bookRecords(db,id){
 const sessions=db.prepare('SELECT id,started_at,ended_at,active_seconds,characters,sentences FROM novel_reading_sessions WHERE novel_id=? ORDER BY started_at DESC LIMIT 60').all(id);
 const {words,sentences,wordCounts}=collected(db,id,true);
 const count=db.prepare('SELECT COUNT(*) n FROM novel_reading_sessions WHERE novel_id=?').get(id).n;
 return {sessions,words,sentences,counts:{sessions:count,sentences:sentences.length,words:wordCounts}};
}
/* 2026-11-15 学习 › 单词 uses the 关联单词 layout over every game: the same word rows, but ×N sums the lines met in all games, the first / latest
   line names its game, words saved with no line yet are kept (met 0, ordered by when they were saved), and 常查单词 (unknown_words) marks each
   word with its lookup count; looked-up surfaces that were never saved come back as lookup-only rows for that filter. */
function studyWords(db,root,{language}={}){
 const lib=require('./learning-language.cjs');language=lib.valid(language);lib.install(db);
 const own=language?` WHERE learning_word(${'v.'}original)='${language}'`:'';
 const words=db.prepare(`SELECT v.id,v.spelling,v.reading,v.definitions,v.status,v.created_at,learning_word(v.original) language,COUNT(e.id) met,MIN(e.created_at) first_at,MAX(e.created_at) last_at
  FROM visible_vocabulary v LEFT JOIN visible_examples e ON e.word_id=v.id${own} GROUP BY v.id ORDER BY COALESCE(MAX(e.created_at),v.created_at) DESC,v.id DESC LIMIT 5000`).all();
 const groups=db.prepare('SELECT status,COUNT(*) n FROM visible_vocabulary v'+own+' GROUP BY status').all();
 const counts={total:groups.reduce((a,g)=>a+g.n,0),byStatus:Object.fromEntries(groups.map(g=>[g.status,g.n]))};
 const byWord=new Map(words.map(w=>[w.id,w])),titles=new Map(db.prepare('SELECT id,title FROM games').all().map(g=>[g.id,g.title]));
 const {bookIdOf,bookTitleOf}=require('./learning-books.cjs');
 const line=e=>({text:e.text,translation:e.translation||'',...(e.pending?{pendingExampleId:e.id}:{}),start:Number(e.highlight_start)||0,end:Number(e.highlight_end)||0,
  at:e.created_at,gameId:e.game_id||'',game:titles.get(e.game_id)||'',bookId:e.book_id,bookTitle:e.book_title,bookAvailable:!!e.book_available});
 for(const e of db.prepare(`SELECT e.id,e.word_id,e.text,e.translation,e.highlight_start,e.highlight_end,e.created_at,e.game_id,
  CASE WHEN json_valid(e.original) AND coalesce(e.translation,'')='' THEN json_extract(e.original,'$.translationPending') END pending,
  ${bookIdOf('e.')} book_id,COALESCE(n.title,${bookTitleOf('e.')}) book_title,n.status='active' book_available
  FROM visible_examples e LEFT JOIN novels n ON n.id=${bookIdOf('e.')} ORDER BY e.created_at,e.id`).iterate()){
  const w=byWord.get(e.word_id);if(!w)continue;w.first??=line(e);w.latest=line(e);(w.times??=[]).push(e.created_at);if(w.times.length>200)w.times.shift();}
 translate(db,words.flatMap(w=>[w.first,w.latest]));
 let jlpt=null;try{jlpt=require('./learning-insights.cjs').loadJlpt();}catch{}
 let anki=new Set();try{if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='anki_links'").get())anki=new Set(db.prepare('SELECT word_id FROM anki_links').all().map(r=>r.word_id));}catch{}
 for(const w of words){w.jlpt=jlpt&&w.language==='ja'?(jlpt.byForm.get(w.spelling)||jlpt.byForm.get(w.reading)||null)?.level||null:null;w.inAnki=anki.has(w.id);w.times??=[];}
 let often=[];try{often=require('./unknown-words.cjs').unknownWords(root,{language});}catch{}
 const bySpelling=new Map();for(const w of words)if(!bySpelling.has(w.spelling))bySpelling.set(w.spelling,w);
 const lookupOnly=[];for(const o of often){const w=bySpelling.get(o.surface);if(w)w.lookups=Number(o.lookups)||0;
  else{let jl=null;if(!language||language==='ja')try{jl=jlpt?.byForm.get(o.surface)?.level||null;}catch{}lookupOnly.push({id:'q:'+o.surface,spelling:o.surface,reading:'',definitions:'[]',status:0,met:0,lookups:Number(o.lookups)||0,lookupOnly:true,jlpt:jl,times:[],last_at:o.lastLookup});}}
 return {words,lookupOnly,counts,often:often.length};
}
function detail(db,root,id,locale){const {row,original}=record(db,id),game=store.game(db,root,id),library=original.library||{},media=original.media||{};
 const sessions=db.prepare('SELECT id,started_at,ended_at,active_seconds,characters,sentences FROM reading_sessions WHERE game_id=? ORDER BY started_at DESC LIMIT 60').all(id);
 const {words,sentences,wordCounts}=collected(db,id);
 const recentLines=db.prepare("SELECT text,read_at FROM reading_events WHERE game_id=? AND length(trim(text))>=6 ORDER BY read_at DESC,id DESC LIMIT 12").all(id).reverse();
 const count=db.prepare('SELECT COUNT(*) sessions FROM reading_sessions WHERE game_id=?').get(id);
 /* 2026-12-19 a file the program loads at start is gone: the page says so before 启动 is pressed (core/launcher-imports.cjs) */
 const lack=row.executable?require('../core/launcher-imports.cjs').missing(row.executable):[];
 const launchIssue=require('../core/mapped-drive.cjs').outOfSight(library,row.executable,require('../core/request-cache.cjs').stat)?'NETWORK_DRIVE_HIDDEN':lack.length?lack.some(x=>x.backup)?'LAUNCHER_FILE_IN_BACKUP':'LAUNCHER_FILE_MISSING':require('./game-language.cjs').originalExecutable(db,id,root).blocked?'JAPANESE_EXECUTABLE_REQUIRED':require('./locale-launch.cjs').requiresAdministrator(row.executable)?'GAME_ELEVATION_REQUIRED':'';
 const identity=workIdentity(root,row,original);game.vndbId=identity.vndbId;let reception=store.readJSON(path.join(root,'data/config/game-reception.json'))[id];if(reception&&identity.appid&&reception.vndb?.url!=='https://vndb.org/'+identity.vndbId)reception={...reception,vndb:null};return {game,workLabels:require('./game-metadata.cjs').labels,launchIssue,reception:reception?{...reception,reviews:reception.reviews?.[locale]||[]}:null,...synopsisViews(root,row,original,locale,identity),info:{runtimeProfile:require('./library-profile.cjs').forGame(row,original),zeroLatency:(()=>{try{return require('./original-text.cjs').brief(root,id);}catch{return 'unknown';}})(),names:Array.isArray(library.names)?library.names:[],source:row.source,executable:row.executable,status:row.status,appid:library.appid||'',vndbId:identity.vndbId,developer:media.developer||library.developer||'',released:media.release_date||library.release_date||''},sessions,words,sentences,recentLines,homeLines:(()=>{try{return require('./home-lines.cjs').chosen(root,id);}catch{return [];}})(),homeAuto:(()=>{try{return require('./home-lines.cjs').auto(db,id);}catch{return null;}})(),counts:{sessions:count.sessions,sentences:db.prepare('SELECT COUNT(*) n FROM saved_sentences WHERE game_id=?').get(id).n,words:wordCounts}};
}
async function refreshSynopsis(db,root,id,locale,synopses){
 const {row,original}=record(db,id),identity=workIdentity(root,row,original);
 const {Synopses}=require('../core/library.cjs');
 synopses??=new Synopses({config:path.join(root,'data/config')});
 await synopses.get({mediaId:row.legacy_id??row.id,titles:[row.title,...(original.library?.names||[])],...identity,lang:locale,refresh:true});
 const current=record(db,id);
 return synopsisViews(root,current.row,current.original,locale).synopsis;
}
module.exports={detail,bookRecords,collected,refreshSynopsis,studyWords,workIdentity,record};
