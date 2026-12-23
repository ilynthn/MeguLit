// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner's third recording, 千恋＊万花 中文版, real numbers from its log: client 1535x863 at y 102, a speaker row 【運転手】 and one
   line, 「先生您醒醒」 under them; he dragged 原文与译文间距 around -24..-26): the translation jumped between the box's free third row and
   below the window. Keep the gap while there is room for it, stop at the button strip
   when there is not (2026-12-23), and take the rest of the last row only where no row fits under the line at all. */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP translation gap slider (no playwright-core)'); process.exit(0); }
const code = fs.readFileSync(process.env.MEGULIT_TEXT_PLACE || path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const text = '【運転手】「お客さんってば」';
const tokens = [...text].map(c => `<span class="char-token">${c}</span>`).join('');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>:root{--gap:0px}
.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px;height:150px}
.sentence-text{font-size:30px}.megulit-cn-row{display:block;font-size:26px;width:1000px;margin-top:var(--gap)!important}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${tokens}</div><div class="megulit-cn-row">「先生您醒醒」</div></div></main>
<script>window.__megulitChinese={};</script></body></html>`;
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    const n = [...text].length;
    await page.evaluate(() => { const b = window.__megulitChinese; b.galPreferences = () => ({ translationAutoShrink: false }); b.galLayoutInfo = () => ({ clientX: 192, clientY: 102, clientWidth: 1535, clientHeight: 863, workBottom: 1032 }); b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); });
    const at = (gap, low = 0) => page.evaluate(([n, gap, low]) => { document.documentElement.style.setProperty('--gap', gap + 'px');
      const rects = []; for (let i = 0; i < n; i++) rects.push(i < 5 ? [374 + i * 31, 707 + low, 31, 31] : [374 + (i - 5) * 31, 747 + low, 31, 31]);
      if (window.__placed !== low) { window.__placed = low; window.__megulitChinese.textPlace({ text: document.querySelector('.sentence-text').textContent, client: [1535, 863], rects }); } else dispatchEvent(new Event('resize')); /* a slider re-lays out the same line, it does not deliver it again */
      return new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => { const lastRow = () => { const all = [...document.querySelectorAll('.char-token')].map(t => t.getBoundingClientRect()), low = Math.max(...all.map(r => r.bottom)); return all.filter(r => r.bottom > low - 4); }, s = document.querySelector('.sentence-text').getBoundingClientRect(), c = document.querySelector('.megulit-cn-row'), cr = c.getBoundingClientRect(), pad = 0;
        res({ gap, jpTop: Math.round(s.top), jpBottom: Math.round(s.bottom), cnTop: Math.round(cr.top + pad), cnBottom: Math.round(cr.bottom), cnLeft: Math.round(cr.left), jpEnd: Math.max(...lastRow().map(r => r.right)), rowTop: Math.min(...lastRow().map(r => r.top)), size: parseFloat(getComputedStyle(c).fontSize) }); }))); }, [n, gap, low]);
    const sweep = []; for (let g = -30; g <= 40; g++) sweep.push(await at(g)); for (let g = 40; g >= -30; g--) sweep.push(await at(g));
    const strip = 965 - 31 * 1.5, under = m => m.cnLeft < m.jpEnd;
    for (const m of sweep) {
      const seen = JSON.stringify(m);
      assert.strictEqual(m.size, 26, 'size kept ' + seen);
      assert.ok(m.cnTop >= 102 && m.cnBottom > m.cnTop && m.cnBottom <= strip + 1, 'inside and clear of buttons ' + seen);
      if (under(m)) assert.ok(Math.abs(m.cnTop - Math.min(m.jpBottom + m.gap, strip - (m.cnBottom - m.cnTop))) <= 6, 'under at the set gap, or as far down as there is room ' + seen);
      else assert.ok(m.jpBottom + (m.cnBottom - m.cnTop) > strip - 6, 'beside its last row only without room below ' + seen);
      assert.ok(m.cnBottom > m.rowTop && m.cnTop > m.rowTop - 8, 'never above its last row ' + seen);
      if (m.gap <= -19) assert.ok(under(m), 'recorded slider range stays under the Japanese ' + seen);
    }
    const switches = sweep.filter((m, i) => i && under(m) !== under(sweep[i - 1])).length;
    /* how tall a row is depends on the machine's font. Where one fits right under the line, no gap sends the translation away;
       where it only fits with a negative gap, it leaves once as the gap grows and comes back once */
    const fits = sweep[0].jpBottom + (sweep[0].cnBottom - sweep[0].cnTop) <= strip;
    assert.strictEqual(switches, fits ? 0 : 2, 'one switch each way, none where a row fits under the line ' + JSON.stringify(sweep.map(m => [m.gap, m.cnTop])));
    for (let i = 1; i < sweep.length; i++) {
      /* 2026-12-23: a gap with no room left stops at the strip instead of sending the translation elsewhere, so a step of the
         slider moves it by the step, or by what is left to the strip */
      const a = sweep[i - 1], b = sweep[i], want = m => Math.min(m.jpBottom + m.gap, strip - (m.cnBottom - m.cnTop));
      if (under(a) && under(b)) assert.ok(Math.abs((b.cnTop - a.cnTop) - (want(b) - want(a))) <= 1, 'continuous ' + JSON.stringify([a, b]));
    }
    /* the same line lower: not one row fits under it, whatever the gap */
    for (const g of [-30, 0, 40]) {
      const m = await at(g, 40), seen = JSON.stringify(m);
      assert.ok(!under(m), 'no row under the line: the rest of its last row ' + seen);
      assert.ok(m.cnBottom > m.rowTop && m.cnTop > m.rowTop - 8 && m.cnBottom <= 965, 'beside its last row, in the game ' + seen);
    }
    console.log('ok translation-room-multi: switches ' + switches);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
