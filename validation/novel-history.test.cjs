// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const history = require('../services/history-view.cjs');
const { kinds, RECORD_CAP } = require('../services/account.cjs');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-book-history-'));
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const add = db.prepare('INSERT INTO novels(id,title,local_path,languages,added_at) VALUES(?,?,?,?,?)');
  add.run('novel-aaaaaaaaaaaaaaaa', 'Test novel', 'fixture.epub', 'ja', 1);
  add.run('novel-bbbbbbbbbbbbbbbb', 'Test PDF', 'fixture.pdf', 'zh', 1);
  const now = Math.floor(Date.now() / 1000);
  return { root, db, now, call: (action, data) => dispatch({ action, ...data }, { root, db }) };
}

test('文库历史合并会话与台词，重试去重，保留旧记录和续读位置', async t => {
  const { root, db, now, call } = fixture(t);
  const id = 'novel-aaaaaaaaaaaaaaaa', pdf = 'novel-bbbbbbbbbbbbbbbb';
  db.prepare("INSERT INTO games(id,title) VALUES('game','Test game')").run();
  db.prepare("INSERT INTO reading_sessions(game_id,started_at,active_seconds) VALUES('game',?,5)").run(now - 60);
  db.prepare("INSERT INTO reading_events(game_id,text,read_at,original) VALUES('game','ゲーム',?,'{}')").run(now - 60);
  await call('novel_event', { id, seconds: 19 });
  const sessionId = '1'.repeat(32);
  const position = { chapterIdx: 2, charOffset: 870, page: 4, percent: .35 };
  const historyBatch = { sessionId, sequence: 1, startedAt: now - 15, endedAt: now, progress: position,
    passages: [{ key: '2:1:0', text: '文'.repeat(799) + '𠮷' + '末尾', ...position }] };
  await call('novel_event', { id, seconds: 12, characters: 40, history: historyBatch });
  assert.equal((await call('novel_event', { id, seconds: 12, characters: 40, history: historyBatch })).duplicate, true);
  await call('novel_event', { id, seconds: 2, history: { ...historyBatch, sequence: 2,
    passages: [{ key: '2:1:0', text: '文'.repeat(799), translation: '已加载译文', ...position }] } });
  await call('novel_event', { id: pdf, seconds: 9, history: { sessionId: '2'.repeat(32), sequence: 1,
    startedAt: now - 10, endedAt: now, progress: { page: 8, percent: .2 }, passages: [] } });
  const rows = history.sessions(db, root, true);
  assert.equal(history.sessions(db).length, 1, 'legacy callers keep the game-only contract');
  assert.equal(rows.find(r => r.legacy).active_seconds, 19);
  const novel = rows.find(r => r.id === sessionId);
  assert.deepEqual([novel.active_seconds, novel.characters, novel.sentences, novel.chapter_idx, novel.char_offset, novel.page], [14, 40, 1, 2, 870, 4]);
  const pdfRow = rows.find(row => row.book_id === pdf);
  assert.deepEqual([pdfRow.format, pdfRow.active_seconds, pdfRow.page, pdfRow.sentences], ['pdf', 9, 8, 0]);
  assert.equal(db.prepare('SELECT SUM(seconds) total FROM novel_events WHERE novel_id=?').get(id).total, 33);

  const lines = history.dialogue(db, root, true);
  const excerpt = lines.find(row => row.book_id === id);
  assert.equal(excerpt.text.length, 799, 'hard bounds preserve UTF-16 pairs');
  assert.equal(excerpt.translation, '已加载译文');
  assert.equal(lines.some(row => row.book_id === pdf), false, 'scanned pages have time and progress without fabricated text');
  assert.equal(lines.find(row => row.game_id === 'game').text, 'ゲーム');
  const { historyHTML } = await import('../web/history-view.js');
  const html = historyHTML(lines, { mode: 'dialogue', locale: 'zh', text: {}, esc: String,
    games: [], datetime: () => '', empty: () => '' });
  assert(html.includes('data-history-book="' + id + '"'));
  assert.equal((html.match(/data-history-id=/g) || []).length, 1, 'only game dialogue asks the history translator for missing text');

  const context={deviceId: () => 'test-device-01'};
  const uploaded = [...kinds.reading.collect(db, root, context).values()];
  assert.equal(uploaded.length, 1);
  assert.equal(kinds['novel-reading'].collect(db,root,context).size,0,'legacy paragraph counts are local only');
  assert(Buffer.byteLength(JSON.stringify(uploaded[0])) <= RECORD_CAP.reading);
  assert(!JSON.stringify(uploaded).includes('已加载译文'));
  db.prepare('DELETE FROM novels WHERE id=?').run(id);
  const removed = history.dialogue(db, root, true).find(row => row.book_id === id);
  assert.deepEqual([removed.title, removed.available], ['Test novel', 0], 'history survives removing its book');
});

test('双语阅读沿用日语原版书籍，独立显示并加载配对版本的大封面', async t => {
  const { root, db, now, call } = fixture(t);
  const original = 'novel-aaaaaaaaaaaaaaaa', translation = 'novel-cccccccccccccccc';
  const pdf = 'novel-bbbbbbbbbbbbbbbb';
  db.prepare("UPDATE novels SET title=?,author='测试作者',local_path='fixture.txt' WHERE id=?").run('夕凪の図書館', original);
  db.prepare("INSERT INTO novels(id,title,author,local_path,languages,original,added_at,cover) VALUES(?,?,'测试作者','translated.epub','zh',?,1,'cover.png')")
    .run(translation, '夕凪图书馆', JSON.stringify({ originalTitle: '夕凪の図書館' }));
  const assets = path.join(root, 'data', 'novel-assets');
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=', 'base64');
  const savedCover = Buffer.concat([image, Buffer.alloc(200000)]);
  fs.mkdirSync(path.join(assets, translation), { recursive: true });
  fs.writeFileSync(path.join(assets, translation, 'cover.png'), savedCover);
  const library = require('../services/novel/library.cjs');
  const expectedCover = 'data:image/png;base64,' + savedCover.toString('base64');
  assert(library.shelf(db, root).books.find(book => book.id === original).cover === expectedCover, 'bookshelf cover');
  assert(library.detail(db, root, original).book.cover === expectedCover, 'reader cover');
  assert((await call('novel_history_cover', { id: original })).cover === expectedCover, 'history cover exceeds the old inline limit');
  fs.mkdirSync(path.join(assets, original), { recursive: true });
  fs.writeFileSync(path.join(assets, original, 'cover.png'), image);
  db.prepare("UPDATE novels SET cover='cover.png' WHERE id=?").run(original);
  assert.equal((await call('novel_history_cover', { id: original })).cover, 'data:image/png;base64,' + image.toString('base64'));

  for (const [id, key, bilingual, offset] of [[original, '1', false, 31], [original, '2', true, 30],
    [original, '3', true, 28], [translation, '4', true, 26], [pdf, '5', true, 24]]) {
    await call('novel_event', { id, seconds: 2, history: {
      sessionId: key.repeat(32), sequence: 1, startedAt: now - offset, endedAt: now - offset + 2, bilingual,
      passages: key === '3' ? [{ key: '0:1:0', text: '図書館に着いた。', translation: '到了图书馆。' }] : []
    } });
  }
  db.prepare('UPDATE novel_reading_sessions SET bilingual=NULL WHERE id=?').run('3'.repeat(32));
  const sessionRows = history.sessions(db, root, true);
  const bookRows = sessionRows.filter(row => row.book_id === original);
  assert.deepEqual(bookRows.map(row => [row.title, row.bilingual]), [
    ['夕凪の図書館', 1], ['夕凪の図書館', 1], ['夕凪の図書館', 0]
  ]);
  assert(sessionRows.filter(row => row.book_id !== original).every(row => row.bilingual === 0));
  const { historyHTML } = await import('../web/history-view.js');
  const context = { locale: 'zh', text: {}, esc: String, number: String, duration: String, datetime: String,
    icon: () => '', games: [], empty: () => '' };
  const sessions = historyHTML(bookRows, { ...context, mode: 'sessions' });
  assert.equal((sessions.match(/data-history-book=/g) || []).length, 2, 'single-language and bilingual sessions have separate entries');
  assert.equal((sessions.match(/data-book-cover=/g) || []).length, 2);
  assert.match(sessions, /双语阅读 · 日语原版/);
  const dialogue = historyHTML(history.dialogue(db, root, true), { ...context, mode: 'dialogue' });
  assert.match(dialogue, /双语阅读 · 日语原版/);
  assert.match(dialogue, /<p lang="ja" class="dialogue-source">図書館に着いた。/);
  assert.match(dialogue, /到了图书馆。/);
});

test('前台停留按同一阅读速度采样，快翻、回翻、长时间挂机和系统挂起不会增加读过的字数', async () => {
  const {createPassageSampler,createReadingClock}=await import('../web/novel-reader-controls.js');
  const sampler=createPassageSampler(), clock=createReadingClock();
  const known=new Set(), history={room:()=>true,seen:key=>known.has(key),passage:r=>{
    if(known.has(r.key))return false;known.add(r.key);return true;
  }};
  const sentence={key:'1',text:'文'.repeat(24)};
  for(let page=0;page<12;page++)assert.equal(sampler.observe(page,page*50),false);
  const page=12;
  const rows=[sentence][Symbol.iterator]();
  sampler.observe(page,1000);
  sampler.observe(page,2000);sampler.drain(history,rows);
  assert.equal(known.size,0);
  sampler.observe(page,3000);sampler.drain(history,rows);
  assert.equal(known.size,1);
  sampler.observe(page,4000);sampler.drain(history,[sentence][Symbol.iterator]());
  assert.equal(known.size,1);
  let active=clock.sample(page,0);
  for(let i=1;i<=240;i++)active+=clock.sample(page,i*1000);
  assert.equal(active,180000);
  assert.equal(clock.sample(page,400000),0);
  clock.sample(null,401000);
  assert.equal(clock.sample(13,500000),0);
});

test('长篇连续阅读的每日同步体积按天增长，扫描页和关闭历史不生成正文', async t=>{
  const {root,db,call,now}=fixture(t);
  const id='novel-aaaaaaaaaaaaaaaa',pdf='novel-bbbbbbbbbbbbbbbb';
  const midnight=new Date(now*1000);midnight.setHours(0,0,0,0);
  const split=Math.floor(+midnight/1000)-86400, start=split-720;
  const sessionId='7'.repeat(32);
  for(let i=0;i<120;i++){
    const ended=start+(i+1)*12;
    const passages=Array.from({length:12},(_,j)=>({key:`0:${i}:${j}`,text:'本を読む。',readAt:ended}));
    const request={id,seconds:12,history:{measured:true,sessionId,sequence:i+1,startedAt:start,endedAt:ended,passages}};
    await call('novel_event',request);
    await call('novel_event',request);
  }
  await call('novel_event',{id:pdf,seconds:16,history:{measured:true,sessionId:'8'.repeat(32),sequence:1,
    startedAt:split,endedAt:split+16,passages:[],progress:{page:50}}});
  const ctx={deviceId:()=>'fictional-pc'};
  const reading=kinds['novel-reading'];
  const summaries=[...reading.collect(db,root,ctx).values()];
  assert.equal(summaries.length,3);
  assert.equal(kinds.reading.collect(db,root,ctx).size,0);
  const books=summaries.filter(s=>s.bookId===id);
  for(const [field,total] of Object.entries({seconds:1440,characters:7200,sentences:1440,sessions:1}))
    assert.equal(books.reduce((n,r)=>n+r[field],0),total);
  assert(summaries.every(r=>Buffer.byteLength(JSON.stringify(r))<RECORD_CAP['novel-reading']));
  const scan=summaries.find(r=>r.bookId===pdf);
  assert.deepEqual([scan.seconds,scan.characters,scan.sentences],[16,0,0]);
  fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
  fs.writeFileSync(path.join(root,'data','config','native-preferences.json'),'{"history_enabled":false}');
  await call('novel_event',{id,seconds:12,history:{measured:true,sessionId:'9'.repeat(32),sequence:1,
    startedAt:start,endedAt:split,passages:[{key:'0:0',text:'本を読む。'}]}});
  assert.deepEqual([...reading.collect(db,root,ctx).values()],summaries);
});

test('关闭历史后保留书籍计时，但台词和新会话不会进入历史', async t => {
  const { root, db, call } = fixture(t);
  const id = 'novel-bbbbbbbbbbbbbbbb';
  const pref = path.join(root, 'data', 'config', 'native-preferences.json');
  fs.mkdirSync(path.dirname(pref), { recursive: true });
  fs.writeFileSync(pref, '{"history_enabled":false}');
  assert.equal((await call('novel_history_status', {})).enabled, false);
  const args = { id, seconds: 8, history: { sessionId: '3'.repeat(32), sequence: 1,
    passages: [{ key: '0:1:0', text: 'Private body' }] } };
  await call('novel_event', args);
  await call('novel_event', args);
  assert.equal(db.prepare('SELECT SUM(seconds) total FROM novel_events').get().total, 8);
  assert.deepEqual(history.sessions(db, root, true), []);
  assert.deepEqual(history.dialogue(db, root, true), []);
});

test('按完整原句采集，跳过超长无断句原文，分批失败后使用相同序号重试', async () => {
  const { createNovelHistory, historySentences } = await import('../web/novel-reader-controls.js');
  const full = '「短い文！」次の行です。最後𠮷';
  const parts = [...historySentences('文'.repeat(1000) + '。' + full)];
  assert.deepEqual(parts.map(p => p.text), ['「短い文！」','次の行です。','最後𠮷']);
  assert.equal(parts[0].start,1001);
  const sent = [];
  const tracker = createNovelHistory(async (action, request) => {
    if (action === 'novel_history_status') return { enabled: true };
    sent.push(request);
    if (sent.length === 1) throw Error('temporary bridge interruption');
    return { recorded: true };
  }, 'book', () => ({ page: 2 }));
  await Promise.resolve();
  tracker.time(2);
  for (const part of parts) tracker.passage({ key: String(part.start), text: part.text });
  await tracker.finish();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  assert(sent[1].history.passages.length <= 12);
  assert.equal(sent[1].history.passages.map(p => p.text).join(''), full);
});
