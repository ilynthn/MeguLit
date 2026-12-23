// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 Tokyo Pandora Gate (東京パンドラゲート), RPG Maker MV, a game nobody calibrated: a two-row line the game drew in its
   message window was placed on its own rows, and no translation ever came for it (the line before it got one only once the next
   line was shown). Each placement pass took the game's row breaks (br.megulit-row-br) out and put them back, text-place.js's
   own observer took that for a new layout and placed the line again on the next frame, about 60 times a second, and inject.js
   (which watches the sentence too) kept putting off the line's translation request, 220 ms at a time, for good.
   The real reader modules in headless Edge (skipped without playwright-core): a placed two-row line settles, and its
   translation is asked for. */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP row-break-settles (no playwright-core)'); process.exit(0); }
const modules = ['typewriter.js', 'line-once.js', 'inject.js', 'hook-reader.js', 'interaction.js', 'text-place.js'].map(n => fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', n), 'utf8'));
const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}.sentence-window{position:fixed;left:100px;bottom:20px;width:1200px;height:150px}.sentence-text{font-size:32px}</style></head><body class="megulit-gal-bound">
<div class="sentence-window"><div class="sentence-text"></div></div>
<script>window.__requests=[];window.__megulitTranslateRequest=s=>{const m=JSON.parse(s);if(m.text&&m.id)window.__requests.push(m);};</script></body></html>`;
const LINE = 'こ、これは・・・。まさか、本当に存在したとは・・・。';
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.route('http://megulit.test/', route => route.fulfill({ contentType: 'text/html', body: html }));
    await page.goto('http://megulit.test/');
    for (const [i, content] of modules.entries()) { await page.addScriptTag({ content }); if (i === 2) await page.evaluate(() => { const b = window.__megulitChinese; b.galStatus = () => {}; b.options = () => ({}); }); }
    const r = await page.evaluate(async LINE => {
      const b = window.__megulitChinese, sleep = ms => new Promise(f => setTimeout(f, ms));
      window.MeguLitTypewriter.configure({ enabled: false });
      b.textPlaceMode({ on: true }); b.textPlaceAnchor(true);
      b.galStatus({ hookActive: true, hookSource: LINE, hookSequence: 13 });
      /* the game's rows: 「こ、これは・・・。」 at y 562, the rest at y 602 (32 px glyphs, client 1280x720) */
      const cs = [...LINE], rects = cs.map((c, i) => i < 9 ? [266 + i * 32, 562, 32, 32] : [266 + (i - 9) * 32, 602, 32, 32]);
      b.textPlace({ text: LINE, client: [1280, 720], rects });
      /* until the line is placed, its translation asked for and nothing has moved for half a second: a busy machine paints it a second late */
      const state = () => { const at = [...document.querySelectorAll('.sentence-text .char-token')].map(t => { const q = t.getBoundingClientRect(); return [q.left, q.top].map(Math.round); });
        return JSON.stringify([document.body.classList.contains('megulit-anchored'), window.__requests.length, at]); };
      for (let last = '', since = performance.now(), end = since + 15000; performance.now() < end; await sleep(50)) {
        const now = state();
        if (now !== last) { last = now; since = performance.now(); }
        else if (performance.now() - since >= 500 && document.body.classList.contains('megulit-anchored') && window.__requests.length) break;
      }
      let churn = 0;
      const o = new MutationObserver(rs => { for (const x of rs) for (const n of [...x.addedNodes, ...x.removedNodes]) if (n.nodeName === 'BR') churn++; });
      o.observe(document.documentElement, { subtree: true, childList: true });
      await sleep(600); o.disconnect();
      return { asked: window.__requests.filter(m => m.text === LINE).length, breaks: document.querySelectorAll('.sentence-text br.megulit-row-br').length,
        anchored: document.body.classList.contains('megulit-anchored'), churn };
    }, LINE);
    assert.strictEqual(r.anchored, true, 'the line is placed on the game\'s rows: ' + JSON.stringify(r));
    assert.strictEqual(r.breaks, 1, 'the game\'s row break stays: ' + JSON.stringify(r));
    assert.strictEqual(r.churn, 0, 'a placed line settles; its row breaks are not taken out and put back every frame: ' + JSON.stringify(r));
    assert.strictEqual(r.asked, 1, 'the two-row line\'s translation is asked for: ' + JSON.stringify(r));
    console.log('row-break-settles: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
