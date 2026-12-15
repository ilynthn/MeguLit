// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 游戏库筛选：按类型、题材、品牌、时长、年代、游玩状态等多选，每项后面的数字和点下去以后的结果是同一组游戏，
   隐藏的游戏不计入；卡片上阅读时长旁边和详情页标题下面显示作品的类型。
   第二个测试让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，作品是虚构的，不联网）；没装 Edge 时跳过。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const filters = () => import(pathToFileURL(path.join(__dirname, '..', 'web', 'library-filters.js')).href);

const NOW = 1_800_000_000;
const game = (id, work, more = {}) => ({ id, title: id, engine: 'KiriKiri', hookSupport: 'verified', lastPlayedAt: null, readingSeconds: 0, work, ...more });
const work = (genres, themes, brand, length, year, chinese = true) => ({ genres, themes, developers: [{ id: brand, name: brand }], length, year, chinese });
const GAMES = [
  game('a', work(['mystery', 'drama'], ['school'], 'p1', 4, 2012), { lastPlayedAt: NOW - 86400, readingSeconds: 600 }),
  game('b', work(['mystery'], ['crime'], 'p1', 3, 2008), { lastPlayedAt: NOW - 90 * 86400, readingSeconds: 60 }),
  game('c', work(['romance', 'drama'], ['school'], 'p2', 5, 2021, false), { engine: 'Unity', hookSupport: '' }),
  game('d', null, { engine: '', hookSupport: '' })
];

test('多选的计数和结果是同一组游戏：类型、题材要同时具备，其余分面是其中之一', async () => {
  const { filterOptions, emptyFilters, matchesFilters, gameFacets, filtersActive } = await filters();
  const state = emptyFilters();
  const option = (result, facet, key) => result.facets.find(item => item.key === facet)?.options.find(item => item.key === key)?.count;
  const shown = next => GAMES.filter(item => matchesFilters(gameFacets(item, NOW), next)).map(item => item.id);

  let result = filterOptions(GAMES, state, NOW);
  assert.equal(filtersActive(state), false);
  assert.equal(result.total, 4);
  assert.deepEqual([option(result, 'genres', 'mystery'), option(result, 'genres', 'drama'), option(result, 'genres', 'romance')], [2, 2, 1]);
  assert.deepEqual([option(result, 'play', 'recent'), option(result, 'play', 'earlier'), option(result, 'play', 'never')], [1, 1, 2]);
  assert.deepEqual([option(result, 'year', '2020'), option(result, 'year', '2010'), option(result, 'year', '2005')], [1, 1, 1]);
  assert.deepEqual([option(result, 'length', '3'), option(result, 'length', '4'), option(result, 'length', '5')], [1, 1, 1]);
  assert.deepEqual([option(result, 'chinese', 'yes'), option(result, 'chinese', 'no')], [2, 1]);
  assert.deepEqual([option(result, 'adapt', 'verified'), option(result, 'adapt', 'pending'), option(result, 'adapt', 'unknown')], [2, 1, 1]);

  state.genres = ['drama'];
  result = filterOptions(GAMES, state, NOW);
  assert.equal(result.total, shown(state).length);
  assert.deepEqual(shown(state), ['a', 'c']);
  for (const key of ['mystery', 'romance']) {
    assert.equal(option(result, 'genres', key), shown({ ...state, genres: ['drama', key] }).length, key + ' 的数字是再选它以后剩几部');
  }
  assert.equal(option(result, 'brand', 'p1'), 1);
  assert.deepEqual(result.facets.find(item => item.key === 'themes').options.map(item => [item.key, item.count]), [['school', 2]], '点了会变空的选项（犯罪）不列，页签还在');
  assert.equal(filterOptions(GAMES.slice(0, 2), emptyFilters(), NOW).facets.some(item => item.key === 'chinese'), false, '两部都有中文版，这个分面筛不出东西，不列');

  state.brand = ['p1', 'p2'];
  assert.deepEqual(shown(state), ['a', 'c'], '品牌多选是其中之一');
  state.genres = ['drama', 'mystery'];
  assert.deepEqual(shown(state), ['a'], '类型多选要同时具备');
  result = filterOptions(GAMES, state, NOW);
  assert.equal(result.total, 1);
  assert.equal(option(result, 'brand', 'p2'), 0, '选中的项即使会变空也留着，好让人取消');
});

test('筛选时合集拆开成单部作品；卡片取最贴切的两个类型', async () => {
  const { libraryEntries } = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'series-library.js')).href);
  const { workTags } = await filters();
  const model = { games: GAMES, collections: { series: [{ id: 's', name: '系列', originalName: '', aliases: [], count: 2 }],
    memberships: [{ seriesId: 's', gameId: 'a' }, { seriesId: 's', gameId: 'b' }], suggestions: [] } };
  const plain = libraryEntries(model, '', false, { active: () => false, passes: () => true });
  assert.deepEqual([plain.series.map(item => item.id), plain.games.map(item => item.id)], [['s'], ['c', 'd']]);
  const narrowed = libraryEntries(model, '', false, { active: () => true, passes: item => item.work?.genres.includes('mystery') });
  assert.deepEqual([narrowed.series, narrowed.games.map(item => item.id)], [[], ['a', 'b']]);
  const labels = { genres: { mystery: { zh: '悬疑', en: 'Mystery', ja: 'ミステリー' }, drama: { zh: '剧情', en: 'Drama', ja: 'ドラマ' } },
    themes: { school: { zh: '校园', en: 'School', ja: '学園' } } };
  assert.deepEqual(workTags(GAMES[0].work, labels, 'zh', 2).map(tag => tag.name), ['悬疑', '剧情']);
  assert.deepEqual(workTags(GAMES[0].work, labels, 'ja').map(tag => tag.name), ['ミステリー', 'ドラマ', '学園']);
  assert.deepEqual(workTags(null, labels, 'zh'), []);
});

/* VNDB 的标签 id：g19 Mystery、g147 Drama、g96 Romance、g48 High School、g322 Crime。 */
const tag = (id, rating) => ({ id: 'g' + id, rating, spoiler: 0, lie: false, category: 'cont' });
const WORKS = [
  ['game-a', '霧の館の証言', 'v900001', { released: '2012-06-29', length_minutes: 2400, languages: ['ja', 'zh-Hans'], developers: [{ id: 'p1', name: 'Kirisame', original: '霧雨堂' }], tags: [tag(19, 2.8), tag(147, 2.2), tag(48, 2)] }, false],
  ['game-b', '路地裏の探偵', 'v900002', { released: '2008-03-28', length_minutes: 900, languages: ['ja'], developers: [{ id: 'p1', name: 'Kirisame', original: '霧雨堂' }], tags: [tag(19, 2.6), tag(322, 2.4)] }, false],
  ['game-c', '春風のソナタ', 'v900003', { released: '2021-04-23', length_minutes: 3600, languages: ['ja', 'zh-Hans'], developers: [{ id: 'p2', name: 'Harukaze', original: null }], tags: [tag(96, 2.9), tag(147, 2.1), tag(48, 2.5)] }, false],
  ['game-h', '隠した一本', 'v900004', { released: '2015-01-30', length_minutes: 600, languages: ['ja'], developers: [{ id: 'p3', name: 'Kakushi', original: null }], tags: [tag(19, 2.9)] }, true]
];

/* 真实的服务和 web/ 在无头 Edge 里：works 是 [游戏 id, 标题, 作品号, VNDB 的作品（null = 还没有资料）, 是否隐藏]。
   详情页打开时会去更新资料（game_enrich，要联网）；这里由 enrich 代答，默认直接回现有的详情。 */
async function openLibrary(t, works, enrich = async (request, real) => real({ ...request, action: 'game_detail' })) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-filters-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const store = require('../services/store.cjs'), meta = require('../services/game-metadata.cjs');
    const db = store.openStore(root);
    for (const [id, title, vndbId, vn, hidden] of works) {
      db.prepare('INSERT INTO games(id,title,original,hidden_at) VALUES(?,?,?,?)').run(id, title, JSON.stringify({ library: { vndbId, engine: 'KiriKiri' } }), hidden ? 1 : null);
      if (vn) meta.save(db, { id: vndbId, ...vn });
      else db.prepare('INSERT INTO vndb_works(vndb_id,missing,fetched_at) VALUES(?,1,?)').run(vndbId, Date.now());
    }
    db.close();
  }
  const service = startService(root), real = service.call;
  service.call = (request, ms) => request?.action === 'game_enrich' ? enrich(request, next => real(next, ms), root) : real(request, ms);
  let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  web = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  return { edge, until };
}

test('游戏库页面：点开筛选，数字和结果一致，隐藏的游戏不计入，卡片和详情页显示类型', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t, WORKS);
  const cards = "[...document.querySelectorAll('#library-results [data-member-id]')].map(card=>card.dataset.memberId).sort()";
  const chip = (facet, key) => `document.querySelector('[data-lf-facet="${facet}"][data-lf-key="${key}"]')`;
  const count = (facet, key) => edge.evaluate(`${chip(facet, key)}?.querySelector('small').textContent`);

  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');window.__megulitTest.navigate('library');1");
  await until(`${cards}.length===3`, '游戏库列出三部没隐藏的作品');
  assert.equal(await edge.evaluate("[...document.querySelectorAll('#library-results [data-member-id=\"game-a\"] .library-card-genres')].map(node=>node.textContent).join()"),
    '悬疑 · 剧情', '卡片上阅读时长旁边是最贴切的两个类型');
  assert.equal(await edge.evaluate("document.querySelector('#library-results [data-member-id=\"game-a\"] .library-card-genres').previousElementSibling.dataset.tooltip"), '累计阅读');

  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  await until("!!document.querySelector('.lf-panel:not([hidden]) [data-lf-facet=\"genres\"]')", '筛选面板展开在类型上');
  assert.equal(await edge.evaluate("document.querySelector('.lf-total').textContent"), '3 部');
  assert.deepEqual([await count('genres', 'mystery'), await count('genres', 'drama'), await count('genres', 'romance')], ['2', '2', '1'], '隐藏的那部悬疑不计入');

  await edge.evaluate(`${chip('genres', 'mystery')}.click();1`);
  await until(`${cards}.join()==='game-a,game-b'`, '只剩两部悬疑');
  assert.equal(await edge.evaluate("document.querySelector('.lf-total').textContent"), '2 部');
  assert.equal(await edge.evaluate("document.querySelector('.lf-toggle small').textContent"), '1', '筛选按钮上是选中的条件数');
  assert.equal(await count('genres', 'drama'), '1');
  await edge.evaluate(`${chip('genres', 'drama')}.click();1`);
  await until(`${cards}.join()==='game-a'`, '悬疑并且剧情的只有一部');

  await edge.evaluate("document.querySelector('[data-lf-clear]').click();1");
  await until(`${cards}.length===3`, '清除筛选后三部都回来');
  await edge.evaluate("document.querySelector('[data-lf-tab=\"length\"]').click();1");
  await until(`!!${chip('length', '5')}`, '时长页签');
  assert.equal(await edge.evaluate(`${chip('length', '5')}.firstChild.textContent`), '很长（50 小时以上）');
  await edge.evaluate("document.querySelector('[data-lf-tab=\"brand\"]').click();1");
  await until(`!!${chip('brand', 'p1')}`, '品牌页签');
  assert.equal(await edge.evaluate(`${chip('brand', 'p1')}.firstChild.textContent`), '霧雨堂', '品牌显示原名');
  assert.deepEqual([await count('brand', 'p1'), await count('brand', 'p2')], ['2', '1']);
  await edge.evaluate(`${chip('brand', 'p2')}.click();1`);
  await until(`${cards}.join()==='game-c'`, '按品牌筛');
  assert.equal(await edge.evaluate("!!document.querySelector('[data-lf-tab=\"length\"]')"), true, '选了条件以后别的页签还在');

  const type = word => edge.evaluate(`(()=>{const input=document.querySelector('#game-search');input.value=${JSON.stringify(word)};input.dispatchEvent(new Event('input'));return 1;})()`);
  await type('探偵');
  await until("document.querySelector('.lf-total').textContent==='0 部'", '搜索词也算进计数');
  await type('');
  await edge.evaluate("document.querySelector('[data-lf-clear]').click();1");
  await until(`${cards}.length===3`, '回到全部');

  /* polled, not measured once after a fixed pause: on a busy machine the panel is placed again a little after the resize */
  const fits = async (width, height) => {
    await edge.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth===${width}&&(()=>{const r=document.querySelector('.lf-panel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.width>0;})()`, `${width}×${height} 下面板完整留在窗口里`);
  };
  await fits(1280, 720);
  await fits(1920, 1080);
  await until("(()=>{const p=document.querySelector('.lf-panel').getBoundingClientRect(),c=document.querySelector('#library-results [data-member-id]').getBoundingClientRect();return c.top>=p.bottom;})()",
    '列表视图里封面让到面板下面');

  await edge.evaluate("document.querySelector('#library-results [data-member-id=\"game-a\"] [data-game]').click();1");
  await until("!!document.querySelector('.detail-work-tags')", '详情页的类型标签');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.detail-work-tags li')].map(node=>node.dataset.workTag+':'+node.textContent)"),
    ['genres:悬疑', 'genres:剧情', 'themes:校园', 'length:长（30–50 小时）']);
});

test('详情页：作品资料还没取到时没有类型标签，资料更新回来以后标签跟着出现', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const arrived = Promise.withResolvers();
  const { edge, until } = await openLibrary(t, [['game-x', '後から届く話', 'v900005', null, false]], async (request, real, root) => {
    await arrived.promise;
    const store = require('../services/store.cjs'), db = store.openStore(root);
    try { require('../services/game-metadata.cjs').save(db, { id: 'v900005', ...WORKS[0][3] }); } finally { db.close(); }
    return real({ ...request, action: 'game_detail' });
  });
  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#library-results [data-member-id=\"game-x\"] [data-game]')", '游戏库列出这部作品');
  assert.equal(await edge.evaluate("document.querySelectorAll('#library-results .library-card-genres').length"), 0);
  await edge.evaluate("document.querySelector('#library-results [data-member-id=\"game-x\"] [data-game]').click();1");
  await until("!!document.querySelector('.dh .dh-name')", '详情页');
  assert.equal(await edge.evaluate("document.querySelectorAll('.detail-work-tags li').length"), 0, '资料没到时没有标签');
  arrived.resolve();
  await until("document.querySelectorAll('.detail-work-tags li').length>0", '资料到了以后标签出现');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.detail-work-tags li')].map(node=>node.dataset.workTag+':'+node.textContent)"),
    ['genres:悬疑', 'genres:剧情', 'themes:校园', 'length:长（30–50 小时）']);
});

/* 三种都要过：轨道转着；系统关了动画（prefers-reduced-motion）、轨道不动；窗口没有焦点、界面动画整体暂停（web/idle-gate.js，
   无头浏览器默认如此，CI 上就是这样）。后两种没有帧，封面不能滑到一半停在面板上。 */
for (const [motion, focused, name] of [['no-preference', true, '轨道转着'], ['reduce', true, '关了动画、轨道不动'], ['no-preference', false, '窗口没有焦点、动画暂停'], ['reduce', false, '关了动画、窗口也没有焦点']]) test(`无限墙 1280×720（${name}）：筛选面板开着时，轨道上的封面绕开面板，不从它上面擦过`, { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const minutes = [60, 300, 900, 2400, 3600];
  const works = Array.from({ length: 10 }, (_, index) => ['orbit-' + index, '軌道の話 ' + (index + 1), 'v' + (900100 + index),
    { released: '2015-01-30', length_minutes: minutes[index % 5], languages: ['ja'], developers: [{ id: 'p' + (90 + index), name: 'Kidou Koubou Seisakusho ' + (index + 1), original: null }], tags: index % 2 ? [tag(19, 2.8)] : [tag(19, 2.8), tag(147, 2.2)] }, false]);
  const { edge, until } = await openLibrary(t, works);
  /* 失焦会把 boot-rise 暂停在透明的首帧，覆盖搜索框的居中 transform。此时点筛选会把面板按错误的
     中心定位，启动结束后再横移回来。先等首页交接完，再以指定的焦点和动画状态打开游戏库。 */
  await until("!document.documentElement.matches('.app-boot-pre,.app-boot')", '首页入场结束');
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: focused });
  await edge.evaluate(`document.hasFocus=()=>${focused};window.dispatchEvent(new Event('${focused ? 'focus' : 'blur'}'));1`);
  assert.equal(await edge.evaluate('document.documentElement.dataset.ui'), focused ? 'active' : 'idle');
  await edge.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
  assert.equal(await edge.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"), motion === 'reduce');
  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','wall');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.field-search .lf-toggle')", '游戏库');
  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  await until("!!document.querySelector('[data-lf-facet=\"genres\"][data-lf-key=\"mystery\"]')", '筛选面板');
  /* 先选类型，等十部作品排上轨道，再换到品牌页签：面板这时才变宽变高（十个品牌，占满三行），封面要跟着让开 */
  await edge.evaluate("document.querySelector('[data-lf-facet=\"genres\"][data-lf-key=\"mystery\"]').click();1");
  await until("document.querySelectorAll('#library-results.field-orbit .field-plane > *').length===10", '十部作品排上轨道');
  await edge.evaluate("document.querySelector('[data-lf-tab=\"brand\"]').click();1");
  await until("document.querySelectorAll('[data-lf-facet=\"brand\"]').length===10", '面板换到品牌页签');
  const touching = "(()=>{const p=document.querySelector('.lf-panel').getBoundingClientRect();return [...document.querySelectorAll('#library-results.field-orbit .field-plane > *')].filter(node=>{const c=node.getBoundingClientRect();return c.right>p.left&&c.left<p.right&&c.bottom>p.top&&c.top<p.bottom;}).length;})()";
  /* 轨道转着时封面是滑过去让开的，等到都让开了再开始看；之后三秒里一张都不能再压上去 */
  await until(touching + '===0', '封面都让开面板');
  const seen = [];
  for (let i = 0; i < 12; i++) { seen.push(await edge.evaluate(touching)); await sleep(250); }
  assert.deepEqual(seen, Array(12).fill(0), '三秒里没有一张封面压到面板上');
});

/* 2026-12-12 (user: 这个筛选栏首先放回去没有过渡动画 其次设计非常丑 很难用 必须好好优化): the panel fades and slides in and out
   (and can be turned round mid-way), the chosen conditions sit on top as tags that remove one by one, Esc and a click outside
   close it, the conditions are remembered, and with reduced motion it opens and closes at once. */
/* #2405 评审：新版浮层设的发行年月切到旧版后照样生效，旧版面板要列出来、能去掉，不能只剩「选几个条件」 */
test('旧版游戏库：新版设的发行年月照样生效，面板顶部列成能去掉的标签，漏斗上计入', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t, WORKS);
  const cards = "[...document.querySelectorAll('#library-results [data-member-id]')].map(card=>card.dataset.memberId).sort().join()";
  await edge.evaluate("localStorage.setItem('megulit-library-filters',JSON.stringify({releasedFrom:['2010-01'],releasedTo:['2015-12']}));localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');1");
  await edge.send('Page.reload', { ignoreCache: true });
  await until('!!window.__megulitTest && !!document.querySelector("#main")', '重载后页面就绪');
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
  await until(`${cards}==='game-a'`, '2010 年到 2015 年只剩 2012 年那部');
  assert.equal(await edge.evaluate("document.querySelector('.lf-toggle small')?.textContent"), '2', '漏斗上计入两端');
  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  await until("!!document.querySelector('.lf-panel:not([hidden]) .lf-head')", '面板展开');
  const tags = "[...document.querySelectorAll('.lf-applied .lf-tag')].map(b=>b.textContent.trim()).join('|')";
  assert.match(await edge.evaluate(tags), /^发行年月2010-01 起\S*\|发行年月至 2015-12\S*$/, '顶部列出生效的年月');
  assert.equal(await edge.evaluate("!!document.querySelector('.lf-hint')"), false, '不再显示「选几个条件」');
  await edge.evaluate("document.querySelector('.lf-tag[data-lf-applied-facet=\"releasedFrom\"]').click();1");
  await until(`${cards}==='game-a,game-b'`, '去掉起点后 2015 年以前的两部');
  assert.match(await edge.evaluate(tags), /^发行年月至 2015-12\S*$/);
  await edge.evaluate("document.querySelector('[data-lf-clear]').click();1");
  await until(`${cards}==='game-a,game-b,game-c'`, '清空后三部都回来');
  assert.deepEqual(JSON.parse(await edge.evaluate("localStorage.getItem('megulit-library-filters')")).releasedTo, [], '存下的年月也清掉');
});

test('筛选面板：展开收起有过渡，已选条件在顶部能单独移除，Esc 和点外面能关，条件记住，减少动态时不做动画', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t, WORKS);
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');window.__megulitTest.navigate('library');1");
  await until("document.querySelectorAll('#library-results [data-member-id]').length===3", '游戏库');
  const state = () => edge.evaluate("(p=>p.hidden?'hidden':p.dataset.lfState)(document.querySelector('.lf-panel'))");
  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  assert.equal(await state(), 'enter', '刚点开时先处在入场的起点');
  await until("document.querySelector('.lf-panel').dataset.lfState==='open'", '入场');
  const motion = JSON.parse(await edge.evaluate("JSON.stringify((s=>[s.transitionProperty,s.transitionDuration])(getComputedStyle(document.querySelector('.lf-panel'))))"));
  assert.match(motion[0], /opacity/); assert.match(motion[0], /transform/); assert.ok(motion[1].split(',').some(d => parseFloat(d) > 0.1), '有过渡时长：' + motion[1]);
  assert.equal(await edge.evaluate("!!document.querySelector('.lf-panel .lf-head') && !!document.querySelector('.lf-panel .lf-body .lf-tabs[aria-orientation=vertical]')"), true, '顶部汇总，左边维度');
  await edge.evaluate("document.querySelector('[data-lf-facet=\"genres\"][data-lf-key=\"mystery\"]').click();1");
  await until("document.querySelectorAll('#library-results [data-member-id]').length===2", '选了悬疑');
  await edge.evaluate("document.querySelector('[data-lf-tab=\"brand\"]').click();1");
  await edge.evaluate("document.querySelector('[data-lf-facet=\"brand\"][data-lf-key=\"p1\"]').click();1");
  const tags = () => edge.evaluate("JSON.stringify([...document.querySelectorAll('.lf-applied .lf-tag')].map(b=>b.dataset.lfAppliedFacet+':'+b.dataset.lfAppliedKey))").then(JSON.parse);
  assert.deepEqual(await tags(), ['genres:mystery', 'brand:p1'], '已选条件汇总成标签');
  assert.deepEqual(JSON.parse(await edge.evaluate("localStorage.getItem('megulit-library-filters')")).genres, ['mystery'], '条件存下来');
  await edge.evaluate("document.querySelector('.lf-tag[data-lf-applied-key=\"mystery\"]').click();1");
  await until("document.querySelectorAll('.lf-applied .lf-tag').length===1", '移除一个标签');
  assert.deepEqual(await tags(), ['brand:p1']);
  assert.equal(await edge.evaluate("document.querySelector('.lf-toggle small').textContent"), '1', '漏斗按钮上是生效的条件数');
  /* 收起：先进入退场状态，过渡结束后才藏起来；中途再点能转回来。
     CI 2026-12-14 (#2254)：点击和读状态原来是两次 evaluate，CI 上两次之间隔得比退场过渡（160/200 ms，最迟 340 ms）还久，读到的已经是
     收起后的 hidden。现在点击、读状态、再点一次放在页面的同一个任务里，过渡不可能在中间走完。 */
  assert.equal(await edge.evaluate("(()=>{const toggle=document.querySelector('.field-search .lf-toggle'),p=document.querySelector('.lf-panel');toggle.click();const s=p.hidden?'hidden':p.dataset.lfState;toggle.click();return s;})()"), 'closing', '收起先走退场过渡');
  await until("document.querySelector('.lf-panel').dataset.lfState==='open'", '退场途中再点又展开');
  await edge.evaluate("document.querySelector('.lf-panel [data-lf-tab]').focus();document.querySelector('.lf-panel [data-lf-tab]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1");
  await until("document.querySelector('.lf-panel').hidden", 'Esc 关闭');
  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  await until("document.querySelector('.lf-panel').dataset.lfState==='open'", '再次展开');
  const click = (x, y) => edge.evaluate(`(()=>{const at=document.body;for(const type of ['pointerdown','pointerup','click'])at.dispatchEvent(new (type==='click'?MouseEvent:PointerEvent)(type,{bubbles:true,clientX:${x},clientY:${y}}));return 1;})()`);
  /* 开屏公告这类弹窗开着时点外面不关面板（不误关）；先把它们关掉 */
  await edge.evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});1");
  await click(40, 780);
  await until("document.querySelector('.lf-panel').hidden", '点面板外面关闭');
  await edge.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  assert.equal(await state(), 'open', '减少动态：直接展开');
  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  assert.equal(await state(), 'hidden', '减少动态：直接收起');
});
