// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (owner on 1.4.44: 「逗我呢这顶部啥情况 动态不要优先于作品资料啊？？」, then 「作品资料排第一个」): a work's page
   opens on 作品资料, the first tab, a game and a book alike, even once it has reading records; a tab asked for by name still opens
   that tab. The page has no back button of its own (「我们顶部导航左上角都有返回了 要这个干啥啊」): the title bar's ‹ › go back,
   from a book opened inside the book page too. It stands on the home page's glass (「要和首页顶部看起来是同一个效果」), and the
   book's page scrolls to its end with the wheel, with every stylesheet of the app on it. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const web = path.join(__dirname, '..', 'web');

/* the game page's real renderGamePage, its imports stood in for, as validation/detail-route-dispose.test.cjs runs it */
async function renderGame(tab, { info = {}, engine = '' } = {}) {
  const detail = fs.readFileSync(path.join(web, 'game-detail.js'), 'utf8');
  const nodes = new Map(), node = () => ({ addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] });
  const main = { innerHTML: '', querySelector(selector) { if (['.detail-cover.tv-holo', '.detail-title>h1', '[data-jp-restore]', '[data-warn-restore]'].includes(selector)) return null; if (!nodes.has(selector)) nodes.set(selector, node()); return nodes.get(selector); }, querySelectorAll: () => [] };
  const noop = () => {}, head = await import(require('node:url').pathToFileURL(path.join(web, 'detail-head.js')).href);
  const context = { ensureStoryStyles: () => Promise.resolve(), loadGsap: () => Promise.resolve(), embedStatus: () => ({ kind: 'safe', label: '' }), attachEmbedPopover: noop, mountFirstPlayer: () => ({ dispose: noop, place: noop }),
    mountDetailDeveloper: () => ({}), mountCnGuide: noop, zeroLatencyLabel: () => '', zeroActivityLabel: () => '', originalLabel: () => '', localeToggleHTML: () => '', bindLocaleToggle: noop, durHTML: () => '',
    launchReason: () => '', receptionMessages: { zh: {} }, requestAnimationFrame: noop, matchMedia: () => ({ matches: true }), mountWords: () => noop, mountActivity: () => noop, activityHTML: () => '',
    workTags: (await import(require('node:url').pathToFileURL(path.join(web, 'library-filters.js')).href)).workTags,
    detailHeadHTML: head.detailHeadHTML, detailStickyHTML: head.detailStickyHTML, detailTabsHTML: head.detailTabsHTML, bindDetailHead: () => noop,
    /* the 讨论 tab stays hidden until the server knows it (web/talk-door.js) */
    talkTab: (await import(require('node:url').pathToFileURL(path.join(web, 'talk-door.js')).href)).talkTab, talkReady: () => new Promise(() => {}), mountWorkTalk: () => noop,
    window: { addEventListener: noop, removeEventListener: noop }, document: {}, Promise };
  vm.createContext(context);
  vm.runInContext(detail.replace(/^import .*;\r?\n/gm, '').replace('export async function renderGamePage', 'async function renderGamePage') + '\nglobalThis.renderActual=renderGamePage;', context, { timeout: 1000 });
  const game = { id: 'g1', title: 'Sample game', available: true, readingSeconds: 3600, characters: 1200, engine, lastPlayedAt: 1765000000 };
  /* a game with records of every kind: the old page opened these on 动态 */
  const data = { game, info, counts: { sessions: 3 }, words: [{ id: 1 }], sentences: [{ id: 1 }], sessions: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  /* the tab bar is written with the page; the tab's own content (stood in for only in part here) may stop short after it */
  await context.renderActual({ main, id: 'g1', tab, locale: 'zh', text: {}, esc: String, icon: () => '', cover: () => '', number: String, relativeTime: () => '3 天前', duration: String, isCurrent: () => true,
    api: action => action === 'game_detail' ? Promise.resolve(data) : new Promise(() => {}), onBack: noop, onEdit: noop, onLaunch: noop, toast: noop }).catch(() => {});
  return { selected: [...main.innerHTML.matchAll(/data-detail-tab="(\w+)" aria-selected="true"/g)].map(match => match[1]),
    order: [...main.innerHTML.matchAll(/data-detail-tab="(\w+)"[^>]*>/g)].filter(match => !/\shidden/.test(match[0])).map(match => match[1]).slice(0, 2),
    back: /data-back|dh-back|>返回</.test(main.innerHTML), eyebrow: (main.innerHTML.match(/<div class="dh-eyebrow">([\s\S]*?)<\/div>/) || [])[1] || '', html: main.innerHTML };
}

test('game page: 作品资料 first even with reading records; a tab asked for by name opens that tab', async () => {
  const opened = await renderGame('');
  assert.deepEqual(opened.selected, ['overview'], 'a game with records opens on 作品资料');
  assert.deepEqual(opened.order, ['overview', 'activity'], '作品资料 is the first tab, 动态 after it');
  assert.equal(opened.back, false, 'no back button on the page');
  assert.deepEqual((await renderGame('words')).selected, ['words'], 'a link into 关联单词 still opens 关联单词');
  /* WHITE ALBUM2（白色相簿2）: the engine is named after the maker, so the line read 「Leaf / AQUAPLUS / STING CO., LTD. · LEAF / AQUAPLUS」 */
  const line = (await renderGame('', { info: { developer: ['Leaf', 'AQUAPLUS', 'STING CO., LTD.'] }, engine: 'Leaf / AQUAPLUS' })).eyebrow;
  assert.equal(line.split(/leaf \/ aquaplus/i).length - 1, 1, 'the maker shows once: ' + line);
  assert.match((await renderGame('', { info: { developer: 'minori' }, engine: 'KiriKiri' })).eyebrow, /minori[\s\S]*KiriKiri/, 'an engine of another name still shows');
});

test('the work page stands on the home page glass, and settings no longer list a glass of its own for it', async () => {
  const veils = await import(require('node:url').pathToFileURL(path.join(web, 'page-veils.js')).href);
  assert.equal(veils.stageFor('game'), 'home', 'the game page takes the home stage');
  /* the owner's own preferences: 清透 for every page, home and detail each set on their own, the detail glass darker */
  const prefs = { pageVeilPreset: 'clear', pageVeilOwn: ['home', 'detail', 'leaderboard', 'history'], glassLines: 0,
    pageVeils: { home: { a: .15, s: 0, b: 6 }, detail: { a: .25, s: .14, b: 8 }, leaderboard: { a: .3, s: 0, b: 10 }, history: { a: .3, s: 0, b: 10 } } };
  assert.deepEqual(veils.veilOf(prefs, veils.stageFor('game')), veils.veilOf(prefs, 'home'), 'the same glass as home over the top');
  const form = veils.veilSettingsHTML(prefs, 'zh');
  assert.equal(/data-veil-page="detail"/.test(form), false, 'no 作品详情 tab that would change nothing');
  assert.match(form, /3 个页面单独调整/, 'the count is of the pages listed');
});

const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const cover = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="#c9793f"/></svg>');
const book = { id: 'fixture', title: '人間失格', author: '太宰治', format: 'epub', languages: 'ja', chapterCount: 12, chars: 75000, cover,
  localInfo: { title: '人間失格', author: '太宰治' }, online: { title: '人间失格', author: '太宰治', summary: '《人间失格》是太宰治的长篇小说。\n\n'.repeat(12) }, onlineSources: {}, onlineLookup: { sources: {} } };
const chapters = Array.from({ length: 12 }, (_, idx) => ({ idx, title: `第${idx + 1}章` }));
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
/* a book that has been read: progress and time on it */
const js = `import { mountNovel } from '/novel-page.js';
const book = ${JSON.stringify(book)};
const found = [{ id: 'found-1', title: '走れメロス', author: '太宰治' }, { id: 'found-2', title: '斜陽', author: '太宰治' }];
const api = async action => action === 'novel_shelf' ? { books: [book] } : action === 'novel_detail' ? { book, chapters: ${JSON.stringify(chapters)}, progress: { chapterIdx: 4, charOffset: 0, percent: .4, updatedAt: 1765000000 }, seconds: 5400 }
  : action === 'novel_website_sources' ? { sites: [] } : action === 'novel_discover' ? { provider: 'catalog-a', host: 'example.test', books: found } : {};
const context = extra => ({ api, invoke: async () => {}, esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
  locale: 'zh', toast: () => {}, isCurrent: () => true, ...extra });
window.mountDetail = async () => { window.disposeNovel = await mountNovel(document.querySelector('#main'), context({ initialBookId: book.id })); };
window.mountDiscover = async () => { window.disposeNovel = await mountNovel(document.querySelector('#main'), context({ initialTab: 'discover' })); };`;

async function openBookPage(t, mount = 'mountDetail') {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'detail-default-tab-'));
  const server = http.createServer((request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    if (request.url === '/test.mjs') return response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js);
    const file = path.join(web, decodeURIComponent(request.url.slice(1).split('?')[0]));
    if (!file.startsWith(web) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
    const type = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }[path.extname(file)];
    response.writeHead(200, type ? { 'Content-Type': type } : {});
    fs.createReadStream(file).pipe(response);
  });
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); } finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  await browser.evaluate(mount + '().then(() => true)');
  if (mount === 'mountDetail') await waitForReader(browser, 'Boolean(document.querySelector("#main .nv-detail [data-nv-tab][aria-selected=true]"))');
  return browser;
}

test('book page: 作品资料 first once the book has been read, and the wheel scrolls the page to its end', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const browser = await openBookPage(t);
  const tabs = await browser.evaluate(`(() => ({ selected: [...document.querySelectorAll('#main [data-nv-tab][aria-selected=true]')].map(b => b.dataset.nvTab),
    info: !document.querySelector('#main .nv-detail-layout').hidden, activity: !document.querySelector('#main [data-nv-activity]').hidden }))()`);
  assert.deepEqual(tabs, { selected: ['info'], info: true, activity: false }, 'a book that has been read opens on 作品资料');
  const head = await browser.evaluate(`(() => ({ order: [...document.querySelectorAll('#main .nv-detail [data-nv-tab]:not([hidden])')].map(b => b.dataset.nvTab),
    backs: [...document.querySelectorAll('#main .nv-detail button')].filter(b => b.matches('.dh-back, [data-nv-back]') || /^\\s*返回/.test(b.textContent)).length }))()`);
  assert.deepEqual(head, { order: ['info', 'activity', 'sessions', 'words', 'sentences'], backs: 0 }, '作品资料 is the first tab, a book has a game\'s 阅读记录 / 关联单词 / 收录句子 too, and there is no back button');

  /* the wheel over the page goes down to its end (the page, not the window, is what scrolls) */
  const room = await browser.evaluate(`(() => { const main = document.querySelector('#main'); return main.scrollHeight - main.clientHeight; })()`);
  assert.ok(room > 0, 'the page is longer than the window');
  for (let i = 0; i < 40; i++) {
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 500, deltaX: 0, deltaY: 600 });
    if (await browser.evaluate(`(() => { const main = document.querySelector('#main'); return main.scrollTop >= main.scrollHeight - main.clientHeight - 1; })()`)) break;
    await browser.evaluate('new Promise(resolve => setTimeout(resolve, 30))');
  }
  const end = await browser.evaluate(`(() => { const main = document.querySelector('#main'); return { top: Math.round(main.scrollTop), end: main.scrollHeight - main.clientHeight }; })()`);
  assert.ok(end.top >= end.end - 1, `the wheel reaches the end of the page (${end.top} of ${end.end})`);

  /* a book opened from the shelf is a step of the title bar's ‹ ›: back (app.js hands the page the earlier, empty state) shows the shelf */
  const back = await browser.evaluate(`(async () => { const { pageNav } = await import('/page-nav.js'); const pushed = [];
    pageNav.record = (state, replace) => pushed.push({ state, replace });
    const took = pageNav.apply(null); for (let i = 0; i < 50 && document.querySelector('#main .nv-detail'); i++) await new Promise(r => setTimeout(r, 20));
    const shelf = !document.querySelector('#main .nv-detail');
    for (let i = 0; i < 100 && !document.querySelector('#main [data-nv-book]'); i++) await new Promise(r => setTimeout(r, 20));
    document.querySelector('#main [data-nv-book]')?.click(); for (let i = 0; i < 100 && !document.querySelector('#main .nv-detail'); i++) await new Promise(r => setTimeout(r, 20));
    return { took, shelf, pushed: pushed.map(p => p.state), again: !!document.querySelector('#main .nv-detail') }; })()`);
  assert.deepEqual(back, { took: true, shelf: true, pushed: [{ book: 'fixture' }], again: true }, 'the title bar\'s back leaves the book for the shelf, opening it again is a new step');
});

/* 2026-12-16 (review on #2448): with the detail page's own back button gone, a 发现 result is a step of the title bar's ‹ ›,
   and › has to open it again: on the page that is showing, and on a page mounted afresh on that step (app.js remounts the
   novel page when ‹ › crosses to it from another page). */
test('book page: ‹ › over a 发现 result leaves it for the list and opens it again, also on a page mounted afresh', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const browser = await openBookPage(t, 'mountDiscover');
  const steps = await browser.evaluate(`(async () => { const { pageNav } = await import('/page-nav.js'); const pushed = [];
    pageNav.record = (state, replace) => { if (!replace) pushed.push(state); };
    const until = async test => { for (let i = 0; i < 150 && !test(); i++) await new Promise(r => setTimeout(r, 20)); return test(); };
    const detail = () => document.querySelector('#main [data-source-download]') ? document.querySelector('#main .dh-name')?.getAttribute('aria-label') : '';
    const list = () => document.querySelectorAll('#main [data-source-open]').length;
    await until(() => list() === 2);
    document.querySelector('#main [data-source-open="1"]').click();
    await until(detail);
    const opened = detail(), step = pushed.at(-1);
    pageNav.apply(null); await until(() => !detail() && list());
    const back = { detail: detail(), list: list() };
    const tookForward = pageNav.apply(step); await until(detail);
    const forward = { took: tookForward, detail: detail() };
    pageNav.apply(null); await until(() => !detail() && list());
    window.disposeNovel?.(); document.querySelector('#main').replaceChildren();
    pageNav.expect(step); await mountDiscover(); await until(detail);
    const remount = detail();
    pageNav.apply(null); await until(() => !detail() && list());
    return { opened, found: step?.found, back, forward, remount, listAgain: list() }; })()`);
  assert.deepEqual(steps, { opened: '斜陽', found: 1, back: { detail: '', list: 2 }, forward: { took: true, detail: '斜陽' }, remount: '斜陽', listAgain: 2 },
    '‹ shows the list, › opens the same result again, and a page mounted on that step opens it and can go back to the list');
});

/* 2026-12-16 (owner: 「游戏也好漫画也好小说也好全部都是一个风格的详情页」): one page for every work. A game's page (its real
   renderGamePage markup) and a book's (the real book page) put in the same place with every stylesheet of the app: the head is
   made of the same parts, the tab bar and the facts card are the same component, and the parts one sees are the same size. */
test('one detail page: a game and a book share the head, the tab bar and the facts card, at the same sizes', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const browser = await openBookPage(t);
  /* the book's facts card comes with the online lookup; the tab bar and the head are there at once */
  await waitForReader(browser, 'Boolean(document.querySelector("#main .nv-detail-side .detail-aside .detail-technical .detail-info-row"))');
  const measure = `(() => { const q = s => document.querySelector('#main ' + s), css = (s, p) => q(s) && getComputedStyle(q(s))[p], box = s => q(s)?.getBoundingClientRect();
    return { parts: [...q('.dh-grid').children].map(e => e.className.split(' ')[0]),
      tabs: [...q('.detail-tabs').classList].filter(c => c !== 'nv-detail-tabs'), tab: { role: q('.detail-tabs button').getAttribute('role'), size: css('.detail-tabs button', 'fontSize'), height: Math.round(box('.detail-tabs button').height) },
      card: Boolean(q('.detail-aside details.panel.detail-technical > summary + .detail-info-row')),
      faces: Object.fromEntries([['value', '.dh-stats dd'], ['section', '.panel-title'], ['title', '.dh-name'], ['button', '.dh-label'], ['note', '.dh-last small'], ['stat', '.dh-stats dt'], ['card', '.detail-aside .detail-technical > summary'], ['row', '.detail-aside .detail-info-row > span:last-child']]
        .map(([key, s]) => [key, (css(s, 'fontFamily') || '').split(',').map(f => f.trim()).find(f => f !== '"MeguLit Kana"')])),
      sizes: { cover: Math.round(box('.dh-cover').width), name: css('.dh-name', 'fontSize'), primary: Math.round(box('.dh-primary').height), last: css('.dh-last small', 'fontSize') + '/' + css('.dh-last span', 'fontSize'),
        stats: css('.dh-stats dt', 'fontSize') + '/' + css('.dh-stats dd', 'fontSize'), column: Math.round(box('.dh-stats').left - box('.dh-grid').left),
        heading: css('.panel-title', 'fontSize') + ' ' + css('.panel-title', 'fontWeight'), summary: css('.detail-aside .detail-technical > summary', 'fontSize'), row: css('.detail-aside .detail-info-row', 'gridTemplateColumns') + ' ' + css('.detail-aside .detail-info-row > span:first-child', 'fontSize') } }; })()`;
  const book = await browser.evaluate(measure);
  const game = (await renderGame('', { info: { developer: 'minori' }, engine: 'KiriKiri' })).html;
  /* the game's 技术资料 card is written by its overview tab, which the stand-ins above do not reach: its markup, as game-detail.js writes it */
  const facts = '<div class="detail-overview"><div class="detail-main"><section class="panel"><h2 class="panel-title">作品简介</h2></section></div><aside class="detail-aside"><details class="panel detail-technical" open><summary>技术资料</summary><div class="detail-info-row"><span>游戏引擎</span><span>KiriKiri</span></div><div class="detail-info-row"><span>开发商</span><span>minori</span></div></details></aside></div>';
  /* #main's data-kids, as web/main-kids.js writes it in the app */
  await browser.evaluate(`(async () => { window.disposeNovel?.(); const main = document.querySelector('#main'); main.innerHTML = ${JSON.stringify(game)};
    main.querySelector('.game-detail-content').innerHTML = ${JSON.stringify(facts)}; main.dataset.kids = (await import('/main-kids.js')).kidsOf(main); return true; })()`);
  const gamePage = await browser.evaluate(measure);
  assert.deepEqual(gamePage.parts, book.parts, 'the head is made of the same parts in the same order');
  assert.deepEqual(gamePage.tabs, book.tabs, 'the tab bar is the same component');
  assert.deepEqual(gamePage.tab, book.tab, 'and its tabs look the same');
  assert.equal(book.card && gamePage.card, true, 'the facts card is the same component on both');
  /* the library and the top bar are set in their sans (--nav-sans, web/titlebar-rows.css); a work's page too, including the title and stat figures (the kana-only "MeguLit Kana" face goes first and is skipped here) */
  for (const page of [gamePage, book]) assert.deepEqual(page.faces, { title: '"Segoe UI Variable Text"', value: '"Segoe UI Variable Text"', section: '"Segoe UI Variable Text"', button: '"Segoe UI Variable Text"', note: '"Segoe UI Variable Text"', stat: '"Segoe UI Variable Text"', card: '"Segoe UI Variable Text"', row: '"Segoe UI Variable Text"' }, 'head, figures and body use the same sans as the library');
  assert.ok(parseFloat(book.sizes.name) >= 30, 'display titles start at 30px');
  assert.deepEqual(gamePage.sizes, book.sizes, 'cover, title, button, 上次 note, numbers, section titles and facts card are the same size');
});
