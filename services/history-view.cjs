'use strict';
const {localGame}=require('./saved-sentences.cjs');

const {languageOf}=require('./novel/editions.cjs');

const readingMode = `s.bilingual, s.bilingual IS NULL AND s.format!='pdf' AND s.sentences>0 AND EXISTS (
  SELECT 1 FROM novel_reading_dialogue prior WHERE prior.session_id=s.id AND prior.translation!=''
) AS had_translation`;

function bookReadingMode({had_translation, ...row}) {
 const bilingual = row.bilingual ?? Number(Boolean(had_translation) && languageOf(row) === 'ja');
 return {...row, bilingual, languages: bilingual ? 'ja' : row.languages};
}

function sessions(db,_root,includeBooks=false){
 const games=db.prepare('SELECT s.*,g.title FROM visible_reading_sessions s LEFT JOIN games g ON s.game_id=g.id ORDER BY s.started_at DESC,s.id DESC LIMIT 500').all();
 if(!includeBooks)return games;
 const books=db.prepare(`SELECT 'book' kind,s.id,s.novel_id book_id,s.title,s.format,s.started_at,s.ended_at,s.active_seconds,
   s.characters,s.sentences,s.chapter_idx,s.char_offset,s.page,s.percent,n.languages,
   COALESCE(n.status='active',0) available, ${readingMode}
   FROM novel_reading_sessions s LEFT JOIN novels n ON n.id=s.novel_id
   WHERE s.active_seconds>0 OR s.sentences>0 ORDER BY s.started_at DESC,s.rowid DESC LIMIT 500`).all().map(bookReadingMode);
 const legacy=db.prepare(`SELECT 'book' kind,'legacy:'||e.novel_id||':'||date(e.occurred_at,'unixepoch','localtime') id,
   e.novel_id book_id,n.title,CASE WHEN lower(n.local_path) LIKE '%.pdf' THEN 'pdf' ELSE '' END format,
   MIN(e.occurred_at) started_at,MAX(e.occurred_at) ended_at,SUM(e.seconds) active_seconds,
   SUM(e.characters) characters,0 sentences,1 available,1 legacy
   FROM novel_events e JOIN novels n ON n.id=e.novel_id AND n.status='active'
   WHERE NOT EXISTS (SELECT 1 FROM novel_reading_batches b WHERE b.event_id=e.id)
   GROUP BY e.novel_id,date(e.occurred_at,'unixepoch','localtime')
   ORDER BY started_at DESC LIMIT 500`).all();
 return [...games,...books,...legacy].sort((a,b)=>b.started_at-a.started_at).slice(0,500);
}

function dialogue(db,_root,includeBooks=false){
 const games=db.prepare('SELECT e.id,e.game_id,e.text,e.read_at,e.original,g.title FROM visible_reading_events e LEFT JOIN games g ON e.game_id=g.id ORDER BY e.read_at DESC,e.id DESC LIMIT 1000').all();
 const books=includeBooks?db.prepare(`SELECT 'book' kind,d.id,s.novel_id book_id,s.title,s.format,n.languages,
   d.text,d.translation,d.read_at,d.chapter_idx,d.char_offset,d.page,COALESCE(n.status='active',0) available, ${readingMode}
   FROM novel_reading_dialogue d JOIN novel_reading_sessions s ON s.id=d.session_id
   LEFT JOIN novels n ON n.id=s.novel_id
   ORDER BY d.read_at DESC,d.id DESC LIMIT 1000`).all():[];
 const lookups=translationLookups(db);
 return [...games,...books].sort((a,b)=>b.read_at-a.read_at||b.id-a.id).slice(0,1000).map(row=>{
  if(row.kind==='book')return bookReadingMode(row);
  const translation=dialogueEntry(db,row,lookups),{original:ignored,...item}=row;
  return {...item,translation};
 });
}
function pendingTranslation(db,row,example,translation){
 // A word can occur in different games and at different times. Only the
 // marked copy of this reading event shares the newly translated line.
 const pending="CASE WHEN json_valid(original) THEN json_extract(original,'$.translationPending') END=1";
 const event=`UPDATE reading_events SET original=json_remove(json_set(original,'$.translation',?),'$.translationPending')
  WHERE ${pending} AND coalesce(json_extract(original,'$.translation'),'')=''`;
 const line=`UPDATE examples SET translation=?,original=json_remove(original,'$.translationPending')
  WHERE ${pending} AND coalesce(translation,'')=''`;
 db.prepare((example?line:event)+' AND id=?').run(translation,row.id);
 const at=example?JSON.parse(row.original).readAt:row.read_at;
 if(!row.game_id||!Number.isSafeInteger(at))return;
 const match=' AND game_id=? AND text=? AND ';
 db.prepare(example?event+match+'read_at=?':line+match+"json_extract(original,'$.readAt')=?")
  .run(translation,row.game_id,row.text,at);
}
class HistoryTranslations{
 constructor(root,translate){this.root=root;this.translate=translate;this.jobs=new Map();this.tail=Promise.resolve();}
 ensure(id,example=false){
  if(!Number.isSafeInteger(id)||id<=0)return Promise.reject(Error('INVALID_HISTORY_ID'));
  const key=example?'example:'+id:id;
  if(this.jobs.has(key))return this.jobs.get(key);
  const job=this.tail.catch(()=>{}).then(()=>this.run(id,example)).finally(()=>this.jobs.delete(key));
  this.jobs.set(key,job);this.tail=job;return job;
 }
 async run(id,example){
  const {openStore}=require('./store.cjs');
  const read=db=>{
   const table=example?'visible_examples':'visible_reading_events';
   const row=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
   if(!row)throw Error('HISTORY_NOT_FOUND');
   let original;
   try{original=JSON.parse(row.original);}catch{}
   const cached=example?row.translation:dialogueEntry(db,row);
   if(example&&!cached&&!original?.translationPending)throw Error('HISTORY_NOT_FOUND');
   return {row,original,cached};
  };
  let db=openStore(this.root),row,game;
  try{
   const initial=read(db);
   if(initial.cached)return {id,text:initial.cached,cached:true};
   row=initial.row;
   if(row.game_id)game=db.prepare('SELECT id,executable FROM games WHERE id=?').get(row.game_id);
  }finally{db.close();}
  const translated=require('../core/translation-format.cjs').modelTranslation(await this.translate(row.text,game));
  if(typeof translated!=='string'||!translated.trim())throw Error('EMPTY_TRANSLATION');
  db=openStore(this.root);
  try{
   db.exec('BEGIN IMMEDIATE');
   const {row:current,original,cached}=read(db);
   if(current.text!==row.text||current.game_id!==row.game_id||current.read_at!==row.read_at||
    current.word_id!==row.word_id||current.created_at!==row.created_at)throw Error('HISTORY_NOT_FOUND');
   if(!cached){
    if(original?.translationPending)pendingTranslation(db,current,example,translated);
    else db.prepare('UPDATE reading_events SET original=? WHERE id=?').run(JSON.stringify({...original,translation:translated}),id);
   }
   db.exec('COMMIT');
   return {id,text:cached||translated,cached:!!cached};
  }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error;}
  finally{db.close();}
 }
}
/* the two look-ups of dialogueEntry, prepared once for a whole page of lines */
const translationLookups=db=>['saved_sentences','examples'].map(table=>db.prepare(`SELECT translation FROM ${table} WHERE text=? AND ${localGame} AND translation IS NOT NULL AND translation!=''`));
function dialogueEntry(db,row,lookups=translationLookups(db)){
 let original;try{original=JSON.parse(row.original||'{}');}catch{}
 if(original?.translationPending&&!original.translation)return '';
 for(const text of [original?.translation,original?.translatedText])if(typeof text==='string'&&text.trim())return text;
 for(const matches of lookups){
  for(const {translation} of matches.iterate(row.text,row.game_id))if(typeof translation==='string'&&translation.trim())return translation;
 }
 return '';
}
module.exports={sessions,dialogue,HistoryTranslations};
