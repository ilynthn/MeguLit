// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 首页封面光效看不见（11-30）：.grimoire-glow .ember 的高度写 var(--h,60vh)，而 unify.css 用 @property 全局注册了 --h
   （初始值 0%），注册过的变量永远有值，后备的 60vh 不生效，光效高度为 0。
   用首页真实加载的全部样式表渲染光效，量六个 ember 的实际高度。Headless Edge (MEGULIT_PLAYWRIGHT). */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
let chromium;
try { ({ chromium } = require(process.env.MEGULIT_PLAYWRIGHT || 'H:/MeguLit-Work/pw/node_modules/playwright-core')); } catch { console.log('SKIP home glow height (no playwright-core)'); process.exit(0); }
const web = path.join(__dirname, '..', 'web');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const harness = () => {
  const links = (fs.readFileSync(path.join(web, 'index.html'), 'utf8').match(/<link rel="stylesheet"[^>]*>/g) || []).join('');
  const embers = Array.from({ length: 6 }, (_, i) => `<div class="ember" style="--c:#4aa3df;--w:40vw;left:${8 + i * 16.8}%"></div>`).join('');
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">${links}</head><body><div class="grimoire-glow ready">${embers}</div></body></html>`;
};
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(harness()); }
  const f = path.join(web, u);
  if (!f.startsWith(web)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForLoadState('load');
    const heights = await page.$$eval('.grimoire-glow .ember', els => els.map(e => e.getBoundingClientRect().height));
    assert.strictEqual(heights.length, 6);
    for (const h of heights) assert.ok(h >= 900 * 0.3, `首页光效高度只有 ${h}px，看不见（应约为视口高度的 60%）`);
    console.log('ok home glow height', heights.map(Math.round).join(','));
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
