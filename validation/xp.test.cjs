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

test('the profile calendar includes XP-only days back to the first Sunday of its 53 weeks',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-2*86400);
 xp.award(db,root,'learned',{ref:'wa'},(T0-86400)*1000);
 const g=xp.growth(db,root,{now:(T0+364*86400)*1000});
 assert.equal(g.days[0].day,xp.dayOf(T0-86400));
 assert.ok(g.days[0].xp>0);
 assert.equal(g.days.length,366);
 assert.equal(g.days.at(-1).day,xp.dayOf(T0+364*86400));
});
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
 assert.equal(db.prepare("SELECT section FROM learning_xp WHERE ref='w:空|そら'").get().section,'insights');
 /* delete and restore: no second reward */
 db.prepare('DELETE FROM vocabulary WHERE id=1').run();word.run(1,'雨','あめ',T0+50,'{}');settle(db,root,T0+60);
 assert.equal(kindSum(db,'word'),12);
 /* deleted and saved again as a new entry (a new id): the same word, still no second reward */
 db.prepare('DELETE FROM vocabulary WHERE id=1').run();word.run(7,'雨','あめ',T0+70,'{}');settle(db,root,T0+80);
 assert.equal(kindSum(db,'word'),12);
 /* the same spelling with another reading is another word */
 word.run(8,'雨','う',T0+90,'{}');settle(db,root,T0+100);assert.equal(kindSum(db,'word'),22);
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
 /* the steps go with the word, not its entry: deleted and saved again under a new id, the same steps give nothing */
 const vw=db.prepare("INSERT INTO vocabulary(id,spelling,reading,definitions,created_at,original) VALUES(?,?,?,'[]',?,'{}')");
 vw.run(11,'星','ほし',T0);assert.equal(xp.award(db,root,'wordStatus',{id:11,from:0,to:2},now).gained,2*RULES.wordStatus.xp);
 db.prepare('DELETE FROM vocabulary WHERE id=11').run();vw.run(12,'星','ほし',T0+5);
 assert.equal(xp.award(db,root,'wordStatus',{id:12,from:0,to:2},now).gained,0);
 db.prepare("INSERT INTO saved_sentences(game_id,text,translation,created_at,original) VALUES(NULL,'雨が降る。','',?,'{}')").run(T0);
 db.prepare("INSERT INTO learning_album(text,title,at,game_id) VALUES('雨が降る。','x',?,NULL)").run(T0);
 /* a game finish needs MeguLit's own record of the reading: 95 % of the script's lines and at least 30 min */
 session(db,{at:T0-7200,seconds:RULES.gameDone.minSeconds,characters:0});db.prepare("UPDATE reading_sessions SET sentences=96 WHERE game_id='g1'").run();
 const g=xp.award(db,root,'gameDone',{id:'g1',total:100},now);assert.equal(kindSum(db,'gameDone'),RULES.gameDone.xp);assert.equal(kindSum(db,'first'),RULES.first.finish+RULES.first.word);   /* the saved 星 is the first word */
 assert.ok(g.gained>=RULES.gameDone.xp+RULES.first.finish);
 assert.equal(kindSum(db,'sentence'),RULES.sentence.xp);assert.equal(kindSum(db,'album'),RULES.album.xp);
 const ns=db.prepare("INSERT INTO novel_reading_sessions(id,novel_id,title,format,started_at,ended_at,active_seconds,chapter_idx,percent) VALUES(?,?,?,?,?,?,?,?,?)");
 ns.run('s1','b1','本','txt',T0,T0+400,400,0,.1);ns.run('s2','b1','本','txt',T0+500,T0+600,100,1,.2);ns.run('s3','b1','本','txt',T0+700,T0+2700,2000,2,.99);
 db.prepare('INSERT INTO novel_progress(novel_id,chapter_idx,percent,updated_at) VALUES(?,?,?,?)').run('b1',2,.99,T0+2700);
 settle(db,root,T0+3000);
 assert.equal(kindSum(db,'chapter'),RULES.chapter.xp);   /* chapter 1 had under 5 min; chapter 2 is still open */
 assert.equal(kindSum(db,'bookDone'),RULES.bookDone.xp);
 assert.equal(xp.workXp(db,root,['game:g1'])['game:g1'],RULES.gameDone.xp+kindSum(db,'read'));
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

/* ---- review fixes (#2180) ---------------------------------------------------------------------------------------- */
test('a first settle that fails never shows a lower level: the old count is the floor everywhere until it goes through',t=>{
 const {db,root}=fresh(t);
 session(db,{at:T0-30*86400,seconds:5*3600,characters:97100});
 db.prepare("INSERT INTO learning_mana(kind,points,ref,at) VALUES('answer',380,'',?)").run(T0-86400);
 const old=rc.legacyXp({seconds:5*3600,characters:97100,words:0})+380,oldLevel=rc.readerLevel({xp:old}).level;
 xp.ensure(db);db.exec("CREATE TEMP TRIGGER no_xp BEFORE INSERT ON learning_xp BEGIN SELECT RAISE(ABORT,'disk full'); END");
 const s=xp.state(db,root,{now:T0*1000});
 assert.equal(s.total,old);assert.ok(s.level>=oldLevel,`shown Lv.${s.level}, before Lv.${oldLevel}`);
 assert.equal(xp.forStats(db,root,T0*1000),old,'the profile, the board and the upload see the same floor');
 const stats=require('../services/leaderboard.cjs').collectStats(db,new Date(T0*1000),root).stats.all;
 assert.equal(rc.readerLevel(stats).level,s.level);
 assert.equal(db.prepare("SELECT 1 FROM meta WHERE key='xp-state'").get(),undefined,'nothing of the failed settle is kept, not even its start time');
 db.exec('DROP TRIGGER no_xp');assert.equal(xp.settle(db,root,T0*1000+1000),true);assert.equal(total(db),old);
});

test('a grammar stage counts once, however often its lessons are unmarked and marked again, and within the day cap',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);const now=T0*1000;
 assert.equal(xp.award(db,root,'clear',{ref:'N5:te'},now).gained>=RULES.grammar.clear,true);
 for(let i=0;i<5;i++)assert.equal(xp.award(db,root,'clear',{ref:'N5:te'},now+i).gained,0);
 assert.equal(kindSum(db,'grammarClear'),RULES.grammar.clear);
 assert.equal(db.prepare("SELECT grp FROM learning_xp WHERE kind='grammarClear'").get().grp,'grammar');
 /* past the grammar cap a new stage still gives nothing more that day */
 for(let i=0;i<200;i++)xp.award(db,root,'answer',{ref:'p'+i},now+10+i);
 assert.equal(xp.award(db,root,'clear',{ref:'N4:tara'},now+500).gained,0);
});

test('practice counts once per lesson a day; a found example once per lesson and sentence',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);const now=T0*1000;
 assert.equal(xp.award(db,root,'practice',{ref:'n5-wa'},now).gained,RULES.grammar.practice);
 assert.equal(xp.award(db,root,'practice',{ref:'n5-wa'},now+60e3).gained,0);
 assert.equal(xp.award(db,root,'practice',{ref:'n5-ga'},now+120e3).gained,RULES.grammar.practice);
 assert.equal(xp.award(db,root,'practice',{ref:'n5-wa'},now+86400e3).gained,RULES.grammar.practice,'the next day again');
 assert.equal(xp.award(db,root,'find',{ref:'n5-wa',question:'雨が降る。'},now).gained,RULES.grammar.find);
 assert.equal(xp.award(db,root,'find',{ref:'n5-wa',question:'雨が降る。'},now+1).gained,0);
 assert.equal(xp.award(db,root,'find',{ref:'n5-wa',question:'空が青い。'},now+2).gained,RULES.grammar.find);
});

test('a game finish is never taken from the game\'s save: only MeguLit\'s own reading of 95 % and 30 min',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);const now=T0*1000;
 /* a downloaded all-CG save says 100 %, MeguLit saw almost nothing */
 assert.equal(xp.gameDoneCheck(db,root,{id:'g1',total:1000,ratio:1,source:'save'}),null);
 assert.equal(xp.award(db,root,'gameDone',{id:'g1',total:1000},now).gained,0);
 /* skimmed: the lines went by, but in 10 minutes */
 session(db,{at:T0-3600,seconds:600,characters:0});db.prepare("UPDATE reading_sessions SET sentences=990").run();
 assert.equal(xp.gameDoneCheck(db,root,{id:'g1',total:1000,ratio:1}),null);
 /* read here: 95 % of the lines over more than 30 minutes */
 session(db,{at:T0-1800,seconds:RULES.gameDone.minSeconds,characters:0});
 const r=xp.gameDoneCheck(db,root,{id:'g1',total:1000,ratio:.4,source:'megulit-seen'});
 assert.ok(r&&r.gained>=RULES.gameDone.xp);assert.equal(kindSum(db,'gameDone'),RULES.gameDone.xp);
 assert.equal(xp.gameDoneCheck(db,root,{id:'g1',total:1000,ratio:1}),null,'once');
});

test('the first settle of the app\'s store runs off the service thread; pages show the old floor meanwhile',async t=>{
 const {openStore}=require('../services/store.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp-bg-'));
 const db=openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 db.prepare("INSERT INTO games(id,title) VALUES('g1','x')").run();
 const ins=db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences) VALUES(?,?,?,?,?,1)');
 db.exec('BEGIN');for(let i=0;i<20000;i++){const at=T0-i*3000;ins.run('g1',at,at+900,900,3000);}db.exec('COMMIT');
 const old=rc.legacyXp({seconds:20000*900,characters:20000*3000,words:0});
 const started=process.hrtime.bigint();const s=xp.state(db,root,{now:T0*1000});const ms=Number(process.hrtime.bigint()-started)/1e6;
 console.log(`state while the first settle runs in the background: ${ms.toFixed(0)} ms`);
 assert.ok(xp.backfillRunning(),'the first settle went to a worker');
 assert.equal(s.total,old,'meanwhile the old count is shown');
 const keep=setInterval(()=>{},50);   /* the worker is unref'd: something has to keep the test's loop alive */
 try{assert.equal(await xp.backfillRunning(),true);}finally{clearInterval(keep);}
 const after=xp.state(db,root,{now:T0*1000+1000});
 assert.ok(after.total>=old);assert.ok(db.prepare("SELECT 1 FROM meta WHERE key='xp-state'").get());
});

/* ---- automated review on #2180 ---------------------------------------------------------------------------------------- */
test('a chapter read inside a longer book session still gets its reward: time goes by the chapter of each line',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 /* one session read chapter 0 for 6 min and moved on into chapter 1: the session row only keeps chapter 1 */
 db.prepare("INSERT INTO novel_reading_sessions(id,novel_id,title,format,started_at,ended_at,active_seconds,chapter_idx,percent) VALUES('s1','b1','本','txt',?,?,?,1,.3)").run(T0,T0+600,600);
 const line=db.prepare("INSERT INTO novel_reading_dialogue(session_id,locator,text,read_at,chapter_idx,char_offset,page) VALUES('s1',?,?,?,?,0,0)");
 for(let i=0;i<=6;i++)line.run('0:'+i,'行'+i,T0+i*60,0);       /* chapter 0: 6 min of lines a minute apart */
 for(let i=0;i<4;i++)line.run('1:'+i,'行'+i,T0+400+i*60,1);
 settle(db,root,T0+700);
 assert.equal(kindSum(db,'chapter'),RULES.chapter.xp,'chapter 0 was left behind after 6 min');
 assert.equal(db.prepare("SELECT ref FROM learning_xp WHERE kind='chapter'").get().ref,'nc:b1:0');
});

test('marking a grammar lesson learned shows its own gain and level-up, though the settle before it paid it',t=>{
 const {db,root}=fresh(t);settle(db,root,T0-86400);
 const lr=require('../services/learning-rewards.cjs');
 /* grammar.js: grammar_learned writes the progress first, then asks for the reward */
 /* 60 experience of reading before: the lesson's 50 crosses Lv.2 at 100 */
 session(db,{at:T0-3600,seconds:540,characters:2100});settle(db,root,T0-1800);assert.equal(total(db),60);   /* 9 min: not yet a streak day */
 db.prepare("INSERT INTO grammar_progress(point,learned_at,updated_at) VALUES('n5-wa',?,?)").run(T0,T0);
 const r=lr.add(db,{kind:'learned',ref:'n5-wa'},root);
 assert.equal(r.gained,RULES.grammar.learned+RULES.first.grammar);
 assert.equal(r.levelUp,true,'60 + 50 is Lv.1 → Lv.2');assert.equal(r.level,2);
});

test('words the reader overlay brings in from Anki give no word experience, as on the main screen',t=>{
 const {openStore}=require('../services/store.cjs'),sql=require('../services/legacy-reader-sql.cjs');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp-sql-'));let db=null;t.after(()=>{db?.close();fs.rmSync(root,{recursive:true,force:true});});
 const run=(query,values)=>sql.request(root,'plugin:sql|execute',{db:'sqlite:immersion.db',query,values});
 /* the overlay's sync gives the note's date; a word saved by the reader has none (web/reader/modules/anki-sync.js) */
 run('INSERT INTO words (id, spelling, reading, definitions, word_type, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $6)',[1,'雨','あめ','[]','n',T0-30*86400]);
 run('INSERT INTO words (id, spelling, reading, definitions, word_type, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $6)',[2,'空','そら','[]','n',T0-29*86400]);
 db=openStore(root);
 assert.equal(xp.settle(db,root,T0*1000),true);
 assert.equal(kindSum(db,'word')+kindSum(db,'first'),0,'imported words: no 10 each, no first-word bonus');
 run('INSERT INTO words (id, spelling, reading, definitions, word_type) VALUES ($1, $2, $3, $4, $5)',[3,'星','ほし','[]','n']);
 xp.settle(db,root,T0*1000+1000);
 assert.equal(kindSum(db,'word'),RULES.word.xp);assert.equal(kindSum(db,'first'),RULES.first.word);
});

test('the Anki round summary counts the last card: it is counted, and its experience in, before the end is drawn',()=>{
 /* source order in the rating handler (the page needs a WebView and Anki to run) */
 const src=fs.readFileSync(path.join(__dirname,'..','web','anki-review.js'),'utf8'),i=src.indexOf("api('anki_grade'"),h=src.slice(i,src.indexOf('}catch(error)',i));
 assert.ok(h.indexOf('round.cards++')>0&&h.indexOf('round.cards++')<h.indexOf('drawCard(next)'),'the card is counted before the next card or the summary');
 assert.ok(h.indexOf('if(next?.done)await')>0&&h.indexOf('if(next?.done)await')<h.indexOf('drawCard(next)'),'the summary waits for the last card\'s experience');
});

/* ---- second review on #2180 ------------------------------------------------------------------------------------------ */
test('a grammar answer given while the first settle keeps failing counts once when it finally goes through',t=>{
 const {db,root}=fresh(t);xp.ensure(db);
 session(db,{at:T0-86400,seconds:600,characters:1000});
 /* the settle fails (a reading row cannot be written), the live answer goes in */
 db.exec("CREATE TEMP TRIGGER no_read BEFORE INSERT ON learning_xp WHEN NEW.kind<>'grammar' BEGIN SELECT RAISE(ABORT,'disk full'); END");
 assert.equal(xp.settle(db,root,T0*1000),false);
 db.prepare("INSERT INTO grammar_answer_events(point,correct,at) VALUES('n5-wa',1,?)").run(T0+10);   /* grammar.cjs records it */
 assert.equal(xp.award(db,root,'answer',{ref:'n5-wa',question:'q1'},(T0+10)*1000).gained,RULES.grammar.answer);
 db.exec('DROP TRIGGER no_read');
 assert.equal(xp.settle(db,root,(T0+100)*1000),true);
 assert.equal(db.prepare("SELECT COALESCE(SUM(points),0) n FROM learning_xp WHERE kind='grammar'").get().n,RULES.grammar.answer,'the answer once, not once live and again from its history');
 /* an answer from before the failed settle is history and is settled */
 const {db:db2,root:root2}=fresh(t);xp.ensure(db2);
 db2.prepare("INSERT INTO grammar_answer_events(point,correct,at) VALUES('n5-wa',1,?)").run(T0-50);
 xp.award(db2,root2,'answer',{ref:'n5-ga',question:'q2'},(T0+10)*1000);
 assert.equal(db2.prepare("SELECT COALESCE(SUM(points),0) n FROM learning_xp WHERE kind='grammar'").get().n,2*RULES.grammar.answer);
});

test('the background first settle never holds the store while the service runs: its writes get in at once, between the batches',async t=>{
 const {openStore}=require('../services/store.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp-lock-'));
 const db=openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 db.prepare("INSERT INTO games(id,title) VALUES('g1','x')").run();
 const ins=db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences) VALUES(?,?,?,?,?,1)');
 const look=db.prepare("INSERT INTO lookup_events(game_id,surface,occurred_at) VALUES('g1',?,?)");
 db.exec('BEGIN');for(let i=0;i<100000;i++){const at=T0-i*900;ins.run('g1',at,at+600,600,2000);if(i%2===0)look.run('語'+(i%7),at);}db.exec('COMMIT');
 const old=rc.legacyXp({seconds:100000*600,characters:100000*2000,words:0});
 const started=process.hrtime.bigint();const s=xp.state(db,root,{now:T0*1000});
 console.log(`# state while the first settle starts: ${(Number(process.hrtime.bigint()-started)/1e6).toFixed(0)} ms`);
 assert.equal(s.total,old);const running=xp.backfillRunning();assert.ok(running,'the first settle went to a worker');
 /* The service thread goes on writing what the reader sends (sessions, lookups) the whole time. What is checked does
    not depend on the machine's speed (a slow disk on CI once made one plain commit take 532.8 ms, with no lock in the
    way): with busy_timeout 0 a write that finds the store locked fails at once with SQLITE_BUSY, so every write must
    get in on its first try (the backfill never keeps its transaction open while the event loop runs), and the ledger
    the service sees before its writes must show the backfill part way, more than once (it is written in many short
    transactions with the service's writes in between, not in one long one). */
 let done=false,worst=0,writes=0,busy=0;running.then(()=>{done=true;});
 const w=db.prepare("INSERT INTO lookup_events(game_id,surface,occurred_at) VALUES('g1','走る',?)"),ledger=db.prepare('SELECT COUNT(*) n FROM learning_xp');
 const seen=new Set();
 db.exec('PRAGMA busy_timeout=0');t.after(()=>{try{db.exec('PRAGMA busy_timeout=3000');}catch{}});
 const before=ledger.get().n,t0=Date.now();
 while(!done&&Date.now()-t0<60000){
  seen.add(ledger.get().n);const a=process.hrtime.bigint();
  try{w.run(T0+writes);}catch(error){if(!/locked|busy/i.test(error.message))throw error;busy++;break;}
  worst=Math.max(worst,Number(process.hrtime.bigint()-a)/1e6);writes++;
  await new Promise(r=>setTimeout(r,2));
 }
 console.log(`# ${writes} writes during the background settle (${Date.now()-t0} ms): ${busy} found it locked, the slowest write ${worst.toFixed(1)} ms`);
 assert.equal(busy,0,'a service write found the store locked by the background settle');
 assert.equal(done,true,'the background settle finished');assert.equal(await running,true);
 const bs=xp.backfillStats();console.log(`# the backfill wrote ${bs.rows} rows in ${bs.batches} transactions on the service thread; the longest: wait for the lock ${bs.longestWaitMs} ms, writing ${bs.longestWriteMs} ms, COMMIT ${bs.longestCommitMs} ms, held ${bs.longestHoldMs} ms`);
 const final=ledger.get().n,between=[...seen].filter(n=>n>before&&n<final);
 assert.ok(bs.batches>1,'the backfill is written in more than one transaction');
 assert.ok(between.length>=2,`the service wrote between the backfill's transactions (ledger sizes seen: ${[...seen].join(', ')} of ${final})`);
 const after=xp.state(db,root,{now:T0*1000+1000});assert.ok(after.total>=old,'never below the old count');
 assert.ok(db.prepare("SELECT 1 FROM meta WHERE key='xp-state'").get());
 assert.ok(db.prepare("SELECT COUNT(*) n FROM learning_xp WHERE kind='read'").get().n>1000,'the reading history is in the ledger');
});

test('the old level\'s floor reads the same all-time numbers as the profile, without the rest of the statistics',t=>{
 const {db,root}=fresh(t),lb=require('../services/leaderboard.cjs');
 session(db,{at:T0-40*86400,seconds:3600,characters:20000});session(db,{at:T0-86400,seconds:900,characters:3100,game:'g2'});
 session(db,{at:T0+3600,seconds:600,characters:999});   /* after now: not counted by either */
 db.prepare("INSERT INTO novel_reading_days(device,book_id,day,title,seconds,characters,sentences,sessions) VALUES('d','b1',?,'本',1200,5000,10,1)").run(xp.dayOf(T0-2*86400));
 const w=db.prepare("INSERT INTO vocabulary(id,spelling,reading,definitions,created_at,original) VALUES(?,?,?,'[]',?,'{}')");
 w.run(1,'雨','あめ',T0-5*86400);w.run(2,'空','そら',T0-4*86400);w.run(3,'雨','あめ',T0-3*86400);
 const all=lb.collectStats(db,new Date(T0*1000),root).stats.all,fast=lb.allTimeTotals(db,new Date(T0*1000));
 assert.deepEqual(fast,{characters:all.characters,seconds:all.seconds,words:all.words});
 assert.deepEqual(fast,{characters:28100,seconds:5700,words:2});
});

/* ---- third review on #2180 ------------------------------------------------------------------------------------------- */
test('a background first settle cut short and run again ends where one whole run does: the streak keeps counting',t=>{
 const build=()=>{const f=fresh(t);for(let d=40;d>=1;d--)session(f.db,{at:T0-d*86400,seconds:1200,characters:0});xp.ensure(f.db);return f;};
 const opts={chunk:5,pause:0},now=T0*1000;
 const whole=build();assert.equal(xp.settleSnapshot(whole.db,whole.root,now,opts),true);
 const sum=(db,kind)=>kind?kindSum(db,kind):total(db);
 /* the same history, cut after the 11th streak day is written (the state comes with the last batch, so it is not there) */
 const cut=build();
 cut.db.exec("CREATE TEMP TRIGGER cut AFTER INSERT ON main.learning_xp WHEN (SELECT COUNT(*) FROM main.learning_xp WHERE kind='streak')>=11 BEGIN SELECT RAISE(ABORT,'cut short'); END");
 assert.throws(()=>xp.settleSnapshot(cut.db,cut.root,now,opts),/cut short/);
 assert.equal(cut.db.prepare("SELECT COUNT(*) n FROM learning_xp WHERE kind='streak'").get().n,10);
 assert.equal(cut.db.prepare("SELECT 1 FROM meta WHERE key='xp-state'").get(),undefined);
 cut.db.exec('DROP TRIGGER cut');assert.equal(xp.settleSnapshot(cut.db,cut.root,now,opts),true);
 assert.equal(sum(cut.db,'streak'),sum(whole.db,'streak'),'the streak bonus');
 assert.equal(sum(cut.db),sum(whole.db),'the total');
 /* and later settles go on from the same state */
 session(whole.db,{at:T0+3600,seconds:1200,characters:0});session(cut.db,{at:T0+3600,seconds:1200,characters:0});
 xp.settle(whole.db,whole.root,(T0+7200)*1000);xp.settle(cut.db,cut.root,(T0+7200)*1000);
 assert.equal(sum(cut.db,'streak'),sum(whole.db,'streak'));assert.equal(sum(whole.db,'streak')-2575,Math.min(RULES.streak.max,RULES.streak.base+RULES.streak.perDay*41));
});
