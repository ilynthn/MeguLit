// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AUTO/SKIP occupies two rows on CHAOS;CHILD. Check the verified seed and the
   default on identical geometry, with space on the desktop below the game. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');
const Profiles = require('../core/profiles/index.cjs');

const executable = findBrowser();
const PLACE = path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js');
const KEYS = ['page.engineRows', 'placement.bottomReserveLines', 'placement.dialogueArea', 'placement.orphanDraw', 'placement.translationButtonRows', 'placement.translationGrowsDown'];
const TEXT = '欲を言えばもう少し広さが欲しいところだが同じ渋谷でも去年住んでいた家賃のワンルームと比べれば雲泥の差だった';
/* game client 1456x819 at (200,100), 40 px glyphs: client bottom 919, AUTO/SKIP from 919 - 2 x 40 = 839; work area down to 1040 */
const BUTTONS = 839;

function settings(profile) { const o = {}; for (const k of KEYS) { const v = Profiles.get(profile, k, undefined); if (v !== undefined) o[k] = v; } return o; }

/* the reader's own row style (inject.js .megulit-cn-row): line-height 1.6, 6 px gap; the user's size from Alt+T */
async function place(page, size, profile, y = 700) {
  const tokens = [...TEXT].map(c => `<span class="char-token">${c}</span>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px;height:150px}
.sentence-text{font-size:40px}.megulit-cn-row{display:block;margin-top:6px;font-family:'Microsoft YaHei','Noto Sans SC',sans-serif;font-size:${size}px;line-height:1.6;width:1000px}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">${tokens}</div><div class="megulit-cn-row">要说的话还想再宽敞一点，但和去年住的破旧单间相比简直天壤之别。</div></div></main></body></html>`;
  await page.evaluate(([h, s]) => { document.open(); document.write(h); document.close();
    window.__megulitChinese = {}; window.MeguLitProfile = { get: (k, d) => (k in s ? s[k] : d) }; }, [html, profile]);
  await page.addScriptTag({ path: PLACE });
  await page.evaluate(([n, y]) => { const b = window.__megulitChinese;
    b.galPreferences=()=>({translationAutoPlace:true}); b.galLayoutInfo = () => ({ clientX: 200, clientY: 100, clientWidth: 1456, clientHeight: 819, workBottom: 1040 }); b.textPlaceMode({ on: true }); b.textPlaceAnchor(true);
    /* two rows the game drew low in its box: 26 + rest characters, rows at 700 and 748 (client) */
    const rects = []; for (let i = 0; i < n; i++) { const r = i < 26 ? 0 : 1; rects.push([150 + (i - r * 26) * 40, y + r * 48, 40, 40]); }
    b.textPlace({ text: document.querySelector('.sentence-text').textContent, client: [1456, 819], rects }); }, [[...TEXT].length, y]);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 300)))));
  return page.evaluate(() => { const s = document.querySelector('.sentence-text').getBoundingClientRect(), c = document.querySelector('.megulit-cn-row'), cr = c.getBoundingClientRect();
    const last = [...document.querySelectorAll('.char-token')].at(-1).getBoundingClientRect();
    return { end: last.right, rowTop: last.top, cnLeft: cr.left, jpTop: Math.round(s.top), jpBottom: Math.round(s.bottom), cnTop: Math.round(cr.top), cnBottom: Math.round(cr.bottom), cnSize: parseFloat(getComputedStyle(c).fontSize) }; });
}

test('CHAOS;CHILD: a two-row line\'s translation keeps off AUTO/SKIP at every translation size', { skip: !executable }, async t => {
  const profile = Profiles.profileFor({ engine: 'MAGES', title: 'CHAOS;CHILD' });
  assert.equal(profile.seedStatus, 'verified'); assert.match(profile.layers, /seed-game/);
  const s = settings(profile);
  const browser = await launch({ executable, viewport: { width: 1920, height: 1080 } }); t.after(() => browser.close());
  for (const size of [18, 22, 25, 26, 30]) {
    const m = await place(browser.page, size, s), seen = size + ' px ' + JSON.stringify(m);
    assert.ok(m.jpBottom <= BUTTONS + 1, 'the Japanese stays above the buttons: ' + seen);
    assert.ok(m.cnSize <= size && m.cnSize >= size * .8, 'the user size, or down to .8 of it where that shows all of it: ' + seen);
    assert.ok(m.cnLeft >= m.end && m.cnTop >= m.rowTop - 8 && m.cnBottom > m.cnTop && m.cnBottom <= BUTTONS + 1 + size * .3, 'right of the last character, never above: ' + seen);
  }
  assert.equal(s['placement.translationButtonRows'], 2, 'declared in the verified seed');
});

test('a game without the key keeps the kernel\'s 1.5 rows: an 18 px translation stays under its Japanese', { skip: !executable }, async t => {
  const s = settings(Profiles.profileFor({}));
  const browser = await launch({ executable, viewport: { width: 1920, height: 1080 } }); t.after(() => browser.close());
  const m = await place(browser.page, 18, s, 607);
  assert.ok(m.cnTop >= m.jpBottom && m.cnBottom > BUTTONS && m.cnBottom <= 919 - 40 * 1.5, 'under the Japanese with the default strip: ' + JSON.stringify(m));
  const seed = settings(Profiles.profileFor({ engine: 'MAGES', title: 'CHAOS;CHILD' }));
  const upper = await place(browser.page, 18, seed, 607);
  assert.equal(upper.jpBottom, m.jpBottom);
  assert.ok(upper.cnTop >= upper.rowTop - 8 && upper.cnBottom <= BUTTONS + 1 + upper.cnSize * .3 /* the blank leading of its last row */, 'the seed\'s two rows stay free, and it does not go above: ' + JSON.stringify(upper));
});
