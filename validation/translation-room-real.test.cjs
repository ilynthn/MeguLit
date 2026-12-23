// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner's second recording, 千恋＊万花 中文版, window almost the whole screen, real numbers from its log: client 1535x863 at y 135,
   first box 374,707,31,31, one Japanese row): the translation went under the window onto the taskbar and off the screen while the
   gap slider moved between -19 and -28. With room under its Japanese inside the box it stays there for every gap, and is always
   whole on the screen. Headless Edge; skipped without playwright-core. */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP translation gap slider (no playwright-core)'); process.exit(0); }
const code = fs.readFileSync(process.env.MEGULIT_TEXT_PLACE || path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const text = 'あっ、はい、なんですか？';
const tokens = [...text].map(c => `<span class="char-token">${c}</span>`).join('');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>:root{--gap:0px}
.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px;height:150px}
.sentence-text{font-size:30px}.megulit-cn-row{display:block;font-size:26px;width:1000px;margin-top:var(--gap)!important}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${tokens}</div><div class="megulit-cn-row">啊，不好意思。怎么了？</div></div></main>
<script>window.__megulitChinese={};</script></body></html>`;
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    const n = [...text].length;
    await page.evaluate(() => { const b = window.__megulitChinese; b.galPreferences = () => ({ translationAutoShrink: false }); b.galLayoutInfo = () => ({ clientX: 192, clientY: 92, clientWidth: 1535, clientHeight: 863, workBottom: 1032 }); b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); });
    const at = gap => page.evaluate(([n, gap]) => { document.documentElement.style.setProperty('--gap', gap + 'px');
      const rects = []; for (let i = 0; i < n; i++) rects.push([374 + i * 31, 707, 31, 31]);
      if (!window.__placed) { window.__placed = true; window.__megulitChinese.textPlace({ text: document.querySelector('.sentence-text').textContent, client: [1535, 863], rects }); } else dispatchEvent(new Event('resize')); /* a slider re-lays out the same line, it does not deliver it again */
      return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => { const lastRow = () => { const all = [...document.querySelectorAll('.char-token')].map(t => t.getBoundingClientRect()), low = Math.max(...all.map(r => r.bottom)); return all.filter(r => r.bottom > low - 4); }, s = document.querySelector('.sentence-text').getBoundingClientRect(), c = document.querySelector('.megulit-cn-row'), cr = c.getBoundingClientRect(), pad = 0;
        res({ gap, jpTop: Math.round(s.top), jpBottom: Math.round(s.bottom), cnTop: Math.round(cr.top + pad), cnBottom: Math.round(cr.bottom), cnLeft: Math.round(cr.left), jpEnd: Math.max(...lastRow().map(r => r.right)), rowTop: Math.min(...lastRow().map(r => r.top)), size: parseFloat(getComputedStyle(c).fontSize) }); }))); }, [n, gap]);
    const sweep = []; for (let g = -28; g <= 40; g += 1) sweep.push(await at(g)); for (let g = 40; g >= -28; g -= 3) sweep.push(await at(g));
    const strip = 955 - 31 * 1.5, under = m => m.cnLeft < m.jpEnd;
    for (const m of sweep) {
      const seen = JSON.stringify(m);
      assert.strictEqual(m.size, 26, 'size kept ' + seen);
      assert.ok(m.cnTop >= 92 && m.cnBottom > m.cnTop && m.cnBottom <= strip + 1, 'inside and clear of buttons ' + seen);
      if (under(m)) assert.ok(Math.abs(m.cnTop - Math.min(m.jpBottom + m.gap, strip - (m.cnBottom - m.cnTop))) <= 6, 'under at the set gap, or as far down as there is room ' + seen);
      else assert.ok(m.jpBottom + (m.cnBottom - m.cnTop) > strip - 6, 'beside its last row only without room below ' + seen);
      assert.ok(m.cnBottom > m.rowTop && m.cnTop > m.rowTop - 8, 'never above its last row ' + seen);
      if (m.gap <= 0) assert.ok(under(m), 'negative slider range stays under the Japanese ' + seen);
    }
    /* MeguLit's surface ends 6 px under the game window (it spans the reader and the game, not the desktop): nothing past it is seen */
    await page.setViewportSize({ width: 1920, height: 961 });
    for (let g = -28; g <= 40; g += 4) { const m = await at(g); assert.ok(m.cnTop >= 92 && m.cnBottom <= strip + 1, 'whole on the surface ' + JSON.stringify(m)); }
    console.log('ok translation room real: ' + sweep.length + ' gaps');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
