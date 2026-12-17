// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主反馈：「发现」里点进图书目录（Bangumi）的书，按钮只有「打开书页」「导入已下载文件」「书源设置」，
   点「打开书页」跳到浏览器的 bgm.tv：「我这里要的是点进去就可以再点一个确认导入书架的按钮再在 MeguLit 里阅读」。
   这里在无头 Edge 里挂真实的书架页（假的 api）：书页主按钮是「导入书架」，点了弹确认；
   现有书源里找得到正文的，确认后进书架并直接开读；找不到的作为待读书进书架，书页上写明没有正文，能挂上已下载的文件。
   MEGULIT_SHOTS=<目录> 时顺手存 PR 用的截图。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');

const web = path.join(__dirname, '..', 'web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
const js = `import { mountNovel } from '/novel-page.js';
const kind = { kind: 'novel', manual: '', sub: '', genres: [], themes: [], status: '' };
const shelfBooks = [];
const catalog = [
  { id: '210001', title: '本好きの下剋上 第一部「兵士の娘I」', author: '香月美夜', japanese: true, year: '2015', publisher: 'TOブックス',
    description: '本がなければ作ればいい。', url: 'https://bgm.tv/subject/210001' },
  { id: '210002', title: '男子高校生で売れっ子ライトノベル作家をしているけれど、年下のクラスメイトで声優の女の子に首を絞められている。', author: '時雨沢恵一',
    japanese: true, year: '2014', publisher: 'KADOKAWA', description: '僕は、硬い床に背中をつけて横たわっている。', url: 'https://bgm.tv/subject/210002' },
];
window.calls = [];
window.picked = 'D:/books/novel.epub';
const api = async (action, params = {}) => {
  window.calls.push([action, params]);
  if (action === 'novel_shelf') return { books: shelfBooks, collections: [], totals: {}, categoryLabels: {} };
  if (action === 'novel_website_sources') return { sites: [] };
  if (action === 'novel_discover' || action === 'novel_search') return { provider: 'bangumi', catalog: true, books: catalog };
  if (action === 'novel_text_find') return params.title.startsWith('本好き')
    ? { items: [{ source: 'syosetu', id: 'n4830bu', title: '本好きの下剋上　～司書になるためには手段を選んでいられません～', author: '香月　美夜', episodes: 677, finished: true, shelfId: '', score: 0.81, sure: true }], failures: [] }
    : { items: [], failures: [] };
  if (action === 'novel_web_shelf') {
    shelfBooks.unshift({ id: 'novel-00000000000000b1', title: '本好きの下剋上', author: '香月　美夜', format: 'web', languages: 'ja', chapterCount: 8, chars: 0, cover: '', source: 'syosetu', remoteId: 'n4830bu', addedAt: 9, classification: kind, progress: null });
    return { bookId: 'novel-00000000000000b1' };
  }
  if (action === 'novel_wish_add') {
    shelfBooks.unshift({ id: 'novel-00000000000000c1', title: params.title, author: params.author, format: 'wish', languages: 'ja', chapterCount: 0, chars: 0, cover: '', source: 'wish', addedAt: 10, classification: kind, progress: null });
    return { bookId: 'novel-00000000000000c1' };
  }
  if (action === 'novel_page_read') return params.url.endsWith('/ep/1')
    ? { kind: 'text', site: 'bgm.tv', url: params.url, title: '第1話 兵士の娘', text: [{ t: 'p', text: '本須麗乃は本が好きだ。' }, { t: 'p', text: '司書になる夢を叶えた。' }], links: [], files: [], next: 'https://bgm.tv/ep/2', prev: '', toc: 'https://bgm.tv/subject/210001' }
    : { kind: 'links', site: 'bgm.tv', url: params.url, title: '本好きの下剋上', description: '本がなければ作ればいい。', text: [], files: [],
      links: [{ title: '第1話 兵士の娘', href: 'https://bgm.tv/ep/1' }, { title: '第2話 本のない世界', href: 'https://bgm.tv/ep/2' }], next: '', prev: '', toc: '' };
  if (action === 'novel_import') return { imported: [{ id: params.attach }], skipped: [], failed: [] };
  if (action === 'novel_web_work') return { ja: { source: 'syosetu', id: params.id, title: '本好きの下剋上', author: '香月　美夜', chapters: [{ id: '1', title: 'プロローグ', volume: '' }], url: '' }, zh: null, candidates: [], chapters: [], manual: false, shelfId: 'novel-00000000000000b1' };
  if (action === 'novel_detail') { const book = shelfBooks.find(entry => entry.id === params.id);
    return { book: { ...book, intro: '', localInfo: { title: book.title, author: book.author }, onlineLookup: { sources: {} }, onlineSources: {}, categoryLabels: {} }, chapters: [], editions: [], progress: null, seconds: 0 }; }
  return {};
};
window.invokeCalls = [];
window.mountShelf = async locale => {
  window.disposeNovel?.();
  window.calls.length = 0;
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async (command, args) => { window.invokeCalls.push([command, args]); return command === 'pick_patch_file' ? window.picked : null; },
      esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, isCurrent: () => true, openSettings: () => {} });
};`;

test('发现书页：导入书架 → 确认 → 进书架在 MeguLit 里读；没有正文的作为待读书，能挂上文件', { skip: !edge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-discover-import-'));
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
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1360, height: 860, deviceScaleFactor: 1, mobile: false });
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  const run = code => browser.evaluate(`(async () => { ${code} })()`);
  const until = expression => waitForReader(browser, expression);
  const shots = process.env.MEGULIT_SHOTS;
  const shot = async name => {
    if (!shots) return;
    await run('await new Promise(resolve => setTimeout(resolve, 250)); return true;');
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  const calls = action => run(`return calls.filter(call => call[0] === ${JSON.stringify(action)}).map(call => call[1]);`);
  const openCatalogBook = async index => {
    await run('localStorage.clear(); await mountShelf("zh"); return true;');
    await until('Boolean(document.querySelector(".nv-toolbar [data-nv-browse-source]"))');
    await run('(document.querySelector(`.nv-toolbar [data-nv-browse-source="${localStorage.getItem("megulit-novel-hub")}"]`) || document.querySelector(".nv-toolbar [data-nv-browse-source]")).click(); return true;');
    await until(`Boolean(document.querySelector('[data-source-open="${index}"]'))`);
    await run(`document.querySelector('[data-source-open="${index}"]').click(); return true;`);
    await until('Boolean(document.querySelector(".nv-source-detail [data-source-download]"))');
  };

  /* 弹窗一关就移出页面（以前等 close 事件排队派发才移，下一个弹窗先开时旧弹窗还留在页面里，测试和读屏都会读到它） */
  assert.deepEqual(await run(`const { importDialog } = await import('/novel-import-dialog.js');
    const esc = value => String(value);
    const byCode = importDialog({ esc, kicker: 'a', title: 'b' });
    byCode.close();
    const afterCode = document.querySelectorAll('.nv-import-dialog').length;
    const byButton = importDialog({ esc, kicker: 'a', title: 'b' });
    byButton.actions([{ label: '取消', dismiss: true }]);
    byButton.element.querySelector('[data-import-dismiss]').click();
    const afterButton = document.querySelectorAll('.nv-import-dialog').length;
    await byButton.closed;
    return [afterCode, afterButton, byCode.open, byButton.open];`), [0, 0, false, false]);

  /* 书页：主按钮是「导入书架」，原站降为小链接，不再有「打开书页」大按钮 */
  await openCatalogBook(0);
  await shot('after-book-page');

  /* 2026-12-15 店主：书架的网页也做成 shinnku 那样直接浏览，不显示网页。「原站书页」在书架里读成目录，点一话读成正文和上下页；
     既不开系统浏览器，也不开 MeguLit 的网页窗口（novel_page_open / novel_source_open / open_source 一次都没有） */
  await run('document.querySelector("[data-source-original]").click(); return true;');
  assert.deepEqual(await run('return calls.filter(([action]) => action === "open_source" || action === "novel_source_open").map(([action]) => action);'), [], '点原站书页应留在书架，不能交给外部浏览器');
  await until('document.querySelector(".nv-page-view")?.open && document.querySelectorAll(".nv-page-link").length === 2');
  assert.deepEqual(await run(`const view = document.querySelector('.nv-page-view');
    return { site: view.querySelector('[data-page-site]').textContent, title: view.querySelector('[data-page-title]').textContent,
      intro: view.querySelector('.nv-page-description').textContent, links: [...view.querySelectorAll('.nv-page-link')].map(link => link.textContent.trim()) };`),
  { site: 'bgm.tv', title: '本好きの下剋上', intro: '本がなければ作ればいい。', links: ['第1話 兵士の娘', '第2話 本のない世界'] });
  await shot('page-view-contents');
  await run('document.querySelector(".nv-page-link").click(); return true;');
  await until('document.querySelectorAll(".nv-page-text p").length === 2');
  assert.deepEqual(await run(`const view = document.querySelector('.nv-page-view');
    return { title: view.querySelector('[data-page-title]').textContent, text: [...view.querySelectorAll('.nv-page-text p')].map(p => p.textContent),
      nav: [...view.querySelectorAll('.nv-page-nav button')].map(button => button.textContent.trim()), back: !view.querySelector('[data-page-back]').hidden };`),
  { title: '第1話 兵士の娘', text: ['本須麗乃は本が好きだ。', '司書になる夢を叶えた。'], nav: ['目录', '下一页 ›'], back: true });
  await shot('page-view-text');
  assert.deepEqual((await calls('novel_page_read')).map(call => call.url), ['https://bgm.tv/subject/210001', 'https://bgm.tv/ep/1']);
  assert.deepEqual(await run(`return calls.filter(([action]) => /^(?:novel_page_open|novel_source_open|novel_web_open|open_source)$/.test(action)).length;`), 0, 'no web page was opened');
  assert.deepEqual(await run('return invokeCalls.length;'), 0);
  await run('document.querySelector(".nv-page-view [data-page-close]").click(); return true;');
  await until('!document.querySelector(".nv-page-view")');

  /* 2026-12-15 店主：发现里的书页太丑（缩在左上角、小字、三个散落的小链接、一大段密排简介）。现在和书架、游戏的详情页同一套：
     detail-head 的横幅 + 镭射封面卡 + 书名 + 按钮栏（主按钮「导入书架」，原站书页、导入已下载文件是同尺寸的次级胶囊，书源设置在齿轮菜单），
     下面是「作品资料」版面：简介（可展开）和资料栏。 */
  assert.deepEqual(await run(`const page = document.querySelector('.nv-source-detail');
    const box = node => node.getBoundingClientRect();
    const head = page.querySelector('.dh'), cover = box(head.querySelector('.dh-cover .nv-detail-cover')), title = box(head.querySelector('.dh-name'));
    const primary = head.querySelector('.dh-bar .dh-primary'), seconds = [...head.querySelectorAll('.dh-bar .dh-secondary')];
    return {
      shared: page.classList.contains('nv-book-detail') && head.dataset.dhKind === 'book',
      primary: primary.textContent.trim(), download: primary.hasAttribute('data-source-download'),
      secondary: seconds.map(button => button.textContent.trim()),
      sameHeight: seconds.every(button => Math.round(box(button).height) === Math.round(box(seconds[0]).height) && Math.round(box(button).height) === 36),
      settings: [...head.querySelectorAll('.dh-pop [data-source-account-settings]')].map(button => button.textContent.trim()),
      star: Boolean(page.querySelector('[data-dh-favorite]')), links: Boolean(page.querySelector('.nv-source-links')),
      coverBeside: cover.right < title.left && cover.width >= 160, titleSize: parseFloat(getComputedStyle(head.querySelector('.dh-name')).fontSize) >= 28,
      facts: page.querySelector('[data-source-facts]').textContent, author: page.querySelector('[data-source-author]').textContent,
      info: [...page.querySelectorAll('.detail-aside .detail-info-row')].map(row => [...row.children].map(cell => cell.textContent)),
      synopsis: page.querySelector('.synopsis-panel .game-synopsis').textContent,
    };`), {
    shared: true, primary: '导入书架', download: true, secondary: ['原站书页', '导入已下载文件'], sameHeight: true, settings: ['书源设置'],
    star: false, links: false, coverBeside: true, titleSize: true, facts: '日文 · TOブックス · 2015', author: '香月美夜',
    info: [['作者', '香月美夜'], ['出版社', 'TOブックス'], ['出版年份', '2015'], ['来源', 'Bangumi']], synopsis: '本がなければ作ればいい。',
  });
  await shot('after-book-page-head');

  /* 确认弹窗：先在现有书源找正文，找到的可以选；确认后进书架，「在 MeguLit 里阅读」直接开读 */
  await run('document.querySelector("[data-source-download]").click(); return true;');
  await until('document.querySelector(".nv-import-dialog")?.open && document.querySelectorAll(".nv-import-option").length === 2');
  assert.deepEqual(await calls('novel_text_find'), [{ title: '本好きの下剋上 第一部「兵士の娘I」', author: '香月美夜' }]);
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nv-import-option')].map(option => [option.querySelector('strong').textContent, option.querySelector('input').checked]);`),
    [['本好きの下剋上　～司書になるためには手段を選んでいられません～', true], ['都不是：先作为待读书放进书架', false]]);
  assert.equal(await run('return getComputedStyle(document.querySelector(".nv-import-dialog [data-import-action=confirm]")).borderRadius;'), '12px', '毛玻璃小圆角按钮');
  await shot('after-confirm-found');
  /* 加入书架后不再弹「已加入书架」确认框（它盖住简介、只重复书名）：弹窗关掉，主按钮原地变成「在 MeguLit 里阅读」带「已在书架」，
     按钮下面一行轻提示，焦点留在主按钮上 */
  await run('document.querySelector(".nv-import-dialog [data-import-action=confirm]").click(); return true;');
  await until('document.querySelector(".dh-bar [data-source-download] .dh-label")?.textContent === "在 MeguLit 里阅读"');
  assert.deepEqual(await calls('novel_web_shelf'), [{ id: 'n4830bu' }]);
  assert.deepEqual(await run(`const primary = document.querySelector('.dh-bar [data-source-download]');
    return { dialogs: document.querySelectorAll('dialog').length, label: primary.textContent.trim(), at: primary.querySelector('.dh-at')?.dataset.at,
      note: document.querySelector('[data-source-added]').textContent, live: document.querySelector('[data-source-added]').getAttribute('role'), focus: document.activeElement === primary };`),
  { dialogs: 0, label: '在 MeguLit 里阅读', at: '已在书架', note: '已经放进书架，现在就能在 MeguLit 里读。', live: 'status', focus: true });
  await shot('after-confirm-added');
  await run('document.querySelector(".dh-bar [data-source-download]").click(); return true;');
  await until('calls.some(call => call[0] === "novel_web_work")');
  assert.deepEqual(await calls('novel_web_work'), [{ id: 'n4830bu', pair: false }], '书架上的这本书直接打开读（先读目录；假书源没在找中文版，不再请求第二次）');

  /* 现有书源找不到：作为待读书进书架，书页写明没有正文，能挂上已下载的文件 */
  await openCatalogBook(1);
  await run('document.querySelector("[data-source-download]").click(); return true;');
  await until('document.querySelector(".nv-import-dialog [data-import-action=confirm]")?.textContent === "作为待读书加入"');
  assert.match(await run('return document.querySelector(".nv-import-body").textContent;'), /现有书源里没有找到这本书的正文。[\s\S]*以后导入已下载的文件，就接在这本书上/);
  await shot('after-confirm-none');
  await run('document.querySelector(".nv-import-dialog [data-import-action=confirm]").click(); return true;');
  await until('document.querySelector(".dh-bar [data-source-download] .dh-label")?.textContent === "去书架查看"');
  const [wish] = await calls('novel_wish_add');
  assert.deepEqual([wish.provider, wish.id, wish.author, wish.intro], ['bangumi', '210002', '時雨沢恵一', '僕は、硬い床に背中をつけて横たわっている。']);
  assert.deepEqual(await run(`return [document.querySelectorAll('dialog').length, document.querySelector('.dh-bar [data-source-download] .dh-at')?.dataset.at, document.querySelector('[data-source-added]').textContent];`),
    [0, '已在书架', '已作为待读书放进书架。这本书还没有正文，可以导入已下载的文件。'], '待读书也不弹框，按钮下面写明没有正文');
  await run('document.querySelector(".dh-bar [data-source-download]").click(); return true;');
  await until('Boolean(document.querySelector(".nv-book-detail .nv-wish-note"))');
  assert.deepEqual(await run(`return [document.querySelector('.nv-detail-facts').textContent, document.querySelector('[data-nv-read]').textContent];`),
    ['待读 · 还没有正文', '导入已下载文件']);
  await shot('after-wish-book');
  await run('document.querySelector("[data-nv-read]").click(); return true;');
  await until('calls.some(call => call[0] === "novel_import")');
  assert.deepEqual(await calls('novel_import'), [{ paths: ['D:/books/novel.epub'], attach: 'novel-00000000000000c1' }], '文件接在待读书上');
});
