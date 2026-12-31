// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function period(range='month',date=key(new Date())){
 if(!['year','month','week','day'].includes(range)||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('INVALID_STATISTICS_RANGE');
 const [y,m,d]=date.split('-').map(Number),anchor=new Date(y,m-1,d);
 if(key(anchor)!==date||y<1970||y>2200)throw Error('INVALID_STATISTICS_RANGE');
 const start=new Date(anchor),end=new Date(anchor);
 if(range==='year'){start.setMonth(0,1);end.setFullYear(y+1,0,1);}
 else if(range==='month'){start.setDate(1);end.setMonth(m,1);}
 else if(range==='week'){start.setDate(d-(start.getDay()+6)%7);end.setTime(start.getTime());end.setDate(end.getDate()+7);}
 else end.setDate(d+1);
 const buckets=[];for(const at=new Date(start);at<end;){const day=key(at),slot=range==='year'?day.slice(0,7):range==='day'?day+'T'+String(at.getHours()).padStart(2,'0'):day;buckets.push({day:slot,seconds:0,characters:0,sentences:0,lookups:0});if(range==='year')at.setMonth(at.getMonth()+1);else if(range==='day')at.setHours(at.getHours()+1);else at.setDate(at.getDate()+1);}
 return {range,date,start:key(start),end:key(new Date(end.getTime()-1)),from:Math.floor(start/1000),until:Math.floor(end/1000),buckets};
}
/* studyLanguage: only what was read, looked up and saved in that language (services/learning-language.cjs) */
function statistics(db,request={}){
 const lib=require('./learning-language.cjs'),language=lib.valid(request.studyLanguage);if(language)lib.install(db);
 const only=expression=>language?` AND ${expression}='${language}'`:'',bookOf=id=>`learning_book((SELECT languages FROM novels WHERE id=${id}))`;
 const inSession=(alias='')=>only(`learning_text(${alias}original,'')`),inBook=(id='novel_id')=>only(bookOf(id)),inLookup=(alias='')=>only(lib.ofLookup(alias)),inWord=only('learning_word(original)');
 const p=period(request.range,request.date),format=p.range==='year'?'%Y-%m':p.range==='day'?'%Y-%m-%dT%H':'%Y-%m-%d',byDay=new Map(p.buckets.map(r=>[r.day,r]));
 const rows=db.prepare(`SELECT strftime('${format}',started_at,'unixepoch','localtime') day,SUM(active_seconds) seconds,SUM(characters) characters,SUM(sentences) sentences FROM visible_reading_sessions WHERE started_at>=? AND started_at<?${inSession()} GROUP BY day`).all(p.from,p.until);
 for(const row of rows)if(byDay.has(row.day))Object.assign(byDay.get(row.day),row);
 for(const row of db.prepare(`SELECT strftime('${format}',occurred_at,'unixepoch','localtime') day,SUM(seconds) seconds,SUM(characters) characters FROM novel_events WHERE occurred_at>=? AND occurred_at<?${inBook()} GROUP BY day`).all(p.from,p.until)){const slot=byDay.get(row.day);if(slot){slot.seconds+=row.seconds||0;slot.characters+=row.characters||0;}}
 for(const row of db.prepare(`SELECT strftime('${format}',read_at,'unixepoch','localtime') day,COUNT(*) sentences FROM novel_reading_dialogue WHERE read_at>=? AND read_at<?${inBook('(SELECT novel_id FROM novel_reading_sessions WHERE id=session_id)')} GROUP BY day`).all(p.from,p.until)){const slot=byDay.get(row.day);if(slot)slot.sentences+=row.sentences;}
 for(const row of db.prepare(`SELECT strftime('${format}',occurred_at,'unixepoch','localtime') day,COUNT(*) lookups FROM visible_lookup_events WHERE occurred_at>=? AND occurred_at<?${inLookup()} GROUP BY day`).all(p.from,p.until))if(byDay.has(row.day))byDay.get(row.day).lookups=row.lookups;
 const games=db.prepare(`SELECT g.id,COALESCE(g.title,'—') title,SUM(r.active_seconds) readingSeconds,SUM(r.characters) characters,SUM(r.sentences) sentences FROM visible_reading_sessions r LEFT JOIN games g ON g.id=r.game_id WHERE r.started_at>=? AND r.started_at<?${inSession('r.')} GROUP BY r.game_id ORDER BY readingSeconds DESC,characters DESC`).all(p.from,p.until);
 const novels=db.prepare(`SELECT n.id,n.title,COALESCE(n.author,'') author,SUM(e.seconds) seconds,SUM(e.characters) characters FROM novel_events e JOIN novels n ON n.id=e.novel_id WHERE e.occurred_at>=? AND e.occurred_at<?${inBook('e.novel_id')} GROUP BY n.id ORDER BY seconds DESC`).all(p.from,p.until);
 const totals=p.buckets.reduce((a,r)=>{for(const k of ['seconds','characters','sentences','lookups'])a[k]+=r[k]||0;return a;},{seconds:0,characters:0,sentences:0,lookups:0});
 const remote=db.prepare(`SELECT book_id,title,day,SUM(seconds) seconds,SUM(characters) characters,SUM(sentences) sentences FROM novel_reading_days WHERE device!='' AND day>=? AND day<=?${inBook('book_id')} GROUP BY book_id,day`).all(p.start,p.end);
 const works=new Map(novels.map(n=>[n.id,n]));
 for(const r of remote){
  const work=works.get(r.book_id)||{id:r.book_id,title:r.title,author:'',seconds:0,characters:0};
  work.seconds+=r.seconds;work.characters+=r.characters;works.set(work.id,work);
  const slot=byDay.get(p.range==='year'?r.day.slice(0,7):r.day);
  for(const field of ['seconds','characters','sentences']){totals[field]+=r[field];if(slot)slot[field]+=r[field];}
 }
 const last=db.prepare(`SELECT date(MAX(at),'unixepoch','localtime') day FROM (
  SELECT MAX(started_at) at FROM visible_reading_sessions WHERE started_at>=? AND started_at<?${inSession()}
  UNION ALL SELECT MAX(occurred_at) FROM novel_events WHERE occurred_at>=? AND occurred_at<? AND seconds>0${inBook()}
 )`).get(p.from,p.until,p.from,p.until).day||'';
 /* v1.0.5 统计页：分时、星期、常查的词、新收录的词与例句 */
 const hours=Array(24).fill(0),weekdays=Array(7).fill(0);
 for(const row of db.prepare(`SELECT CAST(strftime('%H',occurred_at,'unixepoch','localtime') AS INTEGER) h,CAST(strftime('%w',occurred_at,'unixepoch','localtime') AS INTEGER) w,SUM(seconds) s FROM novel_events WHERE occurred_at>=? AND occurred_at<?${inBook()} GROUP BY h,w`).all(p.from,p.until)){hours[row.h]+=row.s||0;weekdays[row.w]+=row.s||0;}
 for(const row of db.prepare(`SELECT CAST(strftime('%H',started_at,'unixepoch','localtime') AS INTEGER) h,CAST(strftime('%w',started_at,'unixepoch','localtime') AS INTEGER) w,SUM(active_seconds) s FROM visible_reading_sessions WHERE started_at>=? AND started_at<?${inSession()} GROUP BY h,w`).all(p.from,p.until)){hours[row.h]+=row.s||0;weekdays[row.w]+=row.s||0;}
 const {bookIdOf,bookTitleOf}=require('./learning-books.cjs');
 const topLookups=db.prepare(`SELECT l.surface,COUNT(*) count,(SELECT COALESCE(n.title,${bookTitleOf('x.')},g.title) FROM visible_lookup_events x
  LEFT JOIN games g ON g.id=x.game_id LEFT JOIN novels n ON n.id=${bookIdOf('x.')}
  WHERE x.surface=l.surface AND x.occurred_at>=? AND x.occurred_at<? GROUP BY x.game_id,${bookIdOf('x.')} ORDER BY COUNT(*) DESC LIMIT 1) title
  FROM visible_lookup_events l WHERE l.occurred_at>=? AND l.occurred_at<? AND l.surface IS NOT NULL AND l.surface!=''${inLookup('l.')}
  GROUP BY l.surface ORDER BY count DESC,MAX(l.occurred_at) DESC LIMIT 12`).all(p.from,p.until,p.from,p.until);
 const distinctLookups=db.prepare(`SELECT COUNT(DISTINCT surface) n FROM visible_lookup_events WHERE occurred_at>=? AND occurred_at<?${inLookup()}`).get(p.from,p.until).n||0;
 for(const row of db.prepare(`SELECT strftime('${format}',created_at,'unixepoch','localtime') day,COUNT(*) n FROM visible_vocabulary WHERE created_at>=? AND created_at<?${inWord} GROUP BY day`).all(p.from,p.until))if(byDay.has(row.day))byDay.get(row.day).newWords=row.n;
 const newWords=db.prepare(`SELECT COUNT(*) n FROM visible_vocabulary WHERE created_at>=? AND created_at<?${inWord}`).get(p.from,p.until).n||0;
 const examples=db.prepare(`SELECT COUNT(*) n FROM visible_examples WHERE created_at>=? AND created_at<?${only('learning_word((SELECT v.original FROM vocabulary v WHERE v.id=word_id))')}`).get(p.from,p.until).n||0;
 let lastDay=last;
 for(const r of remote){
  if(r.seconds>0 && r.day>lastDay)lastDay=r.day;
  weekdays[new Date(r.day+'T12:00:00').getDay()]+=r.seconds;
 }
 const {buckets,from,until,...selection}=p;return {period:selection,buckets,games,novels:[...works.values()].sort((a,b)=>b.seconds-a.seconds),totals,last:lastDay,hours,weekdays,topLookups,distinctLookups,newWords,examples};
}
module.exports={period,statistics};
