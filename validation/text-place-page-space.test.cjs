// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 いろとりどりのセカイ 体験版（五彩斑斓的世界）：「夢？　……」这种句中有全角空格的行，引擎给空格也报了位置；阅读层自己的句子里没有
   空格，两边对不上，这一句就停在上一页的位置。断言：每个字都画在引擎给它的位置，空格后面的字也不例外。 */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP text-place page space (no playwright-core)'); process.exit(0); }
const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:800px;height:150px}
.megulit-cn-row{display:block}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row">译文</div></div></main>
<script>window.__megulitChinese={};</script></body></html>`;
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    await page.evaluate(() => { const b = window.__megulitChinese; b.galPreferences = () => ({}); b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720 }); b.textPlaceMode({ on: true }); b.textPlaceAnchor(true); });
    const lefts = async (id, text, x, y) => {
      await page.evaluate(([id, text, x, y]) => {
        document.querySelector('.sentence-text').innerHTML = [...text].filter(c => c !== '　').map(c => `<span class="char-token">${c}</span>`).join('');
        window.__megulitChinese.textPlacePage({ awake: true, armed: true, engineRows: true, client: [1280, 720], lines: [{ id, text, rects: [...text].map((c, i) => [x + i * 30, y, 30, 30]) }] });
      }, [id, text, x, y]);
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      return page.evaluate(() => [...document.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token')].map(t => { const r = t.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
    };
    const near = (got, want, why) => { assert.equal(got.length, want.length, why); got.forEach(([x, y], i) => assert.ok(Math.abs(x - want[i][0]) <= 3 && Math.abs(y - want[i][1]) <= 3, `${why}: 第 ${i + 1} 个字在 ${x},${y}，应在 ${want[i]}`)); };
    near(await lefts('fvp:1', '朝になった', 200, 520), [0, 1, 2, 3, 4].map(i => [200 + i * 30, 520]), '没有空格的一句');
    near(await lefts('fvp:2', '夢？　空だ', 320, 460), [0, 1, 3, 4].map(i => [320 + i * 30, 460]), '下一页，句中有全角空格');
    console.log('ok text-place page space');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
