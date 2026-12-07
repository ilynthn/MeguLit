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
class HistoryTranslations{
 constructor(root,translate){this.root=root;this.translate=translate;this.jobs=new Map();this.tail=Promise.resolve();}
 ensure(id){if(!Number.isSafeInteger(id)||id<=0)return Promise.reject(Error('INVALID_HISTORY_ID'));if(this.jobs.has(id))return this.jobs.get(id);const job=this.tail.catch(()=>{}).then(()=>this.run(id)).finally(()=>this.jobs.delete(id));this.jobs.set(id,job);this.tail=job;return job;}
 async run(id){const {openStore}=require('./store.cjs');let db=openStore(this.root),row,game;try{row=db.prepare('SELECT * FROM reading_events WHERE id=?').get(id);if(!row)throw Error('HISTORY_NOT_FOUND');const cached=dialogueEntry(db,row);if(cached)return {id,text:cached,cached:true};if(row.game_id)game=db.prepare('SELECT id,executable FROM games WHERE id=?').get(row.game_id);}finally{db.close();}
 const translated=await this.translate(row.text,game);if(typeof translated!=='string'||!translated.trim())throw Error('EMPTY_TRANSLATION');db=openStore(this.root);try{const current=db.prepare('SELECT * FROM reading_events WHERE id=?').get(id);if(!current||current.text!==row.text||current.game_id!==row.game_id)throw Error('HISTORY_NOT_FOUND');let original={};try{original=JSON.parse(current.original||'{}')||{};}catch{}const cached=dialogueEntry(db,current);if(cached)return {id,text:cached,cached:true};db.prepare('UPDATE reading_events SET original=? WHERE id=?').run(JSON.stringify({...original,translation:translated}),id);return {id,text:translated,cached:false};}finally{db.close();}}
}
/* the two look-ups of dialogueEntry, prepared once for a whole page of lines */
const translationLookups=db=>['saved_sentences','examples'].map(table=>db.prepare(`SELECT translation FROM ${table} WHERE text=? AND ${localGame} AND translation IS NOT NULL AND translation!=''`));
function dialogueEntry(db,row,lookups=translationLookups(db)){
 let original;try{original=JSON.parse(row.original||'{}');}catch{}
 for(const text of [original?.translation,original?.translatedText])if(typeof text==='string'&&text.trim())return text;
 for(const matches of lookups){
  for(const {translation} of matches.iterate(row.text,row.game_id))if(typeof translation==='string'&&translation.trim())return translation;
 }
 return '';
}
module.exports={sessions,dialogue,HistoryTranslations};
