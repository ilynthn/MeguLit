// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const READ_RATE=12,XP_LINE_SECONDS=require('./xp-rules.cjs').RULES.read.lineSeconds;
const {openStore,readJSON}=require('./store.cjs'),path=require('node:path');
class ReadingStatistics{
 constructor(root,now=Date.now){this.root=root;this.now=now;this.session=null;this.last=null;this.db=null;this.translations=new Map();}
 translation(gameId,text,value,source='machine'){
  if(source==='machine')value=require('../core/translation-format.cjs').modelTranslation(value);
  if(!gameId||typeof value!=='string'||!value.trim())return;const clean=String(text||'').replace(/\s+/g,''),key=gameId+':'+clean;/* a human translation (group patch / official Chinese) is never replaced by a machine one */if(source==='machine'&&['group','official'].includes(this.translations.get(key)?.source))return;this.translations.set(key,{value,source});if(this.translations.size>200)this.translations.delete(this.translations.keys().next().value);/* a translation can come after the game was left: it never keeps the library open itself */const db=this.db||openStore(this.root);try{const rows=db.prepare('SELECT id,text,original FROM reading_events WHERE game_id=? ORDER BY id DESC LIMIT 100').all(gameId);for(const row of rows)if(row.text.replace(/\s+/g,'')===clean){let original={};try{original=JSON.parse(row.original||'{}');}catch{}if(source==='machine'&&['group','official'].includes(original.translationSource))continue;db.prepare('UPDATE reading_events SET original=? WHERE id=?').run(JSON.stringify({...original,translation:value,translationSource:source,translationPending:undefined}),row.id);}}finally{if(db!==this.db)db.close();}}
 line({gameId,text,sequence,active,recovering,origin,studyLanguage}){
  if(!gameId||active===false||recovering||origin==='history'||typeof text!=='string'||!/[぀-ヿ㐀-鿿]/.test(text)||!Number.isSafeInteger(sequence))return false;
  if(readJSON(path.join(this.root,'data','config','native-preferences.json')).history_enabled===false)return false;
  const key=gameId+':'+sequence;if(key===this.last)return false;
  const ms=this.retry?.key===key?this.retry.ms:this.now(),at=Math.floor(ms/1000),clean=text.replace(/\s+/g,'');let s=this.session;
  if(s&&(s.gameId!==gameId||at-s.lastAt>900||at<s.lastAt))s=null;
  if(s?.recent.includes(clean)){this.last=key;return false;}this.retry={key,ms};
  /* 2026-12-23 (euphoria on a busy drive): a line waited for the disk on the thread that also reads the hook bridge, 1.7 s once. With
     synchronous=NORMAL a commit only appends to the write-ahead log, but SQLite writes that log back and waits for the disk when the
     last connection closes: the one of this game stays open until reset(). The database stays whole after a power cut, at most the
     last lines read before it are missing. */
  try{const db=this.library();db.exec('BEGIN IMMEDIATE');if(!db.prepare('SELECT 1 FROM games WHERE id=?').get(gameId)){db.exec('ROLLBACK');this.retry=null;return false;}
   this.credit(db,ms);
   if(s&&!db.prepare('SELECT 1 FROM reading_sessions WHERE id=? AND game_id=?').get(s.id,gameId))s=null;
   if(!s){const row=db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences,xp_seconds,original) VALUES(?,?,?,0,0,1,0,?)').run(gameId,at,at,JSON.stringify(studyLanguage?{studyLanguage}:{}));s={id:Number(row.lastInsertRowid),gameId,lastAt:at,recent:[]};}
   /* xp_seconds: the same time with each line capped at XP_LINE_SECONDS, for experience (services/xp.cjs) */
   else db.prepare('UPDATE reading_sessions SET ended_at=?,active_seconds=active_seconds+?,xp_seconds=COALESCE(xp_seconds,0)+?,sentences=sentences+1 WHERE id=?').run(at,Math.min(180,at-s.lastAt),Math.min(XP_LINE_SECONDS,at-s.lastAt),s.id);
   db.prepare('INSERT INTO reading_events(session_id,game_id,text,read_at,original) VALUES(?,?,?,?,?)').run(s.id,gameId,text.slice(0,4000),at,JSON.stringify((t=>t?{translation:t.value,translationSource:t.source}:{translation:''})(this.translations.get(gameId+':'+clean))));db.exec('COMMIT');this.retry=null;this.last=key;s.lastAt=at;this.pending={sessionId:s.id,chars:[...clean].length,shownAt:ms};s.recent.push(clean);s.recent=s.recent.slice(-40);this.session=s;return true;
  }catch(error){if(this.pending)this.pending.endedAt??=ms;this.release();throw error;}
 }
 library(){if(!this.db){const db=openStore(this.root);try{db.exec('PRAGMA synchronous=NORMAL');}catch(error){db.close();throw error;}this.db=db;}return this.db;}
 /* closing rolls an open transaction back */
 release(){const db=this.db;this.db=null;db?.close();}
 /* A line's characters are credited when the next line replaces it, capped by how long it was on screen
    (READ_RATE chars/s), so skipped or click-through lines no longer count as read (issue #79). */
 credit(db,ms){const p=this.pending;if(!p)return;p.endedAt??=ms;const credited=Math.min(p.chars,Math.floor(Math.max(0,p.endedAt-p.shownAt)/1000*READ_RATE));if(credited>0)db.prepare('UPDATE reading_sessions SET characters=characters+? WHERE id=?').run(credited,p.sessionId);}
 flush(){if(!this.pending)return;const ms=this.pending.endedAt??=this.now(),db=this.db||openStore(this.root);try{this.credit(db,ms);this.pending=null;}finally{if(db!==this.db)db.close();}}
 reset(){try{this.flush();}catch{}this.release();this.session=null;this.last=null;this.retry=null;}
}
module.exports={ReadingStatistics,READ_RATE};
