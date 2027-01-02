// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = process.env.MEGULIT_ANCHOR_TARGET || path.join(__dirname, '..');
const fit = require(path.join(root, 'web/reader/modules/game-fit.js'));

function style() {
  const values = new Map();
  return { getPropertyValue: k => values.get(k) || '', setProperty: (k, v) => values.set(k, v), removeProperty: k => values.delete(k), get top() { return values.get('top') || ''; } };
}

// Execute the real pin function. Rectangles here are a controlled geometry seam,
// not a browser layout or evidence that text was visible in a game.
function anchored({ center = false, grows = false, y = 560, jpHeight = 40, speakerArea = null, jpWidth = 30 } = {}) {
  const source = fs.readFileSync(path.join(root, 'web/reader/modules/text-place.js'), 'utf8');
  const pin = source.slice(source.indexOf('  function pin('), source.indexOf('  function release('));
  const setters = source.slice(source.indexOf('  function closeRows('), source.indexOf('\n', source.indexOf('  function set(')));
  const geometry = source.slice(source.indexOf('  b.gameReferenceRect ='), source.indexOf('  function placeBand('));
  const classes = { add() {}, remove() {}, toggle() {}, contains: () => false };
  let height = 20;
  const rect = (top, h, left = 100, width = 600) => ({ top, bottom: top + h, left, right: left + width, width, height: h });
  const win = { style: style(), classList: classes, getBoundingClientRect: () => rect(Number.parseFloat(win.style.top) || 0, jpHeight + height), querySelector: q => q === '.megulit-cn-row' ? row : null };
  const top = () => Number.parseFloat(win.style.top) || 0;
  const token = { style: style(), closest: () => null, getBoundingClientRect: () => rect(top(), 30, 100, jpWidth) };
  const sentence = { style: style(), classList: classes, querySelector: q => q.startsWith('.char-token') ? token : null, querySelectorAll: () => [token], getBoundingClientRect: () => rect(top(), jpHeight) };
  const row = { closest: () => null, style: style(), classList: classes, setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => {
    const size = Number.parseFloat(row.style.getPropertyValue('font-size')) || 24;
    const full = height * size / 24;
    const cap = Number.parseFloat(row.style.getPropertyValue('max-height'));
    const dy = Number.parseFloat(row.style.getPropertyValue('translate').split(' ')[1]) || 0;
    return rect(top() + jpHeight + dy, Number.isFinite(cap) ? Math.min(cap, full) : full);
  } };
  const anchor = [100, y]; anchor.center = center; anchor.size = 30;
  const context = vm.createContext({
    b: { galPreferences: () => ({translationAutoPlace: true}), gameArea: () => ({left: 0, top: 0, width: 1280, height: 720}),
      galLayoutInfo: () => ({ clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720 }) },
    document: { body: { classList: classes } }, devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
    anchor, page: null, buttons: { rects: [], client: null }, anchorLine: 'synthetic', extras: { items: [], client: null }, written: { rects: null, client: null }, cnBelow: { key: null, below: false },
    window: { MeguLitProfile: { get: (key, fallback) => key === 'placement.speakerArea' ? speakerArea : key === 'placement.translationGrowsDown' ? grows : fallback } },
    getComputedStyle: n => ({ fontSize: n.style.getPropertyValue('font-size') || '24px', lineHeight: '32px', marginTop: '0px', getPropertyValue: () => '' })
  });
  /* pin() reads the user's translation wrap width through userRowLayout (QQ essence 1137) */
  const own = source.slice(source.indexOf('  const userRowLayout ='), source.indexOf('  const userRowWidth ='));
  /* the rule stands at the head of the same file; a character of this seam fills its square */
  vm.runInContext(source.slice(0, source.indexOf('/* ---- end of the rule')) + '\nfunction letterMiddle(tok, r) { return r.height / 2; } function readerLine() { return ""; }', context);
  vm.runInContext(own + '\n' + setters + '\n' + geometry + '\n' + pin + '\nglobalThis.invoke = pin;', context);
  return { show(h) { height = h; context.invoke(win, sentence); return { jp: top(), jpHeight: sentence.getBoundingClientRect().height, cn: row.getBoundingClientRect(), cap: row.style.getPropertyValue('max-height'), scroll: row.style.getPropertyValue('overflow-y') }; } };
}

for (const center of [false, true]) for (const grows of [false, true]) {
  test(`real anchored pin keeps JP when CN arrives, center=${center}, old game flag=${grows}`, () => {
    const r = anchored({ center, grows });
    const pending = r.show(20), delivered = r.show(250), streaming = r.show(400), next = r.show(20);
    assert.equal(pending.jp, 560);
    for (const value of [delivered, streaming, next]) assert.equal(value.jp, pending.jp);
    assert.equal(delivered.scroll, 'auto');
    assert.equal(delivered.cn.height, 64, 'two whole rows before the buttons');
    assert.ok(delivered.cn.bottom <= 720 - 1.5 * 30);
    assert.equal(next.cap, '', 'next short line clears the previous constraint');
  });
}

test('real anchored pin puts the translation above the Japanese if less than one row fits below', () => {
  const r = anchored({ center: true, y: 670 });
  const pending = r.show(20), delivered = r.show(200);
  assert.equal(delivered.jp, pending.jp);
  assert.equal(delivered.cap, '');
  assert.ok(delivered.cn.top >= 0 && delivered.cn.bottom < pending.jp, 'the translation is visible above the same Japanese glyph');
});

test('an anchored translation above the Japanese clears only an intersecting speaker area', () => {
  const plate = { client: [640, 360], x: 10, y: 313, w: 80, h: 20 };
  /* the line runs to the right edge, so the rest of its row holds no translation */
  const at = speakerArea => anchored({ y: 670, grows: true, speakerArea, jpWidth: 1100 }).show(24);
  const original = at(null), placed = at(plate);
  assert.ok(original.cn.bottom < original.jp && original.cn.bottom > plate.y * 2);
  assert.equal(placed.jp, original.jp);
  assert.ok(placed.cn.bottom <= plate.y * 2 - 4, 'the translation must clear the scaled name plate');
  assert.deepEqual(at({ ...plate, x: 400 }).cn, original.cn);
  assert.deepEqual(at({ ...plate, y: 250 }).cn, original.cn);
});

test('normal calibrated reader plan never shifts JP for a late or streaming translation', () => {
  for (const anchor of [500, 610, 670]) for (const cn of [20, 90, 300, 600]) {
    const jp = { top: anchor, bottom: anchor + 60 };
    let f = 1, p;
    for (let i = 0; i < 5; i++) { p = fit.plan({ top: anchor, bottom: jp.bottom + cn * f }, { top: 0, bottom: 720 }, f, jp); assert.equal(p.shift, 0); if (f === p.fit) break; f = p.fit; }
    assert.ok(f >= fit.MIN);
  }
});

