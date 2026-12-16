// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 经验 (experience): the one place that decides how much experience a reader has. Every learning action
   leaves one row in learning_xp (kind, section, the record it came from, points, when), so each point can be traced
   back. Most sources are read from the records MeguLit already keeps (reading sessions, lookups, saved words, Anki and
   word reviews, kana runs, grammar answers, saved sentences) and settled here from where the last settle stopped; the
   first settle runs over all of history with today's rules. A few actions are awarded as they happen (award()):
   grammar answers, opening a translation, a word moving up a step, a game read through.
   Old readers never go down: after the first settle the total is compared with what the old level counted (reading
   characters, minutes and saved words, services/reader-class.cjs legacyXp) plus the old 魔力 (learning_mana, 1:1), and a
   "carry" row makes up any difference. Nothing older is changed or deleted: learning_mana and learning_album stay as
   they were. A settle is one savepoint; if anything fails nothing of it is kept, the cursors stay, and the next call
   tries again. Values: services/xp-rules.cjs. Level and ranks: services/reader-class.cjs from the total here. */
const {RULES,SECTION}=require('./xp-rules.cjs');

const pad=n=>String(n).padStart(2,'0');
const dayOf=at=>{const d=new Date(at*1000);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;};
const dayStart=day=>Math.floor(new Date(day+'T00:00:00').getTime()/1000);
const nowSec=now=>Math.floor((now instanceof Date?now.getTime():Number(now)||Date.now())/1000);
const has=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type IN ('table','view') AND name=?").get(name);
const json=s=>{try{const v=JSON.parse(s||'{}');return v&&typeof v==='object'?v:{};}catch{return {};}};

const LEDGER='id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,section TEXT NOT NULL,grp TEXT,ref TEXT NOT NULL UNIQUE,subject TEXT,work TEXT,points INTEGER NOT NULL,at INTEGER NOT NULL,day TEXT NOT NULL';
function ensure(db){
 db.exec(`CREATE TABLE IF NOT EXISTS learning_xp(${LEDGER});
CREATE INDEX IF NOT EXISTS learning_xp_by_day ON learning_xp(day,grp);
CREATE INDEX IF NOT EXISTS learning_xp_by_subject ON learning_xp(subject,at);
CREATE INDEX IF NOT EXISTS learning_xp_by_work ON learning_xp(work);
CREATE INDEX IF NOT EXISTS learning_xp_by_at ON learning_xp(at,id);`);
}
const STATE_KEY='xp-state';
function readState(db){const row=db.prepare('SELECT value FROM meta WHERE key=?').get(STATE_KEY);return row?json(row.value):{};}
function writeState(db,s){db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(STATE_KEY,JSON.stringify(s));}

/* ---- the ledger --------------------------------------------------------------------------------------------------- */
/* One settle or award: caps per group and day, cooldowns per subject, and the rows it adds. */
function ledger(db){
 const used=new Map(),last=new Map();
 const capOf=grp=>RULES[grp]?.daily;
 const q={
  has:db.prepare('SELECT points FROM learning_xp WHERE ref=?'),
  used:db.prepare('SELECT COALESCE(SUM(points),0) n FROM learning_xp WHERE day=? AND grp=?'),
  last:db.prepare('SELECT MAX(at) t FROM learning_xp WHERE subject=? AND points>0'),
  put:db.prepare('INSERT OR IGNORE INTO learning_xp(kind,section,grp,ref,subject,work,points,at,day) VALUES(?,?,?,?,?,?,?,?,?)'),
  set:db.prepare('INSERT INTO learning_xp(kind,section,grp,ref,subject,work,points,at,day) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(ref) DO UPDATE SET points=excluded.points,at=excluded.at')
 };
 const usedOn=(grp,day)=>{const k=grp+'|'+day;if(!used.has(k))used.set(k,q.used.get(day,grp).n);return k;};
 return {
  seen:ref=>!!q.has.get(ref),
  /* the last time a subject (a card, a word, a grammar question) gave experience */
  lastAt(subject){if(!last.has(subject))last.set(subject,q.last.get(subject).t||0);return last.get(subject);},
  /* add one row; past the group's daily cap it is kept with 0 points (the action still happened). Returns the points. */
  grant({kind,ref,want,at,grp=null,subject=null,work=null}){
   if(q.has.get(ref))return 0;
   const day=dayOf(at);let points=Math.max(0,Math.floor(want));
   if(grp&&capOf(grp)!=null){const k=usedOn(grp,day);points=Math.min(points,Math.max(0,capOf(grp)-used.get(k)));used.set(k,used.get(k)+points);}
   q.put.run(kind,SECTION[kind]||'bonus',grp,ref,subject,work,points,at,day);
   if(subject&&points>0)last.set(subject,Math.max(at,last.get(subject)||0));
   return points;
  },
  /* a row whose value is recomputed (a day's reading): replaced, not added */
  setRow({kind,ref,points,at,work}){q.set.run(kind,SECTION[kind]||'read',null,ref,null,work,Math.max(0,Math.floor(points)),at,dayOf(at));}
 };
}
const firstTime=(L,what,at)=>L.grant({kind:'first',ref:'first:'+what,want:RULES.first[what],at});

/* ---- reading ------------------------------------------------------------------------------------------------------ */
/* weight the amount along tiers ([[upTo,weight],…]) — so a day's total only grows as reading is added */
function tiered(amount,tiers){let left=Math.max(0,amount),from=0,sum=0;for(const [upTo,w] of tiers){const part=Math.min(left,upTo-from);if(part<=0)break;sum+=part*w;left-=part;from=upTo;}return sum;}
function dayReadingXp(seconds,characters){const r=RULES.read;return tiered(seconds,r.timeTiers)/60*r.xpPerMinute+tiered(characters,r.charTiers)/r.charsPerXp;}
/* split a day's experience over the works read that day by their share of plain reading experience */
function share(total,parts){
 const raw=parts.map(p=>p.seconds/60*RULES.read.xpPerMinute+p.characters/RULES.read.charsPerXp),sum=raw.reduce((a,b)=>a+b,0),whole=Math.floor(total);
 if(!sum)return parts.map(()=>0);const exact=raw.map(v=>v/sum*whole),out=exact.map(Math.floor);let rest=whole-out.reduce((a,b)=>a+b,0);
 exact.map((v,i)=>[v-Math.floor(v),i]).sort((a,b)=>b[0]-a[0]).forEach(([,i])=>{if(rest>0){out[i]++;rest--;}});return out;
}
const secondsCol=db=>db.prepare("SELECT 1 FROM pragma_table_info('reading_sessions') WHERE name='xp_seconds'").get()?'COALESCE(xp_seconds,active_seconds)':'active_seconds';
/* the per-work reading of the given days (all days when days is null) */
function readingByDay(db,days){
 const out=new Map(),add=(day,work,seconds,characters)=>{if(days&&!days.has(day))return;if(!out.has(day))out.set(day,new Map());const m=out.get(day),p=m.get(work)||{work,seconds:0,characters:0};p.seconds+=Number(seconds)||0;p.characters+=Number(characters)||0;m.set(work,p);};
 const from=days?Math.min(...[...days].map(dayStart))-86400:0;
 for(const r of db.prepare(`SELECT date(started_at,'unixepoch','localtime') day,game_id,SUM(${secondsCol(db)}) s,SUM(characters) c FROM reading_sessions WHERE started_at>=? GROUP BY day,game_id`).all(from))add(r.day,'game:'+(r.game_id||''),r.s,r.c);
 if(has(db,'novel_reading_days')){const list=days?[...days]:null;
  const rows=list?db.prepare(`SELECT day,book_id,SUM(seconds) s,SUM(characters) c FROM novel_reading_days WHERE day IN (${list.map(()=>'?').join(',')}) GROUP BY day,book_id`).all(...list)
   :db.prepare('SELECT day,book_id,SUM(seconds) s,SUM(characters) c FROM novel_reading_days GROUP BY day,book_id').all();
  for(const r of rows)add(r.day,'book:'+r.book_id,r.s,r.c);}
 return out;
}
function settleReading(db,L,st,now){
 let days=null;
 if(st.backfilled){
  days=new Set();const since=Math.min(st.readAt||now,now)-2*86400;
  for(const r of db.prepare("SELECT DISTINCT date(started_at,'unixepoch','localtime') day FROM reading_sessions WHERE id>? OR started_at>=?").all(st.session||0,since))days.add(r.day);
  if(has(db,'novel_reading_days'))for(const r of db.prepare('SELECT DISTINCT day FROM novel_reading_days WHERE rowid>? OR day>=?').all(st.novelRow||0,dayOf(since)))days.add(r.day);
  if(!days.size)return;
 }
 for(const [day,works] of readingByDay(db,days)){
  const parts=[...works.values()].filter(p=>p.seconds>0||p.characters>0);if(!parts.length)continue;
  const total=dayReadingXp(parts.reduce((n,p)=>n+p.seconds,0),parts.reduce((n,p)=>n+p.characters,0)),points=share(total,parts),at=dayStart(day)+86399;
  parts.forEach((p,i)=>L.setRow({kind:'read',ref:`rd:${day}:${p.work}`,points:points[i],at:Math.min(at,now),work:p.work}));
 }
 st.session=db.prepare('SELECT COALESCE(MAX(id),0) m FROM reading_sessions').get().m;
 if(has(db,'novel_reading_days'))st.novelRow=db.prepare('SELECT COALESCE(MAX(rowid),0) m FROM novel_reading_days').get().m;
}

/* ---- lookups, words, sentences ------------------------------------------------------------------------------------- */
function settleLookups(db,L,st){
 const rows=db.prepare('SELECT id,game_id,surface,occurred_at,original FROM lookup_events WHERE id>? ORDER BY id').all(st.lookup||0);
 for(const r of rows){const o=json(r.original),work=r.game_id?'game:'+r.game_id:o.bookId?'book:'+o.bookId:null,day=dayOf(r.occurred_at);
  L.grant({kind:work?'lookup':'dict',grp:'lookup',ref:`lk:${day}:${String(r.surface).slice(0,40)}`,want:RULES.lookup.xp,at:r.occurred_at,work});st.lookup=r.id;}
}
const wordKey=w=>String(w.spelling||'').slice(0,60)+'|'+String(w.reading||'').slice(0,60);
function settleWords(db,L){
 const linked=has(db,'anki_links')?db.prepare('SELECT 1 FROM anki_links WHERE word_id=?'):null;
 /* one reward per word, by its spelling and reading: deleting it and saving it again earns nothing */
 const rows=db.prepare("SELECT v.id,v.spelling,v.reading,v.created_at,v.original FROM vocabulary v WHERE NOT EXISTS (SELECT 1 FROM learning_xp x WHERE x.ref='w:'||substr(v.spelling,1,60)||'|'||substr(v.reading,1,60)) ORDER BY v.created_at,v.id").all();
 for(const r of rows){const o=json(r.original),at=Number(r.created_at)||0;
  /* a word brought in from Anki was learned there; connecting Anki has its own first-time reward */
  const ref='w:'+wordKey(r);if(L.seen(ref))continue;
  if(o.origin==='anki'){L.grant({kind:'word',ref,want:0,at});continue;}
  const got=L.grant({kind:o.from==='reading'?'insight':'word',grp:'word',ref,subject:'word:'+r.id,want:RULES.word.xp+(linked?.get(r.id)?RULES.word.ankiCard:0),at});
  if(got>0)firstTime(L,'word',at);}
}
function settleSentences(db,L){
 if(!has(db,'saved_sentences'))return;
 for(const r of db.prepare('SELECT id,text,created_at,game_id FROM saved_sentences ORDER BY id').all()){const ref='ss:'+String(r.text).slice(0,200);if(L.seen(ref))continue;
  L.grant({kind:'sentence',grp:'sentence',ref,want:RULES.sentence.xp,at:Number(r.created_at)||0,work:r.game_id?'game:'+r.game_id:null});}
}
function settleAlbum(db,L){
 if(!has(db,'learning_album'))return;
 for(const r of db.prepare("SELECT a.text,a.at,a.game_id FROM learning_album a WHERE NOT EXISTS (SELECT 1 FROM learning_xp x WHERE x.ref='al:'||substr(a.text,1,200)) ORDER BY a.at").all())
  L.grant({kind:'album',grp:'album',ref:'al:'+String(r.text).slice(0,200),want:RULES.album.xp,at:Number(r.at)||0,work:r.game_id?'game:'+r.game_id:null});
}

/* ---- reviews: Anki grades, Anki reviews synced in, the built-in review ------------------------------------------------ */
function settleReviews(db,L,st){
 const a=RULES.anki,r=RULES.review,cool=h=>h*3600;
 if(has(db,'anki_review_events')){
  for(const e of db.prepare('SELECT rowid rid,operation_id,card_id,ease,reviewed_at FROM anki_review_events WHERE rowid>? ORDER BY rowid').all(st.anki||0)){
   const subject='card:'+e.card_id,quick=st.ankiAt&&e.reviewed_at-st.ankiAt<a.minSeconds,cooling=e.reviewed_at-L.lastAt(subject)<cool(a.cooldownHours);
   L.grant({kind:'anki',grp:'anki',ref:'ak:'+e.operation_id,subject,want:quick||cooling?0:a.ease[e.ease]||0,at:e.reviewed_at});
   st.anki=e.rid;st.ankiAt=e.reviewed_at;}
 }
 if(has(db,'anki_synced_reviews')){
  const inApp=has(db,'anki_review_events')?db.prepare('SELECT 1 FROM anki_review_events WHERE ABS(reviewed_at-?)<=5'):null;
  for(const e of db.prepare('SELECT review_id,word_id FROM anki_synced_reviews WHERE review_id>? ORDER BY review_id').all(st.ankiSync||0)){
   const at=Math.floor(e.review_id/1000),subject='word:'+e.word_id,skip=inApp?.get(at)||at-L.lastAt(subject)<cool(a.cooldownHours);
   L.grant({kind:'ankiSync',grp:'anki',ref:'as:'+e.review_id,subject,want:skip?0:a.synced,at});st.ankiSync=e.review_id;}
 }
 const synced=has(db,'anki_synced_reviews');
 for(const e of db.prepare(`SELECT e.id,e.word_id,e.reviewed_at FROM review_events e WHERE e.id>?${synced?' AND NOT EXISTS (SELECT 1 FROM anki_synced_reviews s WHERE s.word_id=e.word_id AND s.review_id/1000=e.reviewed_at)':''} ORDER BY e.id`).all(st.review||0)){
  const subject='lw:'+e.word_id,quick=st.reviewAt&&e.reviewed_at-st.reviewAt<r.minSeconds,cooling=e.reviewed_at-L.lastAt(subject)<cool(r.cooldownHours);
  L.grant({kind:'review',grp:'review',ref:'rv:'+e.id,subject,want:quick||cooling?0:r.xp,at:e.reviewed_at});st.review=e.id;st.reviewAt=e.reviewed_at;}
 st.review=Math.max(st.review||0,db.prepare('SELECT COALESCE(MAX(id),0) m FROM review_events').get().m);
 const first=db.prepare(`SELECT MIN(t) t FROM (${[has(db,'anki_review_events')?'SELECT MIN(reviewed_at) t FROM anki_review_events':null,synced?'SELECT MIN(review_id)/1000 t FROM anki_synced_reviews':null,has(db,'anki_links')&&has(db,'meta')?"SELECT CAST(strftime('%s',value) AS INTEGER) t FROM meta WHERE key='anki-links-imported-v1' AND EXISTS (SELECT 1 FROM anki_links)":null].filter(Boolean).join(' UNION ALL ')||'SELECT NULL t'})`).get().t;
 if(first)firstTime(L,'anki',Number(first));
}

/* ---- kana ---------------------------------------------------------------------------------------------------------- */
const KANA_ROWS=['あいうえお','かきくけこ','さしすせそ','たちつてと','なにぬねの','はひふへほ','まみむめも','やゆよ','らりるれろ','わを'];
const katakana=s=>[...s].map(c=>String.fromCharCode(c.charCodeAt(0)+0x60)).join('');
function settleKana(root,L,now){
 if(!root)return;let data;try{data=require('./kana.cjs').read(root);}catch{return;}const k=RULES.kana;
 for(const run of data.runs){const ref='kr:'+run.id;if(L.seen(ref))continue;let want=0;
  for(const l of run.log||[])if(l&&l.ok&&!(Number.isFinite(l.t)&&l.t<k.minSeconds))want+=k.xp+((Number(l.streak)||0)>=k.streakFrom?k.streakXp:0);
  L.grant({kind:'kana',grp:'kana',ref,want,at:Math.floor(run.id/1000)});}
 for(const [ch,level] of Object.entries(data.mastery))if(level>=3)L.grant({kind:'kanaMastered',ref:'km:'+ch,want:k.mastered,at:now});
 for(const row of KANA_ROWS)for(const s of [row,katakana(row)])if([...s].every(c=>data.mastery[c]>=3))L.grant({kind:'kanaRow',ref:'kw:'+s[0],want:k.row,at:now});
 for(const [id,ms] of Object.entries(data.lessons)){const at=Math.floor(ms/1000)||now;if(L.grant({kind:'kanaLesson',ref:'kl:'+id,want:k.lesson,at})>0)firstTime(L,'kana',at);}
}

/* ---- grammar history (from before this ledger; later answers are awarded as they happen) ---------------------------- */
function settleGrammar(db,L,st){
 const g=RULES.grammar;
 if(has(db,'grammar_answer_events'))for(const e of db.prepare('SELECT id,at FROM grammar_answer_events WHERE id>? AND correct=1 AND at<? ORDER BY id').all(st.grammar||0,st.epoch)){
  L.grant({kind:'grammar',grp:'grammar',ref:'gh:'+e.id,want:g.answer,at:e.at});st.grammar=e.id;}
 if(has(db,'grammar_progress'))for(const p of db.prepare('SELECT point,learned_at FROM grammar_progress WHERE learned_at IS NOT NULL ORDER BY learned_at').all())
  if(L.grant({kind:'grammarLearned',ref:'gl:'+p.point,want:g.learned,at:p.learned_at})>0)firstTime(L,'grammar',p.learned_at);
}

/* ---- books: chapters left behind, books read through ----------------------------------------------------------------- */
function settleBooks(db,L,st){
 if(!has(db,'novel_reading_sessions'))return;const c=RULES.chapter,b=RULES.bookDone;
 /* Time per chapter. A session row keeps only the chapter it ended in, so where the reader's lines are saved
    (novel_reading_dialogue, with the chapter of each line) the time between one line and the next, at most 90 s,
    goes to the chapter of the earlier line; a session without saved lines counts in the chapter it ended in.
    Only books read since the last settle are looked at again. */
 const since=st.bookAt||0,fresh=db.prepare('SELECT DISTINCT novel_id n FROM novel_reading_sessions WHERE ended_at>=?').all(since).map(r=>r.n);
 st.bookAt=Math.max(since,db.prepare('SELECT COALESCE(MAX(ended_at),0) t FROM novel_reading_sessions').get().t);
 const lines=has(db,'novel_reading_dialogue')?db.prepare('SELECT d.session_id sid,d.chapter_idx c,d.read_at a FROM novel_reading_dialogue d JOIN novel_reading_sessions s ON s.id=d.session_id WHERE s.novel_id=? AND d.chapter_idx IS NOT NULL ORDER BY d.session_id,d.read_at'):null;
 const sessions=db.prepare('SELECT id,chapter_idx c,active_seconds s,ended_at t FROM novel_reading_sessions WHERE novel_id=? AND chapter_idx IS NOT NULL');
 for(const n of fresh){
  const per=new Map(),add=(ch,s,t)=>{const v=per.get(ch)||{s:0,t:0};v.s+=s;v.t=Math.max(v.t,t);per.set(ch,v);},seen=new Set();
  const rows=lines?lines.all(n):[];
  rows.forEach((r,i)=>{seen.add(r.sid);const next=rows[i+1];add(r.c,next?.sid===r.sid?Math.min(Math.max(0,next.a-r.a),RULES.read.lineSeconds):0,r.a);});
  for(const s of sessions.all(n))if(seen.has(s.id))add(s.c,0,s.t);else add(s.c,s.s,s.t);
  const top=Math.max(-1,...per.keys());
  for(const [ch,v] of per)if(ch<top&&v.s>=c.minSeconds)L.grant({kind:'chapter',ref:`nc:${n}:${ch}`,want:c.xp,at:v.t,work:'book:'+n});
 }
 if(has(db,'novel_progress'))for(const p of db.prepare('SELECT p.novel_id,p.updated_at,(SELECT COALESCE(SUM(active_seconds),0) FROM novel_reading_sessions s WHERE s.novel_id=p.novel_id) s FROM novel_progress p WHERE p.percent>=?').all(b.percent))
  if(p.s>=b.minSeconds&&L.grant({kind:'bookDone',ref:'nf:'+p.novel_id,want:b.xp,at:p.updated_at,work:'book:'+p.novel_id})>0)firstTime(L,'finish',p.updated_at);
}

/* ---- 连续学习: a day with 10 min of reading or 30 experience of study ------------------------------------------------- */
function settleStreak(db,L,st,now){
 const s=RULES.streak,since=st.backfilled?dayStart(st.streakDay||dayOf(now))-86400:0,qualifies=new Set(),secs=new Map();
 for(const r of db.prepare(`SELECT date(started_at,'unixepoch','localtime') day,SUM(active_seconds) s FROM reading_sessions WHERE started_at>=? GROUP BY day`).all(since))secs.set(r.day,(secs.get(r.day)||0)+r.s);
 if(has(db,'novel_reading_days'))for(const r of db.prepare('SELECT day,SUM(seconds) s FROM novel_reading_days WHERE day>=? GROUP BY day').all(dayOf(Math.max(0,since))))secs.set(r.day,(secs.get(r.day)||0)+r.s);
 for(const [day,n] of secs)if(n>=s.minSeconds)qualifies.add(day);
 for(const r of db.prepare("SELECT day,SUM(points) n FROM learning_xp WHERE day>=? AND section NOT IN ('read','bonus') GROUP BY day").all(dayOf(Math.max(0,since))))if(r.n>=s.studyXp)qualifies.add(r.day);
 const today=dayOf(now);
 for(const day of [...qualifies].filter(d=>d<=today).sort()){
  /* days the state has counted already; a day in the ledger but not in the state (a background first settle cut short
     before its state was written, settleSnapshot) still moves the run on, it is only not given again */
  if(st.streakLast&&day<=st.streakLast)continue;
  const prev=st.streakLast,next=prev?dayOf(dayStart(prev)+36*3600):'';st.streakRun=prev&&next===day?(st.streakRun||0)+1:1;st.streakLast=day;
  if(L.seen('st:'+day))continue;
  L.grant({kind:'streak',ref:'st:'+day,want:Math.min(s.max,s.base+s.perDay*st.streakRun),at:Math.min(dayStart(day)+86399,now)});
 }
 st.streakDay=today;
}

/* ---- settling --------------------------------------------------------------------------------------------------------- */
let settling=false;
/* one settle, on whatever learning_xp and meta are on this connection (the real tables, or settleSnapshot's copies) */
function settleOnce(db,root,now){
 const t=nowSec(now);let st=readState(db);
 /* The ledger's start: grammar answers before it are settled from their history (settleGrammar), later ones are
    awarded as they happen. Answers awarded before the first settle got through (it runs in the background, or failed
    and tries again) are already in the ledger, so it starts no later than the first of them: counted once. */
 if(!st.epoch){const live=db.prepare("SELECT MIN(at) t FROM learning_xp WHERE kind='grammar' AND substr(ref,1,3)='ga:'").get().t;st={epoch:live!=null?Math.min(t,live):t};}
 const L=ledger(db);
 settleReading(db,L,st,t);settleLookups(db,L,st);settleWords(db,L);settleSentences(db,L);settleAlbum(db,L);
 settleReviews(db,L,st);settleKana(root,L,t);settleGrammar(db,L,st);settleBooks(db,L,st);settleStreak(db,L,st,t);
 if(!st.backfilled){
  /* the first settle: never below what the old level and the old 魔力 counted */
  const before=legacyXp(db,root,now),total=totalXp(db),gap=before-total;
  if(gap>0)L.grant({kind:'carry',ref:'carry:v1',want:gap,at:t});
  st.backfilled=t;st.legacy=before;
 }
 st.readAt=t;writeState(db,st);
}
function settle(db,root,now=Date.now()){
 if(settling)return false;settling=true;
 try{
  ensure(db);db.exec('SAVEPOINT xp_settle');
  try{settleOnce(db,root,now);db.exec('RELEASE xp_settle');return true;}
  catch(error){try{db.exec('ROLLBACK TO xp_settle; RELEASE xp_settle');}catch{}console.warn('xp settle',error.message);return false;}
 }finally{settling=false;}
}
/* ---- the first settle in the background ---------------------------------------------------------------------------- */
/* The first settle over all of history (about 1 s for 100 000 sessions) is done in two steps, so that it never has a
   second thread writing to the store at the same time as the service:
   1. snapshotRows, in the worker (xp-backfill.cjs) on its own connection: the whole settle in a read transaction (a
      snapshot of the store) on TEMP copies of learning_xp and meta, which shadow the real tables on that connection.
      It writes nothing to the store; it hands back the rows to add and the new state.
   2. writeSnapshot / writeSnapshotPaced, on the service thread: those rows into the store in short transactions (about
      `budget` ms of writing, at most `chunk` rows), the state (backfilled) with the last. Paced, the service's event
      loop runs between batches, so its own writes never wait for a lock held by the backfill. (With the worker writing
      too, CI's slow disks held a service write back 109–257 ms; two writers can only take turns at the WAL lock.)
   Rows already there (answers awarded meanwhile, a run cut short) are kept; a day's reading row is replaced. A run that
   stops part way is finished by the next one: its rows are in the copy that one starts from, so nothing counts twice. */
function snapshotRows(db,root,now=Date.now()){
 db.exec('BEGIN');
 try{
  const copied=db.prepare('SELECT COALESCE(MAX(id),0) m FROM main.learning_xp').get().m;   /* the snapshot starts here */
  db.exec(`CREATE TEMP TABLE learning_xp(${LEDGER});CREATE INDEX temp.learning_xp_by_day ON learning_xp(day,grp);CREATE INDEX temp.learning_xp_by_subject ON learning_xp(subject,at);
   INSERT INTO temp.learning_xp SELECT id,kind,section,grp,ref,subject,work,points,at,day FROM main.learning_xp;
   CREATE TEMP TABLE meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);INSERT INTO temp.meta SELECT key,value FROM main.meta;`);
  if(readState(db).backfilled)return null;
  settling=true;try{settleOnce(db,root,now);}finally{settling=false;}
  return {rows:db.prepare("SELECT kind,section,grp,ref,subject,work,points,at,day FROM temp.learning_xp WHERE id>? OR kind='read' ORDER BY id").all(copied),
   state:db.prepare('SELECT value FROM temp.meta WHERE key=?').get(STATE_KEY).value};
 }finally{try{db.exec('ROLLBACK');}catch{}db.exec('DROP TABLE IF EXISTS temp.learning_xp;DROP TABLE IF EXISTS temp.meta;');}
}
let snapshotStats=null;
const round1=n=>Math.round(n*10)/10;
/* one short transaction of the rows from `at`; returns where the next one starts (rows.length when done) */
function writeBatch(db,{rows,state},at,{chunk,budget},stats){
 const cols='(kind,section,grp,ref,subject,work,points,at,day) VALUES(?,?,?,?,?,?,?,?,?)',clock=()=>performance.now();
 const put=db.prepare(`INSERT INTO main.learning_xp${cols} ON CONFLICT(ref) DO NOTHING`),set=db.prepare(`INSERT INTO main.learning_xp${cols} ON CONFLICT(ref) DO UPDATE SET points=excluded.points,at=excluded.at`);
 const asked=clock();db.exec('BEGIN IMMEDIATE');const held=clock();let i=at;
 try{
  while(i<rows.length&&i<at+chunk){const r=rows[i++];(r.kind==='read'?set:put).run(r.kind,r.section,r.grp,r.ref,r.subject,r.work,r.points,r.at,r.day);if(clock()-held>=budget)break;}
  if(i>=rows.length)db.prepare('INSERT INTO main.meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(STATE_KEY,state);
  const wrote=clock();db.exec('COMMIT');const end=clock();
  stats.batches++;stats.longestWaitMs=Math.max(stats.longestWaitMs,round1(held-asked));stats.longestWriteMs=Math.max(stats.longestWriteMs,round1(wrote-held));
  stats.longestCommitMs=Math.max(stats.longestCommitMs,round1(end-wrote));stats.longestHoldMs=Math.max(stats.longestHoldMs,round1(end-held));
 }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
 return i;
}
const newStats=rows=>({rows,batches:0,longestWaitMs:0,longestWriteMs:0,longestCommitMs:0,longestHoldMs:0});
function writeSnapshot(db,data,{chunk=250,budget=5}={}){
 const stats=newStats(data.rows.length);let i=0;do{i=writeBatch(db,data,i,{chunk,budget},stats);}while(i<data.rows.length);snapshotStats=stats;return true;
}
/* the same, a batch at a time with the event loop running in between (the service thread) */
async function writeSnapshotPaced(db,data,{chunk=250,budget=5,pause=15}={}){
 const stats=newStats(data.rows.length);let i=0;
 do{i=writeBatch(db,data,i,{chunk,budget},stats);if(i<data.rows.length)await new Promise(r=>setTimeout(r,pause));}while(i<data.rows.length);
 snapshotStats=stats;return true;
}
/* both steps on one connection, one after the other (tests, and a store without a worker) */
function settleSnapshot(db,root,now=Date.now(),opts={}){const data=snapshotRows(db,root,now);return data?writeSnapshot(db,data,opts):true;}
/* what the old interface counted: the old level's reading experience (the profile's all-time characters, minutes and
   words, leaderboard.allTimeTotals) plus every 魔力 point */
function legacyXp(db,root,now=Date.now()){
 const all=require('./leaderboard.cjs').allTimeTotals(db,new Date(now));
 const mana=has(db,'learning_mana')?db.prepare('SELECT COALESCE(SUM(points),0) m FROM learning_mana').get().m:0;
 return require('./reader-class.cjs').legacyXp(all)+Math.max(0,Number(mana)||0);
}
const totalXp=db=>db.prepare('SELECT COALESCE(SUM(points),0) n FROM learning_xp').get().n;
/* the total for leaderboard.collectStats (stats.all.xp); nothing while a settle is itself asking for the old numbers */
function forStats(db,root,now=Date.now()){if(settling)return null;try{ready(db,root,now);return totalFor(db,root,now);}catch(error){console.warn('xp total',error.message);return null;}}
/* the total every page shows. Until the first settle has gone through (it runs in the background, or it failed and will
   try again), the ledger may be partial: the old count (old level + 魔力) is the floor, so nobody is shown lower. */
function totalFor(db,root,now=Date.now()){const t=totalXp(db);if(readState(db).backfilled)return t;try{return Math.max(t,legacyXp(db,root,now));}catch{return t;}}
/* settle before reading. For the app's own store the first settle runs in the background (snapshotRows in a worker,
   writeSnapshotPaced here); the pages show totalFor's floor until it is done. Later settles only look at what is new. */
const path=require('node:path'),fs=require('node:fs');
let backfill=null,failedAt=0,lastBackfill=null;
const storeFile=root=>root?path.join(root,'data','megulit.sqlite'):'';
/* the worker's answer: {ok, rows, state}; rows null when the store was settled already */
function computeInWorker(root){
 return new Promise(resolve=>{
  let worker,answer=null;
  try{worker=new (require('node:worker_threads').Worker)(path.join(__dirname,'xp-backfill.cjs'),{workerData:{root,file:storeFile(root)}});}catch(error){console.warn('xp backfill',error.message);resolve(null);return;}
  worker.unref();worker.on('message',m=>{answer=m;});worker.on('error',error=>console.warn('xp backfill',error.message));worker.on('exit',()=>resolve(answer));
 });
}
function startBackfill(root){
 /* after a failed run, the next try waits a minute */
 if(backfill||Date.now()-failedAt<60000)return backfill;
 backfill=(async()=>{
  const answer=await computeInWorker(root);if(!answer?.ok)return false;if(!answer.rows)return true;
  /* a connection of its own for the batches: no wait for the disk on each commit (synchronous=NORMAL; the state goes
     with the last batch, and a run lost to a power cut is finished by the next one) */
  const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(storeFile(root));
  try{db.exec('PRAGMA busy_timeout=3000;PRAGMA synchronous=NORMAL');await writeSnapshotPaced(db,{rows:answer.rows,state:answer.state});lastBackfill=snapshotStats;return true;}
  finally{db.close();}
 })().catch(error=>{console.warn('xp backfill',error.message);return false;}).then(ok=>{if(!ok)failedAt=Date.now();return ok;}).finally(()=>{backfill=null;});
 return backfill;
}
function ready(db,root,now=Date.now()){
 ensure(db);if(readState(db).backfilled)return settle(db,root,now);
 if(storeFile(root)&&fs.existsSync(storeFile(root))){startBackfill(root);return false;}
 return settle(db,root,now);
}
const backfillRunning=()=>backfill;
/* the last background run's batches: rows, transactions, and the longest wait for the lock, writing, commit and hold */
const backfillStats=()=>lastBackfill;

/* A game counts as read through only on MeguLit's own record, never on the game's save (a downloaded all-CG save would
   say 100 %): at least 30 min read here, and 95 % of the script's lines either seen by MeguLit (game-read-lines) or
   counted in its reading sessions. */
function gameReadEnough(db,root,id,total){
 const r=RULES.gameDone;id=String(id||'');if(!id)return false;
 const got=db.prepare(`SELECT COALESCE(SUM(${secondsCol(db)}),0) s,COALESCE(SUM(sentences),0) n FROM reading_sessions WHERE game_id=?`).get(id);
 if(got.s<r.minSeconds)return false;
 if(Number(total)>0&&got.n>=r.ratio*Number(total))return true;
 let seen=null;try{seen=root?require('./read-progress.cjs').seenRatio(root,db,id):null;}catch{}
 return seen!=null&&seen>=r.ratio;
}
/* read_progress (bridge): award the finish once it is earned; nothing when already given or not yet earned */
function gameDoneCheck(db,root,p){if(!p?.id||!p.total)return null;ensure(db);if(db.prepare('SELECT 1 FROM learning_xp WHERE ref=?').get('gd:'+p.id))return null;if(!gameReadEnough(db,root,p.id,p.total))return null;return award(db,root,'gameDone',{id:String(p.id),total:p.total});}

/* ---- awards as they happen ---------------------------------------------------------------------------------------- */
/* kind: grammar (answer / find / practice / learned / clear), reveal, wordStatus, gameDone. Returns the gain and the
   new state, with levelUp when it crossed a level. */
function award(db,root,kind,o={},now=Date.now()){
 if(!o.presettled)ready(db,root,now);ensure(db);const t=nowSec(now),before=o.before||levelState(db,root,now),g=RULES.grammar;let gained=0,bonus=0;
 db.exec('SAVEPOINT xp_award');
 try{
  const L=ledger(db),id=`${t}-${Math.random().toString(36).slice(2,8)}`;
  if(kind==='answer'){
   const subject=`gq:${o.ref||''}:${String(o.question||'').slice(0,60)}`,repeat=o.question&&t-L.lastAt(subject)<g.repeatMinutes*60;
   const streak=Number(o.streak)||0;for(const [from,b] of g.streak)if(streak>=from)bonus=b;
   gained=L.grant({kind:'grammar',grp:'grammar',ref:'ga:'+id,subject:o.question?subject:null,want:repeat?0:g.answer+bonus,at:t});if(!gained)bonus=0;
  }
  /* an example found counts once per lesson and sentence; a practice round once per lesson and day */
  else if(kind==='find')gained=L.grant({kind:'grammar',grp:'grammar',ref:`gf:${o.ref||''}:${String(o.question||'').slice(0,80)||dayOf(t)}`,want:g.find,at:t});
  else if(kind==='practice')gained=L.grant({kind:'grammar',grp:'grammar',ref:`gp:${o.ref||''}:${dayOf(t)}`,want:g.practice,at:t});
  else if(kind==='learned'){gained=L.grant({kind:'grammarLearned',ref:'gl:'+o.ref,want:g.learned,at:t});if(gained)gained+=firstTime(L,'grammar',t);}
  /* a stage (level and group, grammar.js) cleared counts once, within the grammar day's cap */
  else if(kind==='clear')gained=L.grant({kind:'grammarClear',grp:'grammar',ref:'gc:'+o.ref,want:g.clear,at:t});
  else if(kind==='reveal')gained=L.grant({kind:'reveal',grp:'reveal',ref:'tr:'+id,want:RULES.reveal.xp,at:t,work:o.gameId?'game:'+o.gameId:null});
  else if(kind==='wordStatus'){const from=Math.max(0,Number(o.from)||0),to=Math.min(4,Number(o.to)||0),w=db.prepare('SELECT spelling,reading FROM vocabulary WHERE id=?').get(Number(o.id)),key=w?wordKey(w):String(o.id);
   for(let s=from+1;s<=to;s++)gained+=L.grant({kind:'wordStatus',grp:'wordStatus',ref:`ws:${key}:${s}`,subject:'word:'+o.id,want:RULES.wordStatus.xp,at:t});}
  else if(kind==='gameDone'){if(gameReadEnough(db,root,o.id,o.total))gained=L.grant({kind:'gameDone',ref:'gd:'+o.id,want:RULES.gameDone.xp,at:t,work:'game:'+o.id});if(gained)gained+=firstTime(L,'finish',t);}
  else throw Error('INVALID_XP_KIND');
  db.exec('RELEASE xp_award');
 }catch(error){try{db.exec('ROLLBACK TO xp_award; RELEASE xp_award');}catch{}throw error;}
 /* what else this action brought (a collected line, a first time) is settled right away and counted in the gain */
 const after=state(db,root,{now});
 return {...after,gained:Math.max(gained,after.total-before.total),bonus,levelUp:after.level>before.level};
}

/* ---- reading the state -------------------------------------------------------------------------------------------- */
function levelState(db,root,now=Date.now()){
 const rc=require('./reader-class.cjs'),element=root?rc.read(root).element:'',xp=totalFor(db,root,now);
 return {element,...rc.readerLevel({xp},element),total:xp};
}
/* the level, today's experience (by section), and the given section's own today */
function state(db,root,{section='',now=Date.now()}={}){
 ready(db,root,now);ensure(db);const t=nowSec(now),today=dayOf(t),out=levelState(db,root,now);
 /* the one-time carry-over is part of the level, never of a day's experience */
 const by={};for(const r of db.prepare("SELECT section,SUM(points) n FROM learning_xp WHERE day=? AND kind<>'carry' GROUP BY section").all(today))by[r.section]=r.n;
 out.today=Object.values(by).reduce((a,b)=>a+b,0);out.todayBy=by;if(section)out.section={id:section,today:by[section==='insights'?'insights':section]||0,...sectionContext(db,root,section,t)};
 return out;
}
/* what each learning tab shows next to the level: its own progress, in its own terms */
const PRIMARY={review:'anki',kana:'kana',grammar:'grammar',words:'wordStatus',sentences:'sentence',dictionary:'lookup',insights:'word'};
function sectionContext(db,root,section,t){
 const today=dayOf(t),from=dayStart(today),n=(sql,...a)=>{try{return Number(db.prepare(sql).get(...a)?.n)||0;}catch{return 0;}},c={};
 if(section==='review'){c.reviewed=n('SELECT COUNT(*) n FROM anki_review_events WHERE reviewed_at>=?',from)+n('SELECT COUNT(*) n FROM review_events WHERE reviewed_at>=?',from);}
 else if(section==='kana'){let m={};try{m=root?require('./kana.cjs').read(root).mastery:{};}catch{}const hira=KANA_ROWS.join('')+'ん',kata=katakana(hira);
  c.hira=[...hira].filter(k=>m[k]>=3).length;c.kata=[...kata].filter(k=>m[k]>=3).length;c.of=[...hira].length;}
 else if(section==='grammar'){c.learned=n('SELECT COUNT(*) n FROM grammar_progress WHERE learned_at IS NOT NULL');}
 else if(section==='words'){c.mastered=n('SELECT COUNT(*) n FROM vocabulary WHERE status>=3');c.steps=n("SELECT COUNT(*) n FROM learning_xp WHERE kind='wordStatus' AND day=?",today);}
 else if(section==='insights'){c.collected=n("SELECT COUNT(*) n FROM learning_xp WHERE kind='insight'");}
 else if(section==='sentences'){c.sentences=n('SELECT COUNT(*) n FROM saved_sentences');}
 else if(section==='dictionary'){c.lookups=n('SELECT COUNT(*) n FROM lookup_events WHERE occurred_at>=?',from);}
 const grp=PRIMARY[section];if(grp){c.cap=RULES[grp].daily;c.capped=n('SELECT COALESCE(SUM(points),0) n FROM learning_xp WHERE day=? AND grp=?',today,grp)>=c.cap;}
 return c;
}
/* experience a game or a book brought */
function workXp(db,root,works){ready(db,root);ensure(db);const q=db.prepare('SELECT COALESCE(SUM(points),0) n FROM learning_xp WHERE work=?');return Object.fromEntries((works||[]).map(w=>[w,q.get(String(w)).n]));}
/* experience each game reading session brought: its share of its game's reading that day */
function sessionXp(db,root,ids){
 ready(db,root);ensure(db);const list=(ids||[]).map(Number).filter(Number.isSafeInteger).slice(0,500);if(!list.length)return {};
 const col=secondsCol(db),rows=db.prepare(`SELECT id,game_id,date(started_at,'unixepoch','localtime') day,${col} s,characters c FROM reading_sessions WHERE id IN (${list.map(()=>'?').join(',')})`).all(...list);
 const dayTotal=db.prepare(`SELECT SUM(${col}) s,SUM(characters) c FROM reading_sessions WHERE game_id IS ? AND date(started_at,'unixepoch','localtime')=? AND started_at>=?`),row=db.prepare('SELECT points FROM learning_xp WHERE ref=?');
 const raw=(s,c)=>s/60*RULES.read.xpPerMinute+c/RULES.read.charsPerXp,out={};
 for(const r of rows){const pts=row.get(`rd:${r.day}:game:${r.game_id||''}`)?.points||0,all=dayTotal.get(r.game_id,r.day,dayStart(r.day)-86400),whole=raw(all.s||0,all.c||0);out[r.id]=whole?Math.round(pts*raw(r.s,r.c)/whole):0;}
 return out;
}
/* the 成长 page: today and this week by section and kind, recent level-ups, and the table of how to earn */
function growth(db,root,{now=Date.now()}={}){
 const s=state(db,root,{now}),t=nowSec(now),d=new Date(t*1000);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);
 const week=dayOf(Math.floor(d.getTime()/1000)),rc=require('./reader-class.cjs');
 const sum=(from)=>db.prepare("SELECT section,kind,SUM(points) n FROM learning_xp WHERE day>=? AND points>0 AND kind<>'carry' GROUP BY section,kind ORDER BY n DESC").all(from);
 const ups=[];let run=0,level=1;
 /* levels the carry-over alone reached are not shown as level-ups of that day */
 for(const r of db.prepare('SELECT at,points,kind FROM learning_xp WHERE points>0 ORDER BY at,id').iterate()){run+=r.points;const l=rc.readerLevel({xp:run},s.element).level;if(l>level){if(r.kind!=='carry')ups.push({level:l,at:r.at});level=l;}}
 /* Match activityCells: 53 calendar weeks starting on Sunday, through today. */
 const days=[];for(let i=52*7+new Date(t*1000).getDay();i>=0;i--){const x=new Date(t*1000);x.setHours(12,0,0,0);x.setDate(x.getDate()-i);days.push(dayOf(Math.floor(x.getTime()/1000)));}
 const perDay=new Map(db.prepare("SELECT day,SUM(points) n FROM learning_xp WHERE day>=? AND kind<>'carry' GROUP BY day").all(days[0]).map(r=>[r.day,r.n]));
 return {...s,todayRows:sum(dayOf(t)),weekRows:sum(week),levelUps:ups.slice(-8).reverse(),days:days.map(day=>({day,xp:perDay.get(day)||0})),rules:RULES};
}
module.exports={ensure,settle,settleSnapshot,snapshotRows,writeSnapshot,writeSnapshotPaced,snapshotStats:()=>snapshotStats,ready,backfillRunning,backfillStats,totalFor,forStats,award,levelState,gameDoneCheck,gameReadEnough,state,growth,workXp,sessionXp,legacyXp,totalXp,dayReadingXp,tiered,dayOf,KANA_ROWS};
