// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 影视推荐（services/video/recommend.cjs）：每部都有依据，只问片名和编号，存一天，断网用存着的；
   停下时那句台词跟着停帧存下，旧库补上这两列时进度不丢。网络全是固定回答。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openStore } = require('../services/store.cjs'), store = require('../services/video/store.cjs'), recommend = require('../services/video/recommend.cjs');

const media = (id, native, extra = {}) => ({ id, type: 'ANIME', format: 'TV', isAdult: false, genres: [], episodes: 12, duration: 24, averageScore: 85, countryOfOrigin: 'JP', startDate: { year: 2020 }, title: { native, romaji: native, english: '' }, coverImage: { large: 'https://s4.anilist.co/a.jpg' }, relations: { edges: [] }, ...extra });
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-recommend-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  store.shelf(db);
  const add = (id, title, form, opened) => { db.prepare("INSERT INTO video_works(id,title,source,ref,added_at,opened_at,form) VALUES(?,?,'local',?,1,?,?)").run(id, title, JSON.stringify('C:/private/' + id + '.mkv'), opened, form);
    db.prepare("INSERT INTO video_episodes(work_id,episode_id,position,title,ref,number) VALUES(?,'e1',1,'private name.mkv',?,1)").run(id, JSON.stringify('C:/private/e1.mkv'));
    if (opened) db.prepare("INSERT INTO video_progress(work_id,episode_id,seconds,duration,updated_at) VALUES(?,'e1',100,1400,1)").run(id); };
  return { root, db, add };
}
const answer = data => ({ ok: true, status: 200, headers: new Headers(), body: new Response(JSON.stringify(data)).body, text: async () => JSON.stringify(data), arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(data)).buffer });

test('理由来自看过的那部；成人的、续作、库里有的、赞成太少的不推；只发片名', async t => {
  const { root, db, add } = setup(t), sent = [];
  add('video-1', '朝の街', 'anime', 50); add('video-2', '海の駅', 'anime', null);
  const fetcher = async (url, options) => { sent.push(url + ' ' + options.body); const body = JSON.parse(options.body);
    if (body.variables.s) return answer({ data: { Page: { media: [{ ...media(1, '朝の街'), synonyms: [], recommendations: { nodes: [
      { rating: 90, mediaRecommendation: media(2, '夜の森') }, { rating: 80, mediaRecommendation: media(3, '海の駅') }, { rating: 70, mediaRecommendation: media(4, '秘密', { isAdult: true }) },
      { rating: 60, mediaRecommendation: media(5, '夜の森 第2期') }, { rating: 50, mediaRecommendation: media(6, '続き', { relations: { edges: [{ relationType: 'PREQUEL' }] } }) }, { rating: 3, mediaRecommendation: media(7, '少数派') }] } }] } } });
    return answer({ data: { Page: { media: [media(8, '名作'), media(2, '夜の森')] } } }); };
  const ask = (extra = {}) => recommend.dispatch({ form: 'anime', language: 'ja', learning: 'ja', ...extra }, { db, root, fetcher });
  const { items } = await ask();
  assert.deepEqual(items.map(one => [one.title, one.reason.kind, one.reason.title || one.reason.score]), [['夜の森', 'also', '朝の街'], ['名作', 'score', 8.5]]);
  assert.ok(items.every(one => !('image' in one)), '海报由服务取，页面拿不到外面的图址');
  assert.ok(sent.length && sent.every(one => !/private|\.mkv|progress/.test(one)), '路径和文件名不出门');
  const before = sent.length;
  await ask(); assert.equal(sent.length, before, '一天内不再问');
  /* 又看了一部、这时断网：用同样条件存着的那份，新进库的那部去掉 */
  add('video-3', '名作', 'anime', 60);
  const held = await recommend.dispatch({ form: 'anime', language: 'ja', learning: 'ja' }, { db, root, fetcher: async () => { throw Error('offline'); } });
  assert.deepEqual(held.items.map(one => one.title), ['夜の森']);
});

test('一次都没问到：空列表，不报错', async t => {
  const { root, db } = setup(t);
  assert.deepEqual(await recommend.dispatch({ form: 'all' }, { db, root, fetcher: async () => { throw Error('offline'); } }), { items: [] });
});

test('旧库没有台词两列：补上空的，看到哪里和停帧都还在；之后停下的那句跟着停帧存', t => {
  const { db, add } = setup(t);
  add('video-1', '朝の街', 'anime', 50);
  db.exec("UPDATE video_progress SET still='kept.jpg';ALTER TABLE video_progress DROP COLUMN line;ALTER TABLE video_progress DROP COLUMN meaning");
  const old = new (require('node:sqlite').DatabaseSync)(db.location());
  const shown = store.shelf(old).find(one => one.id === 'video-1');
  assert.deepEqual([shown.seconds, shown.line, shown.meaning], [100, '', '']);
  assert.equal(old.prepare('SELECT still FROM video_progress').get().still, 'kept.jpg');
  store.saveStill(old, 'video-1', 'e1', 'new.jpg', { line: 'おはよう', meaning: '早上好' });
  const next = store.shelf(old).find(one => one.id === 'video-1');
  old.close();
  assert.deepEqual([next.line, next.meaning], ['おはよう', '早上好']);
});

test('存着的推荐：中文名跟着单子一起去掉，不会越存越多；清理缓存清得掉', async t => {
  const { root, db } = setup(t), file = path.join(root, 'data', 'cache', 'video-recommend.json'), names = {};
  for (let n = 1000; n < 1500; n++) names['al:' + n] = '旧的中文名' + n;
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ lists: {}, items: {}, names }));
  const fetcher = async () => answer({ data: { Page: { media: [media(8, '名作')] } } });
  await recommend.dispatch({ form: 'anime', language: 'ja', learning: 'ja' }, { db, root, fetcher });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(Object.keys(saved.items).length, '这次的单子存下了');
  assert.deepEqual(Object.keys(saved.names), [], '单子里没有的作品，中文名也不留');
  require('../services/tools-cache.cjs').clear(root, { ids: ['online'], confirmed: true });
  assert.equal(fs.existsSync(file), false, '清理联网内容时一起清掉');
});
