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
const { labels } = require('../services/novel/classification.cjs');

const web = path.join(__dirname, '..', 'web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = [...fs.readFileSync(path.join(web, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const cover = fill => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="${fill}"/><rect x="92" y="60" width="116" height="280" fill="#f3e2c2"/></svg>`);
const base = { languages: 'ja', categoryLabels: labels, onlineSources: {}, onlineLookup: { sources: {} } };
const books = {
  comic: { ...base, id: 'comic', title: '白い巨塔の夜 (01)', author: '', format: 'pdf', chapterCount: 0, chars: 0, cover: cover('#3f6f8f'),
    localInfo: { title: '白い巨塔の夜 第1巻' },
    online: { subjectId: 1, title: '白い巨塔の夜(01)', author: '佐藤', publisher: '講談社', platform: '漫画', date: '2002-06-19', summary: '研修医が大学病院で直面する現実。', matchScore: 3 },
    classification: { kind: 'comic', source: 'anilist', manual: '', sub: 'seinen', genres: ['drama', 'medical'], themes: ['work', 'philosophy'], status: 'finished' },
    catalog: { volumes: 13, author: '佐藤', artist: '佐藤', illustrator: '', label: '', serial: 'モーニング' } },
  novel: { ...base, id: 'novel', title: '星降る図書館の魔女 (3)', author: '高橋', format: 'epub', chapterCount: 12, chars: 98000, cover: cover('#7a4f8f'),
    localInfo: { title: '星降る図書館の魔女 3', author: '高橋' },
    online: { subjectId: 2, title: '星降る図書館の魔女(3)', author: '高橋', publisher: 'KADOKAWA', platform: '小说', date: '2021-03-10', summary: '魔女見習いが図書館で過ごす三度目の冬。', matchScore: 3 },
    classification: { kind: 'novel', source: 'bangumi', manual: '', sub: 'lightNovel', genres: ['fantasy', 'sliceOfLife'], themes: ['magic', 'school'], status: 'releasing' },
    catalog: { volumes: 8, author: '高橋', artist: '', illustrator: '白井', label: '電撃文庫', serial: '' } }
};
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
const js = `import { mountNovel } from '/novel-page.js';
const books = ${JSON.stringify(books)};
books.pair = { ...books.novel, id: 'pair', title: '恋する寄生虫', author: '三秋縋', online: null, localInfo: { title: '恋する寄生虫' } };
window.saved = [];
window.mountDetail = async (id, locale) => {
  const book = structuredClone(books[id]);
  if (id === 'pair' && locale !== 'zh') book.onlineSources = { 'bilibili-manga': { recordId: 1, score: 8 } };
  let partner;
  const api = async (action, values) => {
    if (action === 'novel_edition_candidates') return { books: [
      { id: 'zh', title: '恋爱寄生虫', author: '三秋缒', languages: 'zh', format: 'epub' },
      { id: 'second', title: '三日间的幸福', author: '三秋缒', languages: 'zh', format: 'txt' }
    ] };
    if (action === 'novel_edition_pair') {
      window.saved.push(values);
      partner = values.partnerId;
      return {};
    }
    if (action === 'novel_category_save') {
      window.saved.push(values);
      return { classification: { ...book.classification, kind: values.kind || books[id].classification.kind, manual: values.kind,
        source: values.kind ? 'manual' : books[id].classification.source, sub: values.kind && values.kind !== books[id].classification.kind ? '' : books[id].classification.sub } };
    }
    return action === 'novel_shelf' ? { books: [book], categoryLabels: book.categoryLabels } : action === 'novel_detail'
      ? { book, canPair: book.format === 'epub', editions: partner ? [book, { id: partner, title: '恋爱寄生虫', languages: 'zh', format: 'epub' }] : [book] } : {};
  };
  window.disposeNovel?.();
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async () => {}, esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale, toast: () => {}, initialBookId: book.id, isCurrent: () => true });
};`;
const READ = `(() => {
  const main = document.querySelector('#main'), detail = main.querySelector('.nv-detail');
  const text = selector => [...detail.querySelectorAll(selector)].map(element => element.textContent.trim());
  const frame = main.getBoundingClientRect();
  return {
    author: text('.nv-detail-author')[0], lead: text('[data-nv-category-lead] span'),
    facts: Object.fromEntries([...detail.querySelectorAll('[data-nv-fact]')].map(row => [row.querySelector('dt').textContent, row.querySelector('dd').textContent])),
    tags: text('[data-nv-category-tags] span'), options: text('[data-nv-category-kind] option'), note: text('[data-nv-category-note]')[0],
    /* the head's banner reaches the window's edges on purpose; closed menus and the hidden compact bar are not shown */
    outside: [...detail.querySelectorAll('*')].filter(element => {
      if (element.closest('.dh-banner, .dh-pop, .dh-sticky')) return false;
      const rect = element.getBoundingClientRect();
      return rect.width && (rect.left < frame.left - 1 || rect.right > frame.left + main.clientWidth + 1);
    }).map(element => element.className || element.tagName),
    /* 2026-12-14 the facts are numbers in the head's action bar (detail-head.js): they and the category line never sit on a button */
    categoryClear: (() => {
      const buttons = [...detail.querySelectorAll('.dh-bar :is(.dh-primary-group, .dh-secondary, .dh-ico)')].map(element => element.getBoundingClientRect());
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return [...detail.querySelectorAll('[data-nv-fact], [data-nv-category-lead]')].every(element => buttons.every(button => !hit(element.getBoundingClientRect(), button)));
    })()
  };
})()`;

test('书籍详情页：漫画显示卷数和作画，小说显示书系和插画，两者都有类型标签', { skip: !edge && 'Edge not installed', timeout: 90000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-detail-category-'));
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
  await resize(1920, 1080);
  await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port + '/', '/test.mjs');
  const mount = async (id, locale = 'zh') => {
    await browser.evaluate(`(async () => { await mountDetail(${JSON.stringify(id)}, ${JSON.stringify(locale)}); return true; })()`);
    await waitForReader(browser, 'Boolean(document.querySelector("#main .nv-detail [data-nv-category-lead] span")) && document.fonts.status === "loaded"');
    return browser.evaluate(READ);
  };
  const shoot = async name => {
    if (!process.env.MEGULIT_BOOK_DETAIL_SHOTS) return;
    await browser.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(process.env.MEGULIT_BOOK_DETAIL_SHOTS, name + '.png'), Buffer.from(shot.data, 'base64'));
  };

  const comic = await mount('comic');
  await shoot('detail-comic-1920x1080');
  assert.deepEqual(comic.lead, ['漫画', '青年', '已完结'], '漫画：大类 › 读者向 · 连载状态');
  assert.deepEqual(comic.facts, { 作画: '佐藤', 卷数: '全 13 卷', 连载: 'モーニング' }, '漫画显示作画、卷数和连载杂志，不显示书系和插画');
  assert.deepEqual(comic.tags, ['剧情', '医疗', '职场', '哲学'], '类型和题材标签');
  assert.equal(comic.author, '佐藤', '本地文件没有作者时用书目里的作者');
  assert.deepEqual([comic.options, comic.note], [['自动 · 漫画', '小说', '漫画'], '来自 AniList']);

  const novel = await mount('novel');
  await shoot('detail-novel-1920x1080');
  assert.deepEqual(novel.lead, ['小说', '轻小说', '连载中'], '小说：大类 › 细分 · 连载状态');
  assert.deepEqual(novel.facts, { 书系: '電撃文庫', 插画: '白井', 卷数: '8 卷' }, '小说显示书系、插画师和卷数，不显示作画');
  assert.deepEqual(novel.tags, ['奇幻', '日常', '魔法', '校园']);
  assert.equal(novel.author, '高橋');

  for (const [width, height] of [[1280, 720], [1920, 1080]]) {
    await resize(width, height);
    for (const id of ['comic', 'novel']) {
      const layout = await mount(id);
      if (width === 1280) await shoot(`detail-${id}-1280x720`);
      assert.deepEqual(layout.outside, [], `${width}x${height} ${id} 没有内容超出页面宽度`);
      assert.equal(layout.categoryClear, true, `${width}x${height} ${id} 分类信息不和按钮重叠`);
    }
  }

  await mount('novel');
  await browser.evaluate('(() => { const select = document.querySelector("[data-nv-category-kind]"); select.value = "comic"; select.dispatchEvent(new Event("change", { bubbles: true })); return true; })()');
  await waitForReader(browser, 'document.querySelector("[data-nv-category-note]").textContent === "手动设置"');
  const changed = await browser.evaluate(READ);
  assert.deepEqual(await browser.evaluate('saved'), [{ id: 'novel', kind: 'comic' }], '改大类会保存这本书的手动分类');
  assert.deepEqual([changed.lead, changed.facts], [['漫画', '连载中'], { 卷数: '8 卷' }], '手动改成漫画后换成漫画那一组资料，轻小说和书系、插画不再显示');

  assert.deepEqual((await mount('comic', 'ja')).facts, { 作画: '佐藤', 巻数: '全13巻', 連載: 'モーニング' });
  assert.deepEqual((await mount('novel', 'en')).facts, { Imprint: '電撃文庫', Illustration: '白井', Volumes: '8' });
  assert.deepEqual((await mount('novel', 'en')).lead, ['Novels', 'Light novels', 'Ongoing']);

  await mount('pair');
  const click = selector => browser.evaluate(`document.querySelector('${selector}').click()`);
  await click('.nv-reception-more > summary');
  assert.equal(await browser.evaluate('document.querySelector("[data-nv-pair]")?.textContent || ""'), '与另一本配对');
  await click('[data-nv-pair]');
  await waitForReader(browser, 'document.querySelectorAll("[data-nv-partner]").length === 2');
  await browser.evaluate('(() => { const q = document.querySelector("[data-nv-pair-query]"); q.value = "寄生虫"; q.dispatchEvent(new Event("input")); })()');
  assert.deepEqual(await browser.evaluate('[...document.querySelectorAll("[data-nv-partner]")].map(b => b.dataset.nvPartner)'), ['zh']);
  await click('[data-nv-partner]');
  await waitForReader(browser, 'document.querySelector("[data-nv-edition]")?.options.length === 2');
  await click('.nv-reception-more > summary');
  await click('[data-nv-unpair]');
  await waitForReader(browser, '!!document.querySelector("[data-nv-pair]") && !document.querySelector("[data-nv-edition]")');
  assert.deepEqual(await browser.evaluate('saved.slice(-2)'), [{ id: 'pair', partnerId: 'zh' }, { id: 'pair', partnerId: null }]);
  for (const [locale, label] of [['en', 'Pair with another book'], ['ja', '別の本とペアにする']]) {
    await mount('pair', locale);
    await click('.nv-reception-more > summary');
    assert.equal(await browser.evaluate('document.querySelector("[data-nv-pair]").textContent'), label);
    assert.equal(await browser.evaluate('!!document.querySelector("[data-nv-manga-link]")'), false);
  }
});
