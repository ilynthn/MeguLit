// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 a D3D11 game nobody calibrated: a line on two rows comes with a newline of its own, and the game's rows are known too. The
   newline (kept by gal.js for lines that carry one) and the game's row break both broke, so the rows stood three apart and the first one
   was pushed out of the text box, over the name. Headless Edge; skipped without playwright-core. */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP row break and newline (no playwright-core)'); process.exit(0); }
const modules = path.join(__dirname, '..', 'web', 'reader', 'modules'), code = fs.readFileSync(process.env.MEGULIT_TEXT_PLACE || path.join(modules, 'text-place.js'), 'utf8');
const keep = /body\.megulit-gal-bound \.sentence-window \.sentence-text\[data-megulit-native-breaks\] \{[^}]*\}/.exec(fs.readFileSync(path.join(modules, 'gal.js'), 'utf8'))[0];
const html = `<!doctype html><html><head><meta charset="utf-8"><style>.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px;height:150px}
.sentence-text{font-size:30px;line-height:1.5}.megulit-cn-row{display:block;font-size:26px}${keep}</style></head><body class="megulit-gal-bound"><main><div class="sentence-window megulit-hook-reader">
<div class="sentence-text" data-megulit-native-breaks></div><div class="megulit-cn-row">译文</div></div></main><script>window.__megulitChinese={};</script></body></html>`;
const ROWS = ['ひどい怪我をしてるんです。', 'だからまだ動いちゃ駄目です。'];
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    const r = await page.evaluate(async ROWS => {
      const b = window.__megulitChinese, s = document.querySelector('.sentence-text'), shown = ROWS.join('\n');
      b.galLayoutInfo = () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720 }); b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
      s.dataset.sequence = '1'; s.replaceChildren(...[...shown].map(c => { const t = document.createElement('span'); t.className = 'char-token'; t.textContent = c; return t; }));
      b.textPlace({ text: ROWS.join(''), client: [1280, 720], rects: ROWS.flatMap((row, k) => [...row].map((c, i) => [340 + i * 30, 450 + k * 40, 32, 32])) });
      await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
      const tops = [...document.querySelectorAll('.sentence-text .char-token')].filter(t => t.textContent.trim()).map(t => t.getBoundingClientRect().top);
      return { anchored: document.body.classList.contains('megulit-anchored'), breaks: document.querySelectorAll('br.megulit-row-br').length, pitch: tops.at(-1) - tops[0], line: parseFloat(getComputedStyle(s).lineHeight) };
    }, ROWS);
    assert.ok(r.anchored && r.breaks === 1, JSON.stringify(r));
    assert.ok(r.pitch > 0 && r.pitch < r.line * 1.5, 'the second row stands right under the first: ' + JSON.stringify(r));
    console.log('ok row break and newline');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
