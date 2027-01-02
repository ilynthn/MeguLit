// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品的日语难度：按编号对 Jiten，不按相近的名字猜；查不到、离线都安安静静；详情页一格、库里能筛。不联网，作品是虚构的。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { WorkDifficulty, keysOf, libraryKeys } = require('../services/work-difficulty.cjs');
const { openStore } = require('../services/store.cjs');

const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
const temp = t => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-difficulty-')); t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 })); return root; };
const answer = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const deck = (deckId, url, linkType, difficultyRaw, more = {}) => ({ deckId, difficultyRaw, characterCount: 1000, links: [{ linkType, url }], ...more });
/* 假的 Jiten 和 Bangumi：只认编号和完整的查询，记下每次请求 */
function server({ links = {}, decks = {}, search = [], subjects = {}, fail } = {}) {
  const asked = [];
  return { asked, fetcher: async (input, init) => {
    const url = new URL(input);
    asked.push({ url, init });
    const failed = fail?.(url);
    if (failed) return failed;
    if (url.hostname === 'api.bgm.tv') return answer(subjects[url.pathname.split('/').pop()] || {});
    const link = /by-link-id\/(\d+)\/(.+)$/.exec(url.pathname), detail = /media-deck\/(\d+)\/detail$/.exec(url.pathname);
    if (link) return answer(links[link[1] + '/' + link[2]] || []);
    if (detail) return answer({ data: decks[detail[1]] ? { mainDeck: decks[detail[1]] } : null });
    return answer({ data: search.filter(one => one.mediaType === Number(url.searchParams.get('mediaType'))) });
  } };
}
const make = (root, fake, more = {}) => new WorkDifficulty(root, { fetcher: fake.fetcher, env: {}, gap: 0, ...more });

test('游戏按 VNDB 作品号对上，存在本机，过期前不再问，请求里没有用户的东西', async t => {
  const root = temp(t), fake = server({ links: { '2/v7': [95, 96] }, decks: { 95: deck(95, 'https://vndb.org/v7', 2, 3.1999998), 96: deck(96, 'https://vndb.org/v77', 2, 1) } });
  const first = make(root, fake);
  assert.deepEqual(await first.work(['vndb:v7']), { score: 3.2, url: 'https://jiten.moe/decks/media/95/detail' });
  for (const { url, init } of fake.asked) {
    assert.equal(url.hostname, 'api.jiten.moe');
    assert.deepEqual(Object.keys(init.headers).sort(), ['Accept', 'User-Agent']);
    assert.equal(init.headers['User-Agent'], 'MeguLit');
  }
  const count = fake.asked.length;
  assert.equal((await make(root, fake).work(['vndb:v7'])).score, 3.2, '重开以后直接用存着的');
  assert.equal(fake.asked.length, count);
});

test('没有这部、没算出分数时不显示，也不会每次都问', async t => {
  const root = temp(t), fake = server({ links: { '2/v8': [5] }, decks: { 5: deck(5, 'https://vndb.org/v8', 2, -1) } }), one = make(root, fake);
  assert.equal(await one.work(['vndb:v404']), null);
  assert.equal(await one.work(['vndb:v8']), null);
  const count = fake.asked.length;
  await one.work(['vndb:v404']); await one.work(['vndb:v8']);
  assert.equal(fake.asked.length, count);
  assert.equal(await one.work([]), null, '没有编号的作品不问');
  assert.equal(fake.asked.length, count);
});

test('离线不发请求；断网和被限流后歇着，存过的照样给', async t => {
  const root = temp(t), fake = server({ links: { '2/v7': [95] }, decks: { 95: deck(95, 'https://vndb.org/v7', 2, 2) } });
  await make(root, fake).work(['vndb:v7']);
  const quiet = server(), off = make(root, quiet, { env: { MEGULIT_OFFLINE: '1' } });
  assert.equal((await off.work(['vndb:v7'])).score, 2);
  assert.equal(await off.work(['vndb:v9']), null);
  assert.equal(quiet.asked.length, 0);
  let now = Date.now();
  const limited = server({ fail: () => answer({}, 429, { 'Retry-After': '3600' }) }), one = make(root, limited, { now: () => now });
  assert.equal(await one.work(['vndb:v9']), null);
  now += 30 * 6e4;
  await one.work(['vndb:v9']);
  assert.equal(limited.asked.length, 1, '对方说一小时后再来');
  now += 31 * 6e4;
  await one.work(['vndb:v9']);
  assert.equal(limited.asked.length, 2);
  now += 365 * 864e5;
  assert.equal((await one.work(['vndb:v7'])).score, 2, '过期了又问不到，旧的照用');
});

test('动画要原名相同、首播日期也对得上，而且只有一部', async t => {
  const root = temp(t), name = '星の駅！', subjects = { 1: { type: 2, name, date: '2022-10-08' }, 2: { type: 2, name, date: '2015-01-01' }, 3: { type: 2, name: '星の駅', date: '2022-10-08' }, 4: { type: 6, name, date: '2022-10-08' } };
  const search = [{ mediaType: 1, deckId: 11, originalTitle: '星の駅!', releaseDate: '2022-10-09T00:00:00', difficultyRaw: 2.19 }, { mediaType: 1, deckId: 12, originalTitle: '星の駅！ 第2期', releaseDate: '2022-10-09T00:00:00', difficultyRaw: 4 }];
  const one = make(root, server({ subjects, search }));
  assert.equal((await one.work(['bangumi:1'])).score, 2.19);
  for (const id of [2, 3, 4]) assert.equal(await one.work(['bangumi:' + id]), null, '条目 ' + id);
  const twice = make(temp(t), server({ subjects, search: [search[0], { ...search[0], deckId: 13 }] }));
  assert.equal(await twice.work(['bangumi:1']), null, '两部分不清就不显示');
});

test('后台只补库里缺的作品，一天有上限，不取列表接口', async t => {
  const root = temp(t), fake = server(), one = make(root, fake), items = new Map(Array.from({ length: 60 }, (_, i) => ['game:' + i, ['vndb:v' + (i + 1)]]));
  assert.deepEqual(one.library(items), { items: {}, more: true });
  for (let i = 0; i < 400 && one.filling; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(fake.asked.length, 50);
  assert.ok(fake.asked.every(({ url }) => url.pathname.includes('/by-link-id/')));
  assert.equal(one.library(items).more, false, '今天的份用完了');
});

function library(root) {
  const db = openStore(root);
  const add = db.prepare('INSERT INTO games(id,title,executable,source,original,hidden_at) VALUES(?,?,?,?,?,?)');
  add.run('game-a', '月の庭', 'C:/none/a.exe', 'manual', JSON.stringify({ library: { vndbId: 'v101', vndbManual: true } }), null);
  add.run('game-b', '星の駅', 'C:/none/b.exe', 'manual', '{}', null);
  add.run('game-c', '風の塔', 'C:/none/c.exe', 'manual', JSON.stringify({ library: { vndbId: 'v103', vndbManual: true } }), 1);
  db.prepare("INSERT INTO novels(id,source,remote_id,title,status,added_at) VALUES(?,?,?,?,'active',1)").run('novel-00000000000000aa', 'syosetu', 'n9669bk', '海の手紙');
  return db;
}
test('库里的作品各用自己已经对好的编号；没对上的、藏起来的不问', t => {
  const root = temp(t), db = library(root);
  try {
    assert.deepEqual(keysOf(db, root, 'game:game-a'), ['vndb:v101']);
    assert.deepEqual(keysOf(db, root, 'game:game-b'), [], '只有名字');
    assert.deepEqual(keysOf(db, root, 'book:novel-00000000000000aa'), ['syosetu:n9669bk']);
    assert.deepEqual(keysOf(db, root, 'nothing'), []);
    const all = libraryKeys(db, root);
    assert.equal(all.has('game:game-c'), false);
    assert.deepEqual(all.get('game:game-a'), ['vndb:v101']);
  } finally { db.close(); }
});

test('库里按难度筛：游戏的各个版本、小说的各个版本都算，没查到的不进任何一档', async () => {
  const { setDifficulties, bandOf, difficultyWords } = await web('difficulty.js');
  const { libraryFilterOptions, passesFilters, emptyFilters } = await web('library-filters.js');
  assert.deepEqual([0.7, 1.9, 2.2, 2.5, 3, 3.8].map(bandOf), ['0', '1', '2', '3', '4', '5']);
  const game = (id, more) => ({ id, title: id, engine: '', lastPlayedAt: null, readingSeconds: 0, work: null, ...more });
  const items = [game('a'), game('b', { versions: [game('b'), game('b2')] }), game('c'), { id: 'book:n', isBook: true, kind: 'novel', title: 'n', editions: [{ id: 'n' }, { id: 'm' }] }];
  setDifficulties({ 'game:a': 0.7, 'game:b2': 3.8, 'book:m': 0.5 });
  const facet = locale => libraryFilterOptions(items, emptyFilters(), { locale }).facets.find(one => one.key === 'difficulty');
  assert.deepEqual(facet('zh').options.map(one => [one.name, one.count]), [['入门友好', 2], ['硬核', 1]]);
  for (const locale of ['zh', 'en', 'ja']) { assert.equal(facet(locale).name, difficultyWords(locale).title); assert.equal(difficultyWords(locale).names.length, 6); }
  assert.deepEqual(['zh', 'en', 'ja'].map(locale => facet(locale).name), ['学习难度', 'Learning difficulty', '学習難易度']);
  assert.deepEqual(items.filter(one => passesFilters(one, { ...emptyFilters(), difficulty: ['0'] })).map(one => one.id), ['a', 'book:n']);
  setDifficulties({});
  assert.equal(facet('zh'), undefined, '一部都没有时不占位置');
});

const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
test('详情页多一格难度，点它打开 Jiten；没查到的作品不多这一格', { skip: !hasEdge && '没有 Edge' }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-difficulty-'));
  const db = library(root), videos = require('../services/video/store.cjs');
  videos.save(db, { key: 'local|c:/none/1', title: '朝の街', source: 'local', ref: { path: 'C:/none/1.mkv' } }, [1, 2].map(n => ({ key: 'c:/none/' + n, title: String(n), number: n, ref: { path: `C:/none/${n}.mkv` } })));
  videos.saveInfo(db, videos.shelf(db)[0].id, { bangumi: 7 }, { title: '朝の街', original: '朝のまち', year: '2020', form: 'anime' });
  db.close();
  fs.mkdirSync(path.join(root, 'data', 'cache'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'cache', 'work-difficulty.json'), JSON.stringify({ works: { 'vndb:v101': { score: 1.2, deck: 95, at: Date.now() }, 'syosetu:n9669bk': { score: 2.5, deck: 96, at: Date.now() }, 'bangumi:7': { score: 2.5, deck: 97, at: Date.now() } } }));
  const service = startService(root), call = service.call.bind(service), opened = [];
  service.call = (request, ms) => { if (request.action === 'open_source') { opened.push(request.url); return Promise.resolve({ opened: true }); } return call(request, ms); };
  const site = await startWeb(service), edge = await startEdge(path.join(root, 'edge'));
  t.after(async () => { await edge.stop().catch(() => {}); site.close(); await service.stop().catch(() => {}); fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  const until = async js => { for (let i = 0; i < 300; i++) { if (await edge.evaluate(js).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 100)); } assert.fail(js); };
  await require('./helpers/edge-page-ready.cjs').openAppPage(edge, 'home', `http://127.0.0.1:${site.address().port}/`);
  /* 首页、库的卡片和列表行都不写难度，只有筛选那一组里有 */
  const plain = () => edge.evaluate("(()=>{const copy=document.querySelector('#main').cloneNode(true);copy.querySelectorAll('.lm-filters,script,style').forEach(n=>n.remove());return /难度|入门友好|有点难/.test(copy.innerHTML)})()");
  assert.equal(await plain(), false, '首页');
  await edge.evaluate("window.__megulitTest.navigate('library'),1");
  await until("!!document.querySelector('.lm-side .lm-item')");
  await new Promise(resolve => setTimeout(resolve, 800));
  assert.equal(await plain(), false, '库');
  const open = async title => {
    await until(`!![...document.querySelectorAll('.lm-side .lm-item')].find(n=>n.textContent.includes('${title}'))`);
    await edge.evaluate(`[...document.querySelectorAll('.lm-side .lm-item')].find(n=>n.textContent.includes('${title}')).click(),1`);
    await until(`document.querySelector('.dh-name')?.getAttribute('aria-label')==='${title}'&&!!document.querySelector('.dh-stats')`);
  };
  await open('月の庭');
  await until("!!document.querySelector('.dh-stats [data-difficulty]')");
  assert.deepEqual(await edge.evaluate("(()=>{const n=document.querySelector('.dh-stats [data-difficulty]');return [n.querySelector('dt').textContent,n.querySelector('dd').textContent]})()"), ['学习难度', '入门友好']);
  await edge.evaluate("document.querySelector('.dh-stat-link').click(),1");
  for (let i = 0; i < 50 && !opened.length; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(opened, ['https://jiten.moe/decks/media/95/detail']);
  await open('星の駅');
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.equal(await edge.evaluate("document.querySelectorAll('[data-difficulty]').length"), 0);
  /* 库里的小说页会把数字那一列挪到右侧资料栏 */
  await until("!![...document.querySelectorAll('.lm-side .lm-item')].find(n=>n.textContent.includes('海の手紙'))");
  await edge.evaluate("[...document.querySelectorAll('.lm-side .lm-item')].find(n=>n.textContent.includes('海の手紙')).click(),1");
  await until("document.querySelector('.dh-stats [data-difficulty] dd')?.textContent==='有点难'");
  /* 影视没有那一列：和年份、集数一样一项一项分开摆，不粘在一起，也不用点号串 */
  await edge.evaluate("[...document.querySelectorAll('.lm-side .lm-item')].find(n=>n.textContent.includes('朝の街')).click(),1");
  await until("!!document.querySelector('.vd [data-difficulty]')");
  const row = await edge.evaluate("(()=>{const all=[...document.querySelectorAll('.vd .dh-sub .meta-line>span,.vd .dh-sub [data-difficulty]')],b=all.map(n=>n.getBoundingClientRect());return {text:all.map(n=>n.textContent),gaps:b.slice(1).map((r,i)=>r.left-b[i].right),dots:document.querySelector('.vd .dh-sub').textContent.includes('·')}})()");
  assert.deepEqual(row.text, ['朝のまち', '2020', '动画', '共 2 集', '学习难度有点难']);
  assert.ok(row.gaps.every(gap => gap >= 8 && gap <= 24), JSON.stringify(row.gaps));
  assert.equal(row.dots, false);
});
