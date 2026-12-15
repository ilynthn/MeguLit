// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主要网文书本视图那种跟手的卷页（#2020），本地书阅读器（novel-reader.js）的「卷页」也要一样：
   原来的本地书卷页是一层纸色的遮罩斜着扫过去（翻过去的那一页上没有字），拖不了，页边也没有能抓的地方。
   现在本地书和网文书本视图共用 web/novel-page-curl.js。这里在无头 Edge 里开真实的本地书阅读器（书源换成替身），用真的鼠标事件测：
   页边热区在页边距里、不压正文、不画框、四个页角都抓得到；悬停掀页角时书页不翻；拖的时候抓住的点跟着指针、折线过中点；
   卷起来的那张纸上的旧页和书页上原来的字、注音位置一样；往回拖放手换回原来那一页；过线放手、快甩翻过去，翻完马上能点读；
   翻页键、换话也卷；摊开两页时左页在纸盖过来之前还是旧的；单页往前翻是前一页从装订边盖回来；少动画时不卷；拖动时不重新排版。
   MEGULIT_SHOTS=<目录> 时存逐帧截图给 PR 用，并把帧间隔写进测试输出。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture } = require('./helpers/novel-reader-test.cjs');

const web = path.join(__dirname, '..', 'web');
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));
const shots = process.env.MEGULIT_SHOTS || '';

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/daily.css"><link data-novel-style rel="stylesheet" href="/novel.css">
<style>body{margin:0}#host{height:100vh}body [hidden]{display:none!important}</style><div id="host"></div><script type="module" src="/test.mjs"></script>`;

const js = String.raw`
import { openReader } from '/novel-reader.js';
import { useLookupHost } from '/lookup-host.js';
const host = document.getElementById('host');
window.lookups = [];
useLookupHost({ setContext() {}, setArea() {}, capsule() {}, solid: () => false, menuOpen: () => false, closeMenu() {}, openMenu() {}, warm() {}, controls() {},
  close() {}, isOpen: () => false, onClosed() {},
  word: async request => { window.lookups.push(request.text); return { start: request.position, end: request.position + 1 }; }, range() {} });
const esc = value => String(value ?? '');
const w = new Proxy({}, { get: (_target, key) => key === 'chapters' ? n => n : String(key) });
const LINES = ['図書館の扉を開けると、古い紙の匂いがふわりと広がった。', '雨の音を聞きながら、地図の端に小さな印をつけた。',
  '窓の外では、風が木の枝をゆっくりと揺らしている。', '彼女は小さな声で「おはよう」と言って、静かに本を閉じた。'];
const text = chapter => Array.from({ length: 48 }, (_, i) => (chapter ? '次' : '本') + i + '。' + LINES[i % 4].repeat(1 + i % 3));
/* 每段开头的「本 / 次」注上读音（MeguLit 自己算的注音，画在注音层上） */
const ruby = chapter => text(chapter).map(line => [[0, 1, chapter ? 'つぎ' : 'ほん'],
  ...Array.from(line.matchAll(/図書館|小さな|窓|地図/g), m => [m.index, m.index + m[0].length,
    { 図書館: 'としょかん', 小さな: 'ちいさな', 窓: 'まど', 地図: 'ちず' }[m[0]]])]);
const api = async (action, args) => {
  if (action === 'novel_detail') return { book: { languages: 'ja', chapterCount: 2 } };
  if (action === 'novel_bookmarks') return [];
  if (action === 'novel_chapter') return { idx: args.index, paragraphs: text(args.index), annotations: args.includeRuby ? { paragraphs: ruby(args.index), words: ruby(args.index).map(() => [[0, 1]]) } : undefined };
  if (action === 'novel_annotate') { const { from = 0, to = 48 } = args.range || {}; return { available: true, paragraphs: ruby(args.index ?? 0).slice(from, to), words: ruby(0).slice(from, to).map(() => [[0, 1]]) }; }
  return {};
};
window.mount = async (look = {}) => {
  await window.reader?.exit(false);
  host.replaceChildren();
  localStorage.setItem('megulit-novel-reader', JSON.stringify({ turn: 'curl', spread: 'single', ruby: 'on', ...look }));
  window.reader = await openReader(host, { api, esc, w, id: 'curl-fixture', toast: message => { window.toastText = message; }, onExit: () => host.replaceChildren() });
  await settle();
  return state();
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
window.settle = async () => {
  for (let i = 0; i < 200; i++) {
    const root = host.querySelector('.novel-reader');
    if (root && root.dataset.mode === 'paged' && !root.hasAttribute('data-ruby-pending') && !host.hasAttribute('data-reader-opening') && root.querySelector('.nr-auto-ruby span')) break;
    await sleep(25);
  }
  await frames();
};
/* 等某个状态到了再往下走（不按固定毫秒等）：每一帧看一次，超时就报是在等什么 */
const nextFrame = window.requestAnimationFrame.bind(window);
window.until = (test, what, ms = 5000) => new Promise((resolve, reject) => {
  const end = performance.now() + ms;
  const check = () => {
    let value;
    try { value = test(); } catch (error) { reject(error); return; }
    if (value) { setTimeout(() => resolve(value), 0); return; }
    if (performance.now() > end) { reject(Error('一直没等到：' + what)); return; }
    nextFrame(check);
  };
  check();
});
window.untilStill = () => until(() => { const c = window.curl(); return !c || c.still; }, '弹簧停下');
window.untilTurned = () => until(() => !root().querySelector('.page-curl'), '卷页收完');
window.angles = () => new Promise(resolve => { const out = []; const step = () => { const c = window.curl(); if (!c) { resolve(out); return; } out.push(c.angle); nextFrame(step); }; step(); });
/* 把页面上的动画帧扣住：纸停在扣住那一刻的样子；放开以后接着走 */
let held = null;
window.requestAnimationFrame = callback => held ? (held.push(callback), -1) : nextFrame(callback);
window.holdFrames = () => { held ??= []; };
window.releaseFrames = () => { const list = held || []; held = null; for (const callback of list) nextFrame(callback); };
const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
const root = () => host.querySelector('.novel-reader');
const body = () => root().querySelector('[data-nr-body]');
window.root = root;
window.body = body;
/* 书页上现在是第几页（正文整体平移了几页） */
window.state = () => {
  const r = root(), shift = Number(/-?[0-9.]+/.exec(body().style.transform)?.[0] || 0);
  const stage = r.querySelector('.nr-stage'), viewport = r.querySelector('.nr-viewport');
  return { shift, spread: r.dataset.spread, curls: r.querySelectorAll('.page-curl').length, stage: rect(stage), viewport: rect(viewport), first: body().querySelector('p')?.textContent.slice(0, 2) };
};
window.curl = () => window.reader?._curl?.() ?? null;
/* 书页上（不是卷起来的纸上）某一段开头那个字的位置，和注音层上它的读音的位置 */
window.visibleParagraph = () => {
  const view = rect(root().querySelector('.nr-viewport'));
  return [...body().querySelectorAll('p')].find(p => { const r = p.getClientRects()[0]; return r && r.left >= view.left - 1 && r.left < view.right - 40 && r.top >= view.top - 1 && r.top < view.bottom - 60; });
};
window.glyphOf = (p, i = 0) => { const range = document.createRange(); const node = p.querySelector('rt') ? p.firstChild : [...p.childNodes].find(n => n.nodeType === 3) || p.firstChild.firstChild || p.firstChild; range.setStart(node, i); range.setEnd(node, i + 1); return rect(range); };
window.paragraphGlyph = key => { const p = [...body().querySelectorAll('p')].find(item => item.dataset.i === key); const range = document.createRange(); const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); const node = walker.nextNode(); range.setStart(node, 0); range.setEnd(node, 1); return rect(range); };
window.snapshotGlyph = key => { const p = [...root().querySelectorAll('.nr-curl-deck p')].find(item => item.dataset.i === key && !item.closest('.page-curl-through')); if (!p) return null; const range = document.createRange(); const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); const node = walker.nextNode(); range.setStart(node, 0); range.setEnd(node, 1); return rect(range); };
window.rubyLabels = scope => [...root().querySelectorAll(scope)].map(span => ({ text: span.textContent, ...rect(span) }));
window.zones = () => {
  const r = root();
  return [...r.querySelectorAll('.nr-curl-edge')].map(edge => { const style = getComputedStyle(edge); return { side: edge.dataset.edge, box: rect(edge), outline: style.outlineStyle, background: style.backgroundColor, shadow: style.boxShadow, border: style.borderTopWidth, focusable: edge.tabIndex >= 0 }; });
};
window.hitAt = (x, y) => { const el = document.elementFromPoint(x, y); return el?.closest?.('.nr-curl-edge')?.dataset.edge || el?.className || el?.tagName; };
window.frames = { on: false, list: [], start() { this.list = []; this.on = true; let last = performance.now(); const loop = now => { if (!this.on) return; this.list.push(now - last); last = now; requestAnimationFrame(loop); }; requestAnimationFrame(loop); },
  stop() { this.on = false; const list = this.list.slice(1).sort((a, b) => a - b); if (!list.length) return null;
    return { frames: list.length, mean: list.reduce((a, b) => a + b, 0) / list.length, p95: list[Math.floor(list.length * 0.95)], max: list[list.length - 1], over20: list.filter(n => n > 20).length }; } };
window.done = true;
`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page); return; }
  if (url.pathname === '/test.mjs') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(js); return; }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

module.exports = { page, js };

/* 这个文件也给手动调试用（require 进来拿 page、js），那时不跑测试 */
if (require.main === module) test('本地书阅读器：卷页跟手、松手翻或弹回、翻页键和换话也卷、热区不压正文不画框', { skip: !edgeInstalled && 'Edge not installed', timeout: 240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-reader-curl-'));
  let browser, clock = Date.now(), at = { x: 0, y: 0 };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ev = expression => browser.evaluate(expression);
  const size = (width, height, scale = 1) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  const motion = value => browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
  const mouse = async (type, x, y, step = 16) => {
    clock += step;
    at = { x, y };
    await browser.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : mouse.down || type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1, timestamp: clock / 1000 });
    if (type === 'mousePressed') mouse.down = true;
    if (type === 'mouseReleased') mouse.down = false;
  };
  const glide = async (x, y, steps, step = 16) => {
    const from = { ...at };
    for (let i = 1; i <= steps; i++) await mouse('mouseMoved', from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps, step);
  };
  const settled = what => ev('untilTurned()').catch(error => assert.fail(what + '：' + error.message));
  const still = () => ev('untilStill()');
  /* 改窗口大小以后等它的 resize 先到（不然新开的阅读器会接到这次 resize，过一会儿又重排一次） */
  const resize = async (width, height, scale) => { await size(width, height, scale); await ev('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'); };
  const near = (actual, expected, slack, what) => assert.ok(Math.abs(actual - expected) <= slack, `${what}：${actual.toFixed(2)}，应约 ${expected.toFixed(2)}`);
  let shotIndex = 0;
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, 'reader-' + String(++shotIndex).padStart(2, '0') + '-' + name + '.png'), Buffer.from(data, 'base64'));
  };
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await size(1000, 760);
    await motion('no-preference');
    /* 2026-12-15 (CI #2307)：页面的模块在忙的 runner 上加载得慢时，原来的有限次轮询直接放行，接着调用还没定义的 mount。
       模块（内联的也一样）在 DOMContentLoaded 之前跑完：等它和模块本身，不靠猜时长 */
    await openReaderFixture(browser, `http://127.0.0.1:${server.address().port}/`, '/test.mjs');
    assert.equal(await ev('window.done === true'), true, '测试页的模块没有跑完');
    /* 鼠标事件的时间戳从页面的时间原点之后算起：早于原点的会被浏览器压成 0，松手时的速度就算错了 */
    clock = await ev('performance.timeOrigin + performance.now()');
    let state = await ev('mount()');
    assert.equal(state.spread, 'single');
    const stage = state.stage, view = state.viewport;

    /* ---------- 热区：在左右页边距里、不压正文、上下和书页一样高，不画框、不接键盘焦点；四个页角都抓得到 ---------- */
    let zones = await ev('zones()');
    assert.deepEqual(zones.map(zone => zone.side), ['prev', 'next']);
    for (const zone of zones) {
      near(zone.box.top, stage.top, 1, zone.side + ' 热区上沿和书页齐');
      near(zone.box.bottom, stage.bottom, 1, zone.side + ' 热区下沿和书页齐');
      assert.ok(zone.side === 'prev' ? zone.box.left === stage.left && zone.box.right < view.left - 2 : zone.box.right === stage.right && zone.box.left > view.right + 2, zone.side + ' 热区在页边距里，碰不到正文');
      assert.deepEqual([zone.outline, zone.background, zone.shadow, zone.border, zone.focusable], ['none', 'rgba(0, 0, 0, 0)', 'none', '0px', false], zone.side + ' 热区不画框、不接焦点');
    }
    const corners = box => [[box.left + 4, box.top + 4, 'prev'], [box.right - 4, box.top + 4, 'next'], [box.left + 4, box.bottom - 4, 'prev'], [box.right - 4, box.bottom - 4, 'next']];
    for (const [x, y, side] of corners(stage)) assert.equal(await ev(`hitAt(${x}, ${y})`), side, `页角 (${x}, ${y}) 抓得到（没被右上角、右下角的按钮盖住）`);

    /* ---------- 悬停：页角掀起，书页不翻 ---------- */
    await mouse('mouseMoved', 500, 300);
    await mouse('mouseMoved', stage.right - 10, stage.bottom - 60);
    await still();
    let curl = await ev('curl()');
    assert.ok(curl && curl.peek && curl.mode === 'peek' && !curl.moved, '悬停在页边：页角掀起');
    assert.ok(curl.advance > 0.005 && curl.advance < 0.08, `只掀起一点（${curl.advance.toFixed(3)}）`);
    assert.equal((await ev('state()')).shift, 0, '悬停不翻页');
    await shot('hover-corner');
    await mouse('mouseMoved', 500, 300);
    await settled('移开热区');

    /* ---------- 按下：书页换成新页，卷起来的纸上是旧页，字和注音的位置和原来一样 ---------- */
    const key = await ev('visibleParagraph().dataset.i');
    const glyph = await ev(`paragraphGlyph('${key}')`);
    const readings = await ev(`rubyLabels('.nr-auto-ruby span')`);
    assert.ok(readings.length >= 3, '这一页有注音');
    await mouse('mouseMoved', stage.right - 6, stage.bottom - 4);
    await mouse('mousePressed', stage.right - 6, stage.bottom - 4);
    state = await ev('state()');
    const pageWidth = -state.shift;
    assert.ok(pageWidth > 600, '按下就换到新页（正文平移了一页）');
    const copied = await ev(`snapshotGlyph('${key}')`);
    assert.ok(copied, '卷起来的纸上是旧页');
    near(copied.left, glyph.left, 0.5, '旧页的字在原来的位置（x）');
    near(copied.top, glyph.top, 0.5, '旧页的字在原来的位置（y）');
    const copiedReadings = await ev(`rubyLabels('.nr-curl-deck .nr-curl-ruby span:not(.page-curl-through *)')`);
    assert.equal(copiedReadings.length, readings.length, '旧页上的注音一起在');
    copiedReadings.forEach((label, i) => {
      assert.equal(label.text, readings[i].text);
      near(label.left, readings[i].left, 0.5, '注音在原来的位置（x）');
      near(label.top, readings[i].top, 0.5, '注音在原来的位置（y）');
    });
    /* 纸背上隐约透出这张纸正面（旧页）的字：左右反过来、很淡 */
    const seen = await ev(`(() => { const el = root().querySelector('.page-curl-paper > .page-curl-through'); return el && { has: Boolean(el.querySelector('p[data-i="${key}"]')), transform: getComputedStyle(el).transform, opacity: Number(getComputedStyle(el).opacity) }; })()`);
    assert.ok(seen && seen.has, '纸背透出来的是旧页');
    assert.equal(seen.transform, 'matrix(-1, 0, 0, 1, 0, 0)', '透出来的字是左右反的');
    assert.ok(seen.opacity > 0.03 && seen.opacity < 0.12, `透出来的字很淡（${seen.opacity}）`);
    /* 每一份快照（纸上的旧页、透过纸背的那一份）都只有这一页上的段落 */
    assert.ok(await ev(`Math.max(...[...root().querySelectorAll('.nr-curl-deck .nr-curl-page')].map(page => page.querySelectorAll('[data-off]').length))`) < 15, '只复制这一页上的段落，不复制整章');

    /* ---------- 拖：抓住的点跟着指针，折线过中点 ---------- */
    const local = (x, y) => ({ x: x - stage.left, y: y - stage.top });
    const follow = async (x, y, what) => {
      await glide(x, y, 8);
      await still();
      const c = await ev('curl()'), p = local(x, y);
      assert.equal(c.mode, 'drag', what);
      near(c.point.x, p.x, 1, what + '：抓住的点在指针下（x）');
      near(c.point.y, p.y, 1, what + '：抓住的点在指针下（y）');
      near(c.fold.x, (c.grab.x + p.x) / 2, 1, what + '：折线过中点（x）');
      near(c.fold.y, (c.grab.y + p.y) / 2, 1, what + '：折线过中点（y）');
      return c;
    };
    const flat = await follow(stage.right - 250, stage.bottom - 4, '横着拖');
    near(flat.angle, 0, 2.5, '横着拖折线是竖的');
    const raised = await follow(stage.right - 300, stage.bottom - 200, '往上抬');
    near(raised.angle, Math.atan2(196, 294) * 180 / Math.PI, 2.5, '往上抬折线变斜');
    await shot('drag');
    /* 拖的时候不重新排版，只动 transform / opacity；顺带记帧间隔 */
    /* 打开时左上角那张阅读进度卡片过几秒自己收掉（会排一次版），先等它收完再量，量到的就只有卷页自己 */
    await ev(`until(() => !document.querySelector('.nr-entry-progress'), '阅读进度卡片收起', 10000)`);
    await browser.send('Performance.enable');
    const metrics = async () => Object.fromEntries((await browser.send('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]));
    const before = await metrics();
    await ev('frames.start()');
    for (let i = 1; i <= 60; i++) { await mouse('mouseMoved', stage.right - 300 - i * 9, stage.bottom - 200 + Math.sin(i / 60 * Math.PI) * 120); await wait(8); }
    const dragFrames = await ev('frames.stop()');
    const spent = await metrics();
    assert.equal(spent.LayoutCount - before.LayoutCount, 0, '拖着卷页的时候没有重新排版' + (spent.LayoutCount > before.LayoutCount ? await ev(`' — 量的时候页面上还有：' + JSON.stringify({ progress: Boolean(document.querySelector('.nr-entry-progress')), pending: root().hasAttribute('data-ruby-pending') })`) : ''));
    const cost = name => ((spent[name] - before[name]) * 1000 / Math.max(1, dragFrames?.frames || 1)).toFixed(2);
    const mainThread = '本地书拖动卷页时主线程：排版 0 次，每帧脚本 ' + cost('ScriptDuration') + ' ms、样式计算 ' + cost('RecalcStyleDuration') + ' ms';
    await browser.send('Performance.disable');
    await shot('drag-deep');
    /* 往回拖到页边放手：弹回，换回原来那一页 */
    await glide(stage.right - 20, stage.bottom - 20, 10, 60);
    await mouse('mouseReleased', stage.right - 20, stage.bottom - 20, 200);
    assert.equal((await ev('curl()')).mode, 'back', '往回拖放手：弹回');
    await mouse('mouseMoved', 500, 300);
    await settled('弹回');
    state = await ev('state()');
    assert.equal(state.shift, 0, '没翻过去：换回原来那一页');
    near((await ev(`paragraphGlyph('${key}')`)).left, glyph.left, 0.5, '原来那一页的字回到原处');
    assert.equal(await ev(`root().querySelectorAll('.nr-curl-deck [data-off]').length`), 0, '摆上去的快照收掉');

    /* 过线放手：翻过去，翻完马上能点读 */
    await mouse('mouseMoved', stage.right - 6, stage.bottom - 4);
    await mouse('mousePressed', stage.right - 6, stage.bottom - 4);
    await glide(stage.left + 200, stage.bottom - 150, 14, 60);
    await mouse('mouseReleased', stage.left + 200, stage.bottom - 150, 200);
    assert.equal((await ev('curl()')).mode, 'turn', '过线放手：翻过去');
    await mouse('mouseMoved', 500, 300);
    await settled('翻过去');
    assert.equal((await ev('state()')).shift, -pageWidth, '翻到第二页');
    const word = await ev(`(() => { const p = visibleParagraph(); const range = document.createRange(); const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let node = walker.nextNode(); while (node && !/[\u3040-\u9fff]{2}/.test(node.textContent)) node = walker.nextNode(); const at = node.textContent.search(/[\u3040-\u9fff]/); range.setStart(node, at + 1); range.setEnd(node, at + 2); const r = range.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await mouse('mouseMoved', word.x, word.y);
    await mouse('mousePressed', word.x, word.y);
    await mouse('mouseReleased', word.x, word.y);
    await ev(`until(() => lookups.length, '点读')`);
    assert.equal(await ev('lookups.length'), 1, '翻完马上能点读');

    /* 快甩：刚掀起一点就松手，翻过去 */
    await mouse('mouseMoved', stage.right - 6, stage.bottom - 40);
    await mouse('mousePressed', stage.right - 6, stage.bottom - 40);
    await glide(stage.right - 150, stage.bottom - 70, 6, 8);
    /* 扣住动画帧再松手：读到的是松手那一刻的样子 */
    await ev('holdFrames()');
    await mouse('mouseReleased', stage.right - 150, stage.bottom - 70, 8);
    curl = await ev('curl()');
    await ev('releaseFrames()');
    assert.equal(curl.mode, 'turn', '快甩：翻过去');
    assert.ok(curl.advance < 0.3, `松手时才掀起一点（${curl.advance.toFixed(2)}）`);
    await mouse('mouseMoved', 500, 300);
    await settled('甩过去');
    assert.equal((await ev('state()')).shift, -2 * pageWidth);

    /* ---------- 拖到一半被翻页键 / 滚轮收掉：之后松手不再多翻一页 ---------- */
    const interrupted = async (what, interrupt) => {
      const from = (await ev('state()')).shift;
      await mouse('mouseMoved', stage.right - 6, stage.bottom - 4);
      await mouse('mousePressed', stage.right - 6, stage.bottom - 4);
      /* 松手的地方还在热区里（click 才会落到热区上） */
      await glide(stage.right - 20, stage.bottom - 30, 4);
      assert.equal((await ev('curl()')).mode, 'drag', what + '：在拖');
      await ev(interrupt);
      await mouse('mouseReleased', at.x, at.y, 200);
      await ev('new Promise(resolve => setTimeout(resolve, 0))');
      assert.equal((await ev('state()')).shift, from - pageWidth, what + '：只翻了一页，松手（跟着来的 click）不再翻');
      await mouse('mouseMoved', 500, 300);
      await settled(what);
      assert.equal((await ev('state()')).shift, from - pageWidth, what + '：纸落定以后还是这一页');
      await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }))`);
      await settled(what + '：翻回来');
    };
    await interrupted('拖到一半按 →', `window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }))`);
    await interrupted('拖到一半滚轮往后', `root().querySelector('.nr-stage').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, deltaMode: 1, bubbles: true, cancelable: true }))`);

    /* ---------- 翻页键：同一张纸自己卷过去；连按不排队 ---------- */
    const press = keyName => ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '${keyName}', cancelable: true }))`);
    /* 按下和读状态在同一个任务里（忙的机器上一帧可能晚到好几百毫秒，分两次读的时候纸可能已经落定了） */
    const keyed = await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true })), window.tilts = angles(), { curl: curl(), shift: state().shift }`);
    assert.ok(keyed.curl && keyed.curl.mode === 'auto' && keyed.curl.committed, '翻页键：卷着翻');
    assert.equal(keyed.shift, -3 * pageWidth, '书页马上换到新页');
    await shot('key-turning');
    const tilts = await ev('tilts');
    assert.ok(tilts.some(angle => Math.abs(angle) > 8), `翻页键也是斜着卷（${tilts.map(n => n.toFixed(0))}）`);
    await settled('翻页键');
    await ev('frames.start()');
    state = await ev(`['ArrowLeft', 'ArrowLeft', 'ArrowLeft'].forEach(key => window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))), state()`);
    assert.equal(state.shift, 0, '连按三次马上到位');
    assert.equal(state.curls, 1, '同时只有一张卷着的纸');
    await settled('连按');
    const autoFrames = await ev('frames.stop()');
    /* 这一话的最后一页再往后：换到下一话，也卷 */
    await press('End');
    await settled('跳到最后');
    await ev('holdFrames()');
    await press('ArrowRight');
    const chapterCurl = await ev(`until(() => curl(), '换话的卷页')`);
    await ev('releaseFrames()');
    assert.ok(chapterCurl && chapterCurl.committed, '换话也卷页');
    await settled('换话');
    assert.equal((await ev('state()')).first, '次0', '到了下一话');
    const line = (name, f) => f ? `${name}：${f.frames} 帧，平均 ${f.mean.toFixed(1)} ms，95% ${f.p95.toFixed(1)} ms，最长 ${f.max.toFixed(1)} ms，超过 20 ms 的 ${f.over20} 帧` : `${name}：没有帧`;
    t.diagnostic(mainThread);
    t.diagnostic(line('本地书拖动卷页', dragFrames));
    t.diagnostic(line('本地书翻页键连翻', autoFrames));
    if (shots) fs.writeFileSync(path.join(shots, 'reader-frames.txt'), [mainThread, line('本地书拖动卷页', dragFrames), line('本地书翻页键连翻', autoFrames)].join('\n') + '\n');

    /* ---------- 摊开两页：右页绕书脊卷过去，纸背是新的左页，左页在纸盖过来之前还是旧的 ---------- */
    await resize(1440, 900);
    state = await ev(`mount({ spread: 'double' })`);
    assert.equal(state.spread, 'double');
    const wide = state.stage;
    for (const [x, y, side] of corners(wide)) assert.equal(await ev(`hitAt(${x}, ${y})`), side, `摊开两页：页角 (${x}, ${y}) 抓得到`);
    const oldLeft = await ev(`[...body().querySelectorAll('p')].filter(p => { const r = p.getClientRects()[0]; return r && r.left < ${wide.left + wide.width / 2} && r.left >= 0; }).map(p => p.dataset.i)`);
    await mouse('mouseMoved', wide.right - 6, wide.bottom - 6);
    await mouse('mousePressed', wide.right - 6, wide.bottom - 6);
    await glide(wide.right - 500, wide.bottom - 200, 12);
    await still();
    curl = await ev('curl()');
    assert.equal(curl.hinge, 'left', '右页的装订边在书脊');
    near(curl.point.x, wide.width / 2 - 500, 1, '摊开两页：抓住的点在指针下');
    const deck = await ev(`({ left: [...root().querySelectorAll('.nr-curl-slot[data-side="left"] > .nr-curl-page p')].map(p => p.dataset.i), back: [...root().querySelectorAll('.page-curl-paper p:not(.page-curl-through *)')].map(p => p.dataset.i) })`);
    assert.ok(oldLeft.length && oldLeft.every(i => deck.left.includes(i)), '左页在纸盖过来之前还是旧的左页');
    assert.ok(deck.back.length && deck.back.every(i => Number(i) > Math.max(...oldLeft.map(Number))), '纸背是新的左页');
    await shot('spread-drag');
    await glide(wide.left + 300, wide.bottom - 120, 10, 40);
    await still();
    await shot('spread-past-spine');
    const coveredRuby = () => ev(require('./helpers/curl-ruby.cjs').coveredRuby('.nr-curl-slot > .nr-curl-page .nr-curl-ruby span'));
    const forward = await coveredRuby();
    assert.ok(forward.covered > 0, '纸背已经盖住旧页的一部分注音');
    assert.equal(forward.leaking, 0, '往后翻时旧页注音不能浮在纸背上');
    await mouse('mouseReleased', wide.left + 300, wide.bottom - 120, 200);
    await mouse('mouseMoved', 700, 300);
    await settled('摊开两页翻过去');
    assert.ok((await ev('state()')).shift < 0, '摊开两页：翻到下一对页');
    assert.equal(await ev(`root().querySelectorAll('.nr-curl-deck [data-off]').length`), 0);

    await ev(`mount({ spread: 'double', fullscreen: true })`);
    assert.ok(await ev("document.getElementById('host').classList.contains('nr-fullscreen')"));
    await press('ArrowRight');
    await settled('全屏翻到第二对页');
    const full = (await ev('state()')).stage;
    const mid = full.top + full.height / 2;
    await mouse('mouseMoved', full.left + 6, mid);
    await mouse('mousePressed', full.left + 6, mid);
    await glide(full.right - 120, mid, 10, 40);
    await still();
    const backward = await coveredRuby();
    assert.ok(backward.covered > 0, '全屏向前翻，纸背已盖住旧页注音');
    assert.equal(backward.leaking, 0, '全屏往前翻时旧页注音不能浮在纸背上');
    await mouse('mouseReleased', full.right - 120, mid, 200);
    await settled('全屏往前翻');
    if (await ev('!!document.fullscreenElement')) await ev('document.exitFullscreen()');

    /* ---------- 窄窗口单页往前：前一页从装订边盖回来，折线跟着指针 ---------- */
    await resize(800, 760);
    state = await ev('mount()');
    await press('ArrowRight');
    await settled('先翻到第二页');
    const narrow = (await ev('state()')).stage;
    for (const [x, y, side] of corners(narrow)) assert.equal(await ev(`hitAt(${x}, ${y})`), side, `窄窗口：页角 (${x}, ${y}) 抓得到`);
    await mouse('mouseMoved', narrow.left + 4, narrow.top + 300);
    await mouse('mousePressed', narrow.left + 4, narrow.top + 300);
    await glide(narrow.left + 260, narrow.top + 300, 10);
    await still();
    curl = await ev('curl()');
    assert.ok(curl.lay, '单页往前：前一页盖回来');
    near(curl.fold.x, 260, 1, '单页往前：折线在指针下');
    await shot('single-backward');
    await glide(narrow.left + 620, narrow.top + 280, 10, 40);
    await mouse('mouseReleased', narrow.left + 620, narrow.top + 280, 200);
    await mouse('mouseMoved', 400, 20);
    await settled('单页往前');
    assert.equal((await ev('state()')).shift, 0, '单页往前：翻回第一页');

    /* ---------- 少动画：不卷页，点页边照常翻 ---------- */
    await motion('reduce');
    state = await ev('mount()');
    await mouse('mouseMoved', narrow.right - 10, narrow.top + 300);
    assert.equal(await ev('state().curls'), 0, '少动画时悬停不掀页角');
    await mouse('mousePressed', narrow.right - 10, narrow.top + 300);
    await mouse('mouseReleased', narrow.right - 10, narrow.top + 300, 40);
    state = await ev('state()');
    assert.ok(state.shift < 0 && state.curls === 0, '少动画时点页边照常翻页、不卷');
    await motion('no-preference');
  } finally {
    await browser?.stop().catch(() => {});
    server.close();
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* Edge 还占着缓存文件 */ }
  }
});
