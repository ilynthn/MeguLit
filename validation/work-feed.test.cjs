// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { publicFeed } = require('../services/detail-activity.cjs');
test('作品动态只显示本作品的公开读者和公告，不把排行或本地记录当动态', async () => {
  const options = { readers:async()=>({recent:[{name:'A',title:'Sky'},{name:'B',title:'Sky II'}]}),
    updates:async()=>[{date:'2026-01-04',text:'1.0.0：Sky。'},{date:'2026-01-03',text:'Skyrim'}],
    fetch:async url=>{assert.match(url,/\/app\/42\//);return new Response('<item><title><![CDATA[Sale &amp; news]]></title><pubDate>Thu, 01 Jan 2026 01:00:00 GMT</pubDate><link>https://evil.invalid</link></item>');}};
  const data=await publicFeed('Sky','42','zh',options);
  assert.deepEqual(data.readers,['A']);
  assert.deepEqual(data.items.map(i=>i.text),['1.0.0：Sky。','Sale & news']);
  assert.ok(!JSON.stringify(data).includes('evil.invalid'));
  const old=await publicFeed('Sky','','zh',{...options,readers:async()=>({entries:[{name:'A',value:9}]})});
  assert.equal(old.readers,null);
  assert.equal(old.items.length,1);
});

test('近期动态按真实阅读时间排序，只公开允许分享的公开账号', async t=>{
  const { DatabaseSync }=require('node:sqlite');
  const { leaderboardGet }=await import('../relay/src/worker.js');
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`CREATE TABLE rate_limits(bucket TEXT PRIMARY KEY,count INTEGER,reset_at INTEGER);
   CREATE TABLE leaderboard_users(id_hash INTEGER,name TEXT, share_games INTEGER);
   CREATE TABLE profiles(id_hash INTEGER,public INTEGER,hidden INTEGER);
   CREATE TABLE leaderboard_games(id_hash INTEGER,title TEXT,characters INTEGER,last_at INTEGER);`);
  const now=new Date(), stamp=Math.floor(+now/1000);
  for (let i=1;i<=6;i++) {
    db.prepare('INSERT INTO leaderboard_users VALUES(?,?,?)').run(i,'User'+i, i===2?0:1);
    db.prepare('INSERT INTO profiles VALUES(?,?,?)').run(i,i===3?0:1,i===4?1:0);
    db.prepare('INSERT INTO leaderboard_games VALUES(?,?,?,?)').run(i,'Sky',200-i,i===5?1:stamp-10+i);
  }
  const DB={prepare:sql=>({bind:(...a)=>({all:()=>({results:db.prepare(sql).all(...a)}),first:()=>db.prepare(sql).get(...a),run:()=>db.prepare(sql).run(...a)})})};
  const r=await leaderboardGet(new URL('https://example.org/api/leaderboard?metric=games&recent=1'),{DB},'test',now);
  assert.deepEqual(await r.json(),{recent:[{title:'Sky',name:'User6'},{title:'Sky',name:'User1'}]});
});
