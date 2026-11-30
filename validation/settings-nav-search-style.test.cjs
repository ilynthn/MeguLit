// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 设置页（11-30 店主：左侧菜单字太小太丑 搜索栏点上去金色焦点框巨丑）
   用首页真实加载的全部样式表渲染设置页的左侧菜单和搜索栏：分组标题和子项字号够大，
   搜索栏用鼠标或键盘聚焦都没有金色 outline。Headless Edge (MEGULIT_PLAYWRIGHT). */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
let chromium;
try { ({ chromium } = require(process.env.MEGULIT_PLAYWRIGHT || 'H:/MeguLit-Work/pw/node_modules/playwright-core')); } catch { console.log('SKIP settings nav/search style (no playwright-core)'); process.exit(0); }
const web = path.join(__dirname, '..', 'web');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const harness = () => {
  const links = (fs.readFileSync(path.join(web, 'index.html'), 'utf8').match(/<link rel="stylesheet"[^>]*>/g) || []).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">${links}</head><body>
<main id="main" class="main"><div class="settings-layout">
<nav class="settings-nav"><details class="settings-category" open data-category="general"><summary>外观与主页</summary>
<div class="settings-category-items"><button class="active" data-section="general">常规与外观</button><button data-section="bg">主页背景</button></div></details></nav>
<div class="settings-content"><input class="settings-search" type="search" placeholder="搜索全部设置"></div>
</div></main></body></html>`;
};
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(harness()); }
  const f = path.join(web, u);
  if (!f.startsWith(web)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
});
const ring = el => { const s = getComputedStyle(el); return { outline: s.outlineStyle === 'none' ? 'none' : `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`, shadow: s.boxShadow }; };
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForLoadState('load');
    const size = sel => page.$eval(sel, el => parseFloat(getComputedStyle(el).fontSize));
    const summary = await size('.settings-category>summary'), item = await size('.settings-category-items>button');
    assert.ok(summary >= 14, `左侧分组标题只有 ${summary}px`);
    assert.ok(item >= 14, `左侧子项只有 ${item}px`);
    await page.click('.settings-search');
    const mouse = await page.$eval('.settings-search', ring);
    assert.strictEqual(mouse.outline, 'none', `鼠标点搜索栏出现焦点框 ${mouse.outline}`);
    await page.$eval('.settings-search', el => el.blur());
    await page.focus('.settings-category-items>button:last-child');
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => document.activeElement.className);
    assert.match(focused, /settings-search/);
    const key = await page.$eval('.settings-search', ring);
    assert.strictEqual(key.outline, 'none', `键盘切到搜索栏出现焦点框 ${key.outline}`);
    assert.strictEqual(key.shadow, 'none', `键盘切到搜索栏出现外发光 ${key.shadow}`);
    console.log('ok settings nav/search style', summary, item);
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
