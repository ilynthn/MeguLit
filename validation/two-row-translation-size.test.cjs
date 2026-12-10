// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-11 (found while #2078 fixed validation/two-row-room-below: 40 px of translation row height sat exactly on the
   «go below the window» threshold): on CHAOS;CHILD's two-row box line, with room below the windowed game, a translation of
   30 px went below the window but one of 25 px or less stayed under its Japanese, on AUTO/SKIP (2 glyph rows above the client
   bottom). The reader took the game's buttons for 1.5 rows (千恋＊万花's strip) for every game; CHAOS;CHILD's seed now says 2
   (placement.translationButtonRows). The kernel default and a game without the key keep the old place.
   Real text-place.js in headless Edge (services/cardinal/cdp.cjs), the profile from core/profiles with The Seed. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');
const Profiles = require('../core/profiles/index.cjs');

const executable = findBrowser();
const PLACE = path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js');
const KEYS = ['page.engineRows', 'placement.bottomReserveLines', 'placement.dialogueArea', 'placement.orphanDraw', 'placement.translationButtonRows', 'placement.translationGrowsDown'];
const TEXT = '欲を言えばもう少し広さが欲しいところだが同じ渋谷でも去年住んでいた家賃のワンルームと比べれば雲泥の差だった';
/* game client 1456x819 at (200,100), 40 px glyphs: client bottom 919, AUTO/SKIP from 919 - 2 x 40 = 839; work area down to 1040 */
const CLIENT_BOTTOM = 919, BUTTONS = 839;

function settings(profile) { const o = {}; for (const k of KEYS) { const v = Profiles.get(profile, k, undefined); if (v !== undefined) o[k] = v; } return o; }

/* the reader's own row style (inject.js .megulit-cn-row): line-height 1.6, 6 px gap; the user's size from Alt+T */
async function place(page, size, profile) {
  const tokens = [...TEXT].map(c => `<span class="char-token">${c}</span>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px;height:150px}
.sentence-text{font-size:40px}.megulit-cn-row{display:block;margin-top:6px;font-family:'Microsoft YaHei','Noto Sans SC',sans-serif;font-size:${size}px;line-height:1.6;width:1000px}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${tokens}</div><div class="megulit-cn-row">要说的话还想再宽敞一点，但和去年住的破旧单间相比简直天壤之别。</div></div></main></body></html>`;
  await page.evaluate(([h, s]) => { document.open(); document.write(h); document.close();
    window.__megulitChinese = {}; window.MeguLitProfile = { get: (k, d) => (k in s ? s[k] : d) }; }, [html, profile]);
  await page.addScriptTag({ path: PLACE });
  await page.evaluate(n => { const b = window.__megulitChinese;
    b.galLayoutInfo = () => ({ clientX: 200, clientY: 100, clientWidth: 1456, clientHeight: 819, workBottom: 1040 }); b.textPlaceMode({ on: true }); b.textPlaceAnchor(true);
    /* two rows the game drew low in its box: 26 + rest characters, rows at 700 and 748 (client) */
    const rects = []; for (let i = 0; i < n; i++) { const r = i < 26 ? 0 : 1; rects.push([150 + (i - r * 26) * 40, 700 + r * 48, 40, 40]); }
    b.textPlace({ text: document.querySelector('.sentence-text').textContent, client: [1456, 819], rects }); }, [...TEXT].length);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300)))));
  return page.evaluate(() => { const s = document.querySelector('.sentence-text').getBoundingClientRect(), c = document.querySelector('.megulit-cn-row'), cr = c.getBoundingClientRect();
    return { jpBottom: Math.round(s.bottom), cnTop: Math.round(cr.top), cnBottom: Math.round(cr.bottom), cnSize: parseFloat(getComputedStyle(c).fontSize) }; });
}

test('CHAOS;CHILD: a two-row line\'s translation keeps off AUTO/SKIP at every translation size', { skip: !executable }, async t => {
  const profile = Profiles.profileFor({ engine: 'MAGES', title: 'CHAOS;CHILD' });
  assert.equal(profile.seedStatus, 'verified'); assert.match(profile.layers, /seed-game/);
  const s = settings(profile);
  const browser = await launch({ executable, viewport: { width: 1920, height: 1080 } }); t.after(() => browser.close());
  for (const size of [18, 22, 25, 26, 30]) {
    const m = await place(browser.page, size, s), seen = size + ' px ' + JSON.stringify(m);
    assert.ok(m.jpBottom <= BUTTONS + 1, 'the Japanese stays above the buttons: ' + seen);
    assert.equal(m.cnSize, size, 'the translation keeps the user size: ' + seen);
    assert.ok(m.cnBottom <= BUTTONS + 1 || m.cnTop >= CLIENT_BOTTOM, 'the translation is not on AUTO/SKIP: ' + seen);
    assert.ok(m.cnBottom <= 1040, 'inside the work area: ' + seen);
  }
  assert.equal(s['placement.translationButtonRows'], 2, 'declared in the verified seed');
});

test('a game without the key keeps the kernel\'s 1.5 rows: an 18 px translation stays under its Japanese', { skip: !executable }, async t => {
  const s = settings(Profiles.profileFor({}));
  const browser = await launch({ executable, viewport: { width: 1920, height: 1080 } }); t.after(() => browser.close());
  const m = await place(browser.page, 18, s);
  assert.ok(m.cnTop < CLIENT_BOTTOM && m.cnTop >= m.jpBottom, 'under its Japanese inside the window: ' + JSON.stringify(m));
});
