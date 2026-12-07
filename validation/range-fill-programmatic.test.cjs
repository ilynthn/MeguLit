// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Owner 2026-12-08: settings → 主页背景 → 光效速度 showed the thumb at 3 (max) but the crimson fill stopped near the left.
   The settings code sets range.value from script after the slider is in the page; no input event fires, so the fill kept
   the value the slider was created with. Loads the real web/range-fill.js, inserts a slider at 1 of 0.25–3, then sets
   value, min/max and the value attribute from script, and checks --v (what the track's crimson part is drawn from)
   follows each time. Headless Edge (MEGULIT_PLAYWRIGHT). */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
let chromium;
try { ({ chromium } = require(process.env.MEGULIT_PLAYWRIGHT || 'H:/MeguLit-Work/pw/node_modules/playwright-core')); } catch { console.log('SKIP range fill programmatic (no playwright-core)'); process.exit(0); }
const web = path.join(__dirname, '..', 'web');
const page = `<!doctype html><html><head><meta charset="utf-8"></head><body><main></main>
<script type="module">import './range-fill.js';window.ready=1;</script></body></html>`;
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(page); }
  const f = path.join(web, u);
  if (!f.startsWith(web)) { r.writeHead(403); return r.end(); }
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/javascript' }); r.end(d); });
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.waitForFunction(() => window.ready);
    const got = await p.evaluate(async () => {
      const tick = () => new Promise(r => setTimeout(r, 0));
      const v = el => parseFloat(el.style.getPropertyValue('--v'));
      const main = document.querySelector('main');
      main.innerHTML = '<input type="range" min="0.25" max="3" step="any" value="1">';
      const el = main.querySelector('input'); await tick();
      const out = { created: v(el) };
      el.value = '3'; out.valueProp = v(el);
      el.valueAsNumber = 0.25; out.valueAsNumber = v(el);
      el.value = '1.625'; el.max = '5'; out.maxProp = v(el);
      el.setAttribute('min', '0'); el.setAttribute('max', '10'); el.removeAttribute('value'); el.value = '10'; await tick(); out.attrs = v(el);
      return out;
    });
    const near = (a, b, label) => assert.ok(Math.abs(a - b) < 0.5, `${label}: --v ${a}% expected ${b}%`);
    near(got.created, (1 - 0.25) / 2.75 * 100, 'created at 1');
    near(got.valueProp, 100, 'value set to max from script');
    near(got.valueAsNumber, 0, 'valueAsNumber set to min');
    near(got.maxProp, (1.625 - 0.25) / 4.75 * 100, 'max raised from script');
    near(got.attrs, 100, 'min/max attributes changed');
    console.log('ok range fill follows programmatic value/min/max', JSON.stringify(got));
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
