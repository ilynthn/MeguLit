// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/* 虚构的作品：标签 id 是 VNDB 上真实的（g96 Romance、g19 Mystery、g48 High School、g349 Time Loop、g214 Nukige、g133 Male Protagonist）。 */
const tag = (id, rating, extra = {}) => ({ id: 'g' + id, rating, spoiler: 0, lie: false, category: 'cont', ...extra });
const WORKS = {
  v900001: { id: 'v900001', released: '2016-07-29', length: 2, length_minutes: 2400, languages: ['ja', 'zh-Hans'],
    developers: [{ id: 'p1', name: 'Hoshizora Soft', original: '星空ソフト' }],
    tags: [tag(96, 2.8), tag(19, 2.1), tag(48, 2.4), tag(349, 2.9, { spoiler: 2 }), tag(214, 2.5, { category: 'ero' }),
      tag(133, 3), tag(7, 2.6, { lie: true }), tag(105, 1.2)] },
  v900002: { id: 'v900002', released: '2003-12-26', length: 1, length_minutes: null, languages: ['ja'],
    developers: [{ id: 'p2', name: 'Akane Koubou', original: null }], tags: [tag(7, 2.2)] }
};

function library(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-game-meta-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const store = require('../services/store.cjs');
  const db = store.openStore(root);
  const add = db.prepare('INSERT INTO games(id,title,original,hidden_at) VALUES(?,?,?,?)');
  add.run('a', '星の約束', JSON.stringify({ library: { vndbId: 'v900001' } }), null);
  add.run('b', '茜の街', JSON.stringify({ library: { vndbId: 'v900002' } }), null);
  add.run('c', '作品号查不到', JSON.stringify({ library: { vndbId: 'v900003' } }), null);
  add.run('d', '没有作品号', '{}', null);
  add.run('e', '隐藏的', JSON.stringify({ library: { vndbId: 'v900004' } }), 1);
  db.close();
  const asked = [];
  const fetcher = async (url, options) => {
    const body = JSON.parse(options.body);
    asked.push(body);
    const ids = body.filters[0] === 'or' ? body.filters.slice(1).map(f => f[2]) : [body.filters[2]];
    return { ok: true, json: async () => ({ results: ids.map(id => WORKS[id]).filter(Boolean) }) };
  };
  const home = () => { const next = store.openStore(root); try { return store.home(next, root); } finally { next.close(); } };
  return { root, store, asked, fetcher, home };
}
const setLibrary = (root, value) => {
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'library.json'), JSON.stringify(value));
};

test('库里作品的品牌、类型、题材、时长、年份和中文版一次问回来存进 megulit.sqlite，断网后照样读得到', async t => {
  const { root, asked, fetcher, home } = library(t);
  const meta = require('../services/game-metadata.cjs');
  assert.deepEqual(home().games.map(g => g.work), [null, null, null, null], '没取过资料时每部作品都没有资料');

  assert.equal(await meta.refresh(root, { fetcher }), true);
  assert.equal(asked.length, 1, '一次请求问完');
  assert.deepEqual(asked[0].filters.slice(1).map(f => f[2]).sort(), ['v900001', 'v900002', 'v900003'], '只发作品号，隐藏的游戏不问');

  const work = id => home().games.find(g => g.id === id).work;
  assert.deepEqual(work('a'), { developers: [{ id: 'p1', name: '星空ソフト' }], genres: ['romance', 'mystery'], themes: ['school'],
    length: 4, year: 2016, released: '2016-07-29', languages: ['ja', 'zh-Hans'], chinese: true }, '时长按玩家报的 40 小时归到「长」；剧透、成人、被否定和评分低的标签都不算');
  assert.deepEqual(work('b'), { developers: [{ id: 'p2', name: 'Akane Koubou' }], genres: ['horror'], themes: [], length: 1, year: 2003, released: '2003-12-26', languages: ['ja'], chinese: false });
  assert.equal(work('c'), null);
  assert.equal(work('d'), null);
  assert.deepEqual(Object.keys(home().workLabels.genres.romance).sort(), ['en', 'ja', 'zh']);

  const offline = async () => { throw Error('offline'); };
  assert.equal(await meta.refresh(root, { fetcher: offline }), false, '都有了就不再问');
  assert.equal(asked.length, 1);
  assert.deepEqual(work('a').genres, ['romance', 'mystery']);
});

test('成人和剧透的类型、题材默认不出现，设置里打开以后才出现', async t => {
  const { root, fetcher, home } = library(t);
  await require('../services/game-metadata.cjs').refresh(root, { fetcher });
  const work = () => home().games.find(g => g.id === 'a').work;
  assert.deepEqual([work().genres, work().themes], [['romance', 'mystery'], ['school']]);
  setLibrary(root, { spoilerTags: true });
  assert.deepEqual(work().themes, ['timeTravel', 'school']);
  setLibrary(root, { nsfw: true });
  assert.deepEqual(work().genres, ['romance', 'nukige', 'mystery']);
  assert.deepEqual(work().themes, ['school']);
});

test('资料超过 30 天重新问；问不到时留着原来的', async t => {
  const { root, asked, fetcher, home } = library(t);
  const meta = require('../services/game-metadata.cjs');
  const day = 864e5;
  await meta.refresh(root, { fetcher, now: 1000 * day });
  assert.equal(await meta.refresh(root, { fetcher, now: 1005 * day }), false);
  const failing = async () => ({ ok: false, status: 503 });
  assert.equal(await meta.refresh(root, { fetcher: failing, now: 1040 * day }), false);
  assert.deepEqual(home().games.find(g => g.id === 'a').work.genres, ['romance', 'mystery']);
  assert.equal(await meta.refresh(root, { fetcher, now: 1040 * day + 11 * 6e4 }), true, '失败十分钟后再问');
  assert.equal(asked.at(-1).filters.length - 1, 3);
});

test('打开游戏库时在后台补齐资料，补到了通知页面重新取列表', async t => {
  const { root, store, fetcher, home } = library(t);
  const meta = require('../services/game-metadata.cjs');
  let notified = 0;
  const db = store.openStore(root);
  const job = meta.refreshInBackground(db, root, () => notified++, { fetcher });
  db.close();
  await job;
  assert.equal(notified, 1);
  assert.equal(home().games.find(g => g.id === 'b').work.length, 1);
  const again = store.openStore(root);
  assert.equal(meta.refreshInBackground(again, root, () => notified++, { fetcher }), null);
  again.close();
});

test('详情页更新资料时取回的作品也存进同一张表', t => {
  const { root, store, home } = library(t);
  const db = store.openStore(root);
  require('../services/game-metadata.cjs').save(db, WORKS.v900002);
  db.close();
  assert.deepEqual(home().games.find(g => g.id === 'b').work.genres, ['horror']);
  assert.match(fs.readFileSync(path.join(__dirname, '../services/game-enrichment.cjs'), 'utf8'), /require\('\.\/game-metadata\.cjs'\)\.save\(db,vn\)/);
});

test('Steam 游戏里没和应用号对上过的旧作品号不算数：不去问，也不把那部作品的类型挂上来', async t => {
  const { root, store, asked, fetcher, home } = library(t);
  const meta = require('../services/game-metadata.cjs');
  const db = store.openStore(root);
  const add = db.prepare('INSERT INTO games(id,title,source,original) VALUES(?,?,?,?)');
  add.run('stale', '旧作品号', 'steam', JSON.stringify({ library: { appid: '555', vndbId: 'v900002' } }));
  add.run('linked', '对上了的', 'steam', JSON.stringify({ library: { appid: '777', vndbId: 'v900002', vndbSteamAppid: '777' } }));
  add.run('other', '只有它用这个号', 'steam', JSON.stringify({ library: { appid: '888', vndbId: 'v900009' } }));
  add.run('manual', '手动填的', 'steam', JSON.stringify({ vndbManual: 'v900001', library: { appid: '999', vndbId: 'v900009' } }));
  db.close();
  await meta.refresh(root, { fetcher });
  assert.equal(asked[0].filters.slice(1).some(f => f[2] === 'v900009'), false, '没验证过的作品号不发出去');
  const work = id => home().games.find(g => g.id === id).work;
  assert.equal(work('stale'), null, '库里已经有 v900002 的资料，也不挂到没验证的游戏上');
  assert.deepEqual(work('linked').genres, ['horror']);
  assert.equal(work('other'), null);
  assert.deepEqual(work('manual').genres, ['romance', 'mystery']);
  const detail = id => { const next = store.openStore(root); try { return require('../services/game-detail.cjs').detail(next, root, id, 'zh'); } finally { next.close(); } };
  assert.deepEqual([detail('stale').info.vndbId, detail('stale').game.work], ['', null], '和详情页认的作品是同一个');
  assert.deepEqual([detail('linked').info.vndbId, detail('linked').game.work.genres], ['v900002', ['horror']]);
});
