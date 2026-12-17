// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {hasModelCommentary}=require('../core/translation-format.cjs');
const marker='learning-data-cleanup-v1';

// Old responses cannot be verified against a model. Invalidate the stored
// translation, never promote a guessed substring to an accepted translation.
function clearReplies(db){
 for(const table of ['examples','reading_events','saved_sentences']){
  const history=table==='reading_events';
  const field=history?"json_extract(original,'$.translation')":"translation";
  const update=db.prepare(`UPDATE ${table} SET ${history?'':"translation='',"}
    original=json_set(original,'$.translationPending',json('true')${history?",'$.translation',''":''}) WHERE id=?`);
  const rows=db.prepare(`SELECT id,${field} value FROM ${table}
    WHERE CASE WHEN json_valid(original) THEN
      (json_extract(original,'$.translationSource')='machine' OR json_extract(original,'$.sync')=1)
      AND ${field}!='' END`);
  for(const {id,value} of rows.iterate()){
   if(hasModelCommentary(value))update.run(id);
  }
 }
}

// Saving a word again addresses vocabulary by its dictionary ID. The row
// with a spelling may be a temporary ID allocated by an older sync client.
function mergePair(blank,spelled){
 let a,b;
 try{a=JSON.parse(blank.original);b=JSON.parse(spelled.original);}catch{return null;}
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)||Array.isArray(b))return null;
 const id=a.entry?.id??b.entry?.id;
 if(id!=null){
  if(b.entry?.id!=null&&id!==b.entry.id)return null;
  if(id!==blank.id&&id!==spelled.id)return null;
 }else if(!!a.sync===!!b.sync)return null;
 const keepBlank=id!=null?id===blank.id:!a.sync;
 const [keep,drop,primary,secondary]=keepBlank?[blank,spelled,a,b]:[spelled,blank,b,a];
 const original={...secondary,...primary};
 // Sync provenance belongs to the surviving row, unlike dictionary metadata.
 if(!primary.sync)delete original.sync;
 if(primary.entry||secondary.entry)original.entry={...secondary.entry,...primary.entry};
 return {keep,drop,original};
}
function mergeWords(db){
 const blanks=db.prepare(`SELECT * FROM vocabulary WHERE trim(spelling)='' AND trim(reading)!='' ORDER BY id`).all();
 if(!blanks.length)return;
 const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
 // The sync key is spelling + reading, but two dictionary entries can be
 // homophones. Respect a known entry ID and leave ambiguous matches alone.
 const match=db.prepare('SELECT * FROM vocabulary WHERE spelling=? AND reading=? LIMIT 2');
 const linked=tables.has('anki_links')&&db.prepare('SELECT note_id FROM anki_links WHERE word_id=?');
 const move=['examples','lookup_events','review_events','anki_synced_reviews','anki_links'].filter(t=>tables.has(t))
  .map(t=>db.prepare(`UPDATE ${t} SET word_id=? WHERE word_id=?`));
 // Only discard an identical sync copy. Local examples can carry voice or book metadata.
 const removeCopy=db.prepare(`DELETE FROM examples AS e WHERE word_id=?
  AND CASE WHEN json_valid(original) THEN json_extract(original,'$.sync')=1 END
  AND game_id IS NOT NULL AND EXISTS(SELECT 1 FROM examples x WHERE x.word_id=?
   AND x.game_id=e.game_id AND x.text=e.text AND x.translation IS e.translation
   AND x.highlight_start IS e.highlight_start AND x.highlight_end IS e.highlight_end AND x.created_at IS e.created_at)`);
 for(const word of blanks){
  const matches=match.all(word.reading,word.reading);
  const pair=matches.length===1&&mergePair(word,matches[0]);
  // Two separate Anki cards cannot share a link. Preserve both identities.
  if(!pair||(linked&&linked.get(pair.keep.id)&&linked.get(pair.drop.id))){
   db.prepare('UPDATE vocabulary SET spelling=reading WHERE id=?').run(word.id);
   continue;
  }
  const {keep,drop,original}=pair;
  db.prepare(`UPDATE vocabulary SET spelling=reading,status=max(status,?),created_at=min(created_at,?),
    image=coalesce(nullif(image,''),?),original=?,
    definitions=CASE WHEN trim(definitions) IN ('','[]') THEN ? ELSE definitions END WHERE id=?`)
   .run(drop.status,drop.created_at,drop.image,JSON.stringify(original),drop.definitions,keep.id);
  removeCopy.run(drop.id,keep.id);
  for(const stmt of move)stmt.run(keep.id,drop.id);
  if(tables.has('overlay_word_tags')){
   db.prepare('UPDATE OR IGNORE overlay_word_tags SET word_id=? WHERE word_id=?').run(keep.id,drop.id);
   db.prepare('DELETE FROM overlay_word_tags WHERE word_id=?').run(drop.id);
  }
  db.prepare('DELETE FROM vocabulary WHERE id=?').run(drop.id);
 }
}
function migrate(db){
 const done=db.prepare('SELECT 1 FROM meta WHERE key=?');
 if(done.get(marker))return;
 db.exec('BEGIN IMMEDIATE');
 try{
  if(!done.get(marker)){
   clearReplies(db);
   mergeWords(db);
   db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run(marker,'1');
  }
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}
module.exports={migrate};
