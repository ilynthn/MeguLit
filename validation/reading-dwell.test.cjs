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
 }finally{db.close();}
});
test('skipped lines are not credited as read characters (#79)',t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dwell-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const db=openStore(root);db.prepare('INSERT INTO games(id,title) VALUES(?,?)').run('a','A');db.close();let now=1e12;const stats=new ReadingStatistics(root,()=>now);
 const line='あいうえおかきくけこ';for(let i=1;i<=20;i++){stats.line({gameId:'a',text:line+i,sequence:i});now+=80;}
 assert.equal(chars(root),0);
 stats.line({gameId:'a',text:'ゆっくり読む文です',sequence:100});now+=10000;stats.line({gameId:'a',text:'次の文',sequence:101});
 assert.equal(chars(root),9);now+=5000;stats.reset();assert.equal(chars(root),12);});
/* 2026-12-23 (euphoria on a busy drive): one line's full commit held the thread that reads the game's lines for 1.7 s. */
test('recording a line does not wait for the drive to flush the commit',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dwell-'));
 const db=openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});db.exec("INSERT INTO games(id,title) VALUES('a','A')");
 const stats=new ReadingStatistics(root,()=>1e12);
 assert.equal(stats.line({gameId:'a',sequence:1,text:'一つ目の文'}),true,'the first line also opens the library: its own tidying commits');
 const proto=Object.getPrototypeOf(db),exec=proto.exec,levels=[];
 t.mock.method(proto,'exec',function(sql){if(sql==='COMMIT')levels.push(this.prepare('PRAGMA synchronous').get().synchronous);return exec.call(this,sql);});
 assert.equal(stats.line({gameId:'a',sequence:2,text:'二つ目の文'}),true);
 assert.deepEqual(levels,[1],'1 = NORMAL: the log is flushed at the next checkpoint, not at this commit');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM reading_events').get().n,2);
});
