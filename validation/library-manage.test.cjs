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

test('视图：默认新版库（存过旧版显示方式的人也是）；切到旧版时用存过的那种，1.0 的两档开关也算', async () => {
  const { resolveLibraryView, libraryTheme } = await web('library-themes.js');
  const from = stored => key => stored[key] ?? null, old = more => from({ 'megulit-library-edition': 'old', ...more });
  assert.equal(resolveLibraryView(from({})), 'manage', '从没选过');
  assert.equal(resolveLibraryView(from({ 'megulit-library-view': 'list', 'megulit-library-wall': 'off' })), 'manage', '旧版存过显示方式的人默认也是新版');
  assert.equal(libraryTheme(from({ 'megulit-library-edition': 'bogus' })).id, 'standard');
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

  /* 12-17 店主问「未标记是啥意思」：默认不分组，就没有这一组；按状态分组时叫「没设状态」，排在最后 */
  const marked = gridEntries(games.map(game => ({ ...game, libraryStatus: { a1: 'playing', b: 'finished' }[game.id] || null })), collections, 'name', 'en');
  for (const [locale, names] of [['zh', ['在玩', '玩过', '没设状态']], ['en', ['Playing', 'Played', 'No status']], ['ja', ['プレイ中', 'プレイ済み', 'ステータスなし']]]) {
    assert.deepEqual(groupEntries(marked, 'status', { locale }).map(group => [group.label, group.entries.map(entry => entry.id)]),
      [[names[0], ['series:s']], [names[1], ['b']], [names[2], ['c']]], locale + '：合集跟着有状态的那部走，没设状态的一组放最后');
  }
  assert.deepEqual(groupEntries(marked, 'none').map(group => group.key), ['all'], '不分组时没有「没设状态」这一组');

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

async function openLibrary(t, seed) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-library-manage-')), root = path.join(temp, 'root');
  fs.mkdirSync(root);
  {
    const store = require('../services/store.cjs'), meta = require('../services/game-metadata.cjs');
    const db = store.openStore(root);
    for (const [id, title, vndbId, vn] of WORKS) {
      db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, title, JSON.stringify({ library: { vndbId, engine: 'KiriKiri' } }));
      meta.save(db, { id: vndbId, ...vn });
    }
    seed?.(db, root);
    db.close();
  }
  const service = startService(root), real = service.call;
  service.call = (request, ms) => {
    if (request.action === 'sentences') return Promise.resolve([{ id: 1, game_id: 'game-a', text: '朝が来た。', created_at: 123456789 }]);
    if (request.action === 'learning_level') return Promise.resolve({ level: 'N3' });
    if (request.action === 'learning_goal') return Promise.resolve({ goal: { goals: ['fun'] } });
    return request.action === 'game_enrich' ? real({ ...request, action: 'game_detail' }, ms) : real(request, ms);
  };
  let server, edge;
  t.after(async () => { await edge?.stop(); server?.close(); await service.stop().catch(() => {}); await sleep(300);
    try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  server = await startWeb(service);
  edge = await startEdge(path.join(temp, 'edge'));
  // Complete folder onboarding before the delayed first-run prompt can intercept wheel input.
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('megulit-first-run-folders', '1'); } catch {}" });
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  const until = async (js, what) => {
    for (let i = 0; i < 80; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(250); }
    assert.fail('没有等到：' + what);
  };
  await until('!!window.__megulitTest', '页面就绪');
  return { edge, until };
}

test('学习作品库在当前库打开收录句子，前进后退保留库位置和详情标签', { skip: !hasEdge, timeout: 90000 }, async t => {
  const {edge, until} = await openLibrary(t);
  await edge.evaluate("window.__megulitGo('learning','sentences');1");
  await until("!!document.querySelector('[data-sp-game]')", '作品库');
  const top = await edge.evaluate("(()=>{const m=document.querySelector('#main');m.scrollTop=180;return m.scrollTop})()");
  const shelf = "document.querySelector('[data-sp-game]').click();1";
  const selected = "document.querySelector('[data-detail-tab=sentences]')?.getAttribute('aria-selected')==='true'";
  await edge.evaluate(shelf);
  await until(selected, '收录句子');
  assert.equal(await edge.evaluate("!!document.querySelector('.lm-side')"), true, '标准库应保留侧栏');
  await edge.evaluate("document.querySelector('[data-nav-step=\"-1\"]').click();1");
  await until("!!document.querySelector('[data-sp-game]')", '返回作品库');
  assert.equal(await edge.evaluate("document.querySelector('#main').scrollTop"),top);
  await edge.evaluate("document.querySelector('[data-nav-step=\"1\"]').click();1");
  await until(selected, '前进回到收录句子');
  await edge.evaluate("localStorage.setItem('megulit-library-edition','old');window.__megulitGo('learning','sentences');1");
  await until("!!document.querySelector('[data-sp-game]')", '原创库的库');
  await edge.evaluate(shelf);
  await until(selected, '原创库的收录句子');
  assert.ok(await edge.evaluate("parseFloat(getComputedStyle(document.querySelector('[data-detail-tab=sentences]')).paddingLeft)>=10"), '独立详情的每个标签应有内边距');
  assert.equal(await edge.evaluate("!!document.querySelector('.lm-side')"),false);
});

test('热修：离开库后书籍详情和学习子页还能用滚轮滚动', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until } = await openLibrary(t, db => {
    db.exec("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('novel-0123456789abcdef','Sample','ja','book.epub',1)");
  });
  const navigate = (route, tab = '') => edge.evaluate(`window.__megulitTest.navigate('${route}', '${tab}')`);
  await navigate('library');
  await until('!!document.querySelector(".lm-item[data-open-book]")', '库条目');
  await edge.evaluate('document.querySelector(".lm-item[data-open-book]").click()');
  await until('!!document.querySelector(".nv-book-detail")', '书籍详情');
  const stuck = [];
  for (const tab of ['book', 'kana', 'grammar', 'words', 'sentences', 'readwords', 'dictionary', 'trash', 'growth', 'statistics']) {
    if (tab !== 'book') {
      await navigate(tab === 'statistics' ? tab : 'learning', tab);
      const target = tab === 'growth' ? '#main .profile-page #pp-growth .xp-growth .gr-cal, ' : '';
      await until(`!!document.querySelector('${target}#learning-content[data-tab="${tab}"] > :not(.loading-screen)')`, tab);
    }
    // 数据很少的空库也模拟超出一屏的内容，观察真实滚轮输入能否移动页面
    const scroller = tab === 'book' ? '.lm-is-detail .lm-main' : '#main';
    const x = tab === 'book' ? await edge.evaluate(`Math.round(document.querySelector('${scroller}').getBoundingClientRect().left + 16)`) : 12;
    await edge.evaluate(`(() => {
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      const main = document.querySelector('${scroller}');
      main.querySelector('[data-long-page]')?.remove();
      main.insertAdjacentHTML('beforeend', '<div data-long-page style="height:200vh;flex:none"></div>');
      main.scrollTop = 0;
      // Publish the new scroll area to the compositor before sending a real wheel event.
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
    })()`);
    await edge.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y: 420, deltaX: 0, deltaY: 340 });
    const moved = await edge.evaluate(`new Promise(resolve => {
      /* 按时间等（最多 2 秒），不按帧数：机器忙时合成器晚于 12 帧才把平滑滚动落到 scrollTop；真卡住的页面怎么等都不会动 */
      const until = performance.now() + 2000;
      const check = () => document.querySelector('${scroller}').scrollTop > 0 ? resolve(true)
        : performance.now() > until ? resolve(false) : requestAnimationFrame(check);
      requestAnimationFrame(check);
    })`);
    if (!moved) stuck.push([tab, await edge.evaluate(`[getComputedStyle(document.querySelector('${scroller}')).overflowY, document.elementFromPoint(${x},420).className]`)]);
  }
  assert.deepEqual(stuck, []);
});

test('热修：重画库时首帧仍有已加载的封面和缩略图', { skip: !hasEdge, timeout: 60000 }, async t => {
  const { edge, until } = await openLibrary(t, (db, root) => {
    const dir = path.join(root, 'data/assets/covers');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'a.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
    db.exec("UPDATE games SET cover='a.png' WHERE id='game-a'");
  });
  await edge.evaluate("window.__megulitTest.navigate('library')");
  const loaded = `[...document.querySelectorAll('.lm-thumb img, .lm-grid .lm-cover img:not(.lm-fill)')].filter(img => img.naturalWidth > 0).length`;
  await until(loaded + ' === 2', '封面加载');
  assert.equal(await edge.evaluate(`document.querySelector('[data-side-recent]').click(); ${loaded}`), 2);
});

test('库页面：没选过视图时打开就是侧栏 + 主区，封面一样大，排序、筛选和动态合集即时生效', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { edge, until } = await openLibrary(t);
  const cards = "[...document.querySelectorAll('#library-results .lm-grid [data-member-id]')].map(card=>card.dataset.memberId)";
  const side = "[...document.querySelectorAll('#library-results .lm-side .lm-item')].map(item=>item.dataset.openGame)";

  await edge.evaluate("localStorage.removeItem('megulit-library-view');localStorage.removeItem('megulit-library-wall');localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until(`${cards}.length===3`, '管理视图的网格列出三部作品');
  assert.equal(await edge.evaluate("document.querySelector('#library-results').classList.contains('lib-manage')"), true, '默认是管理视图');
  assert.equal(await edge.evaluate(`${side}.length`), 3, '侧栏也列出三部');
  const sections = "[...document.querySelectorAll('.lm-side .lm-group:not([data-group=status],[data-group=folders])')].map(n=>n.dataset.group)";
  assert.deepEqual(await edge.evaluate(sections), ['all'], '默认左栏按名称列作品，时间分组由时钟开启');
  /* 2026-12-18 (UI tour)：状态只有手动标记才有，作品都没标时侧栏「状态」三行全是 0、组头也是 0，看着像坏了。没设状态的也占一行，组头写全部作品数 */
  const statusSide = "[...document.querySelectorAll('.lm-side .lm-group[data-group=status] [data-filter-facet=libraryStatus]')].map(n=>n.dataset.filterKey+':'+n.querySelector('small').textContent)";
  /* 2026-12-18 店主：「没设状态 3」看不懂，状态学 Bangumi：五个状态一直列着，0 也写，没标的不单列 */
  assert.deepEqual(await edge.evaluate(statusSide), ['unplayed:0', 'playing:0', 'finished:0', 'onhold:0', 'dropped:0'], '五个状态都在，没标过时都是 0');
  assert.equal(await edge.evaluate("document.querySelector('.lm-side .lm-group[data-group=status] .lm-group-bar small').textContent"), '0', '状态组头写标过状态的作品数');
  assert.deepEqual(await edge.evaluate(side), await edge.evaluate(cards), '名称排序与主区相同');
  const group = await edge.evaluate(`(() => {
    const bar = document.querySelector('.lm-side .lm-group[data-group=all] .lm-group-bar');
    const style = getComputedStyle(bar);
    return [style.backgroundColor, style.backdropFilter, style.position, bar.querySelector('small').textContent];
  })()`);
  assert.deepEqual(group, ['rgba(0, 0, 0, 0)', 'none', 'relative', '3'], '分组标题随列表滚动，透明底；计数不带括号（库 v3 左栏）');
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
  await t.test('库字阶：左栏项 14、行高 26、图标 20，正文与按钮 14，辅助计数和筛选条件 12，筛选标题 17，页面标题 22', async () => {
    const scale = await edge.evaluate(`Object.fromEntries(['#game-search', '.lm-item', '.lm-title', '.lm-check', '.lm-total', '.lm-fhead h3', '.lm-row-head h2']
      .map(selector => [selector, getComputedStyle(document.querySelector(selector)).fontSize]))`);
    assert.deepEqual(await edge.evaluate("['.lm-group-head','.lm-side-row','.lm-item','.lm-thumb'].map(sel=>document.querySelector(sel).offsetHeight)"), [26,26,26,20]);
    assert.deepEqual(scale, { '#game-search': '14px', '.lm-item': '14px', '.lm-title': '14px', '.lm-check': '12px',
      '.lm-total': '12px', '.lm-fhead h3': '17px', '.lm-row-head h2': '22px' });
  });
  await t.test('筛选浮层保留细分条件，不重复提供作品类型选择', async () => {
    assert.equal(await edge.evaluate("document.querySelectorAll('.lm-filters [data-fgroup=kind], .lm-filters [data-filter-facet=kind]').length"), 0);
    assert.equal(await edge.evaluate("!!document.querySelector('.lm-filters [data-fgroup=chinese]')"), true);
  });
  const openPick = async group => {
    await edge.evaluate(`document.querySelector('.lm-filters [data-pick-open="${group}"]').click();1`);
    await until(`!!document.querySelector('.lm-filters .lm-pickpop[data-pick-for="${group}"]')`, group + ' 的下拉框展开');
  };
  const closePick = () => edge.evaluate("document.querySelector('.lm-filters .lm-fhead h3').click();1");
  /* 2026-12-15 (user: 这筛选太大了 而且很多条目次级的太多了 这样根本放不下啊)：浮层改成搜索框下的小卡，0 计数的选项不列，意思相同的分面合成一组。 */
  await t.test('筛选浮层：复选框里不列计数为 0 的选项，0 部的值在下拉框里淡色排在后面', async () => {
    const statuses = "[...document.querySelectorAll('.lm-filters .lm-fbody [data-filter-facet=libraryStatus]')].map(n=>n.dataset.filterKey+':'+n.dataset.count)";
    assert.deepEqual(await edge.evaluate(statuses), ['unmarked:3'], '三部都未标记，没开始 / 在玩 / 玩完都是 0，不列');
    assert.equal(await edge.evaluate("[...document.querySelectorAll('.lm-filters .lm-fbody [data-filter-facet]')].some(n=>n.dataset.count==='0')"), false, '复选框里没有计数为 0 的选项');
    await openPick('tags');
    const order = await edge.evaluate("[...document.querySelectorAll('.lm-pickpop [data-filter-facet]')].map(n=>Number(n.dataset.count))");
    assert.ok(order.length > 0, '题材下拉框里有值');
    assert.ok(order.indexOf(0) === -1 || order.slice(order.indexOf(0)).every(count => count === 0), '0 部的值排在有作品的后面：' + order.join());
    await closePick();
  });
  /* 2026-12-15 (user: 筛选思路是对的但现在看起来太丑太乱了啊 / 你看 都学学)：照 Steam 库的 Library Filters：几列紧凑复选框，不带计数、不描边；
     值多的分面（题材、语言、年份、品牌、作者、引擎）收进下拉框，展开后能搜；只用一种强调色；小字用无衬线。 */
  await t.test('筛选浮层：照 Steam 做成紧凑复选框列，不带计数和描边，长列表收进下拉框', async () => {
    const look = await edge.evaluate(`(()=>{const panel=document.querySelector('.lm-filters'),opts=[...panel.querySelectorAll('.lm-fbody [data-filter-facet]')];
      return {facets:[...new Set(opts.map(n=>n.dataset.filterFacet))],counts:panel.querySelectorAll('.lm-fbody .lm-check small').length,
        tall:Math.max(...opts.map(n=>n.getBoundingClientRect().height)),font:[...new Set(opts.map(n=>getComputedStyle(n).fontSize))].join(),
        borders:[...new Set(opts.map(n=>getComputedStyle(n).borderTopStyle))].join(),serif:opts.some(n=>/serif/i.test(getComputedStyle(n).fontFamily)&&!/sans-serif/i.test(getComputedStyle(n).fontFamily)),
        picks:[...panel.querySelectorAll('[data-pick-open]')].map(n=>n.dataset.pickOpen).sort().join(),old:panel.querySelectorAll('[data-more-options],.lm-fsep,.lm-ffind,.lm-fapplied').length,
        names:[...panel.querySelectorAll('.lm-fname')].map(n=>n.getBoundingClientRect().height)};})()`);
    for (const long of ['genres', 'themes', 'language', 'brand', 'author', 'engine', 'releaseYear']) assert.ok(!look.facets.includes(long), long + ' 不铺开：' + look.facets.join());
    assert.ok(look.picks.includes('tags') && look.picks.includes('chinese'), '题材和语言是下拉框：' + look.picks);
    assert.equal(look.counts, 0, '复选框后面不带计数');
    assert.ok(look.tall <= 20, '复选框一行不超过 20 高：' + look.tall);
    assert.equal(look.font, '12px', '复选框文字 12 号');
    assert.equal(look.borders, 'none', '复选框行没有描边');
    assert.equal(look.serif, false, '浮层里的小字用无衬线');
    assert.equal(look.old, 0, '没有「+N」、竖线、组内放大镜和顶部标签行');
    assert.ok(look.names.every(height => height <= 20), '分组名都是单行');
  });
  await t.test('筛选浮层：意思重复的分组合成一组', async () => {
    const groups = await edge.evaluate("[...document.querySelectorAll('.lm-filters [data-fgroup]')].map(n=>n.dataset.fgroup)");
    for (const gone of ['language', 'time', 'releaseYear', 'source']) assert.ok(!groups.includes(gone), gone + ' 并进了别的组：' + groups.join(','));
    const facetsIn = group => edge.evaluate(`[...new Set([...document.querySelectorAll('.lm-filters [data-fgroup=${group}] [data-filter-facet]')].map(n=>n.dataset.filterFacet))].sort().join()`);
    assert.equal(await facetsIn('chinese'), 'chinese', '「有没有中文版」是复选框');
    assert.equal(await edge.evaluate("document.querySelector('.lm-filters [data-fgroup=chinese] [data-pick-open]')?.dataset.pickFacets"), 'language', '语言下拉框和有没有中文版在一组');
    assert.equal(await facetsIn('play'), 'play,time', '打开记录和阅读时长是一组');
    await openPick('chinese');
    assert.equal(await edge.evaluate("!!document.querySelector('.lm-pickpop [data-filter-facet=language][data-filter-key=zh]')"), false, '「中文」只以「有中文版」出现一次');
    await closePick();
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
      assert.ok(box.width <= 760 && box.bottom - box.top <= 460, '浮层比旧版四栏小得多：' + JSON.stringify(box));
      assert.ok(box.scroll <= box.client + 1, '这份库的全部条件不用滚动就能看完：' + JSON.stringify(box));
      /* 12-15 下拉框曾往上翻、盖住浮层标题和搜索框：现在先往下开，高度收到状态栏上方 */
      for (const group of await edge.evaluate("[...document.querySelectorAll('.lm-filters [data-pick-open]')].map(n=>n.dataset.pickOpen)")) {
        await openPick(group);
        const pop = await edge.evaluate(`(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),pop=r('.lm-pickpop'),at=r('[data-pick-open="${group}"]');
          return {top:pop.top,bottom:pop.bottom,trigger:at.bottom,bar:r('.lm-statusbar').top,panel:r('.lm-filters').top};})()`);
        assert.ok(pop.top >= pop.trigger && pop.bottom <= pop.bar, group + ' 的下拉框在按钮下方、状态栏上面：' + JSON.stringify(pop));
        await closePick();
      }
    } finally {
      await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
    }
  });
  await t.test('筛选浮层：下拉框里勾选的值写在按钮上，复选框和下拉框里的条件都能一个一个去掉', async () => {
    const saved = () => edge.evaluate("localStorage.getItem('megulit-library-filters')").then(JSON.parse);
    await edge.evaluate("document.querySelector('.lm-filters [data-filter-facet=chinese][data-filter-key=yes]').click();1");
    await until("document.querySelector('.lm-filters [data-filter-facet=chinese][data-filter-key=yes]').getAttribute('aria-checked')==='true'", '勾上「有中文版」');
    await openPick('chinese');
    const ja = await edge.evaluate("document.querySelector('.lm-pickpop [data-filter-facet=language][data-filter-key=ja] span').textContent");
    await edge.evaluate("document.querySelector('.lm-pickpop [data-filter-facet=language][data-filter-key=ja]').click();1");
    await until("!!document.querySelector('.lm-pickpop [data-filter-facet=language][data-filter-key=ja][aria-checked=true]')", '下拉框里勾上日语后它还开着');
    assert.equal(await edge.evaluate("document.querySelector('.lm-filters [data-pick-open=chinese] span').textContent"), ja, '按钮上写着已选的语言');
    assert.deepEqual((await saved()).language, ['ja']);
    await edge.evaluate("document.querySelector('.lm-filters [data-filter-facet=chinese][data-filter-key=yes]').click();1");
    await until("!document.querySelector('.lm-pickpop') && document.querySelector('.lm-filters [data-filter-facet=chinese][data-filter-key=yes]').getAttribute('aria-checked')==='false'", '点下拉框外面的复选框：下拉框收起，这一下照常取消「有中文版」');
    assert.deepEqual((await saved()).chinese, [], '存下的条件里也去掉了');
    await openPick('chinese');
    await edge.evaluate("document.querySelector('.lm-pickpop [data-filter-facet=language][data-filter-key=ja]').click();1");
    await until("document.querySelector('.lm-filters [data-pick-open=chinese] span').textContent!==" + JSON.stringify(ja), '取消日语后按钮回到「任意语言」');
    await closePick();
    await until(`${cards}.length===3 && !document.querySelector('.lm-pickpop')`, '条件去光后三部都回来');
  });
  /* 2026-12-15 (user: 列表改成双列 / 统一控件)：值多的下拉框排两列；复选框和应用里其他复选框是同一套（圆角、凹槽底、选中红底） */
  await t.test('筛选浮层：长下拉框排两列，复选框和应用里的复选框同一个样子', async () => {
    await openPick('tags');
    const lefts = await edge.evaluate(`(()=>{const pop=document.querySelector('.lm-pickpop');pop.classList.add('is-two');
      const out=[...new Set([...pop.querySelectorAll('.lm-picklist .lm-check')].map(n=>Math.round(n.getBoundingClientRect().left)))].length;pop.classList.remove('is-two');return out;})()`);
    assert.equal(lefts, 2, '值多时选项排成两列');
    assert.equal(await edge.evaluate("document.querySelector('.lm-pickpop').classList.contains('is-two')"), await edge.evaluate("document.querySelectorAll('.lm-pickpop .lm-check').length>6"), '超过 6 项才排两列');
    await closePick();
    const look = await edge.evaluate(`(()=>{const main=document.querySelector('.main'),native=document.createElement('input');native.type='checkbox';native.checked=true;main.append(native);
      const box=document.createElement('button');box.className='lm-check';box.setAttribute('role','checkbox');box.setAttribute('aria-checked','true');box.innerHTML='<i></i><span>x</span>';
      document.querySelector('.lm-filters .lm-fopts').append(box);const a=getComputedStyle(native),b=getComputedStyle(box.querySelector('i'));
      const out={native:[a.backgroundColor,a.borderTopLeftRadius],ours:[b.backgroundColor,b.borderTopLeftRadius]};native.remove();box.remove();return out;})()`);
    assert.deepEqual(look.ours, look.native, '勾上后的方框和应用里的复选框同色同圆角：' + JSON.stringify(look));
  });
  /* 2026-12-15 (user: 作品年份筛选不要删 优化成能自己输入几几年几月到几几年几月)：起止两个年月框，可只填一端；常用范围一点就填好 */
  await t.test('筛选浮层：发行年月可以输入起止年月，只填一端也行，常用范围一点就填好', async () => {
    const saved = () => edge.evaluate("localStorage.getItem('megulit-library-filters')").then(JSON.parse);
    const type = (key, value) => edge.evaluate(`(()=>{const i=document.querySelector('.lm-filters [data-range=${key}]');i.focus();i.value=${JSON.stringify(value)};i.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    const values = "[...document.querySelectorAll('.lm-filters [data-range]')].map(i=>i.value).join('|')";
    await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());1");
    await type('releasedFrom', '2012-7');
    await until(`${cards}.join()==='game-c'`, '从 2012 年 7 月起：2012 年 6 月的那部不算');
    assert.equal(await edge.evaluate(values), '2012-07|', '写成完整年月，终点空着');
    assert.equal(await edge.evaluate("document.activeElement?.dataset.range"), 'releasedFrom', '重画后光标还在原来的框里');
    await type('releasedTo', '2008');
    await until(`${cards}.length===2`, '起点晚于终点时两端对调：2008 年到 2012 年 7 月');
    assert.equal(await edge.evaluate(values), '2008-01|2012-07');
    assert.deepEqual([(await saved()).releasedFrom, (await saved()).releasedTo], [['2008-01'], ['2012-07']], '和其他条件一样存下来');
    await type('releasedTo', '明年');
    assert.equal(await edge.evaluate("document.querySelector('.lm-filters [data-range=releasedTo]').getAttribute('aria-invalid')"), 'true', '认不出的年月标红，不改条件');
    assert.equal(await edge.evaluate(`${cards}.length`), 2);
    await edge.evaluate("document.querySelector('.lm-filters [data-range-preset=\"2000-01|2009-12\"]').click();1");
    await until(`${cards}.join()==='game-b'`, '点「2000–2009」只剩 2008 年那部');
    assert.equal(await edge.evaluate(values), '2000-01|2009-12', '常用范围填进两个框');
    assert.equal(await edge.evaluate("document.querySelector('.lm-filters [data-range-preset=\"2000-01|2009-12\"]').getAttribute('aria-checked')"), 'true');
    await edge.evaluate("document.querySelector('.lm-filters [data-range-preset=\"2000-01|2009-12\"]').click();1");
    await until(`${cards}.length===3`, '再点一下清掉范围');
    assert.equal(await edge.evaluate(values), '|');
  });
  /* #2405 评审：年月框按回车要生效；按 Esc 和离开输入框一样，写好的年月先生效再关浮层。用真实按键，不派发 change */
  await t.test('筛选浮层：年月框按回车生效，按 Esc 先生效再关浮层', async () => {
    await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());1");
    const KEYS = { Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 } };
    const press = async key => { await edge.send('Input.dispatchKeyEvent', { type: 'keyDown', ...KEYS[key] }); await edge.send('Input.dispatchKeyEvent', { type: 'keyUp', ...KEYS[key] }); };
    const typeIn = async (key, text) => { await edge.evaluate(`(()=>{const i=document.querySelector('.lm-filters [data-range=${key}]');i.focus();i.select();return 1})()`); await edge.send('Input.insertText', { text }); };
    await typeIn('releasedFrom', '2012-6');
    await press('Enter');
    await until(`${cards}.join()==='game-c,game-a'`, '回车后从 2012 年 6 月起生效');
    assert.equal(await edge.evaluate("document.querySelector('.lm-filters [data-range=releasedFrom]').value"), '2012-06');
    assert.equal(await edge.evaluate("document.activeElement?.dataset.range"), 'releasedFrom', '回车后光标还在框里');
    await typeIn('releasedTo', '2015');
    await press('Escape');
    await until(`!document.querySelector('.lm-filters') && ${cards}.join()==='game-a'`, 'Esc 关浮层前，写好的终点已经生效');
    assert.deepEqual(JSON.parse(await edge.evaluate("localStorage.getItem('megulit-library-filters')")).releasedTo, ['2015-12']);
    await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
    await until("!!document.querySelector('.lm-filters [data-chips-clear]')", '重新打开浮层');
    await edge.evaluate("document.querySelector('.lm-ffoot [data-chips-clear]').click();1");
    await until(`${cards}.length===3`, '清空后三部都回来');
    await edge.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  });
  /* #2405 评审：长下拉框（品牌、作者、引擎）滚到下面勾选后跳回顶部。这里把列表压到一行高，好在三部作品的库里也要滚；品牌是「其中之一」，勾了顺序不变 */
  await t.test('筛选浮层：长下拉框滚到下面勾选后不跳回顶部，勾的那一项还在视野里并有焦点', async () => {
    await edge.evaluate("document.head.insertAdjacentHTML('beforeend','<style id=\"short-pick\">.lm-picklist{max-height:24px!important}</style>');1");
    if (!await edge.evaluate("!!document.querySelector('.lm-filters')")) await edge.evaluate("document.querySelector('.field-search .lf-toggle').click();1");
    await until("!!document.querySelector('.lm-filters [data-pick-open=brand]')", '浮层开着');
    await openPick('brand');
    const last = await edge.evaluate("(()=>{const list=document.querySelector('.lm-pickpop .lm-picklist');list.scrollTop=list.scrollHeight;const n=[...list.querySelectorAll('.lm-check')].at(-1);n.focus();n.click();return n.dataset.filterKey})()");
    await until(`document.querySelector('.lm-pickpop [data-filter-key="${last}"]')?.getAttribute('aria-checked')==='true'`, '勾上列表最后一项');
    const view = await edge.evaluate(`(()=>{const list=document.querySelector('.lm-pickpop .lm-picklist'),n=list.querySelector('[data-filter-key="${last}"]'),a=list.getBoundingClientRect(),b=n.getBoundingClientRect();
      return {top:list.scrollTop,inside:b.top>=a.top-1&&b.bottom<=a.bottom+1,focus:document.activeElement===n};})()`);
    assert.ok(view.top > 0, '列表没有跳回顶部：' + JSON.stringify(view));
    assert.ok(view.inside && view.focus, '勾的那一项还在视野里、焦点在它上面：' + JSON.stringify(view));
    await edge.evaluate(`document.querySelector('.lm-pickpop [data-filter-key="${last}"]').click();1`);
    await until(`document.querySelector('.lm-pickpop [data-filter-key="${last}"]')?.getAttribute('aria-checked')==='false'`, '再取消');
    await closePick();
    await edge.evaluate("document.getElementById('short-pick').remove();1");
  });
  await t.test('题材里隐藏乙女，保留同一部作品的恋爱标签', async () => {
    await openPick('tags');
    const tags = await edge.evaluate("[...document.querySelectorAll('.lm-pickpop [data-filter-key]')].map(item=>item.dataset.filterKey)");
    assert.ok(tags.includes('romance'));
    assert.ok(!tags.includes('otome'), tags.join(','));
    await closePick();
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

test('主页常驻在类型筛选上方，从书籍详情回到库并保留焦点', { skip: !hasEdge, timeout: 90000 }, async t => {
  const { edge, until } = await openLibrary(t, db => {
    db.exec("INSERT INTO novels(id,title,author,languages,local_path,added_at,last_opened_at) VALUES('novel-0123456789abcdef','Sample','試験用の長い著者名','ja','book.epub',1,1700000000)");
  });
  await edge.evaluate("window.__megulitTest.navigate('library')");
  await until('!!document.querySelector(".lm-item[data-open-book]")', '库条目');
  await until('!!document.querySelector(".lm-recent.is-book .lm-stat:nth-child(2) b")', '最近阅读的作者');
  assert.ok(await edge.evaluate(`(() => {
    const name = document.querySelector('.lm-recent.is-book .lm-stat:nth-child(2) b');
    return name.textContent === '試験用の長い著者名' && name.scrollWidth <= name.clientWidth && name.scrollHeight <= name.clientHeight;
  })()`), '作者完整显示');
  assert.ok(await edge.evaluate("!!document.querySelector('.lm-side [data-library-home][aria-current=page]')"));
  await edge.evaluate("document.querySelector('.lm-item[data-open-book]').click()");
  await until('!!document.querySelector(".nv-book-detail")', '书籍详情');
  assert.ok(await edge.evaluate("document.querySelector('[data-library-home]').getBoundingClientRect().bottom <= document.querySelector('.lm-scope').getBoundingClientRect().top"));
  await edge.evaluate("document.querySelector('[data-notice-close]')?.click()");
  const focused = await edge.evaluate("document.querySelector('[data-library-home]').click();document.activeElement.matches('[data-library-home][aria-current=page]')");
  await until('!document.querySelector(".nv-book-detail") && !!document.querySelector(".lm-grid")', '回到库');
  assert.ok(focused);
  const side = () => edge.evaluate(`(() => {
    const rail = document.querySelector('.lm-side'), home = rail.querySelector('[data-library-home]');
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = getComputedStyle(rail).backgroundColor;
    ctx.fillRect(0,0,1,1);
    return [ctx.getImageData(0,0,1,1).data[3], home.offsetWidth > 0 && home.getBoundingClientRect().bottom <= rail.querySelector('.lm-scope').getBoundingClientRect().top];
  })()`);
  const initial = await side();
  await edge.evaluate("(()=>{const q=document.querySelector('#game-search');q.focus();q.value='no-local-match';q.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await until("!!document.querySelector('.lm-side .lm-list .lm-empty') && !document.querySelector('[data-library-home][aria-current]')", '无本地匹配');
  const during = await side();
  assert.ok(during[0] > 0 && during[0] < 255 && during[1], '搜索时侧栏半透明且主页按钮可用 ' + during);
  assert.deepEqual(during, initial);
  await edge.evaluate("document.querySelector('[data-library-home]').click();1");
  await until("document.querySelector('#game-search').value==='' && !!document.querySelector('.lm-item[data-open-book]')", '主页清除搜索');
  assert.deepEqual(await side(), initial);
});

/* 2026-12-18 (UI tour)：列表视图里合集那一行「适配」列是空的，单作的行都有。合集行写成员里最好的状态，成员都没文件时和单作一样写文件不在 */
test('列表视图：合集行的适配列不空', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { edge, until } = await openLibrary(t, db => {
    db.exec("INSERT INTO series(id,name,source,created_at,updated_at) VALUES('s','霧の館シリーズ','manual',1,1)");
    const add = db.prepare("INSERT INTO series_memberships(game_id,series_id,custom_order,source) VALUES(?,'s',?,'manual')");
    add.run('game-a', 1); add.run('game-b', 2);
  });
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-main [data-layout=rows]')", '布局切换按钮');
  await edge.evaluate("document.querySelector('.lm-main [data-layout=rows]').click();1");
  await until("!!document.querySelector('.lm-rows [data-open-series]') && !!document.querySelector('.lm-rows [data-open-game=game-c]')", '列表视图里的合集行和单作行');
  const column = sel => edge.evaluate(`document.querySelector('.lm-rows ${sel} .lm-col-adapt').textContent.trim()`);
  const single = await column('[data-open-game=game-c]');
  assert.ok(single, '单作行有适配列');
  assert.equal(await column('[data-open-series]'), single, '合集行的适配列和成员状态相同的单作一样，不是空的');
  assert.equal(await edge.evaluate("!!document.querySelector('.lm-rows [data-open-series] .lm-col-adapt .lm-dot')"), true, '合集行也有状态点');
});

test('左栏宽度迁移：旧的档位（span）按内容区宽度换成像素，读不出来留空用默认宽度，像素值夹在 240–640', async () => {
  const { savedSideWidth, clampSideWidth, nearestSpan, SIDE_WIDTH } = await web('library-manage-model.js');
  assert.equal(savedSideWidth({ span: 2 }, 1920), 320, '旧的 2 栏在 1920 宽的窗口里是 320px');
  assert.equal(savedSideWidth({ span: 4 }, 1440), 480);
  assert.equal(savedSideWidth({ span: 5 }, 1920), SIDE_WIDTH.max, '换算后超过上限的夹到最宽');
  assert.equal(savedSideWidth({ sideWidth: 413, span: 3 }, 1920), 413, '存过像素宽度的用像素宽度');
  assert.equal(savedSideWidth({ sideWidth: 9999 }, 1920), SIDE_WIDTH.max);
  assert.equal(savedSideWidth({ sideWidth: 12 }, 1920), SIDE_WIDTH.min);
  assert.equal(savedSideWidth({ sideWidth: 'abc', span: 3 }, 1920), 480, '坏的像素值退回旧档位');
  for (const saved of [{}, null, { span: 9 }, { span: '3' }, { sideWidth: 'abc' }, { sideWidth: null, span: 7 }]) assert.equal(savedSideWidth(saved, 1920), null, JSON.stringify(saved));
  assert.equal(savedSideWidth({ span: 3 }, 0), null, '量不到窗口宽度时留空（CSS 仍按旧档位画）');
  assert.equal(clampSideWidth(413.4), 413);
  assert.equal(nearestSpan(413, 1920), 3, '像素宽度换回最近的档位，旧版本读得懂');
  assert.equal(nearestSpan(640, 1920), 4);
});

test('左栏像 Steam 一样无极拖宽：停在拖到的宽度（不吸附栏线），方向键微调，重新打开还是这个宽度；旧档位迁移成像素', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { edge, until } = await openLibrary(t);
  const sideWidth = "Math.round(document.querySelector('#library-results .lm-side').getBoundingClientRect().width)";
  const saved = () => edge.evaluate("localStorage.getItem('megulit-library-manage')").then(JSON.parse);
  const reopen = async () => {
    /* 等新页面：旧页面上也有 __megulitTest，先做个记号，记号没了才是重新打开的页面 */
    await edge.evaluate('window.__beforeReload = 1;location.reload();1').catch(() => {});
    await until('!window.__beforeReload && !!window.__megulitTest', '重新打开页面');
    await edge.evaluate("window.__megulitTest.navigate('library');1");
    await until("!!document.querySelector('#library-results .lm-resize')", '库的左栏');
  };
  await edge.evaluate("localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#library-results .lm-resize')", '库的左栏');
  /* 首启弹窗会挡住真实指针 */
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close());1");
  /* 真实指针拖动：按住左栏右边，拖到 413px（1920 宽时栏线在 320 / 480 / 640，旧版会吸到 480） */
  const [x, y, left] = await edge.evaluate("(() => { const r = document.querySelector('#library-results .lm-resize').getBoundingClientRect(), s = document.querySelector('#library-results .lm-side').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), s.left]; })()");
  const mouse = (type, px, buttons) => edge.send('Input.dispatchMouseEvent', { type, x: px, y, button: 'left', buttons, clickCount: 1 });
  await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await mouse("mousePressed", x, 1);
  for (const px of [x - 40, x - 20, 300]) await mouse('mouseMoved', px, 1);
  /* 拖到一半库因为后台数据重画（这里切两次时钟），拖动条换成了新节点：拖动不能断，宽度也不能跳回去 */
  await edge.evaluate("window.__oldHandle = document.querySelector('#library-results .lm-resize');document.querySelector('[data-side-recent]').click();document.querySelector('[data-side-recent]').click();1");
  assert.equal(await edge.evaluate("window.__oldHandle.isConnected"), false, '拖动条确实被重画换掉了');
  for (const px of [380, left + 413]) await mouse('mouseMoved', px, 1);
  /* 拖动中每帧改一次宽度：等下一帧画出来，不按固定毫秒等 */
  await until(`${sideWidth} === 413`, '拖动中左栏跟着指针停在 413px，不吸附栏线');
  await mouse('mouseReleased', left + 413, 0);
  await sleep(100);
  assert.equal(await edge.evaluate(sideWidth), 413, '松手后停在拖到的宽度');
  assert.equal((await saved()).sideWidth, 413, '记住像素宽度');
  assert.equal(await edge.evaluate("document.querySelector('#library-results .lm-resize').getAttribute('aria-valuenow')"), '413');
  await edge.evaluate("document.querySelector('#library-results .lm-resize').focus();1");
  await edge.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await edge.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  /* 方向键和重新打开是程序改宽度，会平滑过渡：等过渡走完再量 */
  await until(`${sideWidth} === 421`, '方向键一次 8px');
  await reopen();
  await until(`${sideWidth} === 421`, '重新打开还是这个宽度');
  /* 旧版本存的档位：2 栏迁移成对应的像素宽度；坏值不报错，用默认宽度（3 栏） */
  await edge.evaluate("localStorage.setItem('megulit-library-manage', JSON.stringify({ span: 2, sort: 'year' }));1");
  await reopen();
  await until(`${sideWidth} === Math.round(innerWidth * 2 / 12)`, '旧的 2 栏换成对应的像素宽度');
  assert.equal(await edge.evaluate("document.querySelector('#library-results [data-pref=sort]').value"), 'year', '同一存储键里的其他设置不丢');
  await edge.evaluate("localStorage.setItem('megulit-library-manage', JSON.stringify({ span: 'x', sideWidth: 'abc' }));1");
  await reopen();
  await until(`${sideWidth} === Math.round(Math.min(640, Math.max(240, document.querySelector('#library-results').getBoundingClientRect().width * 3 / 12)))`, '读不出来用默认宽度');
});

test('左栏顶部「主页」和下面的类型下拉是同一套：同左缩进、同宽同高、同字号、同图标大小、同底色；收起按钮对齐下面最右那颗开关', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await edge.evaluate("localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#library-results .lm-home') && !!document.querySelector('#library-results .lm-scope')", '库的左栏');
  const look = await edge.evaluate(`(() => {
    const q = s => document.querySelector('#library-results ' + s), box = el => el.getBoundingClientRect();
    const pick = el => { const c = getComputedStyle(el), r = box(el), icon = box(el.querySelector('svg')); return { left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height), font: c.fontSize + '/' + c.lineHeight + ' ' + c.fontWeight, padLeft: c.paddingLeft, radius: c.borderRadius, bg: c.backgroundColor, border: c.borderTopWidth + ' ' + c.borderTopColor, icon: Math.round(icon.width) + 'x' + Math.round(icon.height), iconLeft: Math.round(icon.left - r.left) }; };
    const home = q('.lm-home'), scope = q('.lm-scope'), fold = q('.lm-side-top [data-side-toggle]'), ready = q('[data-side-installed]'), search = document.querySelector('.field-search');
    return { home: pick(home), scope: pick(scope), gap: Math.round(box(scope).top - box(home).bottom), searchLeft: Math.round(box(search).left),
      fold: [Math.round(box(fold).right), Math.round(box(fold).width), Math.round(box(fold).height)], ready: [Math.round(box(ready).right), Math.round(box(ready).width), Math.round(box(ready).height)] };
  })()`);
  assert.deepEqual(look.home, look.scope, '主页一格和类型下拉的位置、宽高、字号、缩进、图标、底色一致');
  assert.equal(look.searchLeft, look.scope.left, '搜索框也在同一条左缩进上');
  assert.ok(look.gap >= 4 && look.gap <= 12, '主页和下面一行的间距和下面各行一样紧（实际 ' + look.gap + 'px）');
  assert.deepEqual(look.fold, look.ready, '收起按钮和下面最右那颗开关同样大小、右边对齐');
});

test('左栏宽度：收起、展开、方向键这些程序改宽度时两栏平滑过渡；手动拖动时不过渡、跟手；系统要求减少动画时不过渡', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { edge, until } = await openLibrary(t);
  await edge.evaluate("localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#library-results .lm-resize')", '库的左栏');
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close());1");
  /* 点一下后同步取正在跑的过渡：库两栏的 grid-template-columns 和搜索框的 width */
  const moving = "(() => { const host = document.querySelector('#library-results'), search = document.querySelector('.field-search'); return [...host.getAnimations(), ...search.getAnimations()].map(a => a.transitionProperty).filter(p => p === 'grid-template-columns' || p === 'width').sort().join(','); })()";
  const clickThen = sel => edge.evaluate(`(() => { document.querySelector('#library-results ${sel}').click(); return ${moving}; })()`);
  /* 机器忙时画面不走，固定等一会儿过渡还停在起点，反着点一下就没有东西可过渡：等到真的走完 */
  const still = `!${moving}`;
  await until(still, '打开时的过渡走完');
  assert.match(await clickThen('.lm-side-top [data-side-toggle]'), /grid-template-columns/, '收起左栏：两栏平滑过渡');
  await until("!!document.querySelector('#library-results .lm-show-side')", '左栏收起');
  await until(still, '收起的过渡走完');
  assert.match(await clickThen('.lm-show-side'), /grid-template-columns/, '展开左栏：两栏平滑过渡');
  await until("!!document.querySelector('#library-results .lm-resize') && !document.querySelector('#library-results').getAnimations().length", '展开完');
  const sideWidth = "Math.round(document.querySelector('#library-results .lm-side').getBoundingClientRect().width)";
  const start = await edge.evaluate(sideWidth);
  assert.equal(await edge.evaluate(`(() => { const h = document.querySelector('#library-results .lm-resize'); h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); return ${moving}; })()`), 'grid-template-columns,width', '方向键改宽度：两栏和搜索框一起过渡');
  await until(`${sideWidth} === ${start + 8}`, '过渡走完停在加宽 8px');
  /* 真实指针拖动：拖动中没有宽度过渡，左栏每帧就是指针的位置 */
  const [x, y, left] = await edge.evaluate("(() => { const r = document.querySelector('#library-results .lm-resize').getBoundingClientRect(), s = document.querySelector('#library-results .lm-side').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2), s.left]; })()");
  const mouse = (type, px, buttons) => edge.send('Input.dispatchMouseEvent', { type, x: px, y, button: 'left', buttons, clickCount: 1 });
  await edge.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await mouse('mousePressed', x, 1);
  for (const px of [x + 20, x + 60, left + 500]) await mouse('mouseMoved', px, 1);
  await until(`${sideWidth} === 500`, '拖动中左栏跟着指针');
  assert.equal(await edge.evaluate(moving), '', '拖动中没有宽度过渡');
  await mouse('mouseMoved', left + 460, 1);
  await until(`${sideWidth} === 460`, '拖动中左栏跟着指针往回');
  assert.equal(await edge.evaluate(moving), '', '往回拖也没有宽度过渡');
  await mouse('mouseReleased', left + 460, 0);
  await until("!document.querySelector('#library-results').classList.contains('lm-resizing')", '松手后恢复过渡');
  /* 系统要求减少动画：程序改宽度也直接到位 */
  await edge.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await clickThen('.lm-side-top [data-side-toggle]'), '', '减少动画时收起不过渡');
});

test('详情页（游戏、小说）每个标签：内容区不再放和选中标签同名的标题', { skip: !hasEdge && 'Edge not installed', timeout: 180000 }, async t => {
  /* 店主定过的规矩：标签已经选中，内容区就不能再拿标签名当标题（2026-12-18「分支图」标签下又挂了一个「分支图」大标题）。
     标题元素：h1–h6、role=heading，以及字号不小于 20px 的文字块；只看标签栏后面的内容 */
  const { edge, until } = await openLibrary(t, db => {
    db.exec("INSERT INTO novels(id,title,languages,local_path,added_at) VALUES('novel-0123456789abcdef','Sample','ja','book.epub',1)");
  });
  const repeats = `(() => {
    const tabs = document.querySelector('.detail-tabs');
    const tab = tabs?.querySelector('[role=tab][aria-selected=true]');
    if (!tab) return null;
    const label = tab.textContent.trim(), root = tabs.closest('.lm-detail, .main') || document.body;
    const titled = el => el.matches('h1,h2,h3,h4,h5,h6,[role=heading]') || (el.children.length === 0 && parseFloat(getComputedStyle(el).fontSize) >= 20);
    return [label, [...root.querySelectorAll('*')].filter(el => !tabs.contains(el) && (tabs.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && el.getClientRects().length && titled(el) && el.textContent.trim() === label).map(el => el.tagName + '.' + el.className)];
  })()`;
  const found = [];
  const walk = async what => {
    /* 详情先画一遍再按载入的数据重画一遍：等标签稳定下来再数 */
    let count = 0;
    for (let i = 0, last = -1; i < 40; i++) { count = await edge.evaluate("document.querySelectorAll('.detail-tabs [role=tab]').length"); if (count > 1 && count === last) break; last = count; await sleep(250); }
    assert.ok(count > 1, what + '：有标签');
    for (let i = 0; i < count; i++) {
      await edge.evaluate(`document.querySelectorAll('.detail-tabs [role=tab]')[${i}].click();1`);
      await until(`document.querySelectorAll('.detail-tabs [role=tab]')[${i}]?.getAttribute('aria-selected') === 'true'`, what + ' 第 ' + (i + 1) + ' 个标签');
      await sleep(900);
      const [label, hits] = await edge.evaluate(repeats);
      if (hits.length) found.push(what + '「' + label + '」：' + hits.join(', '));
    }
  };
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close());window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-item[data-open-game=game-a]')", '库里的游戏');
  await edge.evaluate("document.querySelector('.lm-item[data-open-game=game-a]').click();1");
  await until("document.querySelectorAll('.detail-tabs [role=tab]').length > 1", '游戏详情的标签');
  await walk('游戏详情');
  await edge.evaluate("document.querySelector('.lm-item[data-open-book]').click();1");
  await until("!!document.querySelector('.nv-book-detail .detail-tabs [role=tab]')", '小说详情的标签');
  await walk('小说详情');
  assert.deepEqual(found, []);
});

test('左栏状态学 Bangumi：想玩 / 在玩 / 玩过 / 搁置 / 抛弃一直列着、0 也写，不出现「没设状态」，标 1 部「在玩」后在玩是 1', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const { edge, until } = await openLibrary(t);
  const rows = "[...document.querySelectorAll('#library-results .lm-side .lm-group[data-group=status] [data-filter-facet=libraryStatus]')].map(n => n.querySelector('.lm-name').textContent + ' ' + n.querySelector('small').textContent)";
  const sideText = "document.querySelector('#library-results .lm-side').textContent";
  await edge.evaluate("document.querySelectorAll('dialog[open]').forEach(d => d.close());localStorage.removeItem('megulit-library-manage');window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('#library-results .lm-side .lm-item[data-open-game=game-a]')", '库的左栏');
  assert.deepEqual(await edge.evaluate(rows), ['想玩 0', '在玩 0', '玩过 0', '搁置 0', '抛弃 0'], '一个都没标时五个状态都在，都是 0');
  assert.equal((await edge.evaluate(sideText)).includes('没设状态'), false, '不出现「没设状态」');
  /* 右键一部作品 → 标记状态 → 在玩（走真的服务）；菜单里也是这五个 */
  await edge.evaluate("(() => { const item = document.querySelector('#library-results .lm-side .lm-item[data-open-game=game-a]'), r = item.getBoundingClientRect(); item.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 8 })); return 1; })()");
  await until("!!document.querySelector('.lm-menu [data-menu=status]')", '右键菜单里的标记状态');
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=status]').click();1");
  await until("!!document.querySelector('.lm-menu [data-menu=dropped]')", '状态菜单');
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('.lm-menu [data-menu]')].map(n => n.textContent.trim())"), ['想玩', '在玩', '玩过', '搁置', '抛弃']);
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=playing]').click();1");
  await until(rows + "[1] === '在玩 1'", '标了以后在玩是 1');
  assert.deepEqual(await edge.evaluate(rows), ['想玩 0', '在玩 1', '玩过 0', '搁置 0', '抛弃 0']);
  assert.equal((await edge.evaluate(sideText)).includes('没设状态'), false, '还是不出现「没设状态」');
  /* 新加的「抛弃」也能存（服务端的表已迁移） */
  await edge.evaluate("(() => { const item = document.querySelector('#library-results .lm-side .lm-item[data-open-game=game-b]'), r = item.getBoundingClientRect(); item.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 8 })); return 1; })()");
  await until("!!document.querySelector('.lm-menu [data-menu=status]')", '第二次右键菜单');
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=status]').click();1");
  await until("!!document.querySelector('.lm-menu [data-menu=dropped]')", '第二次状态菜单');
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=dropped]').click();1");
  await until(rows + "[4] === '抛弃 1'", '抛弃是 1');
  /* 点「在玩」照旧按它筛 */
  await edge.evaluate("document.querySelector('#library-results .lm-side [data-filter-facet=libraryStatus][data-filter-key=playing]').click();1");
  await until("document.querySelectorAll('#library-results .lm-grid [data-member-id]').length === 1", '按「在玩」筛出一部');
});

test('库两栏使用统一滚动条，横向库仍隐藏滚动条', { skip: !hasEdge && 'Edge not installed', timeout: 90000 }, async t => {
  const {edge, until} = await openLibrary(t);
  await edge.evaluate("window.__megulitTest.navigate('library');1");
  await until("!!document.querySelector('.lm-main') && !!document.querySelector('.lm-list')", '库主页');
  const bars = await edge.evaluate("['.lm-list','.lm-main'].map(sel=>{const el=document.querySelector(sel);return [getComputedStyle(el).scrollbarWidth,getComputedStyle(el,'::-webkit-scrollbar').width,getComputedStyle(el,'::-webkit-scrollbar-button').display,getComputedStyle(el,'::-webkit-scrollbar-thumb').boxShadow]})");
  for (const [width,size,buttons,thumb] of bars) {
    assert.deepEqual([width,size,buttons],['auto','12px','none']);
    assert.match(thumb,/200, 50, 60/);
  }
  assert.equal(await edge.evaluate("(()=>{const el=document.createElement('div');el.className='lm-shelf-row';document.querySelector('.lm-main').append(el);return getComputedStyle(el).scrollbarWidth})()"),'none');
});
