// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* 历史 → 对话 (docs/perf-baseline.md, page.dialogue: 0.8-2.8 s for 1000 lines): each shown line looked its translation up in
   saved_sentences and examples by text, and with no index on text every look-up read the whole table (and prepared both
   statements again). The look-ups now use text indexes and are prepared once per page; the translation each line shows is
   the same one as before. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');

function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-dialogue-speed-'));process.env.MEGULIT_ROOT=root;
 const db=require('../services/store.cjs').openStore(root);t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
 db.prepare("INSERT INTO games(id,title) VALUES('g1','ATRI'),('g2','千恋＊万花')").run();return {root,db};
}
const view=require('../services/history-view.cjs');

test('each history line shows the same translation as before, found through the text indexes',t=>{
 const {root,db}=fixture(t);
 const e=db.prepare('INSERT INTO reading_events(game_id,text,read_at,original) VALUES(?,?,?,?)');
 e.run('g1','おはよう。',100,'{}');e.run('g1','また明日。',101,'{}');e.run('g2','おはよう。',102,'{}');e.run('g1','自分の訳。',103,JSON.stringify({translation:'自己的译文'}));e.run('g1','訳なし。',104,'{}');
 const s=db.prepare('INSERT INTO saved_sentences(game_id,text,translation,created_at,original) VALUES(?,?,?,?,?)');
 s.run('g1','おはよう。','早上好（收藏）',1,'{}');s.run('g1','おはよう。','第二条收藏',2,'{}');
 const w=db.prepare("INSERT INTO vocabulary(spelling,reading,definitions,created_at,original) VALUES('明日','あした','[]',1,'{}')").run().lastInsertRowid;
 const x=db.prepare('INSERT INTO examples(word_id,game_id,text,translation,original) VALUES(?,?,?,?,?)');
 x.run(w,'g1','また明日。','','{}');x.run(w,'g1','また明日。','明天见','{}');x.run(w,'g2','おはよう。','早（另一部作品的例句）','{}');
 const shown=Object.fromEntries(view.dialogue(db,root).map(r=>[r.game_id+' '+r.text,r.translation]));
 assert.deepEqual(shown,{
  'g1 おはよう。':'早上好（收藏）',/* the first saved sentence of the same game, before examples */
  'g1 また明日。':'明天见',/* an empty translation is passed over */
  'g2 おはよう。':'早（另一部作品的例句）',/* only the line's own game */
  'g1 自分の訳。':'自己的译文',/* the line's own translation first */
  'g1 訳なし。':''});
 for(const table of ['saved_sentences','examples']){
  const plan=db.prepare(`EXPLAIN QUERY PLAN SELECT translation FROM ${table} WHERE text=? AND game_id IS ?`).all('x','g1').map(r=>r.detail).join(' | ');
  assert.match(plan,/USING INDEX \w+_by_text/,table+' is looked up by its text index: '+plan);
 }
});

test('a page of history lines prepares the translation look-ups once, not twice per line',t=>{
 const {root,db}=fixture(t);
 const e=db.prepare('INSERT INTO reading_events(game_id,text,read_at,original) VALUES(?,?,?,?)');for(let i=0;i<50;i++)e.run('g1','行'+i,i,'{}');
 const real=db.prepare.bind(db);let prepared=0;db.prepare=sql=>{if(/SELECT translation FROM (saved_sentences|examples)/.test(sql))prepared++;return real(sql);};
 assert.equal(view.dialogue(db,root).length,50);
 assert.equal(prepared,2);
});
