// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (owner: 一个游戏有不同版本的时候……左侧这种作品可以下拉收回的抽屉 标注都是什么版本)：
   同一作品的几个版本在新版作品库里只占一行 / 一张卡，抽屉里写明各是什么版本，详情页启动下拉里换版本，启动的就是选中的那个。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openStore, games } = require('../services/store.cjs');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const NOW = Math.floor(Date.now() / 1000);
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

/* 一部作品（手选 VNDB v100）的四个版本：Steam 的、中文的、The Seed 认得发行版的、恢复日文的原版；另有一部只有一个版本的作品 */
function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-version-drawer-')), root = path.join(temp, 'root');
  const db = openStore(root), stop = [];
  /* 浏览器、页面服务、服务进程先停，最后关库删目录 */
  t.after(async () => {
    for (const finish of stop.reverse()) await finish();
    db.close();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });
  const insert = db.prepare('INSERT INTO games(id,title,executable,source,original,last_launched_at) VALUES(?,?,?,?,?,?)');
  const add = (id, title, folder, { vndb, opened = null, library = {}, extra = {} }) => {
    const exe = path.join(temp, 'games', folder, 'game.exe');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '');
    const original = { vndbManual: vndb, library: { source: 'folder', key: 'scan-' + id, dir: path.dirname(exe), ...library }, ...extra };
    if (original.runtimeProfile) original.runtimeProfile.executable = exe;
    insert.run(id, title, exe, original.library.source, JSON.stringify(original), opened);
  };
  add('steam-v', 'Sample', 'Sample', { vndb: 'v100', opened: NOW - 50, library: { source: 'steam' } });
  add('zh-v', 'サンプル', 'Sample CN', { vndb: 'v100', opened: NOW - 100, library: { contentLanguage: 'zh' } });
  add('seed-v', 'サンプル', 'Sample Package', { vndb: 'v100', extra: { runtimeProfile: { gameKey: 'hamidashi-creative', engine: 'artemis', layers: 'core+engine+seed-game' } } });
  add('restored', 'サンプル', 'Sample JP', { vndb: 'v100', library: { contentLanguage: 'ja', originalExecutableVerified: true } });
  add('solo', 'ワタシ', 'Alone', { vndb: 'v200', opened: NOW - 10 });
  return { temp, root, db, stop, rows: () => games(db, root) };
}

test('同一作品只出一条，按 Seed 发行版名、内容语言和来源三语标明各版本，最近玩过的是默认版本；单版本作品没有版本表', async t => {
  const { rows } = fixture(t);
  const raw = rows();
  assert.deepEqual(raw.filter(game => game.workId === 'v100').length, 4);
  const { projectLibraryEntries, versionNames, versionChoices } = await import('../web/library-entry-groups.js');
  const view = projectLibraryEntries({ games: raw });
  assert.deepEqual(view.model.games.map(game => game.id).sort(), ['solo', 'steam-v']);
  const work = view.model.games.find(game => game.id === 'steam-v'), solo = view.model.games.find(game => game.id === 'solo');
  assert.equal(solo.versions, undefined);
  assert.deepEqual(work.versions.map(game => game.id), ['steam-v', 'zh-v', 'restored', 'seed-v']);
  assert.deepEqual(versionNames(work.versions, 'zh'), ['Steam 版', '中文版', '恢复日文后的原版', 'パッケージ版']);
  assert.deepEqual(versionNames(work.versions, 'en'), ['Steam', 'Chinese', 'Restored Japanese original', 'パッケージ版']);
  assert.deepEqual(versionNames(work.versions, 'ja'), ['Steam 版', '中国語版', '日本語に戻した原版', 'パッケージ版']);
  assert.equal(work.lastPlayedAt, NOW - 50);
  assert.equal(view.canonicalId('zh-v'), 'steam-v');
  assert.deepEqual(versionChoices({ games: raw }, 'zh-v', 'zh').map(one => [one.id, one.current, one.last]),
    [['steam-v', false, true], ['zh-v', true, false], ['restored', false, false], ['seed-v', false, false]]);
  assert.deepEqual(versionChoices({ games: raw }, 'solo', 'zh'), []);
});

test('合集里记的版本、扫描的版本号和同名时按安装文件夹区分，都取不到才编号', async () => {
  const { versionNames } = await import('../web/library-entry-groups.js');
  const one = (id, data) => ({ id, source: 'folder', executable: `D:\\Games\\${id}\\game.exe`, ...data });
  assert.deepEqual(versionNames([one('a', { versionEdition: '中文版 · 2012' }), one('b', { versionEdition: 'HD版 · 2022' })], 'en'), ['Chinese · 2012', 'HD · 2022']);
  assert.deepEqual(versionNames([one('a', { edition: 'v1.4' }), one('b', { edition: 'v1.6' })], 'zh'), ['v1.4', 'v1.6']);
  assert.deepEqual(versionNames([one('Disc'), one('Download')], 'zh'), ['Disc', 'Download']);
  assert.deepEqual(versionNames([one('a', { localeMode: 'japanese' }), { ...one('a'), id: 'b' }], 'ja'), ['日本語ロケール', '通常起動']);
  assert.deepEqual(versionNames([one('a'), { ...one('a'), id: 'b' }], 'zh'), ['版本 1', '版本 2']);
});

test('筛选、动态收藏夹和侧栏范围看作品的每个版本：哪个版本命中都算这部作品，计数只算一次', async t => {
  const { rows } = fixture(t);
  const { projectLibraryEntries } = await import('../web/library-entry-groups.js');
  const { passesFilters, libraryFilterOptions } = await import('../web/library-filters.js');
  const { scopePasses } = await import('../web/library-manage-model.js');
  const works = projectLibraryEntries({ games: rows() }).model.games, work = works.find(game => game.id === 'steam-v');
  /* 代表版本是最近玩的 Steam 版；按「文件夹扫描」来源、Artemis 引擎、待验证筛选，命中的都是别的版本 */
  const passing = filters => works.filter(game => passesFilters(game, filters)).map(game => game.id).sort();
  assert.deepEqual(passing({ source: ['steam'] }), ['steam-v']);
  assert.deepEqual(passing({ source: ['folder'] }), ['solo', 'steam-v']);
  assert.deepEqual(passing({ engine: ['artemis'] }), ['steam-v']);
  assert.deepEqual(passing({ adapt: ['pending'] }), ['steam-v']);
  assert.deepEqual(passing({ source: ['steam'], engine: ['artemis'] }), [], '两个条件要落在同一个版本上');
  /* 筛选面板的计数：三个文件夹版本的作品只算一部 */
  const count = (key, value) => libraryFilterOptions(works, {}, { locale: 'zh' }).facets.find(facet => facet.key === key).options.find(option => option.key === value)?.count;
  assert.equal(count('source', 'folder'), 2);
  assert.equal(count('engine', 'artemis'), 1);
  /* 侧栏「收藏夹里的」范围：收藏的是非默认版本也算 */
  assert.equal(scopePasses(work, 'collections', new Set(['zh-v'])), true);
  assert.equal(scopePasses(work, 'collections', new Set(['solo'])), false);
});

test('新版作品库：左栏同一作品一行带版本数，抽屉列出版本名并记住展开；网格一张卡在封面后叠出卡边；详情主按钮不挂下拉（启动方式并进齿轮菜单），抽屉换版本，启动的是选中的版本',
  { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  const { temp, root, stop } = fixture(t);
  const service = startService(root), call = service.call;
  stop.push(() => service.stop().catch(() => {}));
  service.call = (r, ms) => r.action === 'library_scan' ? Promise.resolve({ added: 0 })
    : r.action === 'launch_options' ? Promise.resolve({ ask: false, mode: 'play' })
    : ['launch_hint', 'focus_game', 'game_enrich', 'jp_fetch_absence', 'text_source_activity'].includes(r.action) ? Promise.resolve({})
    : r.action === 'novel_shelf' ? Promise.resolve({ books: [], collections: [], totals: {}, categoryLabels: {} })
    : r.action === 'remote_game_library' ? Promise.resolve(r.operation === 'search' ? { items: [], done: true, errors: [] } : { groups: [], done: true, total: 0, completed: 0 })
    : call(r, ms);
  const server = await startWeb(service);
  stop.push(() => server.close());
  const edge = await startEdge(path.join(temp, 'edge')), { evaluate } = edge;
  stop.push(() => edge.stop());
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: "sessionStorage.setItem('megulit.startupNoticeShown','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}))" });
  const until = async (js, what) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(js).catch(() => false)) return;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    assert.fail('没有等到' + what);
  };
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click();1`);
  const library = async () => {
    await evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());window.__megulitTest.navigate('library');1");
    await until("document.querySelectorAll('.lm-side .lm-group:not([data-group=status],[data-group=folders]) .lm-items > li').length===2", '左栏两行');
  };
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
  await until('!!window.__megulitTest', '页面加载');
  /* 测试页的传输层本来就把 launch 吞掉、不真的启动游戏；在它前面记下每次启动的是哪个 ID */
  await evaluate("(()=>{const pass=window.__MEGULIT_TEST_TRANSPORT__;window.__launched=[];window.__MEGULIT_TEST_TRANSPORT__=(command,args)=>{if(command==='service'&&args?.request?.action==='launch')window.__launched.push(args.request.id);return pass(command,args)};return 1})()");
  const launched = () => evaluate('window.__launched');
  await library();

  const work = '.lm-side .lm-work[data-work="v100"]';
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.lm-side .lm-items > li > .lm-item, .lm-side .lm-work-bar > .lm-item')].map(n=>n.dataset.openGame).sort()`), ['solo', 'steam-v']);
  assert.equal(await evaluate(`document.querySelector('${work} .lm-work-toggle small').textContent`), '4');
  assert.equal(await evaluate(`!!document.querySelector('.lm-side [data-open-game="solo"]').closest('.lm-work')`), false, '单版本作品没有抽屉');
  assert.equal(await evaluate(`document.querySelectorAll('.lm-side .lm-work-toggle').length`), 1);
  assert.deepEqual(await evaluate(`[document.querySelector('${work}').hasAttribute('data-open'), document.querySelector('${work} .lm-versions').inert]`), [false, true]);

  /* 抽屉收着时按 Shift 连选：只选到看得见的行，收起的版本不算进去 */
  const sideRows = "[...document.querySelectorAll('.lm-side .lm-items > li > .lm-item, .lm-side .lm-work-bar > .lm-item')]";
  const order = await evaluate(`${sideRows}.map(n=>n.dataset.openGame)`);
  assert.deepEqual(order, ['steam-v', 'solo'], '抽屉夹在两行中间');
  await evaluate(`(()=>{const r=${sideRows};r[0].dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));r[1].dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:true}));return 1})()`);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.lm-side .lm-item.is-picked')].map(n=>n.dataset.drag)`), order.map(id => 'game:' + id));
  assert.equal(await evaluate(`document.querySelectorAll('${work} .lm-version.is-picked').length`), 0, '收起的抽屉里的版本没被选上');
  assert.match(await evaluate("document.querySelector('.lm-picked-count').textContent"), /\b2\b/);
  await evaluate(`(()=>{for(const n of ${sideRows})n.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));return 1})()`);
  assert.equal(await evaluate("document.querySelectorAll('.lm-side .is-picked').length"), 0);

  await click(`${work} .lm-work-toggle`);
  assert.deepEqual(await evaluate(`[document.querySelector('${work}').hasAttribute('data-open'), document.querySelector('${work} .lm-versions').inert, document.querySelector('${work} .lm-work-toggle').getAttribute('aria-expanded')]`), [true, false, 'true']);
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('${work} .lm-version')].map(n=>[n.dataset.openGame, n.querySelector('.lm-name').textContent, n.querySelector('small')?.textContent||''])`),
    [['steam-v', 'Steam 版', '上次玩的'], ['zh-v', '中文版', ''], ['restored', '恢复日文后的原版', ''], ['seed-v', 'パッケージ版', '']]);
  assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('megulit-library-manage')).openWorks"), ['v100']);

  /* 12-17 店主说「这个多版本太丑了」：卡上不再写「N 个版本」，封面后面错开露出卡边（三版及以上两层），读屏仍念出版本数 */
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('.lm-grid .lm-card')].map(n=>[n.dataset.memberId, n.dataset.versions||'', n.querySelectorAll('.lm-cover.lm-stack > i').length,
    n.querySelector('.lm-badge')?.textContent||'', n.querySelector('.lm-card-hit').getAttribute('aria-label').endsWith(' · 4 个版本')])`),
    [['steam-v', '4', 2, '', true], ['solo', '', 0, '', false]]);
  const edges = await evaluate(`(()=>{const c=document.querySelector('.lm-grid .lm-card[data-versions] .lm-cover'),r=c.getBoundingClientRect(),[a,b]=[...c.querySelectorAll(':scope > i')].map(i=>i.getBoundingClientRect());
    return [Math.round(r.top-a.top), Math.round(r.top-b.top), a.width<r.width, b.width<a.width];})()`);
  assert.deepEqual(edges, [6, 12, true, true], '两层卡边从封面上沿错开露出，一层比一层窄');

  /* 离开再回来，抽屉还开着 */
  await evaluate("window.__megulitTest.navigate('home');1");
  await library();
  assert.equal(await evaluate(`document.querySelector('${work}').hasAttribute('data-open')`), true);

  /* 点作品：打开最近玩的那个版本。12-19 店主：左栏已经能换版本，主按钮旁不再挂下拉；
     「选择启动方式」和「日文区域启动」并进齿轮菜单。换成中文版走左栏抽屉，启动的是中文版 */
  await click(`${work} .lm-work-bar > .lm-item`);
  await until(`document.querySelector('.detail-launch[data-play]')?.dataset.play==='steam-v'`, '默认版本的详情');
  await until("!!document.querySelector('.lm-detail [data-dh-menu=\"settings\"] [data-launch-menu]')", '齿轮菜单里的选择启动方式');
  assert.deepEqual(await evaluate(`(()=>{const head=document.querySelector('.lm-detail .dh');return [head.querySelectorAll('[data-version]').length, !!head.querySelector('[data-dh-menu="launch"], .dh-caret'),
    head.querySelector('.dh-primary-group').classList.contains('has-menu'), !!head.querySelector('[data-dh-menu="settings"] [data-locale]'), head.querySelector('.detail-launch .dh-at')?.dataset.at||''];})()`),
    [0, false, false, true, 'Steam 版'], '主按钮没有下拉，启动方式和日文区域启动在齿轮菜单里，主按钮仍写出当前版本');
  await library();
  await click(`${work} .lm-version[data-open-game="zh-v"]`);
  await until(`document.querySelector('.detail-launch[data-play]')?.dataset.play==='zh-v'`, '换到中文版');
  assert.equal(await evaluate(`document.querySelector('.detail-launch .dh-at')?.dataset.at`), '中文版', '启动按钮写出当前版本');
  await click('.detail-launch[data-play]');
  await until('window.__launched.length===1', '启动');
  assert.deepEqual(await launched(), ['zh-v']);

  /* 抽屉里点某个版本：打开的、启动的都是它 */
  await library();
  await click(`${work} .lm-version[data-open-game="seed-v"]`);
  await until(`document.querySelector('.detail-launch[data-play]')?.dataset.play==='seed-v'`, '抽屉里选的版本');
  await click('.detail-launch[data-play]');
  await until('window.__launched.length===2', '第二次启动');
  assert.deepEqual(await launched(), ['zh-v', 'seed-v']);
});
