// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-04 实测：网文搜索藏在书架工具栏最右边的「网文对照」里，几乎没人找得到；「发现」只搜图书目录；
   网文读过只进「最近读过」，加不进书架。
   这里在无头 Edge 里挂真实的书架页（假的 api）：发现页把来源直接列出来，网文搜索结果、作品页、阅读页都能加入书架，
   加入后书架上有这本书，读一话就记进度；三种语言、三档窗口宽度。 */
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
const shelfBooks = [{ id: 'novel-00000000000000aa', title: '人間失格', author: '太宰治', format: 'epub', languages: 'ja', chapterCount: 3, chars: 75000, cover: '', source: 'local', addedAt: 1, classification: kind, progress: null }];
const works = [{ source: 'syosetu', id: 'n2267be', title: 'Ｒｅ：ゼロから始める異世界生活', author: '鼠色猫/長月達平', intro: '突如、コンビニ帰りに異世界へ召喚された。', episodes: 720, finished: false, short: false },
  { source: 'syosetu', id: 'n6316bn', title: '転生したらスライムだった件', author: '伏瀬', intro: 'スライムになっていた。', episodes: 304, finished: true, short: false }];
const chapters = Array.from({ length: 8 }, (_, i) => ({ id: String(i + 1), title: '第' + (i + 1) + '話', volume: '' }));
const onShelf = new Map();
window.calls = [];
const api = async (action, params = {}) => {
  window.calls.push([action, params]);
  if (action === 'novel_shelf') return { books: shelfBooks, collections: [], totals: {}, categoryLabels: {} };
  if (action === 'novel_website_sources') return { sites: [] };
  if (['novel_discover', 'novel_search'].includes(action) && params.source === 'book-site') return { provider: 'syosetu', catalog: true, books: works };
  if (action === 'novel_discover' || action === 'novel_search') return { provider: 'bangumi', catalog: true, books: [{ id: 'c1', title: 'キノの旅', author: '時雨沢恵一', japanese: true, year: 2000 }] };
  if (action === 'novel_web_search') return params.source === 'linovelib'
    ? { items: [], searchUrl: 'https://www.linovelib.invalid/S6/?searchkey=' + encodeURIComponent(params.keyword) }
    : { items: works.map(item => ({ ...item, shelfId: onShelf.get(item.id) || '' })) };
  if (action === 'novel_web_work') { const item = works.find(entry => entry.id === params.id);
    return { ja: { source: 'syosetu', id: item.id, title: item.title, author: item.author, chapters, url: '' }, zh: null, candidates: [], chapters: [], manual: false, shelfId: onShelf.get(item.id) || '', ...(params.pair === false ? { pairing: true } : {}) }; }
  if (action === 'novel_web_shelf') { const item = works.find(entry => entry.id === params.id), id = 'novel-00000000000000' + (params.id === 'n2267be' ? 'b1' : 'b2');
    onShelf.set(item.id, id);
    shelfBooks.unshift({ id, title: item.title, author: item.author, format: 'web', languages: 'ja', chapterCount: 8, chars: 0, cover: '', source: 'syosetu', remoteId: item.id, addedAt: 9, classification: kind, progress: null });
    return { bookId: id }; }
  if (action === 'novel_web_chapter') return { ja: { title: '', url: '', blocks: [] }, zh: null, align: { stats: { ok: 0, weak: 0, missing: 0, extra: 0 }, rows: [{ t: 'p', state: 'ok', ja: { text: '本文。' }, zh: [] }] } };
  if (action === 'novel_progress_save') { const book = shelfBooks.find(entry => entry.id === params.id); book.progress = { chapterIdx: params.chapterIdx, percent: params.percent }; return book.progress; }
  if (action === 'novel_detail') { const book = shelfBooks.find(entry => entry.id === params.id);
    return { book: { ...book, localInfo: { title: book.title, author: book.author }, onlineLookup: { sources: {} }, onlineSources: {}, categoryLabels: {} }, chapters: [], editions: [], progress: book.progress, seconds: 0 }; }
  return {};
};
window.mountShelf = async locale => {
  window.disposeNovel?.();
  window.calls.length = 0;
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async () => {}, esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, isCurrent: () => true, openSettings: () => {} });
};`;

test('发现页列出各来源；网文能加入书架并记进度', { skip: !edge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-discover-hub-'));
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
  const resize = (width, height) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await resize(1360, 860);

  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  const run = code => browser.evaluate(`(async () => { ${code} })()`);
  const until = expression => waitForReader(browser, expression);
  const openDiscover = async locale => {
    await run(`await mountShelf(${JSON.stringify(locale)}); return true;`);
    await until('Boolean(document.querySelector(".nv-toolbar [data-nv-browse-source]"))');
    await run('(document.querySelector(`.nv-toolbar [data-nv-browse-source="${localStorage.getItem("megulit-novel-hub")}"]`) || document.querySelector(".nv-toolbar [data-nv-browse-source]")).click(); return true;');
    await until('Boolean(document.querySelector(".nv-hub-sources"))');
  };
  const pick = source => run(`document.querySelector('.nv-hub-sources input[value="${source}"]').click(); return true;`);
  const search = word => run(`const form = document.querySelector('[data-hub-search]'); form.elements.q.value = ${JSON.stringify(word)}; form.requestSubmit(); return true;`);
  const sources = () => run(`return [...document.querySelectorAll('.nv-hub-source')].map(label => [label.querySelector('input').value,
    label.querySelector('strong').textContent, label.querySelector('span').textContent, label.querySelector('input').checked]);`);

  /* 三种语言：来源直接列出来，名字和「搜什么」都写明 */
  const names = {};
  for (const locale of ['zh', 'ja', 'en']) {
    await run('localStorage.clear(); return true;');
    await openDiscover(locale);
    names[locale] = (await sources()).map(([, name, hint]) => [name, hint]);
  }
  /* 2026-12-06 店主：哔哩轻小说是用来配对的，不是给用户搜的，不单独列来源 */
  assert.deepEqual(names.zh, [['图书目录', '搜书名、作者或 ISBN'], ['排行', '小说家吧榜单、青空文庫、少年ジャンプ＋'], ['成为小说家吧', '搜日文原作，自动配中文版'], ['我的书库', '浏览和搜索自建书库']]);
  assert.deepEqual(names.ja, [['書籍カタログ', '書名・著者・ISBN で検索'], ['ランキング', 'なろうのランキング、青空文庫、少年ジャンプ＋'], ['小説家になろう', '原作を検索、中国語版を自動で対応付け'], ['マイライブラリ', '自分の書庫を閲覧・検索']]);
  assert.deepEqual(names.en, [['Book catalog', 'Search title, author or ISBN'], ['Rankings', 'Syosetu charts, Aozora Bunko, Shōnen Jump+'], ['Syosetu', 'Japanese originals, Chinese paired for you'], ['My libraries', 'Browse your own libraries']]);

  await run('localStorage.clear(); return true;');
  await openDiscover('zh');
  assert.deepEqual((await sources()).map(([id, , , checked]) => [id, checked]), [['catalog', true], ['ranking', false], ['syosetu', false], ['hosted', false]]);
  await until('Boolean(document.querySelector(".nv-discover-book"))');

  /* 窗口缩放：来源栏、搜索框不超出页面，不出现横向滚动 */
  for (const [width, height] of [[820, 640], [1280, 720], [1920, 1080]]) {
    await resize(width, height);
    const layout = await run(`await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const main = document.querySelector('#main'), frame = main.getBoundingClientRect();
      const outside = [...document.querySelectorAll('.nv-hub-chrome *')].filter(node => { const box = node.getBoundingClientRect();
        return box.width && (box.left < frame.left - 1 || box.right > frame.left + main.clientWidth + 1); }).map(node => node.className || node.tagName);
      const clipped = [...document.querySelectorAll('.nv-hub-source :is(strong, span)')].filter(node => node.scrollWidth > node.clientWidth + 1).length;
      return { outside, clipped, scrolls: main.scrollWidth > main.clientWidth + 1 };`);
    assert.deepEqual(layout, { outside: [], clipped: 0, scrolls: false }, `${width}x${height} 来源栏排得下`);
  }
  await resize(1360, 860);

  await run(`const select = document.querySelector('[data-source-provider]'); select.value = 'book-site'; select.dispatchEvent(new Event('change')); return true;`);
  await until('document.querySelector("[data-source-entry]")?.textContent.includes("ゼロ")');
  await run('document.querySelector("[data-source-entry]").click(); return true;');
  await until('Boolean(document.querySelector(".nw-hero [data-nw-shelf]"))');
  await run('document.querySelector("[data-nw-back]").click(); return true;');
  await until('document.querySelector("[data-source-entry]")?.textContent.includes("ゼロ")');
  assert.equal(await run('return document.querySelector("[data-source-provider]").value;'), 'book-site');

  /* 成为小说家吧：搜日文原作，结果里就能加入书架 */
  await pick('syosetu');
  await until('document.querySelector("[data-hub-search] input").placeholder.includes("n0000aa")');
  await search('Re:ゼロ');
  await until('document.querySelectorAll(".nw-item [data-nw-shelf]").length === 2');
  assert.deepEqual(await run('return calls.filter(call => call[0] === "novel_web_search").map(call => call[1]);'), [{ keyword: 'Re:ゼロ', source: 'syosetu' }]);
  assert.deepEqual(await run('return [...document.querySelectorAll("[data-nw-shelf]")].map(button => button.textContent);'), ['加入书架', '加入书架']);
  await run('document.querySelector("[data-nw-shelf]").click(); return true;');
  await until('document.querySelector("[data-nw-shelf]").hasAttribute("data-on")');
  assert.deepEqual(await run('return [...document.querySelectorAll("[data-nw-shelf]")].map(button => button.textContent);'), ['已在书架', '加入书架']);

  /* 作品页也有加入书架；读一话，已在书架的作品记下进度 */
  await run('document.querySelectorAll("[data-nw-work]")[1].click(); return true;');
  await until('Boolean(document.querySelector(".nw-hero [data-nw-shelf]"))');
  assert.equal(await run('return document.querySelector(".nw-hero [data-nw-shelf]").textContent;'), '加入书架');
  assert.equal(await run('return getComputedStyle(document.querySelector(".nv-hub-chrome")).display;'), 'none', '作品页占满页面，来源栏收起');
  await run('document.querySelector(".nw-toc [data-nw-read=\\"1\\"]").click(); return true;');
  await until('Boolean(document.querySelector(".nwb-top [data-nwb-shelf-add]"))');
  assert.deepEqual(await run('return calls.filter(call => call[0] === "novel_progress_save");'), [], '没加入书架的作品不记进度');
  await run('document.querySelector(".nwb-top [data-nwb-shelf-add]").click(); return true;');
  await until('!document.querySelector(".nwb-top [data-nwb-shelf-add]")');
  assert.deepEqual(await run('return calls.filter(call => call[0] === "novel_progress_save").map(call => call[1]);'),
    [{ id: 'novel-00000000000000b2', chapterIdx: 1, percent: 2 / 8 }], '在阅读页加入书架，当前这一话就是进度');
  await run('document.querySelector("[data-nwb-chapter=\\"1\\"]").click(); return true;');
  await until('calls.filter(call => call[0] === "novel_progress_save").length === 2');
  assert.deepEqual(await run('return calls.filter(call => call[0] === "novel_progress_save")[1][1];'), { id: 'novel-00000000000000b2', chapterIdx: 2, percent: 3 / 8 });

  /* 回到搜索结果，再回书架：两本网文都在，带话数和来源（阅读页的返回在它自己的顶栏里） */
  await run('document.querySelector("[data-nwb-back]").click(); return true;');
  await until('Boolean(document.querySelector(".nw-hero [data-nw-shelf]"))');
  await run('document.querySelector("[data-nw-back]").click(); return true;');
  await until('document.querySelectorAll(".nw-item [data-nw-shelf][data-on]").length === 2');
  assert.equal(await run('return document.querySelector(".nv-toolbar").hidden;'), false);
  await run('document.querySelector(".nv-toolbar [data-nv-shelf-back]").click(); return true;');
  await until('Boolean(document.querySelector("[data-nv-layout], .nv-flow-rail"))');
  const titles = await run('return [...document.querySelectorAll("[data-nv-book]")].map(card => card.getAttribute("aria-label") || card.textContent.trim());');
  assert.equal(titles.filter(title => /転生したらスライムだった件|Ｒｅ：ゼロから始める異世界生活/.test(title)).length, 2, '书架上有加入的两本网文：' + JSON.stringify(titles));

  /* 书架上的网文：详情页写明话数和来源，「继续阅读」直接接着上次那一话 */
  await run('await mountShelf("zh"); return true;');
  await until('Boolean(document.querySelector("[data-nv-book]"))');
  await run(`document.querySelector('[data-nv-book="novel-00000000000000b2"]').click(); return true;`);
  await until('Boolean(document.querySelector(".nv-book-detail [data-nv-read]"))');
  assert.equal(await run('return document.querySelector(".nv-detail-facts").textContent;'), '8 话 · 成为小说家吧 · JA');
  assert.equal(await run('return document.querySelector("[data-nv-read]").textContent;'), '继续阅读');
  await run('document.querySelector("[data-nv-read]").click(); return true;');
  await until('document.querySelector("[data-nw-title]")?.textContent === "第3話"');

  await openDiscover('zh');
  assert.deepEqual((await sources()).filter(([, , , checked]) => checked).map(([id]) => id), ['syosetu'], '上次选的来源还在');

  /* 以前选过「哔哩轻小说」来源的人：回到第一个来源，不再出现哔哩搜索 */
  await run('localStorage.setItem("megulit-novel-hub", "linovelib"); return true;');
  await openDiscover('zh');
  assert.deepEqual((await sources()).filter(([, , , checked]) => checked).map(([id]) => id), ['catalog']);
  assert.equal(await run('return document.querySelector(".nv-hub-sources input[value=linovelib]");'), null);
});
