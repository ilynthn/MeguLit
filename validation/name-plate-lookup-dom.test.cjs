// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 名字牌也换成 MeguLit 的字 — a name MeguLit draws is read 「和正文一样」). web/reader/modules/text-place.js
   in a real browser (headless Edge through playwright-core; skipped when it is not installed: MEGULIT_PLAYWRIGHT=<path to
   playwright-core>): the name the reader draws in the game's name plate (textPlaceExtra kind 'n') takes the pointer, marks the
   character under it like a line's, and a click opens the look-up card (selection.js b.lookupAt) on the name at that
   character, anchored on the name's own characters. An option label (kind 'o') stays the game's to click. */
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP name plate look-up DOM (no playwright-core)'); process.exit(0); }
const code = fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js'), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"><span class="char-token">は</span><span class="char-token">い</span></div></div></main>
<script>window.__megulitChinese={};window.__looked=[];window.__megulitChinese.lookupAt=a=>{window.__looked.push({text:a.text,position:a.position,rects:a.rects(0,2).map(r=>[Math.round(r.left),Math.round(r.top)]),point:a.point});return Promise.resolve(null);};</script></body></html>`;
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.setContent(html); await page.addScriptTag({ content: code });
    const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => window.__megulitChinese.textPlaceMode({ on: true }));
    await page.evaluate(() => window.__megulitChinese.textPlaceExtra({ client: [1280, 720], items: [{ id: 1, kind: 'n', text: '朋 也', rects: [[80, 450, 28, 30], [108, 450, 28, 30]] }, { id: 2, kind: 'o', text: 'はい', rects: [[600, 200, 32, 34], [632, 200, 32, 34]] }] }));
    await frame();
    const names = await page.$$('#megulit-place-extras .megulit-place-name span');
    assert.strictEqual(names.length, 2, 'the name is drawn, one span per character');
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('#megulit-place-extras .megulit-place-name span')).pointerEvents), 'auto', 'the name takes the pointer');
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('#megulit-place-extras .megulit-place-choice span')).pointerEvents), 'none', 'an option label stays the game\'s to click');
    await page.mouse.move(122, 465);
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll('#megulit-place-extras .megulit-place-name span')[1].classList.contains('hovered')), true, 'hover marks the character like a line\'s');
    await page.mouse.click(122, 465);
    const looked = await page.evaluate(() => window.__looked);
    assert.deepStrictEqual(looked, [{ text: '朋也', position: 1, rects: [[80, 450], [108, 450]], point: { x: 122, y: 465 } }], 'a click looks the name up at the clicked character, anchored on the name');
    await page.mouse.click(616, 215);
    assert.strictEqual((await page.evaluate(() => window.__looked)).length, 1, 'a click on an option label opens no card');
    await page.evaluate(() => window.__megulitChinese.textPlaceExtra({client:[1280,720],items:[
      {id:3,kind:'b',text:'回想',rects:[[100,120,28,30],[128,120,28,30]]}
    ]}));
    await frame();
    await page.mouse.click(140,135);
    assert.deepStrictEqual(await page.evaluate(()=>window.__looked[1]),{text:'回想',position:1,rects:[[100,120],[128,120]],point:{x:140,y:135}},'the reader opens a lookup on the backlog character clicked');
    console.log('name plate look-up DOM ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
