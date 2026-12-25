// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 うたわれるもの: the drawing layer reported the game's letters in 32 px cells at y 550 and the reader's 34 px letters stood 11 px
   under them: the top of the font's line (49 px) was put on the top of the cell. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const code = fs.readFileSync(process.env.MEGULIT_TEXT_PLACE || path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
let chromium = null;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP letter middle in the browser (no playwright-core)'); }

test('letters stand on the middle of the game\'s row, whatever space their font has above them', { skip: !chromium }, async t => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:900px}.sentence-text{line-height:1.5}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row">译文</div></div></main><script>window.__megulitChinese={};</script></body></html>`);
  await page.addScriptTag({ content: code });
  const show = (engine, font, px, h, text = '口口口口') => page.evaluate(async ([engine, font, px, h, text]) => {
    const b = window.__megulitChinese, s = document.querySelector('.sentence-text'); s.dataset.sequence = String(Math.random());
    b.galPreferences = () => ({}); b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
    s.style.fontFamily = font; s.style.fontSize = px + 'px';
    s.replaceChildren(...[...text].map(c => { const n = document.createElement('span'); n.className = 'char-token'; n.textContent = c; return n; }));
    b.textPlace({ text, engine, client: [1280, 720], rects: [...text].map((_, i) => [370 + i * 30, 550, h, h]) });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const tok = document.querySelector('.char-token'), r = tok.getBoundingClientRect(), g = document.createElement('canvas').getContext('2d');
    g.font = px + 'px ' + getComputedStyle(tok).fontFamily; const m = g.measureText(text[0]), base = r.top + r.height * m.fontBoundingBoxAscent / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
    return { ink: base - (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, top: r.top };
  }, [engine, font, px, h, text]);
  for (const font of ['"Yu Gothic"', 'Meiryo', '"MS Gothic"']) for (const px of [28, 34]) {
    const r = await show('gpu', font, px, 32);
    assert.ok(Math.abs(r.ink - 566) <= 3, font + ' ' + px + ' px: the middle of the letter at ' + r.ink.toFixed(1) + ', the game\'s at 566');
  }
  const other = await show('kirikiri', 'Meiryo', 34, 32);
  assert.ok(Math.abs(other.top - 550) <= 1, 'an engine that reports its own places keeps its rule: ' + other.top);
});
