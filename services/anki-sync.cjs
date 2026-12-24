// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {base,language}=require('../core/study-languages.cjs');
const {localId,studyRange}=require('../core/study-dictionary.cjs');
const matchStudy="CASE WHEN json_valid(original) THEN json_extract(original,'$.entry.studyKey') END";
function studyLanguages(db){
 const rows=db.prepare("SELECT DISTINCT CASE WHEN json_valid(original) THEN json_extract(original,'$.entry.studyLanguage') END AS tag FROM vocabulary WHERE id BETWEEN ? AND ? AND "+matchStudy+" IS NOT NULL").all(...studyRange);
 return [...new Set(rows.map(row=>base(language(row.tag))).filter(tag=>tag&&tag!=='ja'))];
}
function studyBinding(db){
 const query=db.prepare('SELECT '+matchStudy+' AS key FROM vocabulary JOIN anki_links ON word_id=id WHERE word_id=? AND note_id=?');
 return (code,note)=>{
  if(base(language(note.studyLanguage))!==code||!/^[a-f0-9]{64}$/.test(note.studyKey))return false;
  return query.get(localId(note.studyKey),note.noteId)?.key===note.studyKey;
 };
}
async function linkedStudyStats(db,anki,config,linked){
 const rows=[],codes=studyLanguages(db);
 if(!codes.length)return rows;
 const matches=studyBinding(db);
 for(const code of codes){
  const p=require('../core/study-anki.cjs').target(config,code);
  for(const note of await anki.stats(p.config))if(linked.has(note.noteId)&&matches(code,note))rows.push(note);
 }
 return rows;
}
function schema(db){db.exec(`CREATE TABLE IF NOT EXISTS anki_links(word_id INTEGER PRIMARY KEY,note_id INTEGER NOT NULL UNIQUE);CREATE TABLE IF NOT EXISTS anki_synced_reviews(review_id INTEGER PRIMARY KEY,word_id INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS anki_word_status(word_id INTEGER PRIMARY KEY,word_created INTEGER,note_id INTEGER,status INTEGER NOT NULL);`);
 if(!db.prepare("SELECT value FROM meta WHERE key='anki-links-imported-v1'").get()){
  for(const row of db.prepare("SELECT payload FROM preserved_records WHERE collection='tome_anki_links'").all()){const link=JSON.parse(row.payload);if(Number.isSafeInteger(link.word_id)&&Number.isSafeInteger(link.note_id))db.prepare('INSERT OR IGNORE INTO anki_links VALUES(?,?)').run(link.word_id,link.note_id);}
  for(const row of db.prepare("SELECT payload FROM preserved_records WHERE collection='tome_anki_reviews'").all()){const review=JSON.parse(row.payload);if(Number.isSafeInteger(review.word_id)&&Number.isSafeInteger(review.review_id))db.prepare('INSERT OR IGNORE INTO anki_synced_reviews VALUES(?,?)').run(review.review_id,review.word_id);}
  db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run('anki-links-imported-v1',new Date().toISOString());
 }
}
function link(db,wordId,noteId){schema(db);if(Number.isSafeInteger(wordId)&&Number.isSafeInteger(noteId))db.prepare('INSERT OR REPLACE INTO anki_links VALUES(?,?)').run(wordId,noteId);}
/* The user sets a word's status too (单词 page, JLPT list), so Anki's level goes to the word only when it is not the one Anki had at the last
   sync. Copying it every time put a word marked as known back to new a few minutes later. A level of 0 on a note not seen
   before (a card not studied yet) says nothing about the word. word_created: a word deleted and saved again is another word. */
function statusWriter(db){
 const seen=db.prepare('SELECT s.status,s.note_id FROM anki_word_status s JOIN vocabulary v ON v.id=s.word_id AND v.created_at IS s.word_created WHERE s.word_id=?'),
  save=db.prepare('INSERT OR REPLACE INTO anki_word_status SELECT id,created_at,?,? FROM vocabulary WHERE id=?'),update=db.prepare('UPDATE vocabulary SET status=? WHERE id=? AND status!=?');
 return (wordId,status,noteId)=>{
  const last=seen.get(wordId);if(last&&!status&&last.note_id!==noteId)return 0;
  if(last?.status===status){if(last.note_id!==noteId)save.run(noteId,status,wordId);return 0;}
  const changed=!last&&!status?0:Number(update.run(status,wordId,status).changes);
  save.run(noteId,status,wordId);return changed;
 };
}
const KANJI=/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff々〆ヶ]/;
const hira=s=>String(s||'').trim().replace(/[\u30a1-\u30f6]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
const RESOLVED_READING=Symbol('resolvedReading');
function matchesReading(entry,reading){
 const want=hira(reading);if(!want)return true;
 if(entry?.[RESOLVED_READING]===want)return true;
 return Array.isArray(entry?.readings)&&entry.readings.some(r=>hira(r)===want);
}
function pickDirect(list,w,r){
 if(r){
  const byReading=list.filter(e=>Array.isArray(e.readings)&&e.readings.some(x=>hira(x)===r));
  const bySpelling=byReading.filter(e=>Array.isArray(e.spellings)&&e.spellings.includes(w));
  const hits=bySpelling.length?bySpelling:byReading.filter(e=>e.readings.some(x=>hira(x)===hira(w)));
  return hits[0]||null;
 }
 const bySpelling=list.filter(e=>Array.isArray(e.spellings)&&e.spellings.includes(w));
 const byKana=list.filter(e=>Array.isArray(e.readings)&&e.readings.some(x=>hira(x)===hira(w)));
 const hits=bySpelling.length?bySpelling:byKana;
 if(!hits.length)return null;
 if(!KANJI.test(w))return hits[0];
 if(hits.length===1)return hits[0];
 const distinct=new Set(hits.flatMap(e=>Array.isArray(e.readings)?e.readings.map(hira).filter(Boolean):[]));
 return distinct.size===1?hits[0]:null;
}
function coversWholeWord(analysis,w,m){
 if(m.surface&&String(m.surface).trim()!==w)return false;
 const parts=analysis.selection_analysis?.parts;
 if(!Array.isArray(parts)||parts.length<=1)return true;
 const nonBlank=parts.filter(p=>p&&String(p.surface||'').trim());
 if(nonBlank.length<=1)return true;
 const flat=w.replace(/[\s　]+/gu,'');
 if(flat===m.base||flat===m.normalized)return true;
 const fullLemma=nonBlank.slice(0,-1).map(p=>p.surface).join('')+(nonBlank.at(-1).morphology?.base||nonBlank.at(-1).surface);
 return fullLemma===m.base||fullLemma===m.normalized;
}
function pickEntry(entries,word,reading='',analysis=null){
 const list=Array.isArray(entries)?entries.filter(Boolean):[],w=String(word||'').trim(),r=hira(reading);
 if(!list.length||!w)return null;
 const direct=pickDirect(list,w,r);
 if(direct)return direct;
 if(!analysis||typeof analysis!=='object')return null;
 if(analysis.selection_analysis?.exact===false)return null;
 const m=analysis.morphology;
 if(!m||typeof m!=='object'||!coversWholeWord(analysis,w,m))return null;
 const mReading=hira(m.reading),mLookupReading=hira(m.lookupReading);
 if(r&&(mReading||mLookupReading)&&mReading!==r&&mLookupReading!==r)return null;
 const seen=new Set([w]),forms=[];
 const push=(b,lr,allowInflected)=>{const s=String(b||'').trim();if(!s||seen.has(s))return;seen.add(s);forms.push([s,lr,allowInflected]);};
 push(m.lookup,mLookupReading,!mLookupReading);
 push(m.base,'',true);
 push(m.normalized,'',false);
 for(const [base,lr,allowInflected]of forms){
  const wantR=r?(lr||r):'';
  let hit=wantR?pickDirect(list,base,wantR):null;
  if(!hit&&(!r||(allowInflected&&mReading&&mReading===r)))hit=pickDirect(list,base,'');
  if(hit){
   if(r&&!matchesReading(hit,r))return {...hit,[RESOLVED_READING]:r};
   return hit;
  }
 }
 return null;
}
class AnkiSync{
 constructor({db,anki,config,resolveEntry=async()=>null,studyLanguage=''}){this.db=db;this.anki=anki;this.config=config;this.resolve=resolveEntry;this.studyLanguage=studyLanguage;schema(db);}
 async run(){
  const notes=await this.anki.stats(this.config);if(!Array.isArray(notes))throw Error('ANKI_INVALID_RESPONSE');
  const {ankiUrl,ankiDeck,ankiModel}=require('../core/v4-config.cjs').cleanV4(this.config);
  const key='anki-lookup-after:'+JSON.stringify([ankiUrl,ankiDeck,ankiModel]);
  const progress=this.db.prepare('SELECT value FROM meta WHERE key=?'),saved=progress.get(key)?.value;
  const start=saved?notes.findIndex(n=>n.noteId===Number(saved))+1:0,matches=[];
  let attempts=0,lastAttempt,more=false;
  /* 2026-12-08 (perf, docs/perf-baseline.md): each statement is prepared once per sync, and a link is written without running
     the table setup again (the constructor did it): 5000 cards took 2.6 s, most of it in link() -> schema() per card. The links
     are read in one query: each statement outside a transaction locks the file again (~90 µs on Windows), 5000 of them per sync */
  const links=new Map(this.db.prepare('SELECT note_id,word_id FROM anki_links').all().map(r=>[r.note_id,r.word_id]));
  const matchesStudy=this.studyLanguage&&studyBinding(this.db);
  const q={bySpelling:this.db.prepare('SELECT id,reading FROM vocabulary WHERE spelling=? AND '+matchStudy+' IS NULL'),
   studyKey:this.db.prepare('SELECT '+matchStudy+' AS key FROM vocabulary WHERE id=?'),
   word:this.db.prepare('SELECT id FROM vocabulary WHERE id=?'),trashed:this.db.prepare('SELECT 1 FROM word_trash WHERE word_id=?'),
   add:this.db.prepare('INSERT INTO vocabulary(id,spelling,reading,definitions,status,created_at,original) VALUES(?,?,?,?,0,?,?)'),
   link:this.db.prepare('INSERT OR REPLACE INTO anki_links VALUES(?,?)'),status:statusWriter(this.db),
   synced:this.db.prepare('INSERT OR IGNORE INTO anki_synced_reviews VALUES(?,?)'),review:this.db.prepare('INSERT INTO review_events(word_id,reviewed_at) VALUES(?,?)')};
  for(let i=0;i<notes.length;i++){
   const index=(start+i)%notes.length,note=notes[index];if(!Number.isSafeInteger(note.noteId))continue;
   const linked=links.has(note.noteId)?{word_id:links.get(note.noteId)}:undefined;let entry=null,wordId=linked?.word_id;
    if(this.studyLanguage){
     if(!linked||!matchesStudy(this.studyLanguage,note))continue;
    }else if(note.studyKey||(linked&&wordId>=studyRange[0]&&wordId<=studyRange[1]&&q.studyKey.get(wordId)?.key))continue;
   if(!linked){
    const rawWord=String(note.word||''),rawReading=String(note.reading||''),wantReading=hira(rawReading)||(!KANJI.test(rawWord)?hira(rawWord):'');
    const rows=q.bySpelling.all(rawWord);
    const existing=rows.find(row=>String(row.reading||'')===rawReading)||(wantReading?rows.find(row=>hira(row.reading)===wantReading):null);
    wordId=existing?.id;
    if(!wordId&&note.word){
     if(attempts<300){attempts++;lastAttempt=note.noteId;try{const found=await this.resolve(note.word,rawReading);if(found&&matchesReading(found,rawReading)){entry=found;wordId=entry.id;}}catch{}}
     else more=true;
    }
   }
   if(Number.isSafeInteger(wordId))matches[index]={note,wordId,entry,linked:!!linked};
  }
  const resolved=matches.filter(Boolean),levels=new Map();
  const result={linked:0,imported:0,reviews:0,status:0,skipped:notes.length-resolved.length};this.db.exec('BEGIN IMMEDIATE');
  try{for(const{note,wordId,entry,linked}of resolved){let word=q.word.get(wordId);
    // A user deletion has priority over importing an Anki note again.
    if(!word&&(linked||q.trashed.get(wordId))){result.skipped++;continue;}
    if(!word&&entry){q.add.run(wordId,entry.spellings?.[0]||entry.readings?.[0]||note.word,entry.readings?.[0]||note.reading||'',JSON.stringify(entry.definitions||[]),Math.floor(note.noteId/1000),JSON.stringify({entry,noteId:note.noteId,origin:'anki'}));result.imported++;word={id:wordId};}
    if(!word)continue;q.link.run(wordId,note.noteId);result.linked++;
    /* a word can have two notes (分かる, わかる): the last one counts, compared once per sync */
    const status=Number(note.status);if(Number.isInteger(status)&&status>=0&&status<=4)levels.set(wordId,[status,note.noteId]);
    for(const id of note.reviews||[]){if(!Number.isSafeInteger(id)||id<0)continue;const inserted=q.synced.run(id,wordId);if(inserted.changes){q.review.run(wordId,Math.floor(id/1000));result.reviews++;}}
   }
   for(const [wordId,[status,noteId]] of levels)result.status+=q.status(wordId,status,noteId);
   if((more||saved)&&progress.get(key)?.value===saved){
    if(more)this.db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)').run(key,String(lastAttempt));
    else this.db.prepare('DELETE FROM meta WHERE key=?').run(key);
   }
   this.db.exec('COMMIT');return result;
  }catch(error){this.db.exec('ROLLBACK');throw error;}
 }
}
module.exports={AnkiSync,link,schema,statusWriter,pickEntry,matchesReading,studyLanguages,linkedStudyStats};
