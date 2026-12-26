// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner's recording, windowed 千恋＊万花 中文版): two Japanese rows low in the game's box, a one-row translation, the game's
   button strip under the box, room on the monitor below the window. Dragging 原文与译文间距 made the translation jump between right
   under its Japanese and below the window. Stay under while a row fits, then take the rest of its last row (2026-12-23).
   A full sweep crosses the boundary once in each direction. */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP translation gap slider (no playwright-core)'); process.exit(0); }
const code = fs.readFileSync(process.env.MEGULIT_TEXT_PLACE || path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const text = 'ですからね……奥まで行くのは勘弁してくださいよ、お客さん';
const tokens = [...text].map(c => `<span class="char-token">${c}</span>`).join('');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>:root{--gap:0px}
.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px;height:150px}
.sentence-text{font-size:32px}.megulit-cn-row{display:block;font-size:26px;width:1000px;padding-top:var(--gap)}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${tokens}</div><div class="megulit-cn-row">所以……可不可以不进里面？</div></div></main>
<script>window.__megulitChinese={};</script></body></html>`;
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    const n = [...text].length;
    await page.evaluate(() => { const b = window.__megulitChinese; b.galPreferences = () => ({ translationAutoShrink: false,translationAutoPlace:true }); b.galLayoutInfo = () => ({ clientX: 220, clientY: 140, clientWidth: 1280, clientHeight: 720, workBottom: 1040 }); b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); });
    const at = gap => page.evaluate(([n, gap]) => { document.documentElement.style.setProperty('--gap', gap + 'px');
      const rects = []; for (let i = 0; i < n; i++) { const r = i < 20 ? 0 : 1; rects.push([80 + (i - r * 20) * 32, 500 + r * 40, 32, 32]); }
      if (!window.__placed) { window.__placed = true; window.__megulitChinese.textPlace({ text: document.querySelector('.sentence-text').textContent, client: [1280, 720], rects }); } else dispatchEvent(new Event('resize')); /* a slider re-lays out the same line, it does not deliver it again */
      return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => { const lastRow = () => { const all = [...document.querySelectorAll('.char-token')].map(t => t.getBoundingClientRect()), low = Math.max(...all.map(r => r.bottom)); return all.filter(r => r.bottom > low - 4); }, s = document.querySelector('.sentence-text').getBoundingClientRect(), c = document.querySelector('.megulit-cn-row'), cr = c.getBoundingClientRect(), pad = parseFloat(getComputedStyle(c).paddingTop) || 0;
        res({ gap, jpTop: Math.round(s.top), jpBottom: Math.round(s.bottom), cnTop: Math.round(cr.top + pad), cnBottom: Math.round(cr.bottom), cnLeft: Math.round(cr.left), jpEnd: Math.max(...lastRow().map(r => r.right)), rowTop: Math.min(...lastRow().map(r => r.top)), size: parseFloat(getComputedStyle(c).fontSize) }); }))); }, [n, gap]);
    const sweep = []; for (let g = 0; g <= 80; g += 2) sweep.push(await at(g)); for (let g = 80; g >= 0; g -= 2) sweep.push(await at(g));
    const strip = 860 - 32 * 1.5, under = m => m.cnLeft < m.jpEnd;
    for (const m of sweep) {
      const seen = JSON.stringify(m);
      assert.strictEqual(m.size, 26, 'size kept ' + seen);
      assert.ok(m.cnTop >= 140 && m.cnBottom > m.cnTop && m.cnBottom <= strip + 1, 'inside and clear of buttons ' + seen);
      if (under(m)) assert.ok(Math.abs(m.cnTop - Math.min(m.jpBottom + m.gap, strip - (m.cnBottom - m.cnTop))) <= 6, 'under at the set gap, or as far down as there is room ' + seen);
      else assert.ok(m.jpBottom + m.gap + (m.cnBottom - m.cnTop) > strip - 6, 'beside its last row only without room below ' + seen);
      assert.ok(m.cnBottom > m.rowTop && m.cnTop > m.rowTop - 8, 'never above its last row ' + seen);
    }
    const switches = sweep.filter((m, i) => i && under(m) !== under(sweep[i - 1])).length;
    assert.strictEqual(switches, 2, 'one switch each way ' + JSON.stringify(sweep.map(m => [m.gap, m.cnTop])));
    for (let i = 1; i < sweep.length; i++) {
      /* 2026-12-23: a gap with no room left stops at the strip instead of sending the translation elsewhere, so a step of the
         slider moves it by the step, or by what is left to the strip */
      const a = sweep[i - 1], b = sweep[i], want = m => Math.min(m.jpBottom + m.gap, strip - (m.cnBottom - m.cnTop));
      if (under(a) && under(b)) assert.ok(Math.abs((b.cnTop - a.cnTop) - (want(b) - want(a))) <= 1, 'continuous ' + JSON.stringify([a, b]));
    }
    // Repeated changes within either side of the boundary must not switch sides.
    const threshold = sweep.find(m => !under(m)).gap;
    for (const delta of [-4, 0]) for (let i = 0; i < 10; i++) {
      const m = await at(threshold + delta + (i % 2) * 2);
      assert.strictEqual(under(m), delta < 0, 'stable at a repeated gap ' + JSON.stringify(m));
    }
    console.log('ok translation-gap-slider: switches ' + switches);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
