// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 店主：「最好直接在书架上面加个搜索 搜索的时候也可以筛选 可以直接搜本地的和联网的和自己设置的网站或者服务器的……
   同样的结果但是不同来源可以一起出来但是在对应的封面下面标注来源是什么网站是什么版本 让用户自己选用哪一本 本地的话选中就直接打开
   联网的点击之后就自动开始配对或者下载……封面本身就在搜索界面和书架开始加载 参考ios下载app的时候的感觉」。
   这里在无头 Edge 里挂真实的书架页（假的 api）：书架搜索框输入后各来源先到先显示，同一部作品的不同来源放一组、封面下写来源和版本；
   同一部作品的不同部 / 卷分开排（第一部和第二部不是同一本）；筛选收在筛选面板里，不常驻；要登录的网站写「登录后可搜索」；
   能按来源筛；本地的点了直接打开；联网的点了开始导入，封面变暗走进度环，书架上同时出现占位封面，做完换成真书；
   几个任务能同时跑，能取消、重试。MEGULIT_SHOTS=<目录> 时顺手存 PR 用的截图。 */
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
const shelfBooks = [
  { id: 'novel-local-honzuki', title: '本好きの下剋上 第一部「兵士の娘I」', author: '香月美夜', format: 'epub', languages: 'ja', chapterCount: 12, chars: 98000,
    cover: '', addedAt: 3, classification: kind, progress: null },
  { id: 'novel-local-other', title: '涼宮ハルヒの憂鬱', author: '谷川流', format: 'epub', languages: 'ja', chapterCount: 6, chars: 80000, cover: '', addedAt: 2, classification: kind, progress: null },
];
const honzuki = 'honzuki';
const results = {
  local: () => ({ items: [{ source: 'local', group: 'local', id: 'novel-local-honzuki', title: shelfBooks[0].title, author: '香月美夜', format: 'epub',
    kind: 'novel', language: 'ja', finished: null, chapters: 12, workKey: honzuki, volumeKey: 'p1v1', workTitle: '本好きの下剋上' }] }),
  syosetu: () => ({ items: [{ source: 'syosetu', group: 'online', id: 'n4830bu', title: '本好きの下剋上　～司書になるためには手段を選んでいられません～', author: '香月　美夜',
    format: 'web', kind: 'novel', language: 'ja', finished: true, episodes: 677, workKey: honzuki, volumeKey: '', workTitle: '本好きの下剋上', shelfId: '', task: { kind: 'syosetu', id: 'n4830bu' } }] }),
  bangumi: () => ({ items: [
    { source: 'bangumi', group: 'online', id: '210001', title: '本好きの下剋上 第二部「神殿の巫女見習いI」', author: '香月美夜', format: 'catalog', kind: 'novel', language: 'ja',
      finished: null, year: '2016', workKey: honzuki, volumeKey: 'p2v1', workTitle: '本好きの下剋上', task: { kind: 'catalog', provider: 'bangumi', id: '210001', title: '本好きの下剋上 第二部「神殿の巫女見習いI」' } },
    { source: 'bangumi', group: 'online', id: '210009', title: '本好きの下剋上 ふぁんぶっく', author: '香月美夜', format: 'catalog', kind: 'novel', language: 'ja',
      finished: null, year: '2017', workKey: 'honzukifanbook', volumeKey: '', workTitle: '本好きの下剋上 ふぁんぶっく', task: { kind: 'catalog', provider: 'bangumi', id: '210009', title: '本好きの下剋上 ふぁんぶっく' } }] }),
  'website:site1': () => window.signedIn ? { items: [{ source: 'website', group: 'custom', name: '我的书站', siteId: 'site1', id: 'b1', title: '本好きの下剋上 第一部「兵士の娘I」',
    author: '香月美夜', format: 'epub', kind: '', language: 'ja', finished: null, workKey: honzuki, volumeKey: 'p1v1', workTitle: '本好きの下剋上', task: { kind: 'website', siteId: 'site1', bookId: 'b1' } }] }
    : { items: [], error: 'NOVEL_WEBSITE_LOGIN' },
  'hosted:nas': () => ({ items: [{ source: 'hosted', group: 'custom', name: '家里的 NAS', libraryId: 'nas', id: 'ref-1', title: '本好きの下剋上 第一部 1', author: '香月美夜',
    format: 'hosted', protocol: 'opds', kind: '', language: '', finished: null, workKey: honzuki, volumeKey: 'p1v1', workTitle: '本好きの下剋上', task: { kind: 'hosted', libraryId: 'nas', ref: 'ref-1', title: '本好きの下剋上 第一部 1' } }] }),
};
const queue = [];
let concurrency = 3;
window.release = {};
window.tick = 0;
const same = (task, ref) => task.request.kind === ref.kind && (task.request.id === ref.id || task.request.ref === ref.ref && ref.ref);
const listQueue = () => {
  if (window.tick > 0) {
    window.tick--;
    for (const task of queue) {
      if (task.phase !== 'downloading' || (window.onlyKind && task.request.kind !== window.onlyKind)) continue;
      task.received = Math.min(task.total, task.received + task.total / 2);
      if (task.received < task.total) continue;
      Object.assign(task, { phase: 'done', bookId: 'novel-new-' + task.id });
      shelfBooks.unshift({ id: task.bookId, title: task.title, author: '香月美夜', format: 'web', languages: 'ja', chapterCount: 677, chars: 0, cover: '', addedAt: 9, classification: kind, progress: null });
    }
  }
  return { tasks: queue.map(task => ({ ...task })), concurrency, active: queue.filter(task => task.phase === 'downloading').length };
};
window.calls = [];
const api = async (action, params = {}) => {
  window.calls.push([action, params]);
  if (action === 'novel_shelf') return { books: shelfBooks, collections: [], totals: {}, categoryLabels: {} };
  if (action === 'novel_website_sources') {
    if (params.operation === 'authenticate') { window.signedIn = true; return { authStatus: 'pending' }; }
    if (params.operation === 'authStatus') return { authStatus: window.signedIn ? 'ready' : 'pending' };
    return { sites: [] };
  }
  if (action === 'novel_search_sources') return { sources: [{ id: 'local', group: 'local' }, { id: 'syosetu', group: 'online' }, { id: 'bangumi', group: 'online' },
    { id: 'hosted:nas', group: 'custom', name: '家里的 NAS', protocol: 'opds' }, { id: 'website:site1', group: 'custom', name: '我的书站' }] };
  if (action === 'novel_search_all') {
    if (params.source === 'syosetu') await new Promise(resolve => { window.release.syosetu = resolve; });
    return { source: params.source, ...results[params.source]() };
  }
  if (action === 'novel_downloads') {
    if (params.operation === 'start') {
      const task = { id: 't' + (queue.length + 1), request: params.task, phase: 'downloading', received: 0, total: params.task.kind === 'hosted' ? 3355443 : 0, title: params.task.display.title, episodes: params.task.display.episodes || 0,
        sourceName: params.task.display.sourceName, edition: params.task.display.edition, pausable: params.task.kind === 'book-site', createdAt: queue.length };
      queue.unshift(task);
      return { task, ...listQueue() };
    }
    if (params.operation === 'settings') { concurrency = params.concurrency; return listQueue(); }
    const task = queue.find(entry => entry.id === params.id);
    if (params.operation === 'cancel') Object.assign(task, { phase: 'canceled' });
    if (params.operation === 'retry') Object.assign(task, { phase: 'downloading', received: 0 });
    return listQueue();
  }
  if (action === 'novel_detail') { const book = shelfBooks.find(entry => entry.id === params.id);
    return { book: { ...book, intro: '', localInfo: { title: book.title, author: book.author }, onlineLookup: { sources: {} }, onlineSources: {}, categoryLabels: {} }, chapters: [], editions: [], progress: null, seconds: 0 }; }
  return {};
};
window.mountShelf = async locale => {
  window.disposeNovel?.();
  window.calls.length = 0;
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async () => null,
      esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, isCurrent: () => true, openSettings: () => {} });
};
window.type = value => { const input = document.querySelector('[data-nv-search]'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };`;

test('书架统一搜索：多来源合并分组、筛选、本地直接打开、联网点了开始导入并在书架出现占位、并行、取消重试', { skip: !edge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-unified-search-'));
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
    await run('await new Promise(resolve => setTimeout(resolve, 300)); return true;');
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(shots, { recursive: true });
    fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
  };
  const calls = action => run(`return calls.filter(call => call[0] === ${JSON.stringify(action)}).map(call => call[1]);`);
  const versions = () => run(`return [...document.querySelectorAll('.nv-us-work')].map(work => [work.querySelector('h3').textContent,
    [...work.querySelectorAll('[data-nv-us-volume]')].map(volume => [volume.querySelector('h4')?.textContent || '',
      [...volume.querySelectorAll('.nv-us-version')].map(card => card.querySelector('.nv-us-source').textContent)])]);`);
  const filterToggle = 'document.querySelector(".nv-filter-toggle:not([hidden])")';
  const card = source => `document.querySelector('.nv-us-version[data-group] .nv-us-source') && [...document.querySelectorAll('.nv-us-version')].find(card => card.querySelector('.nv-us-source').textContent.startsWith(${JSON.stringify(source)}))`;

  await run('localStorage.clear(); await mountShelf("zh"); return true;');
  await until('Boolean(document.querySelector("[data-nv-layout] [data-nv-book]"))');
  await shot('before-shelf');

  /* 各来源先到先显示：成为小说家吧还没回来时，本地和别的来源已经画出来，它的来源标签在转圈 */
  await run('type("本好き"); return true;');
  await until('document.querySelectorAll(".nv-us-version").length === 4');
  assert.equal(await run('return document.querySelector(".nv-body").hidden && !document.querySelector(".nv-usearch").hidden;'), true, '书架让位给搜索结果');
  assert.match(await run('return document.querySelector(".nv-us-notes").textContent;'), /还在搜：成为小说家吧/, '慢的来源写在结果上方一行');
  assert.equal(await run('return document.querySelectorAll(".nv-us-src, .nv-us-filters").length;'), 0, '没有常驻的来源标签行和筛选按钮行');
  await run('release.syosetu(); return true;');
  await until('document.querySelectorAll(".nv-us-version").length === 5');
  assert.deepEqual(await versions(), [
    ['本好きの下剋上', [
      ['整部', ['成为小说家吧 · Web 版 677 话']],
      ['第 1 部 第 1 卷', ['本地 · EPUB', '家里的 NAS · 书库']],
      ['第 2 部 第 1 卷', ['图书目录 Bangumi · 书目']],
    ]],
    ['本好きの下剋上 ふぁんぶっく', [['', ['图书目录 Bangumi · 书目']]]],
  ], '同一卷的不同来源放一起，第二部单独一档；封面下写来源和版本');
  assert.match(await run('return document.querySelector(".nv-us-notes").textContent;'), /「我的书站」登录后可搜索/, '要登录的网站在结果上方说明');
  /* novel-search.css 是第一次搜索时才挂上的：等它生效再量 */
  await until('getComputedStyle(document.querySelector(".nv-us-work")).borderRadius === "12px"');
  await shot('after-search-results');

  /* 筛选：书架共用的筛选控件，来源在面板里带计数；书架自己的筛选按钮在搜索时让位 */
  assert.equal(await run('return document.querySelectorAll(".nv-filter-toggle:not([hidden])").length;'), 1);
  await run(filterToggle + '.click(); return true;');
  await until('document.querySelector(".nv-filter-panel:popover-open [data-nv-facet=source]")');
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nv-filter-panel:popover-open [data-nv-facet=source]')].map(button => button.textContent);`),
    ['本地书架1', '成为小说家吧1', '图书目录 Bangumi2', '家里的 NAS1', '我的书站 · 需登录0']);
  await shot('after-search-filter');
  await run('document.querySelector(".nv-filter-panel:popover-open [data-nv-facet=source][data-nv-key=local]").click(); return true;');
  await until('document.querySelectorAll(".nv-us-version").length === 1');
  assert.equal(await run('return document.querySelector(".nv-filter-picked:not([hidden]) .nv-chip-picked").textContent;'), '本地书架1×'.replace('1', ''), '已选条件排在工具栏下面');
  await run('document.querySelector(".nv-filter-panel:popover-open [data-nv-facet=clear]").click(); document.querySelector(".nv-filter-panel:popover-open [data-nv-filter-done]").click(); return true;');
  await until('document.querySelectorAll(".nv-us-version").length === 5 && !document.querySelector(".nv-filter-panel:popover-open")');

  /* 要登录的网站：点「去登录」走网站登录，登录好就搜这个网站，结果并进同一卷 */
  await run('document.querySelector("[data-nv-us-login]").click(); return true;');
  await until('document.querySelectorAll(".nv-us-version").length === 6');
  assert.deepEqual((await calls('novel_website_sources')).map(call => call.operation).slice(0, 2), ['authenticate', 'authStatus']);
  assert.deepEqual((await versions())[0][1][1], ['第 1 部 第 1 卷', ['本地 · EPUB', '家里的 NAS · 书库', '我的书站 · EPUB']]);

  /* 联网的点了先确认是哪一卷、哪个版本，确认后开始导入：封面变暗走进度环，两本同时跑 */
  const confirmVersion = async () => {
    await until(`document.querySelector('dialog[data-nv-acquire="direct"] [data-import-action="confirm"]')`);
    const facts = await run(`return [...document.querySelectorAll('dialog[data-nv-acquire="direct"] dd')].map(node => node.textContent);`);
    await run(`document.querySelector('dialog[data-nv-acquire="direct"] [data-import-action="confirm"]').click(); return true;`);
    return facts;
  };
  await run(`${card('成为小说家吧')}.querySelector('.nv-us-pick').click(); return true;`);
  assert.equal((await confirmVersion())[1], '成为小说家吧 · Web 版 677 话', '确认框写明导入的是整部网文');
  await until(`${card('成为小说家吧')}.dataset.phase === 'downloading'`);
  await run(`${card('家里的 NAS')}.querySelector('.nv-us-pick').click(); return true;`);
  assert.deepEqual((await confirmVersion()).slice(0, 2), ['第 1 部 第 1 卷', '家里的 NAS · 书库'], '确认框写明哪一卷、哪个版本');
  await until(`${card('家里的 NAS')}.dataset.phase === 'downloading'`);
  assert.deepEqual((await calls('novel_downloads')).filter(call => call.operation === 'start').map(call => [call.task.kind, call.task.display.sourceName]),
    [['syosetu', '成为小说家吧'], ['hosted', '家里的 NAS']]);
  assert.equal(await run('return document.querySelectorAll(".nv-us-version .nv-dl-ring").length;'), 2, '两本同时在下');
  /* 在同一帧确认下载状态并取回过渡结束的滤镜，避免第二次跨进程读取落在下一轮过渡的起点 */
  const coverFilter = await until(`(() => {
    const version = (${card('成为小说家吧')});
    const cover = version?.querySelector('.nv-spine');
    if (!cover || version.dataset.phase !== 'downloading') return false;
    const filter = getComputedStyle(cover).filter;
    return !cover.getAnimations().some(animation => animation.transitionProperty === 'filter') && filter;
  })()`);
  assert.match(coverFilter, /brightness\(0\.42\)/, '封面变暗');
  await shot('after-search-downloading');

  /* 下载管理器：工具栏按钮写进行中的数量，面板列出两本的进度，能设同时下载几个 */
  assert.equal(await run('return document.querySelector("[data-nv-downloads] [data-nv-dl-count]").textContent;'), '2');
  await run('document.querySelector("[data-nv-downloads]").click(); return true;');
  await until('document.querySelector(".nv-dl-panel:popover-open") && document.querySelectorAll(".nv-dl-row").length === 2');
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nv-dl-row')].map(row => [row.querySelector('strong').textContent, row.querySelector('small').textContent,
    !!row.querySelector('.nv-dl-bar'), [...row.querySelectorAll('[data-nv-dl-action]')].map(button => button.textContent)]);`), [
    ['本好きの下剋上 第一部 1', '家里的 NAS · 书库', true, ['取消']],
    ['本好きの下剋上　～司書になるためには手段を選んでいられません～', '成为小说家吧 · Web 版 677 话', true, ['取消']],
  ]);
  assert.equal(await run('return getComputedStyle(document.querySelector(".nv-dl-panel")).borderRadius;'), '14px');
  await shot('after-download-manager');
  assert.equal(await run('return getComputedStyle(document.querySelector("[data-nv-dl-parallel]")).opacity;'), '0', '同时下载用应用的美化下拉，原生下拉藏起来');
  assert.equal(await run('return getComputedStyle(document.querySelector(".nv-dl-row [data-nv-dl-action]")).borderRadius;'), '999px', '任务行按钮是毛玻璃小胶囊');
  assert.deepEqual(await run(`return [...document.querySelectorAll('.nv-dl-row .nv-dl-detail')].map(detail => detail.textContent);`),
    ['0 B / 3.2 MB', '正在下载 · 共 677 话'], '大小用合适的单位；不知道大小的网文写共几话');
  /* Codex 评审 P2：轮询刷新进度时不重建任务行的按钮，聚焦在「取消」上的焦点不丢、按钮还是同一个 */
  await run(`window.focusedCancel = document.querySelector('.nv-dl-row[data-nv-dl-task="t2"] [data-nv-dl-action=cancel]'); focusedCancel.focus(); onlyKind = 'hosted'; tick = 1; return true;`);
  await until(`document.querySelector('.nv-dl-row[data-nv-dl-task="t2"] .nv-dl-detail').textContent.startsWith('1.6 MB / 3.2 MB')`);
  assert.equal(await run('return document.activeElement === focusedCancel && focusedCancel.isConnected;'), true, '刷新进度后焦点还在同一个「取消」按钮上');
  await run('onlyKind = ""; return true;');
  /* 「同时下载」下拉的触发按钮：控件系统 B 的圆角令牌在面板里改成胶囊（全局 --mgc-r 是 2px） */
  assert.equal(await run('return getComputedStyle(document.querySelector(".nv-dl-parallel .select-trigger")).borderRadius;'), '999px');
  /* Codex 评审 P2：下拉菜单要画在下载面板之上，点得到 */
  await run('document.querySelector(".nv-dl-parallel .select-trigger").click(); return true;');
  await until('document.querySelector(".select-popup [role=option][aria-label=\\"2\\"]")');
  assert.equal(await run(`const option = document.querySelector('.select-popup [role=option][aria-label="2"]'); const box = option.getBoundingClientRect();
    return document.elementFromPoint(box.left + 8, box.top + box.height / 2)?.closest('[role=option]') === option;`), true, '下拉选项在面板之上、点得到（量和面板重叠的那一段）');
  await run('document.querySelector(".select-popup [role=option][aria-label=\\"2\\"]").click(); return true;');
  await until('calls.some(call => call[0] === "novel_downloads" && call[1].operation === "settings" && call[1].concurrency === 2)');
  await run('document.querySelector(".nv-dl-panel").hidePopover(); return true;');

  /* 取消再重试 */
  await run(`${card('家里的 NAS')}.querySelector('[data-nv-us-cancel]').click(); return true;`);
  await until(`${card('家里的 NAS')}.dataset.phase === 'canceled'`);
  await run(`${card('家里的 NAS')}.querySelector('.nv-us-pick').click(); return true;`);
  await until(`${card('家里的 NAS')}.dataset.phase === 'downloading'`);
  assert.deepEqual((await calls('novel_downloads')).filter(call => ['cancel', 'retry'].includes(call.operation)).map(call => call.operation), ['cancel', 'retry']);

  /* 回到书架：下载中的书已经在书架上占位，做完换成真书 */
  await run('type(""); return true;');
  await until('document.querySelectorAll("[data-nv-pending]").length === 2');
  assert.equal(await run('return document.querySelectorAll("[data-nv-pending] .nv-dl-ring").length;'), 2);
  await shot('after-shelf-pending');
  /* 书架流视图也有占位封面和进度环 */
  await run('document.querySelector("[data-nv-view]").click(); document.querySelector("input[name=nv-view][value=flow]").click(); return true;');
  await until('document.querySelectorAll(".nv-flow-rail [data-nv-pending] .nv-dl-ring").length === 2');
  await shot('after-flow-pending');
  await run('tick = 2; return true;');
  await until('!document.querySelector("[data-nv-pending]") && document.querySelector(\'[data-nv-book="novel-new-t1"]\')');
  await run('document.querySelector("[data-nv-view]").click(); document.querySelector("input[name=nv-view][value=cover]").click(); return true;');
  /* 下载管理器里做完的任务能直接打开 */
  await run('document.querySelector("[data-nv-downloads]").click(); return true;');
  await until('document.querySelector(".nv-dl-panel:popover-open [data-nv-dl-action=open]")');
  assert.equal(await run('return document.querySelector("[data-nv-downloads] [data-nv-dl-count]").hidden;'), true, '没有进行中的任务时不写数量');
  await shot('after-download-manager-done');
  await run('document.querySelector(".nv-dl-panel [data-nv-dl-action=open]").click(); return true;');
  await until('calls.some(call => call[0] === "novel_detail" && call[1].id.startsWith("novel-new-"))');
  await run('await mountShelf("zh"); return true;');
  await until('Boolean(document.querySelector("[data-nv-layout] [data-nv-book]"))');

  /* 本地的点了直接打开 */
  await run('type("本好き"); return true;');
  await until('document.querySelectorAll(".nv-us-version").length >= 4');
  await run('release.syosetu?.(); return true;');
  await run(`${card('本地')}.querySelector('.nv-us-pick').click(); return true;`);
  await until('calls.some(call => call[0] === "novel_detail" && call[1].id === "novel-local-honzuki")');

});
