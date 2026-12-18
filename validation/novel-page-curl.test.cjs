// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 店主：网文书本视图「翻页不该是有那种弯折弧形的感觉吗」「弯折的弧度起点是跟着鼠标走的，然后任何速度都行」「翻页高光有大问题」。
   原来翻页是一张平板整页绕书脊转（刚性卡片），拖不了；页边热区拿到键盘焦点时，金色焦点框画在整个热区上，从窗口边一直盖到书页里。
   现在是跟手的纸张卷曲（web/novel-page-curl.js）。这里测：
   1. 几何：折线是「抓住的点」和「指针」连线的垂直平分线，位置、角度跟着指针变；纸拉不长（装订边的角不动）；松手按位置和速度决定翻过去还是弹回。
   2. 真实页面（无头 Edge、真的鼠标事件）：不同高度抓、慢拖停住、往回拖取消、过线松手、快甩、点击、键盘连翻、悬停掀页角、
      单页往回翻折线跟指针、从右往左、高分屏、少动画；翻的时候原来那一页不动，翻完马上能点读；热区不出书页留白、不画框。
   MEGULIT_SHOTS=<目录> 时存逐帧截图给 PR 用，并把帧间隔写进测试输出。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const zlib = require('node:zlib');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openReaderFixture } = require('./helpers/novel-reader-test.cjs');

/* 截图的 PNG 解成像素（8 位 RGB / RGBA、不隔行），用来量纸背压暗了多少 */
function decodePng(buffer) {
  let at = 8, width = 0, height = 0, channels = 0;
  const parts = [];
  while (at < buffer.length) {
    const length = buffer.readUInt32BE(at), type = buffer.toString('ascii', at + 4, at + 8), data = buffer.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      if (data[8] !== 8 || ![2, 6].includes(data[9]) || data[12]) throw Error('PNG 格式不认识');
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') parts.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts)), stride = width * channels, out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[y * stride + x - channels] : 0, up = y ? out[(y - 1) * stride + x] : 0, corner = y && x >= channels ? out[(y - 1) * stride + x - channels] : 0;
      let value = raw[line + x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) { const p = left + up - corner, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - corner); value += pa <= pb && pa <= pc ? left : pb <= pc ? up : corner; }
      out[y * stride + x] = value & 255;
    }
  }
  return { width, height, channels, data: out };
}
const luma = (image, i) => 0.2126 * image.data[i] + 0.7152 * image.data[i + 1] + 0.0722 * image.data[i + 2];

const web = path.join(__dirname, '..', 'web');
const load = () => import(pathToFileURL(path.join(web, 'novel-page-curl.js')).href);
const edgeInstalled = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
  .some(file => file && fs.existsSync(file));
const shots = process.env.MEGULIT_SHOTS || '';

test('折线几何：垂直平分线跟着指针，位置和角度随指针、随抓的高度变', async () => {
  const { curlFold } = await load();
  const w = 500, h = 730;
  /* 抓右下角，带到几个位置：折线过两点的中点、和连线垂直 */
  for (const [x, y] of [[460, 700], [300, 640], [120, 560], [-200, 600]]) {
    const fold = curlFold({ w, h, grabY: h, x, y });
    assert.ok(Math.abs(fold.x - x) < 0.01 && Math.abs(fold.y - y) < 0.01, `(${x}, ${y}) 在纸够得着的范围里，抓住的角就在指针下`);
    assert.ok(Math.abs(fold.fx - (w + x) / 2) < 0.01 && Math.abs(fold.fy - (h + y) / 2) < 0.01, '折线过中点');
    assert.ok(Math.abs(fold.nx * (h - y) - fold.ny * (w - x)) < 1e-6, '折线和连线垂直');
    assert.ok(Math.abs(fold.advance - (w - x) / (2 * w)) < 1e-9);
  }
  /* 指针横着走：折线竖直、一路向书脊移；指针往上抬：折线变斜 */
  const flat = [400, 250, 100, -100].map(x => curlFold({ w, h, grabY: h, x, y: h }));
  for (const fold of flat) assert.ok(Math.abs(fold.angle) < 1e-6, '横着拖折线是竖的');
  assert.deepEqual(flat.map(fold => fold.fx), [450, 375, 300, 200]);
  const lifted = [0, 60, 120, 180].map(up => curlFold({ w, h, grabY: h, x: 250, y: h - up }).angle);
  assert.ok(lifted.every((angle, i) => i === 0 || angle > lifted[i - 1] + 5), `指针越往上折线越斜：${lifted.map(n => n.toFixed(1))}`);
  /* 同一个指针位置，抓的高度不同，折线角度不同 */
  const corner = curlFold({ w, h, grabY: h, x: 250, y: 245 }), middle = curlFold({ w, h, grabY: 365, x: 250, y: 245 }), top = curlFold({ w, h, grabY: 0, x: 250, y: 245 });
  assert.ok(corner.angle > middle.angle + 10 && middle.angle > 0 && top.angle < -10, `角：${corner.angle.toFixed(1)}，中：${middle.angle.toFixed(1)}，顶：${top.angle.toFixed(1)}`);
  /* 纸拉不长：指针拖到够不着的地方，装订边的两个角到抓点的距离不变长 */
  for (const [grabY, x, y] of [[h, -480, 200], [h, 100, -300], [0, -100, 900], [365, -499, 0], [h, -500, h]]) {
    const fold = curlFold({ w, h, grabY, x, y });
    assert.ok(Math.hypot(fold.x, fold.y) <= Math.hypot(w, grabY) + 0.01, '到装订边上角');
    assert.ok(Math.hypot(fold.x, fold.y - h) <= Math.hypot(w, h - grabY) + 0.01, '到装订边下角');
  }
  /* 翻到头：折线贴在书脊上、竖直，卷边收掉 */
  const end = curlFold({ w, h, grabY: h, x: -w, y: h });
  assert.ok(Math.abs(end.fx) < 0.01 && Math.abs(end.angle) < 0.01 && end.roll < 0.01 && end.advance === 1);
  /* 没拉动：纸是平的 */
  assert.equal(curlFold({ w, h, grabY: 300, x: w + 40, y: 300 }).flat, true);
  /* 从页边中间抓、斜着轻轻一动，不会一下子折起半张纸：折线先基本竖着 */
  assert.ok(Math.abs(curlFold({ w, h, grabY: 365, x: 490, y: 300 }).angle) < 5);
});

test('12-19 店主反馈：透字落下去时渐隐、自动翻最后放平再落、拖动跟手', async () => {
  const { landing, autoRise, DRAG_OMEGA, curlFold } = await load();
  /* 纸背透过来的字：翻到六成五以前是满的，之后一路变淡，翻完正好没有，中间不跳 */
  assert.equal(landing(0), 1);
  assert.equal(landing(0.6), 1);
  assert.equal(landing(1), 0);
  let last = 1;
  for (let a = 0.6; a <= 1.0001; a += 0.02) {
    const now = landing(Math.min(1, a));
    assert.ok(now <= last + 1e-9 && last - now < 0.12, `透字一步步淡下去（${a.toFixed(2)}：${now.toFixed(3)}）`);
    last = now;
  }
  /* 自动翻：最后两成页角已经放平，折线是竖的，纸不会斜着落到书页外面 */
  const w = 500, h = 730;
  for (const e of [0.8, 0.9, 0.97]) {
    assert.ok(Math.abs(autoRise(e)) < 1e-9, `翻到 ${e} 时页角不再抬起`);
    const fold = curlFold({ w, h, grabY: h, x: w - 2 * w * e, y: h - autoRise(e) * 120 });
    assert.ok(Math.abs(fold.angle) < 1e-6, `落下去时折线是竖的（${e}：${fold.angle}）`);
  }
  assert.ok(autoRise(0.4) > 0.9, '中段照样抬起一道弧');
  /* 拖动：临界阻尼弹簧匀速跟手时落后 2v/ω。指针 1px/ms 时落后不到 16px（原来 ω=60 落后 33px） */
  assert.ok(2 * 1000 / DRAG_OMEGA < 16, `拖动跟手的落后 ${(2000 / DRAG_OMEGA).toFixed(1)}px`);
});

test('松手：慢的看位置，快的看方向', async () => {
  const { curlRelease, FLICK, TURN_AT } = await load();
  const span = 1000;
  assert.equal(curlRelease({ advance: TURN_AT + 0.05, speed: 0, span }), 'turn', '停在线后面松手：翻过去');
  assert.equal(curlRelease({ advance: TURN_AT - 0.05, speed: 0, span }), 'back', '停在线前面松手：弹回');
  assert.equal(curlRelease({ advance: 0.08, speed: FLICK + 0.1, span }), 'turn', '刚掀起一点就甩：翻过去');
  assert.equal(curlRelease({ advance: 0.9, speed: -FLICK - 0.1, span }), 'back', '快翻完时往回甩：弹回');
  assert.equal(curlRelease({ advance: TURN_AT - 0.03, speed: 0.4, span }), 'turn', '差一点到线、还在往前走：算上惯性翻过去');
  assert.equal(curlRelease({ advance: TURN_AT + 0.03, speed: -0.4, span }), 'back', '刚过线、正在往回走：弹回');
});

const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/controls-b-tokens.css"><link rel="stylesheet" href="/controls-b.css">
<style>html,body{margin:0;height:100%;background:#120d0f;color:#eee}body [hidden]{display:none!important}</style><script type="module" src="/test.mjs"></script>`;

const js = String.raw`
import { cleanBookPrefs, createBookReader } from '/novel-web-book.js';
import { webMessages } from '/novel-web.js';
import { useLookupHost } from '/lookup-host.js';
window.lookups = []; window.edges = [];
useLookupHost({ setContext() {}, setArea() {}, capsule() {}, solid: () => false, menuOpen: () => false, closeMenu() {}, openMenu() {}, warm() {}, controls() {}, close() {}, isOpen: () => false, onClosed() {},
  dock: async () => {}, undock() {}, onMenuClosed: () => () => {},
  word: async request => { window.lookups.push(request.text); return { start: request.position, end: request.position + 1 }; }, range() {} });
const JA = ['朝の光が窓から差し込んで、部屋の中を静かに照らしていた。', '彼女は小さな声で「おはよう」と言った。', '図書館の扉を開けると、古い紙の匂いがふわりと広がる。',
  '雨の音を聞きながら、地図の端に小さな印をつけた。', '窓の外では、風が木の枝をゆっくりと揺らしている。'];
const ZH = ['清晨的阳光从窗户照进来，静静地照亮了房间。', '她小声地说了句“早上好”。', '推开图书馆的门，旧纸张的气味轻轻散开。', '听着雨声，我在地图边上做了个小记号。', '窗外，风缓缓摇动着树枝。'];
const rows = [];
for (let i = 0; i < 150; i++) rows.push('<div class="nw-row" data-state="ok" data-key="0:' + i + '"><p class="nw-ja" lang="ja">' + JA[i % 5].repeat(1 + i % 3) + '</p><p class="nw-zh" lang="zh-CN">' + ZH[i % 5].repeat(1 + i % 3) + '</p></div>');
const html = '<section data-part="0"><header class="nwb-chapter-head"><h2 lang="ja">第一話　春の窓</h2></header>' + rows.join('') + '</section>';
const work = { ja: { id: 'n1', title: '窓辺の図書館', chapters: [{ id: '1', title: '第一話　春の窓' }, { id: '2', title: '第二話' }] }, chapters: [] };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/* 阅读页的 ResizeObserver 什么时候回调过（它回调后 140ms 重排一次）、每次排完版是什么时候 */
const NativeResizeObserver = window.ResizeObserver;
window.ResizeObserver = class extends NativeResizeObserver {
  constructor(callback) { super((...args) => { window.resizedAt = performance.now(); callback(...args); }); }
};
window.mount = async (look = {}, ruby = false) => {
  window.book?.destroy();
  localStorage.setItem('megulit-novel-web-hint', '1');
  const prefs = window.prefs = cleanBookPrefs({ indent: true, translators: [], ...look });
  window.book = createBookReader({ locale: 'zh', esc, prefs, w: webMessages('zh'), toast() {}, save() {}, work: () => work, chapterIndex: () => 0, zhIndex: () => null, zhTitle: () => '',
    pairedEdition: () => null, volumePictures: () => [], shelved: () => true, sources: () => [], stats: () => '', onBack() {}, onChapter() {}, onEdge: delta => window.edges.push(delta),
    onPair() {}, onBilingual() {}, onShelf() {}, onOpen() {}, contextOf: () => ({}), onLaidOut: () => { window.laidOutAt = performance.now(); } });
  window.resizedAt = window.laidOutAt = -Infinity;
  /* 样式表是阅读页自己挂的：等它到了、刚套上样式时的过渡走完了再排版 */
  const sheet = document.querySelector('link[data-novel-web-book]');
  if (!sheet.sheet) {
    await new Promise(resolve => sheet.addEventListener('load', resolve, { once: true }));
    await Promise.all(document.getAnimations().map(motion => motion.finished.catch(() => {})));
  }
  await window.book.setContent(ruby ? html.replaceAll('。', '<ruby>春<rt>はる</rt></ruby>。') : html, 'start');
  /* 阅读页打开后，书页的 ResizeObserver 一定会回调一次，回调后 140ms 防抖再决定要不要重排（舞台尺寸和排版时一样就不排）。
     等这个防抖过去、可能有的那次重排排完再开始动鼠标：不按固定毫秒等，忙的机器上回调会晚到，晚到时要是重排会把书页整个换掉 */
  await window.until(() => window.resizedAt > -Infinity, '打开后书页的 ResizeObserver 回调', 8000);
  await new Promise(resolve => setTimeout(resolve, Math.max(0, window.resizedAt + 150 - performance.now())));
  await window.book.ready();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return window.book.state();
};
const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
window.slot = side => rect(document.querySelector('.nwb-book .nwb-slot[data-side="' + side + '"]'));
window.shown = () => [...document.querySelectorAll('.nwb-book > .nwb-sheet > .nwb-slot > .nwb-page')].map(el => Number(el.dataset.page ?? -1));
window.layers = () => document.querySelectorAll('.page-curl').length;
window.curl = () => window.book.state().curl;
/* 页边热区、书页、版心（正文）的位置，和热区上画了什么（圆形箭头的淡入淡出先走完再读，忙的机器上读到的不是半路的值） */
window.zones = () => {
  const sheet = rect(document.querySelector('.nwb-book .nwb-sheet'));
  const bodies = [...document.querySelectorAll('.nwb-book > .nwb-sheet > .nwb-slot > .nwb-page > .nwb-body')].map(rect);
  return { sheet, textLeft: Math.min(...bodies.map(b => b.left)), textRight: Math.max(...bodies.map(b => b.right)),
    edges: [...document.querySelectorAll('[data-nwb-edge]')].map(edge => {
      const style = getComputedStyle(edge), ring = getComputedStyle(edge, '::after'), box = rect(edge);
      const ringWidth = parseFloat(ring.width), ringLeft = edge.dataset.nwbEdge === 'left' ? box.right - parseFloat(ring.right) - ringWidth : box.left + parseFloat(ring.left);
      return { side: edge.dataset.nwbEdge, box, chip: edge.hasAttribute('data-chip'), chipOpacity: (edge.querySelector('span').getAnimations().forEach(motion => motion.finish()), Number(getComputedStyle(edge.querySelector('span')).opacity)),
        outline: style.outlineStyle, border: style.borderTopWidth, background: style.backgroundColor, shadow: style.boxShadow,
        ring: { style: ring.outlineStyle, width: ring.outlineWidth, color: ring.outlineColor, left: ringLeft, right: ringLeft + ringWidth, top: box.top + parseFloat(ring.top), bottom: box.bottom - parseFloat(ring.bottom) } };
    }) };
};
/* 帧间隔：从 start 到 stop 之间每一帧的时间差 */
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
/* 卷着的纸的弹簧停了（悬停、按住不动）/ 翻页的动画收完了 */
window.untilStill = () => until(() => { const c = window.book.state().curl; return !c || c.still; }, '弹簧停下');
window.untilTurned = () => until(() => !window.book.state().turning, '翻页动画收完');
/* 卷页一路上每一帧的折线角度，直到纸收掉 */
window.angles = () => new Promise(resolve => { const out = []; const step = () => { const c = window.book.state().curl; if (!c) { resolve(out); return; } out.push(c.angle); nextFrame(step); }; step(); });
/* 把字体加载扣住：重排（layoutPages）会停在等字体那一步，确定地构造「重排进行中」 */
const fontsProto = Object.getPrototypeOf(document.fonts), fontsReady = Object.getOwnPropertyDescriptor(fontsProto, 'ready');
let fontsHeld = null;
Object.defineProperty(fontsProto, 'ready', { configurable: true, get() { return fontsHeld?.promise || fontsReady.get.call(this); } });
window.holdFonts = () => { let release; fontsHeld = { promise: new Promise(resolve => { release = resolve; }) }; fontsHeld.release = release; };
window.releaseFonts = () => { const held = fontsHeld; fontsHeld = null; held?.release(); };
/* 把页面上的动画帧扣住：纸停在扣住那一刻的样子，确定地构造「纸还在落」这种状态；放开以后接着走 */
let held = null;
window.requestAnimationFrame = callback => held ? (held.push(callback), -1) : nextFrame(callback);
window.holdFrames = () => { held ??= []; };
window.releaseFrames = () => { const list = held || []; held = null; for (const callback of list) nextFrame(callback); };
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

test('网文书本视图：跟手的卷页、松手翻或弹回、点击和键盘同一动画、热区不画框', { skip: !edgeInstalled && 'Edge not installed', timeout: 240000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-page-curl-'));
  let browser, clock = Date.now(), at = { x: 0, y: 0 };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const ev = expression => browser.evaluate(expression);
  const size = (width, height, scale = 1) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  const motion = value => browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
  /* 真的鼠标事件；事件时间自己给（每步 step 毫秒），松手时的速度不受机器快慢影响 */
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
  const near = (actual, expected, slack, what) => assert.ok(Math.abs(actual - expected) <= slack, `${what}：${actual.toFixed(2)}，应约 ${expected.toFixed(2)}`);
  let shotIndex = 0;
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shots, String(++shotIndex).padStart(2, '0') + '-' + name + '.png'), Buffer.from(data, 'base64'));
  };
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    await size(1440, 962);
    await motion('no-preference');
    await openReaderFixture(browser, `http://127.0.0.1:${server.address().port}/`, '/test.mjs');
    assert.equal(await ev('window.done === true'), true, '测试页的模块没有跑完');
    /* 鼠标事件的时间戳从页面的时间原点之后算起：早于原点的会被浏览器压成 0，松手时的速度就算错了 */
    clock = await ev('performance.timeOrigin + performance.now()');
    let state = await ev('mount()');
    assert.equal(state.spread, true, '宽窗口摊开两页');
    assert.ok(state.pages >= 12, `够翻的页数（${state.pages}）`);

    /* ---------- 热区：不出书页留白，不画框 ---------- */
    await ev('book.jumpTo(2)');
    let zones = await ev('zones()');
    for (const edge of zones.edges) {
      near(edge.box.top, zones.sheet.top, 1, edge.side + ' 热区上沿和书页齐');
      near(edge.box.bottom, zones.sheet.bottom, 1, edge.side + ' 热区下沿和书页齐');
      if (edge.side === 'left') assert.ok(edge.box.right < zones.textLeft - 2 && edge.box.right > zones.sheet.left, '左热区伸进书页留白，但碰不到正文');
      else assert.ok(edge.box.left > zones.textRight + 2 && edge.box.left < zones.sheet.right, '右热区伸进书页留白，但碰不到正文');
      assert.equal(edge.chip, false, '有页角可掀时不出圆形箭头');
    }
    /* 键盘焦点：热区自己不画框（全站的焦点规则 controls-b.css 也在这一页上）；统一的金色焦点环画在书页留白里那一条上，不出书页、不压正文 */
    await browser.send('DOM.enable');
    await browser.send('CSS.enable');
    const { root: documentNode } = await browser.send('DOM.getDocument');
    for (const side of ['left', 'right']) {
      const { nodeId } = await browser.send('DOM.querySelector', { nodeId: documentNode.nodeId, selector: `[data-nwb-edge="${side}"]` });
      await browser.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['focus-visible', 'hover'] });
      const edge = (await ev('zones()')).edges.find(item => item.side === side);
      assert.equal(edge.outline, 'none', side + ' 热区自己没有描边');
      assert.equal(edge.border, '0px');
      assert.equal(edge.background, 'rgba(0, 0, 0, 0)');
      assert.equal(edge.shadow, 'none');
      assert.equal(edge.chipOpacity, 0, '悬停不出圆形箭头（改成掀页角）');
      assert.equal(edge.ring.style, 'solid', side + ' 焦点环在');
      assert.equal(edge.ring.width, '2px');
      assert.equal(edge.ring.color, await ev(`(() => { const probe = document.createElement('i'); probe.style.color = 'var(--mgc-gold)'; document.querySelector('.nwb').append(probe); const color = getComputedStyle(probe).color; probe.remove(); return color; })()`), '统一焦点色');
      assert.ok(edge.ring.left >= zones.sheet.left && edge.ring.right <= zones.sheet.right && edge.ring.top >= zones.sheet.top && edge.ring.bottom <= zones.sheet.bottom, side + ' 焦点环不出书页');
      assert.ok(side === 'left' ? edge.ring.right <= zones.textLeft : edge.ring.left >= zones.textRight, side + ' 焦点环不压正文');
      if (side === 'left') await shot('focus-ring-left');
      await browser.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
    }
    await browser.send('CSS.disable');
    await browser.send('DOM.disable');

    /* ---------- 悬停：页角轻轻掀起，移开放下；原来那一页不动 ---------- */
    await ev('book.jumpTo(2)');
    const right = await ev(`slot('right')`);
    await ev(`document.querySelector('.nwb-slot[data-side="right"] > .nwb-page').mine = 1`);
    await mouse('mouseMoved', 700, 300);
    await mouse('mouseMoved', right.right + 20, right.bottom - 60);
    await still();
    let curl = await ev('curl()');
    assert.ok(curl && curl.peek && curl.mode === 'peek' && !curl.committed, '悬停在热区：页角掀起');
    assert.ok(curl.advance > 0.01 && curl.advance < 0.08 && !curl.flat, `只掀起一点（${curl.advance.toFixed(3)}）`);
    near(curl.grab.y, right.height, 1, '掀的是下面的页角');
    assert.ok(curl.angle > 15, '页角是斜着折的');
    assert.equal((await ev('book.state()')).cursor, 2, '悬停不翻页');
    await shot('hover-corner');
    await mouse('mouseMoved', 700, 300);
    await settled('移开热区');
    assert.equal(await ev('layers()'), 0, '移开后页角放下，摆上去的东西收掉');
    assert.equal(await ev(`document.querySelector('.nwb-slot[data-side="right"] > .nwb-page').mine`), 1, '原来那一页没被换掉');

    /* ---------- 拖：抓住的点跟着指针，折线是垂直平分线 ---------- */
    const local = point => ({ x: point.x - right.left, y: point.y - right.top });
    const follow = async (x, y, what) => {
      await glide(x, y, 8);
      await still();
      const c = await ev('curl()'), p = local({ x, y });
      assert.equal(c.mode, 'drag', what);
      near(c.point.x, p.x, 1, what + '：抓住的点在指针下（x）');
      near(c.point.y, p.y, 1, what + '：抓住的点在指针下（y）');
      near(c.fold.x, (c.grab.x + p.x) / 2, 1, what + '：折线过中点（x）');
      near(c.fold.y, (c.grab.y + p.y) / 2, 1, what + '：折线过中点（y）');
      return c;
    };
    /* 从右下角抓 */
    await mouse('mouseMoved', right.right - 6, right.bottom - 4);
    await mouse('mousePressed', right.right - 6, right.bottom - 4);
    const low = await follow(right.right - 200, right.bottom - 4, '角：横着拖');
    near(low.angle, 0, 2.5, '横着拖折线是竖的');
    await shot('drag-corner-flat');
    const raised = await follow(right.right - 200, right.bottom - 150, '角：往上抬');
    near(raised.angle, Math.atan2(146, 200) * 180 / Math.PI, 2.5, '往上抬折线变斜');
    await shot('drag-corner-raised');
    const deep = await follow(right.left + 40, right.bottom - 220, '角：拖到书脊附近');
    assert.ok(deep.advance > 0.45 && deep.fold.x < raised.fold.x - 100, '折线跟着指针往书脊走');
    await shot('drag-corner-deep');
    const cornerAngle = (await follow(right.right - 250, right.bottom - 200, '角：同一个比较点')).angle;
    /* 慢拖停住：不松手就一直停在那里，不翻页 */
    curl = await ev('curl()');
    assert.equal(curl.mode, 'drag');
    assert.equal(curl.still, true, '停住不动：弹簧停了，一帧一帧的循环也歇了（不会自己再动）');
    assert.equal((await ev('book.state()')).cursor, 2, '没松手不翻页');
    /* 往回拖到页边松手：弹回，页没翻，原来那一页没被换掉 */
    await glide(right.right - 30, right.bottom - 30, 10, 60);
    await mouse('mouseReleased', right.right - 30, right.bottom - 30, 200);
    assert.equal((await ev('curl()')).mode, 'back', '往回拖松手：弹回');
    await shot('release-back');
    await mouse('mouseMoved', 700, 300);
    await settled('弹回');
    assert.equal((await ev('book.state()')).cursor, 2, '取消了，页没翻');
    assert.deepEqual(await ev('shown()'), [2, 3]);
    assert.equal(await ev(`document.querySelector('.nwb-slot[data-side="right"] > .nwb-page').mine`), 1, '取消后原来那一页原样还在');
    assert.equal(await ev('layers()'), 0);

    /* 从页边中间抓：同一个指针位置，折线角度和从角上抓不一样 */
    const middleY = right.top + right.height / 2;
    await mouse('mouseMoved', right.right - 6, middleY);
    await mouse('mousePressed', right.right - 6, middleY);
    const level = await follow(right.right - 250, middleY, '中间：横着拖');
    near(level.angle, 0, 2.5, '从中间抓横着拖，折线是竖的');
    near(level.grab.y, right.height / 2, 1, '抓的是页边中间');
    await shot('drag-middle-flat');
    const middleAngle = (await follow(right.right - 250, right.bottom - 200, '中间：同一个比较点')).angle;
    assert.ok(cornerAngle > 30 && middleAngle < -30, `抓的高度不同，折线角度不同（角 ${cornerAngle.toFixed(1)}°，中 ${middleAngle.toFixed(1)}°）`);
    await shot('drag-middle-raised');
    /* 没到线、慢慢松手：弹回 */
    await glide(right.right - 250, middleY, 6, 80);
    await mouse('mouseReleased', right.right - 250, middleY, 200);
    assert.equal((await ev('curl()')).mode, 'back', '没到线松手：弹回');
    await mouse('mouseMoved', 700, 300);
    await settled('弹回');
    assert.equal((await ev('book.state()')).cursor, 2);

    /* 过了线、慢慢松手：翻过去；页码马上跟上，纸落下以后换成真的书页，马上能点读 */
    await mouse('mouseMoved', right.right - 6, right.bottom - 4);
    await mouse('mousePressed', right.right - 6, right.bottom - 4);
    await glide(right.left - 120, right.bottom - 120, 14, 60);
    await still();
    curl = await ev('curl()');
    assert.ok(curl.advance > 0.55, '拖过了书脊');
    /* 翻的途中：底下新页的字就在它翻完以后的位置上（不错位） */
    const during = await ev(`(() => { const p = document.querySelector('.page-curl-under .nw-ja'); const r = p.getBoundingClientRect(); return { key: p.closest('.nw-row').dataset.key, left: r.left, top: r.top }; })()`);
    await shot('drag-past-spine');
    /* 扣住动画帧再松手：纸停在刚松手的样子，「已经算翻过去、纸还在落」这个状态一直在 */
    await ev('holdFrames()');
    await mouse('mouseReleased', right.left - 120, right.bottom - 120, 200);
    assert.equal((await ev('curl()')).mode, 'turn', '过线松手：翻过去');
    assert.equal((await ev('book.state()')).cursor, 4, '页码马上跟上');
    assert.equal(await ev('book.state().turning'), true, '纸还在落');
    /* 纸还在落的时候点左页：底下还是翻过去的旧页，不拿它点读 */
    const stale = await ev(`(() => { const p = document.querySelector('.nwb-slot[data-side="left"] > .nwb-page .nw-ja'); const range = document.createRange(); range.setStart(p.firstChild, 2); range.setEnd(p.firstChild, 3); const r = range.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await mouse('mouseMoved', stale.x, stale.y);
    await mouse('mousePressed', stale.x, stale.y);
    await mouse('mouseReleased', stale.x, stale.y);
    await ev('new Promise(resolve => setTimeout(resolve, 0))');
    assert.equal(await ev('lookups.length'), 0, '纸落定之前点不到旧页上的句子');
    await ev('releaseFrames()');
    await mouse('mouseMoved', 700, 300);
    await settled('翻过去');
    assert.equal(await ev('layers()'), 0, '翻完收掉');
    assert.deepEqual(await ev('shown()'), [4, 5]);
    const after = await ev(`(() => { const p = document.querySelector('.nwb-slot[data-side="right"] > .nwb-page .nw-ja'); const r = p.getBoundingClientRect(); return { key: p.closest('.nw-row').dataset.key, left: r.left, top: r.top }; })()`);
    assert.equal(after.key, during.key);
    near(during.left, after.left, 0.5, '翻的途中新页的字不错位（x）');
    near(during.top, after.top, 0.5, '翻的途中新页的字不错位（y）');
    const word = await ev(`(() => { const p = document.querySelector('.nwb-slot[data-side="left"] > .nwb-page .nw-ja'); const range = document.createRange(); range.setStart(p.firstChild, 2); range.setEnd(p.firstChild, 3); const r = range.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await mouse('mouseMoved', word.x, word.y);
    await mouse('mousePressed', word.x, word.y);
    await mouse('mouseReleased', word.x, word.y);
    await ev(`until(() => lookups.length, '点读')`);
    assert.equal(await ev('lookups.length'), 1, '翻完马上能点读（点的是纸背换进来的那一页）');

    /* 快甩：刚掀起一点、指针很快，松手就翻过去 */
    await mouse('mouseMoved', right.right - 6, right.bottom - 40);
    await mouse('mousePressed', right.right - 6, right.bottom - 40);
    await glide(right.right - 150, right.bottom - 70, 6, 8);
    /* 扣住动画帧再松手：读到的是松手那一刻的样子，不是之后弹簧又走了多少（忙的机器上 CDP 往返慢） */
    await ev('holdFrames()');
    await mouse('mouseReleased', right.right - 150, right.bottom - 70, 8);
    curl = await ev('curl()');
    await ev('releaseFrames()');
    assert.equal(curl.mode, 'turn', '快甩：翻过去');
    assert.ok(curl.advance < 0.3, `松手时才掀起一点（${curl.advance.toFixed(2)}）`);
    assert.equal((await ev('book.state()')).cursor, 6);
    await mouse('mouseMoved', 700, 300);
    await settled('甩过去');
    assert.deepEqual(await ev('shown()'), [6, 7]);

    /* ---------- 点击、键盘：同一张卷着的纸，自己沿对角线翻完；连按不排队 ---------- */
    await mouse('mouseMoved', right.right + 30, middleY);
    await mouse('mousePressed', right.right + 30, middleY);
    await ev('window.tilts = angles(); 1');
    await mouse('mouseReleased', right.right + 30, middleY, 40);
    assert.equal((await ev('book.state()')).cursor, 8, '点右页边：往后翻一次（不会点一下翻两次）');
    await shot('click-turning');
    const tilts = await ev('tilts');
    assert.ok(tilts.length >= 3 && tilts.some(angle => Math.abs(angle) > 8), `点击也是卷着翻，折线是斜的（${tilts.map(n => n.toFixed(0))}）`);
    await mouse('mouseMoved', 700, 300);
    await settled('点击翻页');
    assert.deepEqual(await ev('shown()'), [8, 9]);
    /* 按下和读状态在同一个任务里：忙的机器上一帧可能晚到好几百毫秒，分两次读的时候纸可能已经落定了 */
    assert.deepEqual(await ev(`book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' })), [curl().mode, layers()]`), ['auto', 1], '键盘翻页：卷着翻');
    const burst = await ev(`for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft']) book.key(new KeyboardEvent('keydown', { key })), [book.state().cursor, layers()]`);
    assert.equal(burst[0], 4, '连按三次马上到位，不排队');
    assert.equal(burst[1], 1, '同时只有一张卷着的纸');
    await settled('键盘连翻');
    assert.deepEqual(await ev('shown()'), [4, 5]);
    await ev(`document.querySelector('[data-nwb-edge="left"]').click()`);
    assert.equal((await ev('book.state()')).cursor, 2, '脚本点击（没有指针事件）照常翻');
    /* 卷到一半按住它：接过来拖（扣住动画帧，按下的时候纸确定还在卷） */
    await ev(`holdFrames(); book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`);
    assert.equal((await ev('curl()')).mode, 'auto');
    await mouse('mouseMoved', right.right - 6, right.bottom - 4);
    await mouse('mousePressed', right.right - 6, right.bottom - 4);
    await ev('releaseFrames()');
    state = await ev('book.state()');
    assert.equal(state.cursor, 4);
    assert.ok(state.curl && state.curl.mode === 'drag' && !state.curl.committed && state.curl.delta === 1, '上一张直接落定，按住的是新的一页');
    await mouse('mouseReleased', right.right - 6, right.bottom - 4, 300);
    await mouse('mouseMoved', 700, 300);
    await settled('按一下');
    assert.equal((await ev('book.state()')).cursor, 6);

    /* ---------- 纸背的质感：比正面暗一点、透出镜像的正面、卷边和投影随卷起的程度变 ---------- */
    await ev('book.jumpTo(2)');
    const frontText = await ev(`document.querySelector('.nwb-slot[data-side="right"] > .nwb-page .nwb-body').textContent`);
    await mouse('mouseMoved', right.right - 6, right.bottom - 4);
    await mouse('mousePressed', right.right - 6, right.bottom - 4);
    const shades = [];
    for (const [x, y, name] of [[right.right - 110, right.bottom - 60, '小卷'], [right.right - 330, right.bottom - 200, '半卷'], [right.left - 260, right.bottom - 260, '大卷']]) {
      await glide(x, y, 8);
      await still();
      shades.push({ name, ...(await ev('curl()')).shade });
      if (name === '半卷') {
        /* 透出来的是这张纸正面那一页（书页上现在的右页），左右反过来、很淡 */
        const seen = await ev(`(() => { const el = document.querySelector('.page-curl-paper > .page-curl-through'); const style = getComputedStyle(el); return { text: el.querySelector('.nwb-body')?.textContent, transform: style.transform, opacity: Number(style.opacity) }; })()`);
        assert.equal(seen.text, frontText, '纸背透出来的是这张纸正面的那一页');
        assert.equal(seen.transform, 'matrix(-1, 0, 0, 1, 0, 0)', '透出来的字是左右反的');
        assert.ok(seen.opacity > 0.03 && seen.opacity < 0.12, `透出来的字很淡（${seen.opacity}）`);
        /* 纸背比正面暗 4–6%：同一帧截两张，一张拿掉压暗那一层，比较纸背上的亮度 */
        const clip = { x: right.left - 40, y: right.top, width: right.width + 40, height: right.height, scale: 1 };
        const capture = async () => decodePng(Buffer.from((await browser.send('Page.captureScreenshot', { format: 'png', clip })).data, 'base64'));
        const shaded = await capture();
        await ev(`document.querySelectorAll('.page-curl-tint').forEach(el => { el.style.visibility = 'hidden'; }); new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
        const plain = await capture();
        await ev(`document.querySelectorAll('.page-curl-tint').forEach(el => { el.style.visibility = ''; }); 1`);
        const ratios = [];
        for (let i = 0; i < shaded.data.length; i += shaded.channels) {
          const a = luma(shaded, i), b = luma(plain, i);
          if (b > 150 && Math.abs(a - b) >= 2) ratios.push(a / b);
        }
        const mean = ratios.reduce((sum, value) => sum + value, 0) / Math.max(1, ratios.length);
        assert.ok(ratios.length > 2000, `纸背上量到了足够多的点（${ratios.length}）`);
        assert.ok(mean >= 0.94 && mean <= 0.96, `纸背比正面暗 4–6%（亮度比 ${mean.toFixed(4)}）`);
        t.diagnostic(`纸背压暗后的亮度比：${mean.toFixed(4)}（${ratios.length} 个点）`);
        await shot('paper-half');
      }
    }
    for (let i = 1; i < shades.length; i++) {
      assert.ok(shades[i].castWidth > shades[i - 1].castWidth && shades[i].castOpacity >= shades[i - 1].castOpacity, `底页上的投影掀得越开越宽、越深：${JSON.stringify(shades)}`);
    }
    assert.ok(shades[1].glossWidth > shades[0].glossWidth, `卷边的圆柱明暗跟着卷曲半径变宽：${JSON.stringify(shades)}`);
    await mouse('mouseReleased', at.x, at.y, 300);
    await mouse('mouseMoved', 700, 300);
    await settled('纸背质感');

    /* ---------- 拖到一半被翻页键 / 滚轮 / 重排收掉：之后松手不再多翻一页 ---------- */
    const interrupted = async (what, interrupt, expected) => {
      await ev('book.jumpTo(2)');
      await mouse('mouseMoved', right.right - 6, right.bottom - 4);
      await mouse('mousePressed', right.right - 6, right.bottom - 4);
      /* 松手的地方还在热区里（click 才会落到热区按钮上） */
      await glide(right.right - 22, right.bottom - 30, 4);
      assert.equal((await ev('curl()')).mode, 'drag', what + '：在拖');
      await ev(interrupt);
      await mouse('mouseReleased', at.x, at.y, 200);
      await ev('new Promise(resolve => setTimeout(resolve, 0))');
      assert.equal((await ev('book.state()')).cursor, expected, what + '：松手（跟着来的 click）不再翻一页');
      await mouse('mouseMoved', 700, 300);
      await settled(what);
      assert.equal((await ev('book.state()')).cursor, expected, what + '：纸落定以后页数不变');
    };
    await interrupted('拖到一半按 →', `book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`, 4);
    await interrupted('拖到一半滚轮往后', `document.querySelector('[data-nwb-stage]').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }))`, 4);
    await interrupted('拖到一半重排', 'book.relayout()', 2);

    /* ---------- 重排进行中卷页翻过去（翻页键、拖过去）：排完停在翻到的那一页，不被拉回重排开始时的位置（#2013） ---------- */
    /* 字号变了，页码和每页从哪一块开始都会变：「停在翻到的那一页」= 排完显示的那一对页里有翻到的那一块 */
    const showing = ord => ev(`(() => { const s = book.state(), starts = book.pageStarts(), step = s.spread ? 2 : 1, next = starts[s.cursor + step]; return starts[s.cursor] <= ${ord} && (next == null || next >= ${ord}); })()`);
    await ev('book.jumpTo(2)');
    const startAnchor = await ev('book.state().anchor');
    const keyed = await ev(`(async () => {
      holdFonts(); prefs.layout.book.size += 1;
      const pending = book.relayout();
      book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      const moved = book.state().anchor;
      releaseFonts(); await pending;
      return { moved, anchor: book.state().anchor, cursor: book.state().cursor, starts: book.pageStarts().slice(0, 12) };
    })()`);
    assert.notEqual(keyed.moved, startAnchor, '翻页键卷过去了一页');
    assert.equal(await showing(keyed.moved), true, '重排进行中按 → 卷过去：排完停在翻到的那一页 ' + JSON.stringify(keyed));
    await settled('重排中按 →');
    await ev('book.jumpTo(2)');
    await mouse('mouseMoved', right.right - 6, right.bottom - 4);
    await mouse('mousePressed', right.right - 6, right.bottom - 4);
    await glide(right.left - 120, right.bottom - 120, 14, 60);
    await still();
    await ev('holdFonts(); prefs.layout.book.size -= 1; window.pendingLayout = book.relayout(); 1');
    await mouse('mouseReleased', right.left - 120, right.bottom - 120, 200);
    const dragged = await ev('({ mode: curl()?.mode, moved: book.state().anchor, start: ' + startAnchor + ' })');
    assert.equal(dragged.mode, 'turn', '重排进行中拖过去：翻过去');
    assert.notEqual(dragged.moved, dragged.start);
    await ev('releaseFonts(); pendingLayout');
    assert.equal(await showing(dragged.moved), true, '重排进行中拖过去：排完停在拖到的那一页 ' + JSON.stringify({ ...dragged, now: await ev('book.state().anchor') }));
    await mouse('mouseMoved', 700, 300);
    await settled('重排中拖过去');

    /* ---------- 卷着的时候换到瀑布流：纸先落定，turning 不挂着 ---------- */
    await ev('book.jumpTo(2)');
    await ev(`holdFrames(); book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`);
    assert.equal(await ev('book.state().turning'), true);
    await ev(`prefs.view = 'flow'; book.relayout()`);
    assert.equal(await ev('book.state().turning'), false, '换到瀑布流以后不再算在翻页');
    assert.equal(await ev('layers()'), 0, '卷着的纸收掉了');
    await ev('releaseFrames()');
    await ev(`prefs.view = 'book'; book.relayout()`);
    assert.equal(await ev('book.state().view'), 'book');

    /* ---------- 拖的时候不重排正文（一次排版都没有），只动 transform / opacity；顺带记帧间隔 ---------- */
    await ev('book.jumpTo(2)');
    await browser.send('Performance.enable');
    const metrics = async () => Object.fromEntries((await browser.send('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]));
    await mouse('mouseMoved', right.right - 6, right.bottom - 4);
    await mouse('mousePressed', right.right - 6, right.bottom - 4);
    await glide(right.right - 30, right.bottom - 20, 3);
    await still();
    const before = await metrics();
    await ev('frames.start()');
    for (let i = 1; i <= 60; i++) { await mouse('mouseMoved', right.right - 30 - i * 12, right.bottom - 20 - Math.sin(i / 60 * Math.PI) * 160); await wait(8); }
    const dragFrames = await ev('frames.stop()');
    const spent = await metrics();
    assert.ok((await ev('curl()')).advance > 0.6, '这一段确实把纸拖过去了');
    assert.equal(spent.LayoutCount - before.LayoutCount, 0, '拖着卷页的时候没有重新排版');
    const cost = name => ((spent[name] - before[name]) * 1000 / Math.max(1, dragFrames?.frames || 1)).toFixed(2);
    const mainThread = '拖动卷页时主线程：排版 0 次，每帧脚本 ' + cost('ScriptDuration') + ' ms、样式计算 ' + cost('RecalcStyleDuration') + ' ms';
    assert.ok(Number(cost('ScriptDuration')) + Number(cost('RecalcStyleDuration')) < 4, '每帧主线程花在卷页上的时间 < 4ms：' + mainThread);
    t.diagnostic(mainThread);
    await browser.send('Performance.disable');
    await mouse('mouseReleased', at.x, at.y, 200);
    await mouse('mouseMoved', 700, 300);
    await settled('帧间隔：拖');
    await ev('frames.start()');
    await ev(`book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' }))`);
    await settled('帧间隔：自动翻');
    const autoFrames = await ev('frames.stop()');
    const line = (name, f) => f ? `${name}：${f.frames} 帧，平均 ${f.mean.toFixed(1)} ms，95% ${f.p95.toFixed(1)} ms，最长 ${f.max.toFixed(1)} ms，超过 20 ms 的 ${f.over20} 帧` : `${name}：没有帧`;
    t.diagnostic(line('拖动卷页', dragFrames));
    t.diagnostic(line('自动翻页', autoFrames));
    if (shots) fs.writeFileSync(path.join(shots, 'frames.txt'), [line('拖动卷页', dragFrames), line('自动翻页', autoFrames), mainThread].join('\n') + '\n');

    /* ---------- 这一话的最后：没有下一页可卷，出圆形箭头，点了换话 ---------- */
    state = await ev('book.state()');
    await ev(`book.jumpTo(${state.pages - 1})`);
    zones = await ev('zones()');
    assert.equal(zones.edges.find(edge => edge.side === 'right').chip, true, '最后一页的右页边：圆形箭头');
    assert.equal(zones.edges.find(edge => edge.side === 'left').chip, false);
    await mouse('mouseMoved', right.right + 30, middleY);
    assert.equal(await ev('curl()'), null, '没有下一页，不掀页角');
    await mouse('mousePressed', right.right + 30, middleY);
    await mouse('mouseReleased', right.right + 30, middleY, 40);
    assert.deepEqual(await ev('edges'), [1], '点了去下一话');
    await mouse('mouseMoved', 700, 300);

    /* ---------- 从右往左：往后翻的是左页，装订边在它右侧 ---------- */
    state = await ev(`mount({ turn: 'rtl' })`);
    await ev('book.jumpTo(2)');
    const left = await ev(`slot('left')`);
    await mouse('mouseMoved', left.left + 6, left.bottom - 4);
    await mouse('mousePressed', left.left + 6, left.bottom - 4);
    await glide(left.left + 220, left.bottom - 120, 10);
    await still();
    curl = await ev('curl()');
    assert.equal(curl.hinge, 'right');
    near(curl.grab.x, 0, 0.5, '抓的是左页的翻口');
    near(curl.point.x, 220, 1, '从右往左：抓住的点在指针下');
    near(curl.fold.x, 110, 1, '从右往左：折线过中点');
    await shot('rtl-drag');
    await glide(left.right + 150, left.bottom - 100, 10, 40);
    await mouse('mouseReleased', left.right + 150, left.bottom - 100, 200);
    assert.equal((await ev('book.state()')).cursor, 4, '从右往左：拖左页翻到后面');
    await mouse('mouseMoved', 700, 300);
    await settled('从右往左');
    assert.deepEqual(await ev('shown()'), [5, 4], '右页在前');

    /* ---------- 书本缩小（#2014 的整体大小）：页边跟着缩，热区按缩过的页边算，还是碰不到正文；卷页照样跟手 ---------- */
    for (const scale of [50, 60]) {
      state = await ev(`mount({ layout: { book: { scale: ${scale} } } })`);
      await ev('book.jumpTo(2)');
      const scaled = await ev('zones()');
      const margin = await ev(`parseFloat(document.querySelector('.nwb').style.getPropertyValue('--nwb-margin'))`);
      assert.ok(margin < 44, `书本 ${scale}%：页边跟着缩（${margin}px）`);
      for (const edge of scaled.edges) {
        near(edge.box.top, scaled.sheet.top, 1, `书本 ${scale}%：${edge.side} 热区上沿和书页齐`);
        near(edge.box.bottom, scaled.sheet.bottom, 1, `书本 ${scale}%：${edge.side} 热区下沿和书页齐`);
        assert.ok(edge.side === 'left' ? edge.box.right < scaled.textLeft - 1 && edge.box.right > scaled.sheet.left : edge.box.left > scaled.textRight + 1 && edge.box.left < scaled.sheet.right,
          `书本 ${scale}%：${edge.side} 热区伸进书页留白，碰不到正文`);
      }
      const small = await ev(`slot('right')`);
      await mouse('mouseMoved', small.right - 4, small.bottom - 4);
      await mouse('mousePressed', small.right - 4, small.bottom - 4);
      await glide(small.right - small.width * 0.5, small.bottom - small.height * 0.25, 8);
      await still();
      curl = await ev('curl()');
      near(curl.point.x, small.width * 0.5, 1, `书本 ${scale}%：抓住的点在指针下（x）`);
      near(curl.point.y, small.height * 0.75, 1, `书本 ${scale}%：抓住的点在指针下（y）`);
      await mouse('mouseReleased', at.x, at.y, 300);
      await mouse('mouseMoved', 700, 300);
      await settled(`书本 ${scale}%`);
    }

    /* ---------- 宽窗口里用户选了「单页」（#2000 的每屏页数）：一次翻一页，按单页卷 ---------- */
    state = await ev(`mount({ layout: { book: { cols: 1 } } })`);
    assert.deepEqual([state.cols, state.spread], [1, false], '选了单页：一屏一页');
    await ev('book.jumpTo(3)');
    const chosen = await ev(`slot('center')`);
    assert.deepEqual(await ev(`[...document.querySelectorAll('.nwb-book .nwb-slot')].map(slot => slot.dataset.side)`), ['center']);
    const keyedOne = await ev(`book.key(new KeyboardEvent('keydown', { key: 'ArrowRight' })), { cursor: book.state().cursor, curl: curl(), single: Boolean(document.querySelector('.nwb-book [data-single][data-hinge]')) }`);
    assert.equal(keyedOne.cursor, 4, '选了单页：按 → 翻一页');
    assert.ok(keyedOne.curl && keyedOne.curl.hinge === 'left' && !keyedOne.curl.lay && keyedOne.single, '选了单页：按单页卷（装订边在左、纸背翻过装订边就看不见）');
    await settled('选了单页按 →');
    assert.deepEqual(await ev('shown()'), [4]);
    /* 底栏浮出来会压到下面的页角（#2036 里让开），这里从页边靠下的地方抓 */
    await mouse('mouseMoved', chosen.right - 6, chosen.bottom - 130);
    await mouse('mousePressed', chosen.right - 6, chosen.bottom - 130);
    await glide(chosen.left + 60, chosen.bottom - 160, 12, 40);
    await still();
    curl = await ev('curl()');
    near(curl.point.x, 60, 1, '选了单页：抓住的点在指针下');
    await mouse('mouseReleased', chosen.left + 60, chosen.bottom - 160, 200);
    assert.equal((await ev('book.state()')).cursor, 5, '选了单页：拖过去翻一页');
    await mouse('mouseMoved', 700, 300);
    await settled('选了单页拖过去');
    await ev(`book.key(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))`);
    assert.equal(await ev('curl()?.lay'), true, '选了单页：往前翻是前一页从装订边盖回来');
    await settled('选了单页往前');
    assert.deepEqual(await ev('shown()'), [4]);

    /* ---------- 窄窗口单页：往后翻这一页卷走；往前翻前一页从装订边盖回来，折线跟着指针 ---------- */
    await size(760, 900);
    state = await ev('mount()');
    assert.equal(state.spread, false, '窄窗口单页');
    await ev('book.jumpTo(3)');
    const one = await ev(`slot('center')`);
    zones = await ev('zones()');
    for (const edge of zones.edges) assert.ok(edge.side === 'left' ? edge.box.right < zones.textLeft - 2 : edge.box.left > zones.textRight + 2, '单页：热区碰不到正文');
    /* 窄窗口里底栏浮出来也不盖到页角：底栏左右让开热区；指针一进热区底栏就收起 */
    const hit = (x, y) => ev(`(() => { const el = document.elementFromPoint(${x}, ${y}); return el?.closest('[data-nwb-edge]')?.dataset.nwbEdge || el?.closest('[data-nwb-bottom]') && 'bottom-bar' || el?.className; })()`);
    const pageCorners = [[one.left + 4, one.top + 4, 'left'], [one.right - 4, one.top + 4, 'right'], [one.left + 4, one.bottom - 4, 'left'], [one.right - 4, one.bottom - 4, 'right']];
    await mouse('mouseMoved', one.left + one.width / 2, one.bottom - 6);
    await ev(`until(() => document.querySelector('[data-nwb-bottom]').hasAttribute('data-shown'), '底栏浮出')`);
    assert.equal(await ev(`document.querySelector('[data-nwb-bottom]').hasAttribute('data-shown')`), true, '指针到底边中间：底栏浮出来');
    const bar = await ev(`(() => { const r = document.querySelector('[data-nwb-bottom]').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top }; })()`);
    zones = await ev('zones()');
    assert.ok(bar.top < one.bottom, '底栏和书页下沿是叠着的（不让开就会盖到页角）');
    assert.ok(bar.left >= zones.edges[0].box.right && bar.right <= zones.edges[1].box.left, `底栏左右让开热区（底栏 ${bar.left.toFixed(0)}–${bar.right.toFixed(0)}，热区到 ${zones.edges[0].box.right.toFixed(0)}、从 ${zones.edges[1].box.left.toFixed(0)}）`);
    for (const [x, y, side] of pageCorners) assert.equal(await hit(x, y), side, `底栏浮出时页角 (${x.toFixed(0)}, ${y.toFixed(0)}) 也抓得到`);
    await mouse('mouseMoved', one.right - 6, one.bottom - 4);
    assert.equal(await ev(`document.querySelector('[data-nwb-bottom]').hasAttribute('data-shown')`), false, '指针进了页角的热区：底栏收起');
    await shot('narrow-corner-bar');
    await mouse('mousePressed', one.right - 6, one.bottom - 4);
    await glide(one.left + 40, one.bottom - 120, 10);
    await still();
    curl = await ev('curl()');
    assert.ok(curl.mode === 'drag' && !curl.lay && curl.hinge === 'left');
    near(curl.point.x, 40, 1, '单页往后：抓住的点在指针下');
    await shot('single-forward');
    await mouse('mouseReleased', one.left + 40, one.bottom - 120, 200);
    assert.equal((await ev('book.state()')).cursor, 4, '单页：过线松手翻到下一页');
    await mouse('mouseMoved', one.left + one.width / 2, 20);
    await settled('单页往后');
    assert.deepEqual(await ev('shown()'), [4]);
    await mouse('mouseMoved', one.left + 4, one.top + 300);
    await mouse('mousePressed', one.left + 4, one.top + 300);
    await glide(one.left + 200, one.top + 300, 10);
    await still();
    curl = await ev('curl()');
    assert.ok(curl.mode === 'drag' && curl.lay, '单页往前：前一页盖回来');
    near(curl.fold.x, 200, 1, '单页往前：折线在指针下');
    near(curl.angle, 0, 2.5, '横着拖折线是竖的');
    await shot('single-backward');
    await glide(one.left + 60, one.top + 300, 6, 80);
    await mouse('mouseReleased', one.left + 60, one.top + 300, 200);
    assert.equal((await ev('curl()')).mode, 'back', '单页往前：没到线松手，退回去');
    await mouse('mouseMoved', one.left + one.width / 2, 20);
    await settled('单页往前取消');
    assert.deepEqual(await ev('shown()'), [4]);
    await mouse('mouseMoved', one.left + 4, one.top + 300);
    await mouse('mousePressed', one.left + 4, one.top + 300);
    await glide(one.left + 330, one.top + 260, 10, 40);
    await mouse('mouseReleased', one.left + 330, one.top + 260, 200);
    assert.equal((await ev('book.state()')).cursor, 3, '单页往前：过线松手翻回上一页');
    await mouse('mouseMoved', one.left + one.width / 2, 20);
    await settled('单页往前');
    assert.deepEqual(await ev('shown()'), [3]);

    /* ---------- 高分屏：一样跟手 ---------- */
    await size(1440, 962, 2);
    state = await ev('mount()');
    await ev('book.jumpTo(2)');
    const sharp = await ev(`slot('right')`);
    await mouse('mouseMoved', sharp.right - 6, sharp.top + 4);
    await mouse('mousePressed', sharp.right - 6, sharp.top + 4);
    await glide(sharp.right - 260, sharp.top + 130, 10);
    await still();
    curl = await ev('curl()');
    near(curl.point.x, sharp.width - 260, 1, '高分屏：抓住的点在指针下（x）');
    near(curl.point.y, 130, 1, '高分屏：抓住的点在指针下（y）');
    assert.ok(curl.angle < -15, '从上面的页角抓，折线往另一边斜');
    /* 这里不截图：无头 Edge 在 2 倍缩放下给这个页面截图会直接退出（没有卷页时也一样） */
    await mouse('mouseReleased', sharp.right - 260, sharp.top + 130, 200);
    const sharpRelease = await ev('JSON.stringify(curl()?.released)');
    await mouse('mouseMoved', 700, 300);
    await settled('高分屏');
    assert.equal((await ev('book.state()')).cursor, 2, '高分屏：没到线、慢慢松手，弹回 ' + sharpRelease);
    await size(1440, 962, 1);

    // 网文的行内注音也要随旧页被纸背遮住，翻过来的一面保留新页注音
    await ev('mount({}, true)');
    for (const full of [false, true]) {
      if (full) {
        const before = await ev('laidOutAt');
        const result = await browser.send('Runtime.evaluate', { userGesture: true, awaitPromise: true,
          expression: "document.querySelector('.nwb').requestFullscreen().then(() => !!document.fullscreenElement).catch(() => false)" });
        if (!result.result.value) { t.diagnostic('无头浏览器未授权网文全屏'); break; }
        await ev(`until(() => laidOutAt > ${before} && laidOutAt > resizedAt + 140, '全屏重新分页')`);
        await ev('book.ready()');
        t.diagnostic('网文全屏卷页');
      }
      const leftPage = await ev("slot('left')"), rightPage = await ev("slot('right')");
      const y = rightPage.top + rightPage.height / 2;
      await mouse('mouseMoved', rightPage.right - 6, y);
      await mouse('mousePressed', rightPage.right - 6, y);
      await glide(leftPage.left + 70, y, 12, 40);
      await still();
      const readings = await ev(require('./helpers/curl-ruby.cjs').coveredRuby('.nwb-slot > .nwb-page rt'));
      assert.ok(readings.covered > 0, '网文纸背盖住了一部分行内注音');
      assert.equal(readings.leaking, 0, '网文旧页读音没有浮在纸背上');
      assert.ok(await ev("!!document.querySelector('.page-curl-paper > .nwb-page rt')"), '纸背跟着新页的读音');
      await mouse('mouseReleased', leftPage.left + 70, y, 200);
      await settled('带注音的网文翻页');
      if (full) await ev('document.exitFullscreen()');
    }

    /* ---------- 少动画：不卷页，淡入；悬停出圆形箭头 ---------- */
    await motion('reduce');
    state = await ev('mount()');
    await ev('book.jumpTo(2)');
    zones = await ev('zones()');
    assert.ok(zones.edges.every(edge => edge.chip), '少动画时页边是圆形箭头');
    await mouse('mouseMoved', right.right + 30, middleY);
    assert.equal(await ev('layers()'), 0, '少动画时悬停不掀页角');
    await mouse('mousePressed', right.right + 30, middleY);
    await glide(right.right - 300, middleY, 6);
    assert.equal(await ev('layers()'), 0, '少动画时拖不出卷页');
    await mouse('mouseReleased', right.right + 30, middleY, 40);
    assert.equal((await ev('book.state()')).cursor, 4, '少动画时点页边照常翻页');
    assert.equal(await ev('layers()'), 0);
    await motion('no-preference');
  } finally {
    await browser?.stop().catch(() => {});
    server.close();
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch { /* Edge 还占着缓存文件 */ }
  }
});
