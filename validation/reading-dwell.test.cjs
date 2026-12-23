// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ReadingStatistics}=require('../services/reading-statistics.cjs'),{openStore}=require('../services/store.cjs');
function chars(root){const db=openStore(root);try{return db.prepare('SELECT SUM(characters) n FROM reading_sessions').get().n;}finally{db.close();}}
test('a rejected or rolled-back line preserves pending characters and can be retried',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dwell-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const db=openStore(root);
 try{
  db.exec("INSERT INTO games(id,title) VALUES('a','A')");
  let now=1e12;
  const stats=new ReadingStatistics(root,()=>now);
  const line=(gameId,sequence,text)=>stats.line({gameId,sequence,text});
  assert.equal(line('a',1,'文'.repeat(120)),true);
  now+=1000;
  assert.equal(line('missing',2,'別の文'),false);
  db.exec("CREATE TRIGGER busy_write BEFORE INSERT ON reading_events BEGIN SELECT RAISE(ABORT,'write failed'); END");
  assert.throws(()=>line('a',2,'次の文'),/write failed/);
  assert.equal(chars(root),0);
  db.exec('DROP TRIGGER busy_write');
  now+=9000;
  assert.equal(line('a',2,'次の文'),true);
  assert.equal(line('a',2,'次の文'),false);
  now+=5000;
  stats.flush();stats.flush();
  assert.deepEqual({...db.prepare('SELECT COUNT(*) sessions,SUM(active_seconds) seconds,SUM(characters) chars,SUM(sentences) lines FROM reading_sessions').get()},
    {sessions:1,seconds:1,chars:15,lines:2});
  assert.equal(db.prepare('SELECT read_at FROM reading_events ORDER BY id DESC LIMIT 1').get().read_at,1000000001);
  assert.equal(line('a',3,'字'.repeat(120)),true);
  now+=1000;
  db.exec("CREATE TRIGGER fail_credit BEFORE UPDATE OF characters ON reading_sessions BEGIN SELECT RAISE(ABORT,'flush failed'); END");
  stats.reset();
  db.exec('DROP TRIGGER fail_credit');
  now+=60000;
  stats.flush();
  assert.equal(chars(root),27);
  assert.equal(line('a',4,'日'.repeat(120)),true);
  now+=1000;
  db.exec('BEGIN IMMEDIATE');
  try{assert.throws(()=>line('a',5,'最後の文'),/locked|busy/i);}finally{db.exec('ROLLBACK');}
  now+=9000;
  stats.reset();
  assert.equal(chars(root),39);
  assert.equal(line('a',6,'別の回'),true);
  now+=901000;
  assert.equal(line('a',7,'別の回'),true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM reading_sessions').get().n,4);
  stats.reset();
 }finally{db.close();}
});
test('skipped lines are not credited as read characters (#79)',t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dwell-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const db=openStore(root);db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run('a','A');db.close();let now=1e12;const stats=new ReadingStatistics(root,()=>now);
 const line='あいうえおかきくけこ';for(let i=1;i<=20;i++){stats.line({gameId:'a',text:line+i,sequence:i});now+=80;}
 assert.equal(chars(root),0);
 stats.line({gameId:'a',text:'ゆっくり読む文です',sequence:100});now+=10000;stats.line({gameId:'a',text:'次の文',sequence:101});
 assert.equal(chars(root),9);now+=5000;stats.reset();assert.equal(chars(root),12);});
/* 2026-12-23 (euphoria on a busy drive): recording a line waited for the disk, 1.7 s once, on the thread that reads the game's lines.
   The last connection to close writes the log back into the database, so one a line meant a full write a line. */
test('recording a line does not write the database back; leaving the game does and lets go of the folder',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dwell-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const setup=openStore(root);setup.exec("INSERT INTO games(id,title) VALUES('a','A')");setup.close();
 const data=path.join(root,'data'),away=path.join(root,'data-away'),find=dir=>fs.readdirSync(dir,{recursive:true}).map(String).find(n=>path.basename(n)==='megulit.sqlite-wal');
 const movable=()=>{fs.renameSync(data,away);fs.renameSync(away,data);};
 let now=1e12;const stats=new ReadingStatistics(root,()=>now);
 assert.equal(stats.line({gameId:'a',sequence:1,text:'一つ目の文'}),true);now+=5000;
 assert.equal(stats.line({gameId:'a',sequence:2,text:'二つ目の文'}),true);
 assert.ok(find(data),'the lines are still in the write-ahead log');
 now+=5000;stats.reset();
 assert.equal(find(data),undefined,'leaving the game writes them back');
 movable();
 // the translation of the last line can arrive after the game was left (a backup is restored by renaming this folder)
 stats.translation('a','二つ目の文','第二句');
 movable();
 const db=openStore(root);
 try{
  assert.equal(db.prepare('SELECT COUNT(*) n FROM reading_events').get().n,2);
  assert.equal(JSON.parse(db.prepare("SELECT original FROM reading_events WHERE text='二つ目の文'").get().original).translation,'第二句');
 }finally{db.close();}
});
