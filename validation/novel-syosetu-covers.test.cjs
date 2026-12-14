// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 店主 1.4.37：「为啥书本没封面了」。自定义图书源填 syosetu.com 以后，「图书目录」走小説家になろう的官方 API，它不给封面，
   发现页一整屏都是书名卡；「成为小说家吧」搜索结果也一张封面都没有。
   作品按书名和作者配 Bangumi 上的同一部作品（和书架配 Bangumi 同一套），借它的封面；配不上的仍是书名卡。
   MEGULIT_SHOTS=<目录> 时顺手存 PR 用的截图。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { dispatch } = require('../services/novel/index.cjs');
const { GameReviews } = require('../services/game-reviews.cjs');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');

const novelCover = 'https://lain.bgm.tv/pic/cover/l/9a/1c/123456_novel.jpg';
const comicCover = 'https://lain.bgm.tv/pic/cover/l/9a/1c/654321_comic.jpg';
const png = mark => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(600, mark)]);
const subjects = {
  /* 同名的漫画改编版排在前面：有正文的网文不配它 */
  654321: { id: 654321, type: 1, name: '無職転生 ～異世界行ったら本気だす～', platform: '漫画', nsfw: false,
    images: { common: comicCover }, infobox: [{ key: '作者', value: '理不尽な孫の手' }] },
  123456: { id: 123456, type: 1, name: '無職転生 ～異世界行ったら本気だす～ 1', platform: '小说', nsfw: false,
    images: { common: novelCover }, infobox: [{ key: '作者', value: '理不尽な孫の手' }] },
};

test('成为小说家吧的作品借 Bangumi 上同一部作品的封面，配不上的没有封面；Bangumi 书目的封面照旧', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-syosetu-covers-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'novel-discover.json'), JSON.stringify({ origin: 'https://syosetu.com', proxy: '' }));
  t.mock.method(https, 'request', () => { throw Error('no proxy in this test'); });
  const searches = [];
  const fetcher = t.mock.method(globalThis, 'fetch', async (href, init = {}) => {
    const url = new URL(href);
    if (url.href.startsWith('https://api.bgm.tv/v0/search/subjects')) {
      const { keyword } = JSON.parse(init.body);
      searches.push(keyword);
      return Response.json({ total: 2, data: keyword.startsWith('無職転生') ? [subjects[654321], subjects[123456]] : [] });
    }
    const subject = /^\/v0\/subjects\/(\d+)$/.exec(url.pathname);
    if (url.origin === 'https://api.bgm.tv' && subject) return Response.json(subjects[subject[1]]);
    if (url.href === novelCover) return new Response(png(1), { headers: { 'Content-Type': 'image/png' } });
    if (url.href === comicCover) return new Response(png(2), { headers: { 'Content-Type': 'image/png' } });
    throw Error('unexpected ' + url.href);
  });
  const reviews = new GameReviews(root, fetcher);
  t.after(() => reviews.stop());
  const web = { fetcher: { async get() {
    return { body: JSON.stringify([{ allcount: 2 },
      { ncode: 'N9669BK', title: '無職転生　- 異世界行ったら本気だす -', writer: '理不尽な孫の手', general_all_no: 286, end: 0 },
      { ncode: 'N0001AA', title: '誰も知らない短編', writer: '名もなき作者', general_all_no: 1, end: 0, noveltype: 2 }]) };
  } } };
  const call = (action, fields = {}) => dispatch({ action, ...fields }, { root, web, runtime: { reviews: () => reviews } });

  const list = await call('novel_discover', { source: 'book-site' });
  assert.deepEqual([list.provider, list.books.map(book => book.id)], ['syosetu', ['n9669bk', 'n0001aa']]);
  assert.equal(list.proxiedCovers, true, '图书目录要给这些书取封面');
  const [known, unknown] = list.books;
  const cover = book => call('novel_source_cover', { source: 'syosetu', title: book.title, author: book.author });
  assert.equal((await cover(known)).data, 'data:image/png;base64,' + png(1).toString('base64'), '用小说条目的封面，不用漫画改编版的');
  assert.equal((await cover(unknown)).data, '', '配不上就没有封面，留书名卡');
  const asked = searches.length;
  await cover(known);
  assert.equal(searches.length, asked, '同一部作品不重复查 Bangumi');
  assert.equal((await call('novel_source_cover', { source: 'bangumi', url: novelCover })).data,
    'data:image/png;base64,' + png(1).toString('base64'), 'Bangumi 书目自带的封面照旧');
});

const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const webDir = path.join(__dirname, '..', 'web');
const sheets = [...fs.readFileSync(path.join(webDir, 'index.html'), 'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(match => match[1]);
const html = `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body [hidden]{display:none!important}</style>
<div id="app"><div class="app-backdrop" aria-hidden="true"></div><div class="app-frame"><header class="titlebar"></header>
<div class="workspace"><main class="main" id="main" tabindex="-1"></main></div></div></div>
<script type="module" src="/test.mjs"></script>`;
const js = `import { mountNovel } from '/novel-page.js';
const art = (hue) => { const canvas = document.createElement('canvas'); canvas.width = 120; canvas.height = 180;
  const g = canvas.getContext('2d'); g.fillStyle = 'hsl(' + hue + ' 55% 45%)'; g.fillRect(0, 0, 120, 180);
  g.fillStyle = '#fff8'; g.fillRect(14, 120, 92, 10); return canvas.toDataURL('image/png'); };
const works = [
  { source: 'syosetu', id: 'n9669bk', title: '無職転生　- 異世界行ったら本気だす -', author: '理不尽な孫の手', episodes: 286, finished: true },
  { source: 'syosetu', id: 'n6316bn', title: '転生したらスライムだった件', author: '伏瀬', episodes: 304, finished: true },
  { source: 'syosetu', id: 'n0001aa', title: '誰も知らない短編', author: '名もなき作者', episodes: 1, short: true },
];
const covers = { '無職転生　- 異世界行ったら本気だす -': art(18), '転生したらスライムだった件': art(205) };
window.calls = [];
const api = async (action, params = {}) => {
  window.calls.push([action, params]);
  if (action === 'novel_shelf') return { books: [], collections: [], totals: {}, categoryLabels: {} };
  if (action === 'novel_website_sources') return { sites: [] };
  if (action === 'novel_discover' || action === 'novel_search') return { provider: 'syosetu', catalog: true, page: 1, more: false, proxiedCovers: true, books: works };
  if (action === 'novel_web_search') return { items: works.map(item => ({ ...item, shelfId: '' })) };
  if (action === 'novel_source_cover') return { data: params.source === 'syosetu' ? covers[params.title] || '' : '' };
  return {};
};
window.mountShelf = async hub => {
  window.disposeNovel?.();
  localStorage.clear();
  localStorage.setItem('megulit-novel-hub', hub);
  window.disposeNovel = await mountNovel(document.querySelector('#main'),
    { api, invoke: async () => null, esc: value => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
      locale: 'zh', toast: () => {}, isCurrent: () => true, openSettings: () => {} });
};`;

test('发现页：自定义书源是小说家吧时图书目录和「成为小说家吧」搜索结果都显示封面，配不上的留书名卡', { skip: !edge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-syosetu-covers-'));
  const server = http.createServer((request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    if (request.url === '/test.mjs') return response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js);
    const file = path.join(webDir, decodeURIComponent(request.url.slice(1).split('?')[0]));
    if (!file.startsWith(webDir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return response.writeHead(404).end();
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
  const openDiscover = async hub => {
    await run(`await mountShelf(${JSON.stringify(hub)}); return true;`);
    await until('Boolean(document.querySelector(".nv-toolbar [data-nv-browse-source]"))');
    await run('(document.querySelector(`.nv-toolbar [data-nv-browse-source="${localStorage.getItem("megulit-novel-hub")}"]`) || document.querySelector(".nv-toolbar [data-nv-browse-source]")).click(); return true;');
    await until('Boolean(document.querySelector("[data-hub-search]"))');
  };
  /* 一张卡是图还是书名卡：有封面的放图，没封面的只有书名 */
  const faces = selector => run(`await new Promise(resolve => setTimeout(resolve, 400));
    return [...document.querySelectorAll(${JSON.stringify(selector)})].map(card => card.querySelector('img')?.src.startsWith('data:image/png') ? 'cover' : 'title');`);

  await openDiscover('catalog');
  await until('document.querySelectorAll(".nv-discover-grid [data-source-open]").length === 3');
  await until('document.querySelectorAll(".nv-discover-grid [data-source-open] img").length >= 2');
  assert.deepEqual(await faces('.nv-discover-grid [data-source-open]'), ['cover', 'cover', 'title'], '图书目录');
  await shot('catalog');

  await openDiscover('syosetu');
  await run(`const form = document.querySelector('[data-hub-search]'); form.elements.q.value = '転生'; form.requestSubmit(); return true;`);
  await until('document.querySelectorAll(".nw-item").length === 3');
  await until('document.querySelectorAll(".nw-item img").length >= 2');
  assert.deepEqual(await faces('.nw-list .nw-item'), ['cover', 'cover', 'title'], '成为小说家吧搜索结果');
  assert.ok(await run('return Boolean(document.querySelector(".nw-item:last-child .nv-spine"));'), '配不上的留书名卡');
  await shot('syosetu');
  const requested = await run('return calls.filter(call => call[0] === "novel_source_cover").map(call => call[1].title);');
  assert.equal(new Set(requested).size, requested.length, '同一部作品两处入口共用一次结果');
});
