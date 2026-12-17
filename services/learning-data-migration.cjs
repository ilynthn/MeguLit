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

function mergeWords(db){
 const blanks=db.prepare(`SELECT *,CASE WHEN json_valid(original) THEN json_extract(original,'$.entry.id') END entryId
  FROM vocabulary WHERE trim(spelling)='' AND trim(reading)!='' ORDER BY id`).all();
 if(!blanks.length)return;
 const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
 // The sync key is spelling + reading, but two dictionary entries can be
 // homophones. Respect a known entry ID and leave ambiguous matches alone.
 const match=db.prepare(`SELECT id FROM vocabulary WHERE spelling=? AND reading=?
  AND (? IS NULL OR coalesce(CASE WHEN json_valid(original) THEN json_extract(original,'$.entry.id') END,id)=?)
  LIMIT 2`);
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
  const matches=match.all(word.reading,word.reading,word.entryId,word.entryId);
  const keep=matches.length===1?matches[0]:null;
  // Two separate Anki cards cannot share a link. Preserve both identities.
  if(!keep||(linked&&linked.get(keep.id)&&linked.get(word.id))){
   db.prepare('UPDATE vocabulary SET spelling=reading WHERE id=?').run(word.id);
   continue;
  }
  db.prepare(`UPDATE vocabulary SET status=max(status,?),created_at=min(created_at,?),
    image=coalesce(nullif(image,''),?) WHERE id=?`).run(word.status,word.created_at,word.image,keep.id);
  removeCopy.run(word.id,keep.id);
  for(const stmt of move)stmt.run(keep.id,word.id);
  if(tables.has('overlay_word_tags')){
   db.prepare('UPDATE OR IGNORE overlay_word_tags SET word_id=? WHERE word_id=?').run(keep.id,word.id);
   db.prepare('DELETE FROM overlay_word_tags WHERE word_id=?').run(word.id);
  }
  db.prepare('DELETE FROM vocabulary WHERE id=?').run(word.id);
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
