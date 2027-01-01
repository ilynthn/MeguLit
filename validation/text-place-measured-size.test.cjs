// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 (乙女理論とその周辺（少女理论及其周边）, an engine build nobody knows, calibrated from its picture): the letters were measured at 33 px and
   the reader drew them at its own 49 px, so a long line left the text box and its translation was cut. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const file = process.env.MEGULIT_TEXT_PLACE || path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js');
const code = fs.readFileSync(file, 'utf8');
const row = (n, y) => Array.from({ length: n }, (_, i) => [440 + i * 34, y, 34, 33]);

/* the reader's own function on a window that only keeps its styles; the laid-out line is measured in the browser test below */
function sizes(prefs, engine, boxes = row(9, 860)) {
  const source = code.slice(code.indexOf('  let measuredWindow'), code.indexOf('  function anchorFrom('));
  assert.ok(source.includes('function measuredSize('), 'the measured size reaches the reader');
  const values = new Map(), style = { getPropertyValue: k => values.get(k) || '', setProperty: (k, v) => values.set(k, v), removeProperty: k => values.delete(k) }, win = { style };
  const context = vm.createContext({ b: { galPreferences: () => prefs }, line: { engine },
    median: l => { const v = l.filter(n => n > 0).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : 0; }, set: (n, p, v) => n.style.setProperty(p, v) });
  vm.runInContext(source + '\nthis.run = measuredSize;', context);
  const read = () => ['--megulit-gal-jp-size', '--megulit-gal-cn-size'].map(k => parseFloat(values.get(k)) || 0);
  context.run(win, boxes); const placed = read();
  return { placed, again(next) { Object.assign(prefs, next); context.run(win, boxes); return read(); }, gone() { context.run(null, []); return read(); } };
}
test('a line calibrated from the picture is drawn at the size measured there', () => {
  const s = sizes({ japaneseSize: 34, translationSize: 30 }, 'layout');
  assert.equal(s.placed[0], 33, 'the Japanese at the measured 33 px'); assert.ok(Math.abs(s.placed[1] - 33 * 30 / 34) < .01, 'the translation in the user\'s proportion');
  assert.deepEqual(s.again({ sizeSource: 'user' }), [0, 0], 'a size the user sets is the user\'s from then on');
  assert.deepEqual(sizes({ japaneseSize: 34, translationSize: 30 }, 'layout').gone(), [0, 0], 'nothing of it is left for the next game');
});
test('a user size, a game style not followed and the engines\' own places keep the reader\'s size', () => {
  assert.deepEqual(sizes({ japaneseSize: 34, translationSize: 30, sizeSource: 'user' }, 'layout').placed, [0, 0]);
  assert.deepEqual(sizes({ japaneseSize: 34, translationSize: 30, autoGameStyle: false }, 'layout').placed, [0, 0]);
  assert.deepEqual(sizes({ japaneseSize: 34, translationSize: 30 }, 'native').placed, [0, 0]);
});

let chromium = null;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch { console.log('SKIP measured size in the browser (no playwright-core)'); }
test('a long calibrated line stays inside the game\'s text box, its rows guessed or not', { skip: !chromium }, async t => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.setContent(`<!doctype html><html style="--megulit-gal-jp-size:49.17px;--megulit-gal-cn-size:43.4px"><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:1700px}.megulit-game-rows .sentence-text{white-space:nowrap}
.sentence-text{font-size:var(--megulit-gal-jp-size)!important;line-height:1.4}.megulit-cn-row{display:block;font-size:var(--megulit-gal-cn-size)}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row">译文</div></div></main><script>window.__megulitChinese={};</script></body></html>`);
  await page.addScriptTag({ content: code });
  const text = 'あ'.repeat(50);
  const show = (approx, prefs) => page.evaluate(async ([text, approx, prefs, rects]) => {
    const b = window.__megulitChinese, s = document.querySelector('.sentence-text'); s.dataset.sequence = String(Math.random());
    b.galPreferences = () => prefs; b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
    s.replaceChildren(...[...text].map(c => { const n = document.createElement('span'); n.className = 'char-token'; n.textContent = c; return n; }));
    b.textPlace({ text, engine: 'layout', client: [1920, 1080], rects, ...(approx && { approx: true }) });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = [...document.querySelectorAll('.char-token')].map(n => n.getBoundingClientRect());
    return { size: parseFloat(getComputedStyle(s).fontSize), right: Math.max(...at.map(r => r.right)), rows: new Set(at.map(r => Math.round(r.top))).size };
  }, [text, approx, prefs, [...row(30, 860), ...row(20, 910)]]);
  for (const approx of [false, true]) {
    const r = await show(approx, { japaneseSize: 34, translationSize: 30 });
    assert.equal(r.size, 33, JSON.stringify(r)); assert.equal(r.rows, 2, 'the game\'s two rows ' + JSON.stringify(r)); assert.ok(r.right <= 440 + 30 * 34 + 1, 'inside the text box ' + JSON.stringify(r));
  }
  assert.equal((await show(false, { japaneseSize: 34, translationSize: 30, sizeSource: 'user' })).size, 49.17, 'the size the user set');
});

/* 2027-01-01 うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）, the graphics layer: characters 30 px apart, drawn 34 px wide by the reader, the row ran
   over the mark that waits for a click; a line whose places came late was drawn at the general size as well */
test('a line the graphics layer placed is drawn at the distance its characters stand at, and so is the next one before its places come', { skip: !chromium }, async t => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(`<!doctype html><html style="--megulit-gal-jp-size:34px;--megulit-gal-cn-size:30px"><head><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:1100px}.sentence-text{font-size:var(--megulit-gal-jp-size)!important;line-height:1.4}.char-token{display:inline-block;width:1em}</style></head><body>
<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row">译文</div></div></main><script>window.__megulitChinese={};window.keys=new Set();window.MeguLitProfile={get:(k,d)=>window.keys.has(k)||d};</script></body></html>`);
  await page.addScriptTag({ content: code });
  const show = (on, prefs, placed = true, text = '深い森の中を、馬車が進む') => page.evaluate(async ([on, prefs, placed, text]) => {
    const b = window.__megulitChinese, s = document.querySelector('.sentence-text'); s.dataset.sequence = String(Math.random()); window.keys = new Set(on ? ['placement.unplacedKeepsSize'] : []);
    b.galPreferences = () => prefs; b.textPlaceAnchor(true); b.textPlaceMode({ on: true, game: '1' });
    s.replaceChildren(...[...text].map(c => { const n = document.createElement('span'); n.className = 'char-token'; n.textContent = c; return n; }));
    b.textPlace(placed ? { text, engine: 'gpu', client: [1280, 720], emBox: 1, rects: [...text].map((_, i) => [200 + i * 30, 560, 29, 29]) } : { text, engine: 'glyph', fallback: true, client: [1280, 720] });
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = [...document.querySelectorAll('.char-token')].map(n => n.getBoundingClientRect());
    return { size: parseFloat(getComputedStyle(s).fontSize), width: Math.round(at.at(-1).right - at[0].left) };
  }, [on, prefs, placed, text]);
  const prefs = { japaneseSize: 34, translationSize: 30 }, placed = await show(true, prefs);
  assert.equal(placed.size, 30); assert.equal(placed.width, 12 * 30, 'the row ends where the game\'s does');
  assert.equal((await show(true, prefs, false, '「見えてきました」')).size, 30, 'its places are still to come');
  assert.equal((await show(true, { ...prefs, sizeSource: 'user' })).size, 34, 'the size the user set');
  assert.equal((await show(false, prefs)).size, 34, 'a game somebody calibrated keeps the reader\'s size');
});
