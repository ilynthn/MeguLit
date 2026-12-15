// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const classification = require('../services/novel/classification.cjs');

const web = path.join(__dirname, '..', 'web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const cover = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420"><rect width="300" height="420" fill="#b9785a"/></svg>');
// 网文书：Bangumi 有评分，豆瓣和哔哩哔哩漫画没收录，Open Library 获取失败。
const book = {
  id: 'fixture', title: '無職転生 - 異世界行ったら本気だす -', author: '理不尽な孫の手', format: 'web', languages: 'ja', chapterCount: 286, cover,
  localInfo: { title: '無職転生 - 異世界行ったら本気だす -', author: '理不尽な孫の手' },
  catalog: { label: 'MFブックス', illustrator: 'シロタカ', volumes: 26 },
  classification: { kind: 'novel', sub: 'lightNovel', status: 'finished', source: 'anilist', genres: ['fantasy'], themes: ['isekai'] },
  categoryLabels: classification.labels,
  online: { subjectId: 1, title: '无职转生', publisher: 'KADOKAWA', date: '2014-01-23', volume: '1', isbn: '9784040668840', score: 8.2, votes: 3505, matchScore: 3,
    summary: '34岁无职处男的尼特族在身无分文的情况下被赶出家门。' },
  onlineSources: {},
  onlineLookup: { sources: { openlibrary: { status: 'failed' }, douban: { status: 'missing' }, 'bilibili-manga': { status: 'missing' } } }
};
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
const js = `import { mountNovel } from '/novel-page.js';
const book = ${JSON.stringify(book)};
// 四个评分来源都没匹配上的书
const bare = { ...book, online: null, onlineSources: {},
  onlineLookup: { sources: { bangumi: { status: 'missing' }, douban: { status: 'missing' }, 'bilibili-manga': { status: 'missing' }, openlibrary: { status: 'failed' } } } };
let current = book;
const api = async action => action === 'novel_shelf' ? { books: [current], categoryLabels: current.categoryLabels }
  : action === 'novel_detail' ? { book: current, progress: { chapterIdx: 41, charOffset: 0 } } : {};
window.mountDetail = async (locale, noRatings = false) => {
  current = noRatings ? bare : book;
  window.disposeNovel?.();
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async () => {}, esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, initialBookId: book.id, isCurrent: () => true });
};`;

test('书籍详情页：封面是跟随鼠标的镭射卡，评分不摆没收录的来源，关联漫画收进「…」', { skip: !edge && 'Edge not installed', timeout: 60000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-detail-holo-'));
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
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  const mount = async (locale, noRatings = false) => {
    await browser.evaluate(`(async () => { await mountDetail(${JSON.stringify(locale)}, ${noRatings}); return true; })()`);
    await waitForReader(browser, noRatings ? 'Boolean(document.querySelector("#main .nv-detail .synopsis-panel"))'
      : 'Boolean(document.querySelector("#main .nv-detail .book-reception"))');
    /* a book that has been read opens on 动态 (detail-activity.js); these checks are about 作品资料 */
    /* showing it lays the section out once; the next frames wait for that */
    await browser.evaluate('document.querySelector("#main [data-nv-tab=info]").click(); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
  };
  await mount('zh');

  const card = await browser.evaluate(`(() => {
    const card = document.querySelector('.nv-detail-cover');
    return { holo: card.classList.contains('tv-holo'), face: Boolean(card.querySelector('.tv-face img')),
      foil: Boolean(card.querySelector('.tv-face .tv-foil')), glare: Boolean(card.querySelector('.tv-face .tv-glare')) };
  })()`);
  assert.deepEqual(card, { holo: true, face: true, foil: true, glare: true }, '封面和游戏详情页一样是带光泽层的镭射卡');
  const tilted = await browser.evaluate(`(async () => {
    const card = document.querySelector('.nv-detail-cover'), face = card.querySelector('.tv-face'), rect = card.getBoundingClientRect();
    for (let i = 0; i < 10; i++) {
      card.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: rect.left + rect.width * .85, clientY: rect.top + rect.height * .2, pointerType: 'mouse' }));
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    return { transform: face.style.transform, hue: face.style.getPropertyValue('--hue') };
  })()`);
  assert.match(tilted.transform, /rotateX\(-?[\d.]+deg\) rotateY\(/, '鼠标在封面上时卡片跟着倾斜');
  assert.notEqual(tilted.transform, 'rotateX(0.000deg) rotateY(0.000deg) scale(1.00000)', '倾斜角不为零');
  assert.ok(parseFloat(tilted.hue) > 0, '镭射光泽的色相跟着鼠标位置变');

  const strip = await browser.evaluate(`(() => {
    const section = document.querySelector('.book-reception');
    const visible = element => Boolean(element?.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }));
    return {
      platforms: [...section.querySelectorAll('[data-review-platform]')].map(button => button.dataset.reviewPlatform),
      regions: [...section.querySelectorAll('.review-region')].map(region => region.textContent),
      placeholders: /未收录|获取失败/.test(section.textContent),
      mangaFormVisible: visible(document.querySelector('[data-nv-manga-link] input')),
      menu: Boolean(section.querySelector('.nv-reception-more > summary'))
    };
  })()`);
  assert.deepEqual(strip.platforms, ['bangumi'], '没收录和获取失败的来源不占位');
  assert.deepEqual(strip.regions, ['中文'], '评分像游戏详情页一样标出地区');
  assert.equal(strip.placeholders, false, '评分条里没有「未收录」「获取失败」');
  assert.equal(strip.mangaFormVisible, false, '关联哔哩哔哩漫画的输入框不摆在页面上');
  assert.equal(strip.menu, true, '手动关联收在评分卡的「…」里');
  await browser.evaluate('document.querySelector(".nv-reception-more > summary").click()');
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-manga-link] label").textContent'), '手动关联哔哩哔哩漫画（显示漫画版评分）',
    '打开「…」后写清楚这是做什么的');

  const header = await browser.evaluate(`(() => {
    const read = document.querySelector('[data-nv-read]');
    /* the shared head (detail-head.js) draws where you are as the quiet second half of the capsule */
    return { text: read.textContent, at: read.dataset.nvAt, after: getComputedStyle(read.querySelector('.dh-at'), '::before').content,
      enhanced: Boolean(document.querySelector('.nv-category-edit .select-control .select-trigger')) };
  })()`);
  assert.deepEqual(header, { text: '继续阅读', at: '第 42 话', after: '"第 42 话"', enhanced: true }, '继续阅读标出读到第几话，分类用美化下拉');

  for (const [locale, at, label] of [['ja', '第42話', 'ビリビリ漫画を手動で関連付ける（漫画版の評価を表示）'], ['en', 'Episode 42', 'Link a Bilibili Comics title by hand (shows the manga rating)']]) {
    await mount(locale);
    assert.deepEqual(await browser.evaluate('[document.querySelector("[data-nv-read]").dataset.nvAt, document.querySelector("[data-nv-manga-link] label").textContent]'),
      [at, label], locale + ' 文案');
  }

  // 评分全空时评分卡整块不显示，但手动关联哔哩哔哩漫画的「…」仍在资料栏里，能打开、能提交
  await mount('zh', true);
  const bareEntry = await browser.evaluate(`(async () => {
    const summary = document.querySelector('.nv-detail-side [data-nv-manga-link]')?.closest('details')?.querySelector('summary');
    const shown = Boolean(summary?.checkVisibility());
    summary?.click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    const input = document.querySelector('[data-nv-manga-link] input');
    return { reception: Boolean(document.querySelector('.book-reception')), shown,
      inputVisible: Boolean(input?.checkVisibility()), label: document.querySelector('[data-nv-manga-link] label')?.textContent };
  })()`);
  assert.deepEqual(bareEntry, { reception: false, shown: true, inputVisible: true, label: '手动关联哔哩哔哩漫画（显示漫画版评分）' },
    '没有任何评分时仍能手动关联哔哩哔哩漫画');
});
