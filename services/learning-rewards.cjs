// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 学习 → 奖励 (2026-11-11, user: 多给点正向反馈) and the 台词收藏 (line collection): a line from your own games joins it the
   first time you answer it right. Local only.
   2026-12-12 (owner: one level, not two; the 红魔族 titles were a dropped plan): the separate 魔力 total and its titles are
   gone. Experience and the level come from services/xp.cjs, the same total as the profile card. learning_mana is kept
   as it was: its rows still mark when grammar and practice happened (leaderboard.cjs studyTimes), and its old points
   were folded into experience 1:1 by the first settle (services/xp.cjs carry). */
const xp=require('./xp.cjs');
const KINDS=['answer','learned','find','clear','practice'];
const ACTIVITY={answer:5,learned:50,find:2,clear:120,practice:15};
function ensure(db){db.exec(`CREATE TABLE IF NOT EXISTS learning_mana(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,points INTEGER NOT NULL,ref TEXT,at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS learning_album(text TEXT PRIMARY KEY,title TEXT,translation TEXT,point TEXT,read_at INTEGER,at INTEGER NOT NULL,game_id TEXT);`);
 if(!db.prepare("SELECT 1 FROM pragma_table_info('learning_album') WHERE name='game_id'").get())db.exec('ALTER TABLE learning_album ADD COLUMN game_id TEXT');
}
const visibleAlbum="FROM learning_album a WHERE NOT EXISTS (SELECT 1 FROM games g WHERE g.hidden_at IS NOT NULL AND (g.id=a.game_id OR (a.game_id IS NULL AND g.title=a.title COLLATE NOCASE)))";
const albumCount=db=>db.prepare('SELECT COUNT(*) AS n '+visibleAlbum).get().n;
/* the grammar page's bar: the shared level and experience, today's grammar experience, and the collection size */
function state(db,root=''){ensure(db);return {...xp.state(db,root,{section:'grammar'}),album:albumCount(db)};}
/* One reward: kind (answer / learned / find / clear / practice), the answer streak, the question, and a line to collect. */
function add(db,{kind,ref='',streak=0,line=null,question=''}={},root=''){
 if(!KINDS.includes(kind))throw Error('INVALID_REWARD');
 db.exec('SAVEPOINT learning_reward');
 try{
  /* the level before anything of this action: marking a lesson learned writes grammar_progress first, and the
     settle below already pays it, which the reward has to count as its own gain */
  ensure(db);xp.ensure(db);const before=xp.levelState(db,root);xp.ready(db,root);const now=Math.floor(Date.now()/1000);
  db.prepare('INSERT INTO learning_mana(kind,points,ref,at) VALUES(?,?,?,?)').run(kind,ACTIVITY[kind],String(ref).slice(0,80),now);
  let collected=false;
  if(kind==='answer'&&line&&['history','script'].includes(line.origin)&&typeof line.text==='string'&&line.text){
   const r=db.prepare('INSERT OR IGNORE INTO learning_album(text,title,translation,point,read_at,at,game_id) VALUES(?,?,?,?,?,?,?)').run(line.text.slice(0,300),String(line.title||'').slice(0,200),String(line.translation||'').slice(0,500),String(ref).slice(0,80),Number(line.readAt)||null,now,line.gameId||null);collected=r.changes>0;}
  /* the collected line's own experience is settled from learning_album inside award() */
  const r=xp.award(db,root,kind,{ref:String(ref).slice(0,80),streak,question:String(question||'').slice(0,120),presettled:true,before});
  db.exec('RELEASE learning_reward');
  return {...r,section:{id:'grammar',today:r.todayBy?.grammar||0},album:albumCount(db),collected};
 }catch(error){
  // SQLite may already have rolled back the transaction on a write error.
  try{db.exec('ROLLBACK TO learning_reward; RELEASE learning_reward');}catch{}
  throw error;
 }
}
function album(db,{limit=300}={}){ensure(db);return db.prepare('SELECT text,title,translation,point,read_at AS readAt,at '+visibleAlbum+' ORDER BY at DESC LIMIT ?').all(limit);}
module.exports={KINDS,state,add,album,ensure};
