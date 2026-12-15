// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 全站网格审计第 8 条：书架小说阅读器（EPUB）的版心四边一样宽（上下 26、左右 92），下边和上边一样大，
   关闭按钮贴着正文右缘。改成 Van de Graaf 的屏幕版（单位 16）：上 48、下 96、外 64，双页时两页各留内边 32（中缝 64），
   每栏最多约 36 字（宽屏多出来的给外边），行高落在 4px 网格上，关闭按钮在外边距里。
   这里在无头 Edge 里打开真实的 novel-reader.js，量书页的边距、中缝、栏宽、行高和按钮位置。
   MEGULIT_SHOTS=<目录> 时存截图给 PR 用。 */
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
<style>body{margin:0}#host{height:100vh}body [hidden]{display:none!important}</style><div id="host"></div><script type="module">
import { openReader } from '/novel-reader.js';
const host = document.getElementById('host');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const w = new Proxy({}, { get: (_x, k) => k === 'chapters' ? n => n : String(k) });
const text = Array.from({ length: 40 }, (_, i) => '放課後の図書館は、昼間とはまるで別の場所のようだった。窓の外では夕日が静かに沈んでいき、古い本の匂いがゆっくりと広がっていく。' + i);
const api = async action => {
  if (action === 'novel_detail') return { book: { languages: 'zh', chapterCount: 1, title: '図書館' } };
  if (action === 'novel_bookmarks') return [];
  if (action === 'novel_chapter') return { idx: 0, title: '第一章', paragraphs: text };
  return {};
};
window.mount = async prefs => {
  await window.reader?.exit();
  localStorage.setItem('megulit-novel-reader', JSON.stringify(prefs));
  window.reader = await openReader(host, { api, esc, w, id: 'margins', toast() {}, onExit: () => host.replaceChildren() });
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
};
window.geometry = () => {
  const root = document.querySelector('.novel-reader'), stage = root.querySelector('.nr-stage'), body = root.querySelector('.nr-body');
  const style = getComputedStyle(stage), box = stage.getBoundingClientRect(), exit = root.querySelector('.nr-exit-trigger').getBoundingClientRect();
  const p = body.querySelector('p');
  return { width: box.width, height: box.height, top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom), left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight),
    gap: parseFloat(body.style.columnGap), column: parseFloat(body.style.columnWidth), size: parseFloat(getComputedStyle(p).fontSize), lineHeight: parseFloat(getComputedStyle(p).lineHeight),
    spread: root.dataset.spread, exitLeft: exit.left, exitRight: exit.right, viewportRight: box.right };
};
window.done = true;
</script>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page); return; }
  const file = path.join(web, path.normalize(decodeURIComponent(url.pathname)));
  if (!file.startsWith(web + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
  const type = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(file)] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});

test('小说阅读器版心：上 48 下 96 外 64、中缝 64，每栏不超过约 36 字，行高在 4px 网格上，关闭按钮不压正文', { skip: !edgeInstalled && 'Edge not installed', timeout: 120000 }, async () => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'novel-reader-margins-'));
  let browser;
  try {
    await listenWeb(server);
    browser = await startEdge(path.join(temp, 'edge'));
    const ev = expression => browser.evaluate(expression);
    const size = (width, height) => browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const shot = async name => {
      if (!shots) return;
      fs.mkdirSync(shots, { recursive: true });
      const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(data, 'base64'));
    };
    await size(1536, 805);
    /* 2026-12-15 (CI #2307)：页面的模块在忙的 runner 上加载得慢时，原来的有限次轮询直接放行，接着调用还没定义的 mount。
       模块（内联的也一样）在 DOMContentLoaded 之前跑完：等它和模块本身，不靠猜时长 */
    await openReaderFixture(browser, `http://127.0.0.1:${server.address().port}/`);
    assert.equal(await ev('window.done === true'), true, '测试页的模块没有跑完');

    /* 审计时的窗口（书页 1536 × 805）、默认字号：双页 */
    await ev(`mount({ spread: 'auto' })`);
    let g = await ev('geometry()');
    await shot('margins-1536');
    assert.equal(g.spread, 'double');
    assert.deepEqual([g.top, g.bottom, g.left, g.right, g.gap], [48, 96, 64, 64, 64], '上 48、下 96、外 64、中缝 64（两页各留内边 32）');
    assert.equal(g.column, (g.width - 2 * 64 - 64) / 2, '两栏等宽，正好填满版心');
    const chars = g.column / g.size;
    assert.ok(chars >= 30 && chars <= 36, `每栏约 ${chars.toFixed(1)} 字，在 30–36 字之间`);
    assert.ok(Math.abs(g.lineHeight - Math.round(g.lineHeight / 4) * 4) < 0.01, `行高 ${g.lineHeight}px 是 4 的倍数`);
    assert.ok(g.exitLeft >= g.viewportRight - g.right && g.viewportRight - g.exitRight === 16, '关闭按钮在右外边距里、距右缘 16，不压在正文上');

    /* 宽屏：每栏封顶约 36 字，多出来的宽度加到外边，左右对称 */
    await size(1920, 1000);
    await ev(`mount({ spread: 'auto' })`);
    g = await ev('geometry()');
    await shot('margins-1920');
    assert.equal(g.column, 36 * g.size, '宽屏每栏封顶 36 字');
    assert.ok(g.left > 64 && Math.abs(g.left - g.right) <= 1, '多出来的宽度平分到左右外边');
    assert.deepEqual([g.top, g.bottom, g.gap], [48, 96, 64]);

    /* 单页：一栏居中，左右相等，同样封顶 36 字 */
    await ev(`mount({ spread: 'single' })`);
    g = await ev('geometry()');
    assert.equal(g.spread, 'single');
    assert.ok(g.column <= 36 * g.size && Math.abs(g.left - g.right) <= 1, '单页一栏居中、不超过 36 字');

    /* 窗口矮：上下按比例收，下边仍是上边的两倍，都在 4px 网格上 */
    await size(1280, 640);
    await ev(`mount({ spread: 'auto' })`);
    g = await ev('geometry()');
    assert.ok(g.top < 48 && g.top % 4 === 0 && g.bottom === g.top * 2, `矮窗口上 ${g.top}、下 ${g.bottom}`);
  } finally {
    await browser?.stop();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
});
