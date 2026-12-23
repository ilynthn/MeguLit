// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 cloud run of a TyranoScript game: the first typed character stood by itself on the screen (over the open dialogue log) long
   after its sentence had come. The typed-so-far text is drawn in place until the sentence arrives; the layer was not drawn again when
   the reader took the sentence over, since nothing in the placement had changed. The real module in headless Edge. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
let chromium; try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}
const code = fs.readFileSync(path.join(__dirname, '../web/reader/modules/text-place.js'), 'utf8');
test('the typed prefix goes when the reader has the sentence', { skip: !chromium, timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.setContent('<!doctype html><meta charset="utf-8"><style>.sentence-window{position:fixed;left:100px;bottom:20px;width:700px;height:150px}</style><main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row"></div></div></main><script>window.__megulitChinese={}</script>');
    await page.addScriptTag({ content: code });
    const place = text => page.evaluate(text => window.__megulitChinese.textPlace({ id: 'web:1', text, client: [960, 640], rects: [...text].map((c, i) => [230 + i * 22, 436, 22, 25]) }), text);
    const extra = () => page.evaluate(() => [...document.querySelectorAll('#megulit-place-extras .megulit-place-line')].map(g => g.textContent));
    await page.evaluate(() => { const b = window.__megulitChinese; b.galLayoutInfo = () => ({ clientX: 100, clientY: 100, clientWidth: 960, clientHeight: 640 }); b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' }); });
    await place('海');
    await page.waitForFunction(() => document.querySelector('#megulit-place-extras')?.textContent === '海');
    /* the log is open: the reader has the sentence but its own row is not laid out, so nothing retires the prefix for it */
    await page.evaluate(() => { const b = window.__megulitChinese, s = document.querySelector('.sentence-text'); b.hookSourceText = '海の音は好きだ。';
      s.replaceChildren(...[...'海の音は好きだ。'].map(c => { const t = document.createElement('span'); t.className = 'char-token'; t.textContent = c; return t; })); });
    await page.waitForTimeout(400);
    assert.deepEqual(await extra(), []);
  } finally { await browser.close(); }
});
