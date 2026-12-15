// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 游戏库「管理」视图（侧栏 + 主区）：从没选过视图的人默认进它，选过的人照旧；侧栏按最近游玩分组；主区排序、分组、
   系列合成一张卡；筛选浮层勾选即时收窄侧栏和网格，能存成动态合集出现在侧栏。
   最后一个测试让真实的服务和 web/ 在无头 Edge 里运行（临时数据目录，作品是虚构的，不联网）；没装 Edge 时跳过。 */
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
const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);

/* 本地时间 2026-12-14 中午；月份分组按本地时间算，取每月中旬的时刻，避开时区跨日 */
const NOW = new Date(2026, 11, 14, 12).getTime() / 1000;
const at = (year, month, day = 15) => new Date(year, month - 1, day, 12).getTime() / 1000;

test('视图：默认新版作品库（存过旧版显示方式的人也是）；切到旧版时用存过的那种，1.0 的两档开关也算', async () => {
  const { resolveLibraryView, libraryEdition } = await web('library-manage-model.js');
  const from = stored => key => stored[key] ?? null, old = more => from({ 'megulit-library-edition': 'old', ...more });
  assert.equal(resolveLibraryView(from({})), 'manage', '从没选过');
  assert.equal(resolveLibraryView(from({ 'megulit-library-view': 'list', 'megulit-library-wall': 'off' })), 'manage', '旧版存过显示方式的人默认也是新版');
  assert.equal(libraryEdition(from({ 'megulit-library-edition': 'bogus' })), 'new');
  assert.equal(resolveLibraryView(old({ 'megulit-library-view': 'list' })), 'list');
  assert.equal(resolveLibraryView(old({ 'megulit-library-view': 'tracks' })), 'tracks');
  assert.equal(resolveLibraryView(old({ 'megulit-library-view': 'wall' })), 'wall');
  assert.equal(resolveLibraryView(old({ 'megulit-library-view': 'manage' })), 'wall', '旧版里没有管理视图，回到旧版原来的默认');
  assert.equal(resolveLibraryView(old({})), 'wall', '旧版原来的默认是无限墙');
  assert.equal(resolveLibraryView(old({ 'megulit-library-wall': 'off' })), 'list', '1.0 关掉无限墙的人回到列表');
  assert.equal(resolveLibraryView(old({ 'megulit-library-view': 'bogus', 'megulit-library-wall': 'off' })), 'list', '坏值不算选过，看旧开关');
});

test('侧栏按最近游玩分组：最近、今年每个月、往年、没玩过，组和组里都从近到远', async () => {
  const { groupByPlay, playGroupName } = await web('library-manage-model.js');
  const games = [
    { id: 'never', title: 'B', lastPlayedAt: null },
    { id: 'nov', title: 'C', lastPlayedAt: at(2026, 11) },
    { id: 'today', title: 'D', lastPlayedAt: NOW - 3600 },
    { id: 'old', title: 'E', lastPlayedAt: at(2024, 6) },
    { id: 'dec', title: 'F', lastPlayedAt: at(2026, 12, 2) },
    { id: 'nov2', title: 'G', lastPlayedAt: at(2026, 11, 20) },
    { id: 'never2', title: 'A', lastPlayedAt: null }
  ];
  const groups = groupByPlay(games, NOW, 'zh');
  assert.deepEqual(groups.map(group => [group.key, group.games.map(game => game.id)]), [
    ['recent', ['today']], ['m:2026-12', ['dec']], ['m:2026-11', ['nov2', 'nov']], ['y:2024', ['old']], ['never', ['never2', 'never']]
  ]);
  const words = { recent: '最近', never: '还没玩过', year: year => `${year} 年` };
  assert.deepEqual(groups.map(group => playGroupName(group.key, 'zh', words)), ['最近', '12 月', '11 月', '2024 年', '还没玩过']);
  assert.equal(playGroupName('m:2026-11', 'en', words), 'November');
});

test('主区：系列合成一张卡并带合计，排序按名称或数值，分组按引擎或合集', async () => {
  const { gridEntries, groupEntries, snapSpan } = await web('library-manage-model.js');
  const games = [
    { id: 'a1', title: '夏の約束 2', engine: 'KiriKiri', lastPlayedAt: at(2026, 12, 2), readingSeconds: 600, characters: 1000, learnedWords: 5, addedOrder: 3, work: { year: 2014 } },
    { id: 'a2', title: '夏の約束 10', engine: 'KiriKiri', lastPlayedAt: at(2026, 10), readingSeconds: 1200, characters: 3000, learnedWords: 7, addedOrder: 1, work: { year: 2012 } },
    { id: 'b', title: 'Alpha', engine: 'Unity', lastPlayedAt: at(2026, 11), readingSeconds: 5000, characters: 200, learnedWords: 1, addedOrder: 5, work: { year: 2020 } },
    { id: 'c', title: 'Beta', engine: '', lastPlayedAt: null, readingSeconds: 0, addedOrder: 2 }
  ];
  const collections = { series: [{ id: 's', name: '夏の約束', kind: 'series' }, { id: 'lone', name: '一部', kind: 'series' }],
    memberships: [{ seriesId: 's', gameId: 'a1' }, { seriesId: 's', gameId: 'a2' }, { seriesId: 'lone', gameId: 'b' }] };

  const entries = gridEntries(games, collections, 'name', 'en');
  assert.deepEqual(entries.map(entry => entry.id), ['b', 'c', 'series:s'], '只剩一部的合集按单作显示');
  const series = entries.find(entry => entry.type === 'series');
  assert.deepEqual([series.games.length, series.readingSeconds, series.characters, series.learnedWords, series.year, series.lastPlayedAt],
    [2, 1800, 4000, 12, 2012, at(2026, 12, 2)], '合集卡取合计时长字数、最早年份、最近游玩');

  const order = mode => gridEntries(games, collections, mode, 'en').map(entry => entry.id);
  assert.deepEqual(order('recent'), ['series:s', 'b', 'c']);
  assert.deepEqual(order('time'), ['b', 'series:s', 'c']);
  assert.deepEqual(order('added'), ['b', 'series:s', 'c']);
  assert.deepEqual(order('year'), ['b', 'series:s', 'c']);
  assert.deepEqual(order('chars'), ['series:s', 'b', 'c']);
  assert.deepEqual(gridEntries(games, collections, 'name', 'en', false).map(entry => entry.id), ['b', 'c', 'a1', 'a2'], '名称里的数字按大小排（2 在 10 前）');

  assert.deepEqual(groupEntries(entries, 'engine', { locale: 'en' }).map(group => [group.key, group.entries.map(entry => entry.id)]),
    [['KiriKiri', ['series:s']], ['Unity', ['b']], ['', ['c']]], '没有引擎的放最后');
  assert.deepEqual(groupEntries(entries, 'series', { collections }).map(group => [group.key, group.entries.map(entry => entry.id)]),
    [['series:s', ['a1', 'a2']], ['series:lone', ['b']], ['loose', ['c']]], '按合集分组时成员展开成单张卡');
  assert.deepEqual(groupEntries(entries, 'play', { now: NOW }).map(group => group.key), ['m:2026-12', 'm:2026-11', 'never']);
  assert.deepEqual(groupEntries(entries, 'none').map(group => group.entries.length), [3]);

  /* 12 栏网格（栏宽 72、栏距 24）：侧栏拖到哪都落在栏线上，2–5 栏 */
  assert.equal(snapSpan(3 * 96 - 24, 72, 24), 3);
  assert.equal(snapSpan(3 * 96 + 30, 72, 24), 3);
  assert.equal(snapSpan(3 * 96 + 60, 72, 24), 4);
  assert.equal(snapSpan(10, 72, 24), 2);
  assert.equal(snapSpan(5000, 72, 24), 5);
});

test('新的筛选维度：分类（Galgame / 乙女）、装没装、来源、阅读时长区间；动态合集按存下的条件判断', async () => {
  const { gameFacets, passesFilters } = await web('library-filters.js');
  const otome = { id: 'o', title: 'o', available: true, source: 'steam', readingSeconds: 7200, work: { genres: ['otome', 'romance'], themes: [], developers: [] } };
  const gal = { id: 'g', title: 'g', available: false, readingSeconds: 0, work: { genres: ['drama'], themes: [], developers: [] } };
  assert.deepEqual([gameFacets(otome, NOW).kind, gameFacets(otome, NOW).installed, gameFacets(otome, NOW).source, gameFacets(otome, NOW).time], [['otome'], ['yes'], ['steam'], ['2']]);
  assert.deepEqual([gameFacets(gal, NOW).kind, gameFacets(gal, NOW).installed, gameFacets(gal, NOW).source, gameFacets(gal, NOW).time], [['gal'], ['no'], ['manual'], ['0']]);
  assert.equal(passesFilters(otome, { kind: ['otome'], installed: ['yes'] }, NOW), true);
  assert.equal(passesFilters(gal, { kind: ['otome'] }, NOW), false);
  assert.equal(passesFilters(gal, {}, NOW), true, '空条件全过');
  assert.equal(passesFilters(gal, { bogus: ['x'], time: ['0'] }, NOW), true, '不认识的分面忽略');
});

/* VNDB 标签 g19 Mystery、g147 Drama、g96 Romance */
const tag = (id, rating) => ({ id: 'g' + id, rating, spoiler: 0, lie: false, category: 'cont' });
const WORKS = [
  ['game-a', '霧の館の証言', 'v900101', { released: '2012-06-29', length_minutes: 2400, languages: ['ja', 'zh-Hans'], developers: [{ id: 'p1', name: 'Kirisame', original: null }], tags: [tag(19, 2.8), tag(147, 2.2)] }],
  ['game-b', '路地裏の探偵', 'v900102', { released: '2008-03-28', length_minutes: 900, languages: ['ja'], developers: [{ id: 'p1', name: 'Kirisame', original: null }], tags: [tag(19, 2.6)] }],
  ['game-c', '春風のソナタ', 'v900103', { released: '2021-04-23', length_minutes: 3600, languages: ['ja', 'zh-Hans'], developers: [{ id: 'p2', name: 'Harukaze', original: null }], tags: [tag(96, 2.9), tag(542, 2.8)] }]
];

async function openLibrary(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-manage-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const store = require('../services/store.cjs'), meta = require('../services/game-metadata.cjs');
    const db = store.openStore(root);
    for (const [id, title, vndbId, vn] of WORKS) {
      db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, JSON.stringify({ library: { vndbId, engine: 'KiriKiri' } }));
      meta.save(db, { id: vndbId, ...vn });
    }
    db.close();
  }
  const service = startService(root), real = service.call;
  service.call = (request, ms) => request?.action === 'game_enrich' ? real({ ...request, action: 'game_detail' }, ms) : real(request, ms);
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  return { edge, until };
}

test('游戏库页面：没选过视图时打开就是侧栏 + 主区，封面一样大，排序、筛选和动态合集即时生效', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t);
  const cards = "[...document.querySelectorAll('#library-results .lm-grid [data-member-id]')].map(card=>card.dataset.memberId)";
  const side = "[...document.querySelectorAll('#library-results .lm-side .lm-item')].map(item=>item.dataset.openGame)";

  await edge.evaluate("localStorage.removeItem('megulit-library-view');localStorage.removeItem('megulit-library-wall');localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until(`${cards}.length===3`, '管理视图的网格列出三部作品');
  assert.equal(await edge.evaluate("document.querySelector('#library-results').classList.contains('lib-manage')"), true, '默认是管理视图');
  assert.equal(await edge.evaluate(`${side}.length`), 3, '侧栏也列出三部');
  const sections = "[...document.querySelectorAll('.lm-side .lm-group')].map(n=>n.dataset.group)";
  assert.deepEqual(await edge.evaluate(sections), ['all'], '默认左栏按名称列作品，时间分组由时钟开启');
  assert.deepEqual(await edge.evaluate(side), await edge.evaluate(cards), '名称排序与主区相同');
  const clickClock = () => edge.evaluate("document.querySelector('[data-side-recent]').click();1");
  await clickClock();
  assert.deepEqual(await edge.evaluate(sections), ['never'], '没有打开过的作品单列一组');
  assert.equal(await edge.evaluate("JSON.parse(localStorage.getItem('megulit-library-manage')).sideRecent"), true);
  await clickClock();
  assert.deepEqual(await edge.evaluate(sections), ['all']);
  assert.equal(await edge.evaluate("document.querySelector('[data-side-recent]').getAttribute('aria-pressed')"), 'false');
  const integrated = await edge.evaluate(`(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect();
    const side=rect('.lm-side'),kinds=rect('.lm-scope'),search=rect('.field-search'),list=rect('.lm-list');
    return kinds.bottom<=search.top && search.bottom<=list.top && search.left>=side.left && search.right<=side.right &&
      rect('#game-search').width>100 && rect('.lf-toggle').right<=side.right;})()`);
  assert.ok(integrated, '左栏从上到下是类型、带筛选按钮的搜索、作品列表');

  const sizes = await edge.evaluate("[...document.querySelectorAll('#library-results .lm-grid .lm-cover')].map(cover=>{const r=cover.getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height);})");
  assert.equal(new Set(sizes).size, 1, '封面统一尺寸：' + sizes.join(','));
  const [w, h] = sizes[0].split('x').map(Number);
  assert.ok(Math.abs(h / w - 7 / 5) < 0.02, '封面 5:7');
  /* 12-15 月姫：方形封面垫了一张模糊底图（fitCover 加的 .lm-fill），未安装的灰度规则曾把底图的模糊盖掉，上下露出清晰的放大副本 */
  const fills = await edge.evaluate(`(()=>{const grid=document.querySelector('#library-results .lm-grid'),out={};
    for(const missing of [false,true]){const card=document.createElement('div');card.className='lm-card'+(missing?' is-missing':'');
      card.innerHTML='<button type="button" class="lm-card-hit"><span class="lm-cover is-wide"><img class="lm-fill" alt=""><img alt=""></span><span class="lm-title">x</span></button>';
      grid.append(card);const [fill,img]=card.querySelectorAll('img');out[missing?'missing':'installed']={fill:getComputedStyle(fill).filter,img:getComputedStyle(img).filter};card.remove();}
    return out;})()`);
  for (const [state, filter] of Object.entries(fills)) assert.match(filter.fill, /blur\(16px\)/, state + '：方形封面的底图保持模糊，完整图案只出现一次');
  assert.match(fills.missing.img, /grayscale/, '未安装的封面仍然变灰');
  assert.match(fills.missing.fill, /grayscale/, '未安装的底图一起变灰');
  assert.doesNotMatch(fills.installed.img, /grayscale/, '已安装的封面不变灰');

  const pick = (pref, value) => edge.evaluate(`(()=>{const select=document.querySelector('#library-results select[data-pref="${pref}"]');select.value='${value}';select.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
  await pick('sort', 'year');
  await until(`${cards}.join()==='game-c,game-a,game-b'`, '按年份从新到旧');
  assert.equal(JSON.parse(await edge.evaluate("localStorage.getItem('megulit-library-manage')")).sort, 'year', '排序记住');

  await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
  await until("!!document.querySelector('#library-results .lm-filters [data-filter-facet=\"chinese\"][data-filter-key=\"yes\"]')", '筛选浮层打开，有中文版一项');
  assert.equal(await edge.evaluate("getComputedStyle(document.querySelector('.lf-panel')).display"), 'none', '管理视图里用浮层，不用旧面板');
  await t.test('作品库字阶：正文与按钮 14，辅助计数和筛选条件 12，筛选标题 14，页面标题 22', async () => {
    const scale = await edge.evaluate(`Object.fromEntries(['#game-search', '.lm-item', '.lm-title', '.lm-check', '.lm-total', '.lm-fhead h3', '.lm-row-head h2']
      .map(selector => [selector, getComputedStyle(document.querySelector(selector)).fontSize]))`);
    assert.deepEqual(scale, { '#game-search': '14px', '.lm-item': '14px', '.lm-title': '14px', '.lm-check': '12px',
      '.lm-total': '12px', '.lm-fhead h3': '14px', '.lm-row-head h2': '22px' });
  });
  await t.test('筛选浮层保留细分条件，不重复提供作品类型选择', async () => {
    assert.equal(await edge.evaluate("document.querySelectorAll('.lm-filters [data-fgroup=kind], .lm-filters [data-filter-facet=kind]').length"), 0);
    assert.equal(await edge.evaluate("!!document.querySelector('.lm-filters [data-fgroup=chinese]')"), true);
  });
  /* 2026-12-15 (user: 这筛选太大了 而且很多条目次级的太多了 这样根本放不下啊)：浮层改成搜索框下的小卡，0 计数的选项不列，
     意思相同的分面合成一组，已选条件在浮层顶上排成能逐个去掉的标签。 */
  await t.test('筛选浮层：计数为 0 的选项不显示，已选的和「显示全部」里的照样能选', async () => {
    const statuses = "[...document.querySelectorAll('.lm-filters [data-filter-facet=libraryStatus]')].map(n=>n.dataset.filterKey+':'+n.querySelector('small').textContent)";
    assert.deepEqual(await edge.evaluate(statuses), ['unmarked:3'], '三部都未标记，没开始 / 在玩 / 玩完都是 0，不列');
    assert.equal(await edge.evaluate("[...document.querySelectorAll('.lm-filters .lm-check small')].some(n=>n.textContent==='0')"), false, '整张浮层没有计数为 0 的选项');
    await edge.evaluate("document.querySelector('.lm-filters [data-more-options=libraryStatus]').click();1");
    await until("document.querySelectorAll('.lm-filters [data-filter-facet=libraryStatus]').length===4", '「显示全部」后列出四种标记状态，0 部的也能先存成动态收藏夹');
    await edge.evaluate("document.querySelector('.lm-filters [data-less-options=libraryStatus]').click();1");
    await until("document.querySelectorAll('.lm-filters [data-filter-facet=libraryStatus]').length===1", '「收起」后又只剩有作品的一项');
  });
  /* 2026-12-15 (user: 思路对了 但是尺寸还要小点 其次 为啥有俩全部啊)：合并的分组也只有一个展开入口，写成行尾的「+N」，不像一个条件；子组之间不加竖线。 */
  await t.test('筛选浮层：每组最多一个展开入口，写成「+N」，没有竖线分隔', async () => {
    const look = await edge.evaluate(`(()=>{const panel=document.querySelector('.lm-filters');
      return {perGroup:[...panel.querySelectorAll('[data-fgroup]')].map(g=>g.querySelectorAll('[data-more-options],[data-less-options]').length),
        labels:[...panel.querySelectorAll('[data-more-options]')].map(n=>n.textContent.trim()),seps:panel.querySelectorAll('.lm-fsep').length,
        bordered:[...panel.querySelectorAll('[data-more-options]')].map(n=>getComputedStyle(n).borderTopStyle)};})()`);
    assert.ok(look.perGroup.every(count => count <= 1), '一组最多一个展开入口：' + JSON.stringify(look.perGroup));
    assert.ok(look.labels.length > 0 && look.labels.every(label => /^\+\d+$/.test(label)), '展开入口写成 +N：' + look.labels.join());
    assert.deepEqual([...new Set(look.bordered)], ['none'], '展开入口没有标签那样的框，不像一个条件');
    assert.equal(look.seps, 0, '合并组里不再画竖线');
  });
  await t.test('筛选浮层：意思重复的分组合成一组', async () => {
    const groups = await edge.evaluate("[...document.querySelectorAll('.lm-filters [data-fgroup]')].map(n=>n.dataset.fgroup)");
    for (const gone of ['language', 'time', 'releaseYear', 'source']) assert.ok(!groups.includes(gone), gone + ' 并进了别的组：' + groups.join(','));
    const facetsIn = group => edge.evaluate(`[...new Set([...document.querySelectorAll('.lm-filters [data-fgroup=${group}] [data-filter-facet]')].map(n=>n.dataset.filterFacet))].sort().join()`);
    assert.equal(await facetsIn('chinese'), 'chinese,language', '语言和有没有中文版是一组');
    assert.equal(await facetsIn('play'), 'play,time', '打开记录和阅读时长是一组');
    assert.equal(await facetsIn('year'), 'releaseYear,year', '年代和具体年份是一组');
    assert.equal(await edge.evaluate("!!document.querySelector('.lm-filters [data-filter-facet=language][data-filter-key=zh]')"), false, '「中文」只以「有中文版」出现一次');
  });
  /* 2026-12-15 (user: 我的意思是把尺寸变小点 steam的筛选非常好用)：分组不收起，所有条件一眼看到、点一下就选，每一项都是 24 高的小标签。 */
  await t.test('筛选浮层：不折叠任何分组，条件是一眼能点的 20 高小标签', async () => {
    const look = await edge.evaluate(`(()=>{const panel=document.querySelector('.lm-filters'),opts=[...panel.querySelectorAll('[data-filter-facet]')];
      return {toggles:panel.querySelectorAll('.lm-fbody [aria-expanded], .lm-fbody [hidden]').length,hidden:opts.filter(n=>!n.getClientRects().length).length,count:opts.length,
        tall:Math.max(...opts.map(n=>n.getBoundingClientRect().height)),font:[...new Set(opts.map(n=>getComputedStyle(n).fontSize))].join(),
        groups:[...panel.querySelectorAll('[data-fgroup]')].filter(g=>!g.querySelector('[data-filter-facet]')?.getClientRects().length).map(g=>g.dataset.fgroup)};})()`);
    assert.equal(look.toggles, 0, '没有展开 / 收起按钮，也没有藏起来的分组');
    assert.ok(look.count > 0 && look.hidden === 0, '每个条件都直接看得到：' + JSON.stringify(look));
    assert.deepEqual(look.groups, [], '每个分组都露出了自己的条件');
    assert.ok(look.tall <= 20, '条件做成 20 高的小标签：' + look.tall);
    assert.equal(look.font, '12px', '条件文字用 12 号');
  });
  await t.test('筛选浮层：1280×720 下完整可见，停在状态栏上面', async () => {
    await edge.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    try {
      await sleep(400);
      const box = await edge.evaluate(`(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),panel=r('.lm-filters'),foot=r('.lm-ffoot'),bar=r('.lm-statusbar'),grid=r('.lm-main');
        return {top:panel.top,left:panel.left,right:panel.right,bottom:panel.bottom,width:panel.width,footBottom:foot.bottom,footTop:foot.top,bar:bar.top,grid:grid.width,below:r('.field-search').bottom,scroll:document.querySelector('.lm-fbody').scrollHeight,client:document.querySelector('.lm-fbody').clientHeight};})()`);
      assert.ok(box.top >= box.below && box.left >= 0 && box.right <= 1280, '浮层在搜索框下面、没有出窗口：' + JSON.stringify(box));
      assert.ok(box.bottom <= box.bar, '底边停在状态栏上面：' + JSON.stringify(box));
      assert.ok(box.footTop >= box.top && box.footBottom <= box.bottom, '清空、存为动态收藏夹那一条完整可见');
      assert.ok(box.width <= 760 && box.bottom - box.top <= 420, '浮层比旧版四栏小得多：' + JSON.stringify(box));
      assert.ok(box.scroll <= box.client + 1, '这份库的全部条件不用滚动就能看完：' + JSON.stringify(box));
    } finally {
      await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
    }
  });
  await t.test('筛选浮层：已选条件排成标签，能一个一个去掉', async () => {
    const chips = "[...document.querySelectorAll('.lm-filters .lm-fapplied [data-chip-facet]')].map(n=>n.dataset.chipFacet+':'+n.dataset.chipKey)";
    assert.deepEqual(await edge.evaluate(chips), [], '没选时没有标签');
    await edge.evaluate("document.querySelector('.lm-filters [data-filter-facet=chinese][data-filter-key=yes]').click();1");
    await until(`${chips}.join()==='chinese:yes'`, '选了「有中文版」');
    await edge.evaluate("document.querySelector('.lm-filters [data-filter-facet=language][data-filter-key=ja]').click();1");
    await until(`${chips}.length===2`, '再选「日语」');
    assert.equal(await edge.evaluate("document.querySelectorAll('.lm-filters [data-fgroup=chinese] [aria-checked=true]').length"), 2, '组里两个标签都亮着');
    await edge.evaluate("document.querySelector('.lm-filters .lm-fapplied [data-chip-facet=chinese]').click();1");
    await until(`${chips}.join()==='language:ja'`, '点掉「有中文版」只去掉这一个');
    assert.deepEqual(JSON.parse(await edge.evaluate("localStorage.getItem('megulit-library-filters')")).chinese, [], '存下的条件里也去掉了');
    await edge.evaluate("document.querySelector('.lm-filters .lm-fapplied [data-chip-facet=language]').click();1");
    await until(`${chips}.length===0 && !!document.querySelector('.lm-filters')`, '最后一个也能点掉，浮层还开着');
    await until(`${cards}.length===3`, '条件去光后三部都回来');
  });
  await t.test('题材里隐藏乙女，保留同一部作品的恋爱标签', async () => {
    const tags = await edge.evaluate("[...document.querySelectorAll('.lm-filters [data-fgroup=tags] [data-filter-key]')].map(item=>item.dataset.filterKey)");
    assert.ok(tags.includes('romance'));
    assert.ok(!tags.includes('otome'), tags.join(','));
  });
  await edge.evaluate("document.querySelector('#library-results .lm-filters [data-filter-facet=\"chinese\"][data-filter-key=\"yes\"]').click();1");
  await until(`${cards}.join()==='game-c,game-a'`, '勾选「有中文」以后网格即时收窄');
  assert.deepEqual((await edge.evaluate(side)).sort(), ['game-a', 'game-c'], '侧栏一起收窄');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-filters [data-filter-facet=\"chinese\"][data-filter-key=\"yes\"]').getAttribute('aria-checked')"), 'true');

  await edge.evaluate("document.querySelector('#library-results [data-save-dynamic]').click();1");
  await until("!!document.querySelector('#library-results .lm-name-input')", '起名输入框');
  await edge.evaluate("(()=>{const input=document.querySelector('#library-results .lm-name-input');input.value='有中文的';input.form.requestSubmit();return 1;})()");
  await until("!!document.querySelector('#library-results .lm-side [data-folder]')", '侧栏出现动态收藏夹（2026-12-15 起存进收藏夹表，组的 key 从 dyn: 改成 col:，统一用 data-folder 找）');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-side [data-folder] .lm-group-head').textContent.includes('有中文的')"), true);

  await edge.evaluate("document.querySelector('#library-results [data-chips-clear]').click();1");
  await until(`${cards}.length===3`, '清除条件后三部都回来');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('#library-results .lm-side [data-folder] .lm-item')].map(item=>item.dataset.openGame).sort()"),
    ['game-a', 'game-c'], '动态合集按存下的条件列，不跟当前筛选走');
});
