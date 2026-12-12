// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 经验: the experience service (services/xp.cjs) — each source, the daily caps, the guards against spamming,
   the first-time rewards, the streak, and the one-time settle over old history that never lowers anyone's level. */
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const xp=require('../services/xp.cjs');const {RULES}=require('../services/xp-rules.cjs');const rc=require('../services/reader-class.cjs');

const T0=Math.floor(new Date(2026,10,2,9,0,0).getTime()/1000);   /* a Monday morning, local time */
function fresh(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp-'));const db=new DatabaseSync(':memory:');
 db.exec(require('../services/store.cjs').SCHEMA);require('../services/saved-sentences.cjs').migrate(db);
 db.exec("ALTER TABLE reading_sessions ADD COLUMN xp_seconds INTEGER");
 db.exec(`CREATE TABLE IF NOT EXISTS anki_review_events(operation_id TEXT PRIMARY KEY,card_id INTEGER NOT NULL,ease INTEGER NOT NULL,reviewed_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS anki_synced_reviews(review_id INTEGER PRIMARY KEY,word_id INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS anki_links(word_id INTEGER PRIMARY KEY,note_id INTEGER NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS grammar_answer_events(id INTEGER PRIMARY KEY AUTOINCREMENT,point TEXT NOT NULL,correct INTEGER NOT NULL,at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS grammar_progress(point TEXT PRIMARY KEY,learned_at INTEGER,attempts INTEGER NOT NULL DEFAULT 0,correct INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL DEFAULT 0);`);
 require('../services/learning-rewards.cjs').ensure(db);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 return {db,root};
}
const game=(db,id='g1')=>db.prepare("INSERT OR IGNORE INTO games(id,title) VALUES(?,?)").run(id,'千恋＊万花');
const session=(db,{at=T0,seconds=0,characters=0,game:g='g1',xpSeconds=null}={})=>{game(db,g);return Number(db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences,xp_seconds) VALUES(?,?,?,?,?,1,?)').run(g,at,at+seconds,seconds,characters,xpSeconds).lastInsertRowid);};
const total=db=>xp.totalXp(db);
const kindSum=(db,kind)=>db.prepare('SELECT COALESCE(SUM(points),0) n FROM learning_xp WHERE kind=?').get(kind).n;
const settle=(db,root,at)=>xp.settle(db,root,at*1000);

test('reading: 1 per 50 characters and 2 per minute, a line counting at most 90 s, and a long day tapering',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);   /* nothing yet: the first settle (carry-over) is behind us */
 session(db,{seconds:600,characters:5000,xpSeconds:600});settle(db,root,T0+700);
 assert.equal(kindSum(db,'read'),20+100);
 /* the per-line cap: xp_seconds counts time only up to 90 s a line; active_seconds (shown elsewhere) stays as it was */
 session(db,{at:T0+3600,seconds:1800,characters:0,xpSeconds:900});settle(db,root,T0+5500);
 assert.equal(kindSum(db,'read'),20+100+30);
 /* a 9-hour day: past 4 h time counts half, past 6 h a quarter */
 assert.equal(Math.round(xp.dayReadingXp(9*3600,0)),4*60*2+2*60*2*.5+3*60*2*.25);
 assert.equal(Math.round(xp.dayReadingXp(0,200000)),72000/50+36000/50*.5+92000/50*.25);
 /* a day's experience only grows while reading is added */
 let prev=0;for(let s=0;s<=12*3600;s+=1800){const v=xp.dayReadingXp(s,s*5);assert.ok(v>=prev);prev=v;}
});

test('lookups count once per word per day, up to the daily cap; dictionary lookups go to the dictionary section',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);game(db);
 const add=db.prepare("INSERT INTO lookup_events(game_id,surface,occurred_at,original) VALUES(?,?,?,'{}')");
 add.run('g1','雨',T0);add.run('g1','雨',T0+5);for(let i=0;i<100;i++)add.run('g1','語'+i,T0+10+i);add.run(null,'辞書',T0+300);
 settle(db,root,T0+400);
 assert.equal(db.prepare("SELECT SUM(points) n FROM learning_xp WHERE grp='lookup'").get().n,RULES.lookup.daily);
 assert.equal(db.prepare("SELECT section FROM learning_xp WHERE ref LIKE 'lk:%:辞書'").get().section,'dictionary');
 add.run('g1','雨',T0+86400);settle(db,root,T0+86500);
 assert.equal(db.prepare("SELECT points FROM learning_xp WHERE ref=?").get(`lk:${xp.dayOf(T0+86400)}:雨`).points,1);
});

test('saving words: 10 each (+2 with an Anki card), a first-time bonus, Anki imports and restores give nothing new',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 const word=db.prepare("INSERT INTO vocabulary(id,spelling,reading,definitions,created_at,original) VALUES(?,?,?,'[]',?,?)");
 word.run(1,'雨','あめ',T0,'{}');word.run(2,'空','そら',T0+1,JSON.stringify({from:'reading'}));word.run(3,'猫','ねこ',T0+2,JSON.stringify({origin:'anki'}));
 db.prepare('INSERT INTO anki_links VALUES(1,99)').run();
 settle(db,root,T0+10);
 assert.equal(kindSum(db,'word'),12);assert.equal(kindSum(db,'insight'),10);assert.equal(kindSum(db,'first'),RULES.first.word);
 assert.equal(db.prepare("SELECT section FROM learning_xp WHERE ref='w:2'").get().section,'insights');
 /* delete and restore: the same entry id, no second reward */
 db.prepare('DELETE FROM vocabulary WHERE id=1').run();word.run(1,'雨','あめ',T0+50,'{}');settle(db,root,T0+60);
 assert.equal(kindSum(db,'word'),12);
});

test('Anki: Again gives nothing, Easy one less than Good, a card counts once in 20 h, a 1-second click does not count, daily cap',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 const grade=db.prepare('INSERT INTO anki_review_events VALUES(?,?,?,?)');
 grade.run('a',1,1,T0);grade.run('b',2,3,T0+10);grade.run('c',3,4,T0+20);grade.run('d',4,2,T0+30);
 grade.run('e',2,3,T0+40);              /* card 2 again within 20 h */
 grade.run('f',5,3,T0+41);              /* one second after the last: spam */
 settle(db,root,T0+100);
 const got=ref=>db.prepare('SELECT points FROM learning_xp WHERE ref=?').get('ak:'+ref).points;
 assert.deepEqual(['a','b','c','d','e','f'].map(got),[0,4,3,3,0,0]);
 assert.equal(kindSum(db,'first'),RULES.first.anki);
 for(let i=0;i<200;i++)grade.run('x'+i,1000+i,3,T0+200+i*5);settle(db,root,T0+2000);
 assert.equal(db.prepare("SELECT SUM(points) n FROM learning_xp WHERE grp='anki' AND day=?").get(xp.dayOf(T0)).n,RULES.anki.daily);
});

test('the built-in review: 2 a word after 3 s on the card, a word once in 20 h; Anki reviews synced in give 2',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 const rev=db.prepare('INSERT INTO review_events(word_id,reviewed_at) VALUES(?,?)');
 rev.run(1,T0);rev.run(2,T0+1);rev.run(3,T0+10);rev.run(1,T0+20);rev.run(1,T0+21*3600);
 db.prepare('INSERT INTO anki_synced_reviews VALUES(?,?)').run((T0+5000)*1000,7);
 settle(db,root,T0+22*3600);
 assert.equal(kindSum(db,'review'),2+2+2);   /* word 2 too quick, word 1 again within 20 h */
 assert.equal(kindSum(db,'ankiSync'),RULES.anki.synced);
});

test('kana: right answers with a streak bonus, too-fast answers ignored, a mastered kana, a full row, a lesson',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 const log=[...Array(6)].map((_,i)=>({k:'あ',ok:true,t:1.2,streak:i+1})).concat([{k:'い',ok:true,t:.1,streak:7},{k:'う',ok:false,t:2,streak:0}]);
 const mastery=Object.fromEntries([...'あいうえおか'].map(c=>[c,3]));
 fs.mkdirSync(path.join(root,'data'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','kana-progress.json'),JSON.stringify({mastery,runs:[{id:T0*1000,log}],lessons:{a1:T0*1000}}));
 settle(db,root,T0+60);
 assert.equal(kindSum(db,'kana'),6+2);          /* six right, streaks 5 and 6 get +1; the 0.1 s answer does not count */
 assert.equal(kindSum(db,'kanaMastered'),6*RULES.kana.mastered);
 assert.equal(kindSum(db,'kanaRow'),RULES.kana.row);   /* あ行 only: か行 is not complete */
 assert.equal(kindSum(db,'kanaLesson'),RULES.kana.lesson);
 settle(db,root,T0+120);assert.equal(kindSum(db,'kana'),8);   /* settling again adds nothing */
});

test('grammar answers: 2 each with a streak bonus, the same question within 10 min gives nothing, the daily cap holds',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);const now=(T0+10)*1000;
 assert.equal(xp.award(db,root,'answer',{ref:'wa',question:'q1',streak:1},now).gained,2);
 assert.equal(xp.award(db,root,'answer',{ref:'wa',question:'q2',streak:3},now).gained,3);
 assert.equal(xp.award(db,root,'answer',{ref:'wa',question:'q3',streak:5},now).gained,4);
 assert.equal(xp.award(db,root,'answer',{ref:'wa',question:'q1',streak:6},now).gained,0);
 assert.equal(xp.award(db,root,'answer',{ref:'wa',question:'q1',streak:1},now+11*60000).gained,2);
 const l=xp.award(db,root,'learned',{ref:'wa'},now);assert.equal(kindSum(db,'grammarLearned'),RULES.grammar.learned);assert.equal(kindSum(db,'first'),RULES.first.grammar);
 /* 11 from answers + 20 learned passes 30 of study: today becomes a streak day, and the gain says so too */
 assert.equal(l.gained,RULES.grammar.learned+RULES.first.grammar+kindSum(db,'streak'));assert.equal(kindSum(db,'streak'),25);
 assert.equal(xp.award(db,root,'learned',{ref:'wa'},now).gained,0);
 for(let i=0;i<150;i++)xp.award(db,root,'answer',{ref:'wo',question:'z'+i,streak:9},now);
 assert.equal(db.prepare("SELECT SUM(points) n FROM learning_xp WHERE grp='grammar'").get().n,RULES.grammar.daily);
});

test('word steps, sentences, the line collection, a game read through, a book chapter and a finished book',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);const now=(T0+10)*1000;
 assert.equal(xp.award(db,root,'wordStatus',{id:5,from:0,to:3},now).gained,3*RULES.wordStatus.xp);
 assert.equal(xp.award(db,root,'wordStatus',{id:5,from:1,to:3},now).gained,0);   /* down and up again: each step once */
 db.prepare("INSERT INTO saved_sentences(game_id,text,translation,created_at,original) VALUES(NULL,'雨が降る。','',?,'{}')").run(T0);
 db.prepare("INSERT INTO learning_album(text,title,at,game_id) VALUES('雨が降る。','x',?,NULL)").run(T0);
 const g=xp.award(db,root,'gameDone',{id:'g1'},now);assert.equal(kindSum(db,'gameDone'),RULES.gameDone.xp);assert.equal(kindSum(db,'first'),RULES.first.finish);
 assert.ok(g.gained>=RULES.gameDone.xp+RULES.first.finish);
 assert.equal(kindSum(db,'sentence'),RULES.sentence.xp);assert.equal(kindSum(db,'album'),RULES.album.xp);
 const ns=db.prepare("INSERT INTO novel_reading_sessions(id,novel_id,title,format,started_at,ended_at,active_seconds,chapter_idx,percent) VALUES(?,?,?,?,?,?,?,?,?)");
 ns.run('s1','b1','本','txt',T0,T0+400,400,0,.1);ns.run('s2','b1','本','txt',T0+500,T0+600,100,1,.2);ns.run('s3','b1','本','txt',T0+700,T0+2700,2000,2,.99);
 db.prepare('INSERT INTO novel_progress(novel_id,chapter_idx,percent,updated_at) VALUES(?,?,?,?)').run('b1',2,.99,T0+2700);
 settle(db,root,T0+3000);
 assert.equal(kindSum(db,'chapter'),RULES.chapter.xp);   /* chapter 1 had under 5 min; chapter 2 is still open */
 assert.equal(kindSum(db,'bookDone'),RULES.bookDone.xp);
 assert.equal(xp.workXp(db,root,['game:g1'])['game:g1'],RULES.gameDone.xp);
});

test('a streak day: 10 minutes of reading; the bonus grows by the day and stops at 70',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 for(let d=0;d<12;d++)session(db,{at:T0+d*86400,seconds:700,xpSeconds:700});
 settle(db,root,T0+12*86400);
 const rows=db.prepare("SELECT points FROM learning_xp WHERE kind='streak' ORDER BY day").all().map(r=>r.points);
 assert.deepEqual(rows,[25,30,35,40,45,50,55,60,65,70,70,70]);
});

test('the first settle never lowers anyone: old reading experience and old 魔力 are carried over',t=>{
 const {db,root}=fresh(t);
 /* old history the new rules count for less: one long session of 20 h on one day */
 session(db,{at:T0-30*86400,seconds:20*3600,characters:500000});
 db.prepare("INSERT INTO learning_mana(kind,points,ref,at) VALUES('answer',380,'',?)").run(T0-86400);
 const old=rc.legacyXp({seconds:20*3600,characters:500000,words:0})+380;
 const before=rc.readerLevel({seconds:20*3600,characters:500000}).level;
 settle(db,root,T0);
 assert.equal(total(db),old);
 assert.ok(kindSum(db,'carry')>0);
 assert.ok(rc.readerLevel({xp:total(db)}).level>=before);
 /* nothing older was changed */
 assert.equal(db.prepare('SELECT SUM(points) n FROM learning_mana').get().n,380);
 settle(db,root,T0+60);assert.equal(kindSum(db,'carry'),old-(total(db)-kindSum(db,'carry')));
 /* the carry-over is in the level but is not today's experience, nor a level-up of today, on any page */
 const s=xp.state(db,root,{now:T0*1000+120e3}),g=xp.growth(db,root,{now:T0*1000+120e3});
 assert.equal(s.today,0);assert.equal(s.total,old);
 assert.ok(!g.todayRows.some(r=>r.kind==='carry')&&!g.weekRows.some(r=>r.kind==='carry'));
 assert.equal(g.days.at(-1).xp,0);
 assert.ok(g.levelUps.every(u=>u.at<T0),'only levels the old reading reached itself');
});

test('a settle that fails keeps nothing of itself and leaves the old records; the next one goes through',t=>{
 const {db,root}=fresh(t);session(db,{seconds:600,characters:5000,xpSeconds:600});
 xp.ensure(db);db.exec("CREATE TEMP TRIGGER no_xp BEFORE INSERT ON learning_xp BEGIN SELECT RAISE(ABORT,'disk full'); END");
 assert.equal(xp.settle(db,root,T0*1000+1e6),false);
 db.exec('DROP TRIGGER no_xp');
 assert.equal(total(db),0);assert.equal(db.prepare('SELECT COUNT(*) n FROM reading_sessions').get().n,1);
 assert.equal(xp.settle(db,root,T0*1000+1e6),true);assert.ok(total(db)>0);
});

test('the profile, the board submission and the learning tabs read one level from one total',async t=>{
 const {db,root}=fresh(t);session(db,{seconds:3600,characters:20000,xpSeconds:3600});
 const st=require('../services/leaderboard.cjs').collectStats(db,new Date((T0+4000)*1000),root);
 const s=xp.state(db,root,{now:(T0+4000)*1000});
 assert.equal(st.stats.all.xp,s.total);
 assert.equal(rc.readerLevel(st.stats.all,'').level,s.level);
});

test('settling 100 000 old reading sessions stays quick enough for a first open',t=>{
 const {db,root}=fresh(t);game(db);
 const ins=db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences) VALUES(?,?,?,?,?,?)');
 db.exec('BEGIN');for(let i=0;i<100000;i++){const at=T0-i*3000;ins.run('g1',at,at+900,900,3000,60);}db.exec('COMMIT');
 const started=process.hrtime.bigint();assert.equal(xp.settle(db,root,T0*1000),true);const ms=Number(process.hrtime.bigint()-started)/1e6;
 console.log(`first settle over 100000 sessions: ${ms.toFixed(0)} ms`);
 const again=process.hrtime.bigint();xp.settle(db,root,T0*1000+60000);const ms2=Number(process.hrtime.bigint()-again)/1e6;
 console.log(`next settle: ${ms2.toFixed(1)} ms`);
 assert.ok(ms<15000,`first settle took ${ms} ms`);assert.ok(ms2<500,`next settle took ${ms2} ms`);
 assert.ok(total(db)>=rc.legacyXp({seconds:100000*900,characters:100000*3000}));
});
