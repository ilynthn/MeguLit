// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主：「现在读书没办法拖选，只能点读」。书架网文阅读页（真实书本 / 瀑布流 / 普通文档）按住拖过一句日文，
   页上没有选区，松开后要么什么都没有，要么按单击开了一个词的点读卡。
   原因：主界面 grimoire.css 给 body 设了 user-select:none（壳上的按钮、卡片不被橡皮筋选中），网文阅读页和日报的正文
   没有放开，浏览器根本不建选区；拖选查词（web/lookup-host.js 的 bindTextLookup）在 mouseup 时读的是原生选区，于是只剩单击。
   这里在无头 Edge 里加载同一份 grimoire.css，跑真实的 novel-web.js + novel-web-book.js 和日报阅读页（书源、点读框换成替身），
   用真实的鼠标事件拖选，检查：三种读法、横排竖排都能拖出选区；跨注音只选正文；松开以短语开点读框；单击、几像素的小拖动仍是点读；
   中文译文能选（复制用）但不查词；Ctrl+C 复制不带注音；从上次的选区里按下能重新拖选；正文里拖动不翻页。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));
const shots = process.env.MEGULIT_SHOTS || '';

/* 主界面的样式顺序：grimoire.css（body 不可选）在前，阅读页自己的样式在后 */
const page = module => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/grimoire.css"><link rel="stylesheet" href="/controls-b-tokens.css"><link rel="stylesheet" href="/daily.css">
<script src="/reader/modules/color-picker.js"></script><style>body{margin:0;background:#120d0f;color:#eee}body [hidden]{display:none!important}</style><div id="host"></div><main></main><script type="module" src="/${module}"></script>`;

const shared = String.raw`
import { useLookupHost } from '/lookup-host.js';
window.lookups = [];
let open = false;
useLookupHost({ setContext() {}, setArea() {}, capsule() {}, solid: () => false, menuOpen: () => false, closeMenu() {}, openMenu() {}, warm() {}, controls() {},
  close() { open = false; }, isOpen: () => open, onClosed() {},
  word: async request => { open = true; window.lookups.push({ kind: 'word', text: request.text, picked: [...request.text][request.position] }); return { start: request.position, end: request.position + 1 }; },
  range: request => { open = true; window.lookups.push({ kind: 'range', text: request.text, picked: [...request.text].slice(request.start, request.end).join('') }); } });
const SKIP = 'rt,rp';
/* 一块文字里第 i 个正文字（注音不算）在屏幕上的框 */
window.glyph = (block, i) => {
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  for (let node; (node = walker.nextNode());) {
    if (i < node.length) { const range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + 1); const r = range.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }
    i -= node.length;
  }
  return null;
};
window.plain = block => { const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let text = ''; for (let node; (node = walker.nextNode());) text += node.data; return text; };
/* 屏幕上看得见、按得到（没有别的东西盖着）的一块字：第一个字和最后一个要用的字都落在它自己身上 */
window.reachable = (selector, need, last) => [...document.querySelectorAll(selector)].find(block => {
  if (block.closest('.nwb-leaf, .nwb-measure, [hidden]') || (need && !block.querySelector(need))) return false;
  const a = glyph(block, 0), b = glyph(block, last);
  if (!a || !b) return false;
  const inside = r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  const hits = r => block.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2));
  return inside(a) && inside(b) && hits(a) && hits(b);
});
window.mark = (selector, need, last) => { document.querySelectorAll('[data-drag-target]').forEach(n => n.removeAttribute('data-drag-target'));
  const block = reachable(selector, need, last); if (!block) return null; block.dataset.dragTarget = ''; return plain(block); };
window.target = () => document.querySelector('[data-drag-target]');
`;

const novelJs = shared + String.raw`
import { mountWebNovel } from '/novel-web.js';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const JA = ['図書館の扉を開けると、古い紙の匂いがふわりと広がる。', '朝の光が窓から差し込んで、部屋の中を静かに照らしていた。', '雨の音を聞きながら、地図の端に小さな印をつけた。'];
const ZH = ['推开图书馆的门，旧纸张的气味轻轻散开。', '清晨的阳光从窗户照进来，静静地照亮了房间。', '听着雨声，我在地图边上做了个小记号。'];
const READ = { 図書館: 'としょかん', 扉: 'とびら', 開: 'あ', 古: 'ふる', 紙: 'かみ', 匂: 'にお', 広: 'ひろ', 朝: 'あさ', 光: 'ひかり', 窓: 'まど', 差: 'さ', 込: 'こ', 部屋: 'へや',
  中: 'なか', 静: 'しず', 照: 'て', 雨: 'あめ', 音: 'おと', 聞: 'き', 地図: 'ちず', 端: 'はし', 小: 'ちい', 印: 'しるし' };
const tokens = text => text.split(/(\p{Script=Han}+)/u).filter(Boolean).map(s => ({ s, b: s, r: READ[s] || '' }));
const rows = Array.from({ length: 30 }, (_, i) => ({ t: 'p', ja: { text: JA[i % 3], tokens: tokens(JA[i % 3]) }, zh: [ZH[i % 3]], state: 'ok', conf: 0.9 }));
const work = { ja: { id: 'n1111aa', title: '窓辺の図書館', author: '作者', chapters: [{ id: '1', title: '第一話', volume: '第一章' }, { id: '2', title: '第二話', volume: '第一章' }] },
  zh: { id: '7', title: '窗边的图书馆', chapters: [{ id: '100', title: '第一话', volume: '第一卷' }, { id: '101', title: '第二话', volume: '第一卷' }] },
  chapters: [{ zh: 0, sure: true, score: 1 }, { zh: 1, sure: true, score: 1 }], shelfId: 'novel-drag' };
const api = async action => {
  if (action === 'novel_web_work') return structuredClone(work);
  if (action === 'novel_web_chapter') return { ja: { url: 'https://example.invalid/ja' }, zh: { complete: true, url: 'https://example.invalid/zh' }, volumePictures: [],
    align: { rows: structuredClone(rows), stats: { ja: 30, zh: 30, ok: 30, weak: 0, missing: 0, extra: 0, merged: 0, truncated: 0 } } };
  return {};
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
window.settle = async () => {
  for (let i = 0; i < 400; i++) {
    const book = window.nv?._book(), state = window.nv?._state();
    if (book && state.reading?.parts.length && !state.reading.loading && !document.querySelector('[data-nwb-status]:not([hidden])')) { await book.ready(); await frames(); return book.state(); }
    await sleep(20);
  }
  throw Error('reader never settled');
};
window.mount = async () => {
  window.nv?.destroy();
  document.getElementById('host').replaceChildren();
  window.nv = mountWebNovel(document.getElementById('host'), { api, invoke: async () => ({ state: 'closed' }), locale: 'zh', esc, toast: () => {}, source: 'syosetu',
    plainCover: (book, escape, className) => '<span class="' + className + '"></span>' });
  await window.nv.openWork('n1111aa', { chapter: 0 });
  return window.settle();
};
window.pick = async (set, value) => {
  const book = window.nv._book();
  if (!document.querySelector('[data-nwb-drawer][data-kind="settings"]:not([hidden])')) book.openDrawer('settings');
  document.querySelector('[data-nwb-set="' + set + '"] [data-value="' + value + '"]').click();
  await sleep(160);
  await window.settle();
  book.closeDrawer?.();
  if (document.querySelector('[data-nwb-drawer]:not([hidden])')) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await sleep(300);
  return window.settle();
};
window.position = () => { const state = window.nv._book().state(); return state.view === 'flow' ? Math.round(document.querySelector('.nwb-flow').scrollTop + Math.abs(document.querySelector('.nwb-flow').scrollLeft)) : state.cursor; };
window.done = true;
`;

const dailyJs = shared + String.raw`
import { openReader } from '/daily-view.js';
const paragraphs = [{ text: '新作のゲームを紹介する記事です。', tokens: [{ s: '新作', b: '新作', r: 'しんさく' }, { s: 'の', b: 'の' }, { s: 'ゲーム', b: 'ゲーム' }, { s: 'を', b: 'を' },
  { s: '紹介', b: '紹介', r: 'しょうかい' }, { s: 'する', b: 'する' }, { s: '記事', b: '記事', r: 'きじ' }, { s: 'です', b: 'です' }, { s: '。', b: '。' }] }];
const api = async action => action === 'daily_article' ? { state: 'ok', paragraphs } : {};
openReader({ title: '新作が登場', link: 'https://example.invalid/a', source: 'test' }, { api, locale: 'zh', esc: String });
window.done = true;
`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page('novel.mjs')); return; }
  if (url.pathname === '/daily') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page('daily.mjs')); return; }
  if (url.pathname === '/novel.mjs' || url.pathname === '/daily.mjs') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(url.pathname === '/novel.mjs' ? novelJs : dailyJs); return;
  }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

test('网文阅读页和日报：正文能拖选，松开查短语；单击仍是点读，译文能选不查词，复制不带注音，拖动不翻页', { skip: !edgeInstalled && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-web-drag-'));
  let browser;
  t.after(async () => {
    try { await browser?.stop(); } finally {
      server.close();
      await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    }
  });
  await listenWeb(server);
  browser = await startEdge(path.join(temp, 'edge'));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const ev = expression => browser.evaluate(expression);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const mouse = (type, at, buttons) => browser.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: 1 });
  /* 真实鼠标：移过去、按下、分几步拖过去、松开。dragging 是按着还没松开时页上的选区文字 */
  const drag = async (from, to, steps = 8) => {
    await mouse('mouseMoved', from, 0);
    await mouse('mousePressed', from, 1);
    for (let i = 1; i <= steps; i++) await mouse('mouseMoved', { x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps }, 1);
    const dragging = await ev('getSelection().toString()');
    await mouse('mouseReleased', to, 0);
    await sleep(120);
    return dragging;
  };
  const glyph = (i, edge) => ev(`(() => { const r = glyph(target(), ${i}), v = getComputedStyle(target()).writingMode.startsWith('vertical');
    const along = { start: 0.12, end: 0.88, middle: 0.5, before: 0.42 }[${JSON.stringify(edge)}];
    return v ? { x: (r.left + r.right) / 2, y: r.top + (r.bottom - r.top) * along } : { x: r.left + (r.right - r.left) * along, y: (r.top + r.bottom) / 2 }; })()`);
  const reset = () => ev('getSelection().removeAllRanges(); lookups.length = 0; true');
  const copy = async () => {
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2, commands: ['copy'] });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2 });
    await sleep(60);
    return ev('navigator.clipboard.readText()');
  };

  /* 选区底色量一条线：横排取选区第一行字框下面紧贴的一行像素（在选区高亮里、不压字）；paper 是同一行选区右边 30 px 处的纸色。
     注音词和旁边的字各自的选区框会叠一点，半透明的底色在那里叠出深色竖缝；spread 是这条线上最亮和最暗的差。
     竖排字框旁边那一列只有一部分在高亮里，量不准，只量横排（底色的写法和排版方向无关） */
  const seam = async () => {
    const box = await ev(`(() => { const sel = getSelection(), r = sel.rangeCount && sel.getRangeAt(0); if (!r) return null;
      const v = getComputedStyle(target()).writingMode.startsWith('vertical'), rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0);
      const first = rects[0], line = rects.filter(x => v ? Math.abs(x.right - first.right) < 12 : Math.abs(x.top - first.top) < 12);
      const u = { left: Math.min(...line.map(x => x.left)), right: Math.max(...line.map(x => x.right)), top: Math.min(...line.map(x => x.top)), bottom: Math.max(...line.map(x => x.bottom)) };
      return v ? null : { x: Math.ceil(u.left) + 3, y: Math.ceil(u.bottom) + 1, width: Math.floor(u.right - u.left) + 33, height: 1 }; })()`);
    if (!box) return null;
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } });
    const lum = await ev(`(async () => { const img = new Image(); img.src = 'data:image/png;base64,${data}'; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, out = []; for (let i = 0; i < d.length; i += 4) out.push(Math.round(.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2])); return out; })()`);
    const band = lum.slice(0, -36), paper = lum.at(-1);
    return { spread: Math.max(...band) - Math.min(...band), min: Math.min(...band), max: Math.max(...band), paper };
  };

  /* 拖过 first..last 这几个正文字（含注音的词），检查选区、点读框和复制 */
  const checkJapanese = async (label, selector, first, last) => {
    const text = await ev(`mark(${JSON.stringify(selector)}, 'ruby', ${last})`);
    assert.ok(text, `${label}：屏幕上有一段带注音、能按到的日文`);
    const want = [...text].slice(first, last + 1).join('');
    await reset();
    const before = await ev('typeof position === "function" ? position() : 0');
    const dragging = await drag(await glyph(first, 'start'), await glyph(last, 'end'));
    if (shots) fs.writeFileSync(path.join(shots, `drag-${label.replace('/', '-')}.png`), Buffer.from((await browser.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    const band = await seam();
    if (band) assert.ok(Math.abs(band.paper - band.max) > 10, `${label}：量的这一行在选区高亮里：${JSON.stringify(band)}`);
    if (band) assert.ok(band.spread <= 8, `${label}：选区底色连成一片，注音词和旁边的字交界处没有深色竖缝：${JSON.stringify(band)}`);
    assert.equal(dragging.replace(/\s/g, ''), want, `${label}：按着拖动时页上就有选区，选中的是拖过的正文（不含注音）`);
    const lookups = await ev('lookups');
    assert.deepEqual(lookups.map(item => [item.kind, item.picked]), [['range', want]], `${label}：松开以选中的短语开点读框，不是单击查词：${JSON.stringify(lookups)}`);
    assert.ok(lookups[0].text.includes(want) && !/としょかん|しんさく/.test(lookups[0].text), `${label}：整句作上下文，不带注音`);
    assert.equal(await copy(), want, `${label}：Ctrl+C 复制选中的正文，不带注音`);
    assert.equal(await ev('typeof position === "function" ? position() : 0'), before, `${label}：在正文里拖动不翻页`);
    /* 选区还在、点读框开着：从选区里面按下再拖，是重新选，不是把选中的字拖走 */
    await ev('lookups.length = 0; true');
    const again = await drag(await glyph(first + 1, 'start'), await glyph(last, 'end'));
    assert.equal(again.replace(/\s/g, ''), [...text].slice(first + 1, last + 1).join(''), `${label}：从上次的选区里按下能重新拖选`);
    assert.deepEqual((await ev('lookups')).map(item => item.kind), ['range'], `${label}：重新拖选后再查一次短语`);

    await reset();
    const at = await glyph(first + 1, 'middle');
    await mouse('mouseMoved', at, 0); await mouse('mousePressed', at, 1); await mouse('mouseReleased', at, 0);
    await sleep(120);
    assert.deepEqual((await ev('lookups')).map(item => item.kind), ['word'], `${label}：单击仍是点读`);
    await reset();
    /* 手抖：从字的中线前面一点按下，沿行方向挪 3 像素越过中线，浏览器会选出这一个字 */
    const wobble = await glyph(first + 1, 'before'), vertical = await ev('getComputedStyle(target()).writingMode.startsWith("vertical")');
    const nudge = await drag(wobble, vertical ? { x: wobble.x, y: wobble.y + 3 } : { x: wobble.x + 3, y: wobble.y }, 2);
    assert.deepEqual((await ev('lookups')).map(item => item.kind), ['word'], `${label}：几像素的小拖动算单击，点读这个词：${nudge}`);
    assert.equal(await ev('getSelection().isCollapsed'), true, `${label}：小拖动不留选区`);
  };

  const url = `http://127.0.0.1:${server.address().port}`;
  await browser.send('Browser.grantPermissions', { origin: url, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await browser.send('Page.navigate', { url: url + '/' });
  for (let i = 0; i < 200 && !(await ev('window.done === true').catch(() => false)); i++) await sleep(50);
  await ev('mount()');

  for (const view of ['book', 'flow', 'doc']) {
    await ev(`pick('view', '${view}')`);
    for (const writing of ['h', 'v']) {
      await ev(`pick('writing', '${writing}')`);
      const label = `${view}/${writing === 'h' ? '横排' : '竖排'}`;
      await checkJapanese(label, '.nwb .nw-ja', 0, 7);
      /* 中文译文：能选（复制用），不开点读框 */
      const zh = await ev(`mark('.nwb .nw-zh', null, 5)`);
      assert.ok(zh, `${label}：屏幕上有一行能按到的译文`);
      await reset();
      const zhDrag = await drag(await glyph(0, 'start'), await glyph(5, 'end'));
      assert.equal(zhDrag.replace(/\s/g, ''), [...zh].slice(0, 6).join(''), `${label}：中文译文也能拖选`);
      assert.deepEqual(await ev('lookups'), [], `${label}：拖选译文不查日文词`);
      assert.equal(await copy(), [...zh].slice(0, 6).join(''), `${label}：译文选区能复制`);
    }
  }

  await browser.send('Page.navigate', { url: url + '/daily' });
  for (let i = 0; i < 200 && !(await ev('window.done === true && !!document.querySelector(".rd-ja ruby")').catch(() => false)); i++) await sleep(50);
  await sleep(400);
  await checkJapanese('日报', '.rd-ja', 0, 5);
});
