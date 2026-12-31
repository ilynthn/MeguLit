// SPDX-License-Identifier: GPL-3.0-or-later
const path=require('node:path'),{openStore,readJSON}=require('./store.cjs'),nativeDefaults=require('./native-defaults.cjs');
const preferences=root=>({...nativeDefaults,...readJSON(path.join(root,'data/config/native-preferences.json'))});
function recordLookup(root,entry){
 const db=openStore(root);
 try{return recordLookupInStore(db,root,entry);}finally{db.close();}
}
function recordLookupInStore(db,root,{surface,gameId=null,bookId,bookTitle,operationId,sentence='',translation='',translationSource='',studyLanguage=''}){
 if(!surface||surface.length>100)return;
 const at=Math.floor(Date.now()/1000);
 if(bookId&&!operationId){
  const {bookIdOf}=require('./learning-books.cjs');
  /* 同一本书同一个词 2 秒内只记一次。occurred_at 按整秒向下取整，用 >= 才保证窗口至少有整整 2 秒（用 > 时 1.5 秒也会漏记成两次） */
  /* 窗口是 [现在-2 秒, 现在]：时钟被往回调过（手动改时间、NTP 大幅校正）时，时间戳在「未来」的旧记录不算近期，否则这本书这个词的查词会一直被吞掉，直到时钟追上旧记录 */
  if(db.prepare(`SELECT 1 FROM lookup_events WHERE occurred_at>=? AND occurred_at<=? AND surface=? AND ${bookIdOf('')}=? LIMIT 1`).get(at-2,at,surface,bookId))return;
 }
 const prefs=preferences(root);
 db.prepare('INSERT OR IGNORE INTO lookup_events(game_id,surface,occurred_at,operation_id,original) VALUES(?,?,?,?,?)').run(gameId,surface,at,operationId||null,
  JSON.stringify({trackUnknown:prefs.track_unknown_words!==false,...(bookId?{bookId,bookTitle}:{}),...(studyLanguage&&{studyLanguage}),
   ...(sentence?{sentence:String(sentence).slice(0,1000),translation:String(translation||'').slice(0,1000),translationSource}:{})}));
}
/* language: only the words looked up in it (the learning pages); without it all of them. A word only counts as known in its own language. */
function unknownWords(root,{language}={}){const lib=require('./learning-language.cjs');language=lib.valid(language);const prefs=preferences(root);if(prefs.track_unknown_words===false)return[];const db=openStore(root);try{lib.install(db);return db.prepare(`
 WITH lookups AS(SELECT surface,${lib.ofLookup()} language,COUNT(*) lookups,MAX(occurred_at) lastLookup FROM visible_lookup_events WHERE COALESCE(json_extract(original,'$.trackUnknown'),1)=1 GROUP BY 1,2),
 words AS(SELECT spelling,learning_word(original) language,MAX(status) status FROM visible_vocabulary GROUP BY 1,2)
 SELECT l.surface,l.lookups,l.lastLookup,w.status FROM lookups l LEFT JOIN words w ON w.spelling=l.surface AND w.language=l.language
 WHERE ${language?`l.language='${language}' AND `:''}l.lookups>=? AND (w.status IS NULL OR w.status<3) AND (?=1 OR w.status IN(1,2))
 AND NOT EXISTS(SELECT 1 FROM word_trash t WHERE json_extract(t.snapshot,'$.word.spelling')=l.surface)
 ORDER BY l.lookups DESC,l.lastLookup DESC LIMIT ?`).all(Math.max(1,Math.min(100,Number(prefs.unknown_words_min_lookups)||1)),prefs.treat_new_as_unknown!==false?1:0,Math.max(1,Math.min(100,Number(prefs.unknown_words_count)||10)));}finally{db.close();}}
module.exports={recordLookup,recordLookupInStore,unknownWords};
