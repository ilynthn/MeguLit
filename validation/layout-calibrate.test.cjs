// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* core/layout-calibrate.cjs on recorded lines (validation/fixtures/layout-calibrate/samples.json): what the bridge sends
   for a line the game shows (the rows the text detector found, the ink in them, the fill-colour column profile) with
   the cells the engine itself reported for the same line as truth. Five are captures of running games (Fate/stay night,
   千恋＊万花, an RPG Maker game, a web game), eight are text drawn onto game captures at known positions for the layouts
   no paired capture exists for (three wrapped rows with outline and shadow, readings, a nine-row page, vertical columns,
   a proportional font with letter spacing known and unknown, a see-through box over a busy scene, a two-glyph line). */
const test = require('node:test'), assert = require('node:assert');
const L = require('../core/layout-calibrate.cjs');
const samples = require('./fixtures/layout-calibrate/samples.json');
const byName = name => samples.find(s => s.name === name);
const fit = s => L.calibrate({text: s.text, advances: s.advances, rows: s.rows, vertical: s.vertical});
const along = (s, cell) => s.vertical ? cell.y : cell.x;
const REJECTED = {'syn-adv-3lines-busy-shadow': 'gaps', 'syn-short': 'short'};

for (const s of samples) {
  if (REJECTED[s.name]) continue;
  test(`every character of the line is placed within 2 px of where the engine drew it: ${s.name}`, () => {
    const r = fit(s);
    assert.equal(r.ok, true, `not calibrated: ${r.reason}`);
    assert.deepEqual(r.cuts.slice(1), s.truth.breaks, 'the rows hold the characters the game put on them');
    assert.equal(r.cells.length, s.truth.pens.length);
    const off = r.cells.map((c, i) => Math.abs(along(s, c) - s.truth.pens[i]));
    assert.ok(Math.max(...off) <= 2, `largest offset ${Math.max(...off).toFixed(2)} px`);
    /* across the row the cell lies on the row the game drew: within a quarter of a glyph of the engine's cell */
    const across = r.cells.map((c, i) => Math.abs((s.vertical ? c.x + c.w / 2 : c.y + c.h / 2) - s.truth.cross[i]));
    assert.ok(Math.max(...across) <= r.em * .25, `across ${Math.max(...across).toFixed(2)} px of em ${r.em}`);
  });
}

test('a line whose glyphs cannot be told from the scene behind them is not calibrated from', () => {
  const r = fit(byName('syn-adv-3lines-busy-shadow'));
  assert.equal(r.ok, false); assert.equal(r.reason, 'gaps');
});

test('a line of two glyphs is not calibrated from', () => {
  const r = fit(byName('syn-short'));
  assert.equal(r.ok, false); assert.equal(r.reason, 'short');
});

test('a line that is not the one on the picture (another length) is no evidence and teaches nothing', () => {
  const s = byName('fate-nvl-3lines'), other = [...s.text].slice(0, s.text.length - 9).join('');
  const r = L.calibrate({text: other, advances: s.advances.slice(0, [...other].length), rows: s.rows});
  assert.equal(r.ok, false);
  assert.equal(L.observe(null, r, {text: other, advances: s.advances, client: s.client}), null);
});

test('letter spacing the engine adds between glyphs is found, not assumed', () => {
  const r = fit(byName('syn-unknown-spacing3'));
  assert.ok(Math.abs(r.spacing - 3) <= .2, `spacing ${r.spacing}`);
});

const layoutOf = s => L.observe(null, fit(s), {text: s.text, advances: s.advances, client: s.client});

test('the layout learned from a wrapped line puts the same line back where the game drew it', () => {
  const s = byName('syn-adv-3lines-outline-shadow'), layout = layoutOf(s);
  assert.ok(Math.abs(layout.linePitch - 44) <= 1, `line pitch ${layout.linePitch}`);
  assert.ok(layout.width[1] > layout.width[0], 'a row was seen to break');
  const placed = L.place(layout, s.text, s.advances);
  assert.ok(placed.cells, placed.reason);
  assert.deepEqual(placed.breaks.slice(1), s.truth.breaks.slice(0, -1));
  const off = placed.cells.map((c, i) => Math.abs(c.x - s.truth.pens[i]));
  assert.ok(Math.max(...off) <= 2, `largest offset ${Math.max(...off).toFixed(2)} px`);
});

test('a line longer than any row seen is not placed while no row was seen to break', () => {
  const s = byName('fate-nvl-1line'), layout = layoutOf(s);
  assert.equal(layout.width[1], null);
  const short = [...s.text].slice(0, 10).join('');
  assert.ok(L.place(layout, short, s.advances.slice(0, 10)).cells, 'a line that fits a row seen is placed');
  const long = s.text + s.text, placed = L.place(layout, long, s.advances.concat(s.advances));
  assert.equal(placed.cells, null); assert.equal(placed.reason, 'width unknown');
});

test('a row that would end between the widest row seen to fit and the narrowest seen to break is not placed', () => {
  const layout = {client: [1280, 720], vertical: false, origin: [100, 600], em: 28, spacing: 0, linePitch: 44, width: [28 * 20, 28 * 24], startRule: null, seen: 2, wrapped: 1};
  const text = 'あ'.repeat(22), placed = L.place(layout, text, L.estimateAdvances(text, 28));
  assert.equal(placed.cells, null); assert.equal(placed.reason, 'width between');
  const tight = Object.assign({}, layout, {width: [28 * 23, 28 * 24]});
  const sure = 'あ'.repeat(30), ok = L.place(tight, sure, L.estimateAdvances(sure, 28));
  assert.ok(ok.cells); assert.deepEqual(ok.breaks, [0, 23]);
  assert.equal(ok.cells[23].x, 100); assert.equal(ok.cells[23].y, 600 + 44 - 14);
});

test('a full row stays a full row when the letter spacing of the layout is a tenth of a pixel off the row it was measured on', () => {
  /* a cloud run of an Artemis game: 27 characters of 27 px were seen to fit, 28 to break, spacing .1 from another line */
  const layout = {client: [800, 600], vertical: false, origin: [36, 441], em: 27, spacing: .1, linePitch: 40, width: [729, 756], startRule: null, seen: 2, wrapped: 1};
  const text = 'あ'.repeat(33), placed = L.place(layout, text, L.estimateAdvances(text, 27));
  assert.ok(placed.cells, placed.reason); assert.deepEqual(placed.breaks, [0, 27]);
});

test('the later rows of a line that opens with a bracket are set in where the game sets them in', () => {
  const chars = [...'「……ここまでボウズだと、魚じゃなくて長靴が釣れても喜べる自信があるなあ」'], em = 35, x0 = 473, rows = [[0, 34, x0], [34, 37, x0 + em]].map(([from, to, start], k) => {
    const spans = []; for (let i = from; i < to; i++) { const x = start + (i - from) * em, c = chars[i]; spans.push([x + (c === '「' ? 18 : 2), x + (c === '」' ? 16 : c === '、' ? 14 : 33)]); }
    const a = spans[0][0] - 3, b = spans.at(-1)[1] + 3, cols = new Array(b - a).fill('0'); for (const [p, q] of spans) for (let i = p; i < q; i++) cols[i - a] = '1';
    return {box: [a, 829 + k * 49, b - a, 35], ink: [spans[0][0], 829 + k * 49, spans.at(-1)[1] - spans[0][0], 32], from: a, cols: cols.join('')};
  });
  const text = chars.join(''), fit = L.fitLine({text, rows}); assert.equal(fit.ok, true, fit.reason); assert.deepEqual(fit.cuts, [0, 34, 37]);
  const layout = L.observe(null, fit, {text, advances: fit.advances, client: [1851, 1041]});
  const other = '「' + 'あ'.repeat(40) + '」', said = L.place(layout, other, L.estimateAdvances(other, fit.em)), told = 'あ'.repeat(40), narration = L.place(layout, told, L.estimateAdvances(told, fit.em));
  assert.deepEqual(said.breaks, [0, 34]); assert.ok(Math.abs(said.cells[34].x - (x0 + em)) <= 2, 'set in: ' + said.cells[34].x);
  assert.deepEqual(narration.breaks, [0, 34]); assert.ok(Math.abs(narration.cells[34].x - x0) <= 2, 'a line without a bracket is not: ' + narration.cells[34].x);
});

test('where the ink has two colours the one that fits the known characters is the text', () => {
  /* the shadow, broken up by the picture behind the box, left more runs than the glyphs: the bridge took it for the text */
  const s = byName('syn-adv-3lines-outline-shadow'), wrong = s.rows.map(r => ({...r, cols: [...r.cols].map((c, i) => i % 5 < 3 ? '1' : '0').join(''), other: r.cols, light: false}));
  assert.equal(L.fitLine({text: s.text, rows: wrong.map(({other, ...r}) => r)}).ok, false);
  const r = L.fitLine({text: s.text, rows: wrong}); assert.equal(r.ok, true, r.reason);
});

test('a row that would start with 。 is not placed until the game was seen to do it one way', () => {
  const base = {client: [1280, 720], vertical: false, origin: [100, 600], em: 28, spacing: 0, linePitch: 44, width: [28 * 20, 28 * 21], seen: 2, wrapped: 1};
  const text = 'あ'.repeat(20) + '。' + 'い'.repeat(5), adv = L.estimateAdvances(text, 28);
  assert.equal(L.place(Object.assign({startRule: null}, base), text, adv).reason, 'row start');
  assert.deepEqual(L.place(Object.assign({startRule: 'hang'}, base), text, adv).breaks, [0, 21]);
  assert.deepEqual(L.place(Object.assign({startRule: 'pull'}, base), text, adv).breaks, [0, 19]);
  assert.deepEqual(L.place(Object.assign({startRule: 'none'}, base), text, adv).breaks, [0, 20]);
});

test('a 。 the game hung past the row is learned as hanging and does not widen the row', () => {
  const text = 'あ'.repeat(20) + '。' + 'い'.repeat(5), advances = L.estimateAdvances(text, 28);
  const seen = {ok: true, em: 28, spacing: 0, vertical: false, lines: [{start: 0, end: 21, origin: 100, spacing: 0, across: [590, 610]}, {start: 21, end: 26, origin: 100, spacing: 0, across: [634, 654]}]};
  const before = {client: [1280, 720], vertical: false, origin: [100, 600], em: 28, spacing: 0, linePitch: 44, width: [28 * 20, 28 * 21], startRule: null, seen: 2, wrapped: 1};
  const layout = L.observe(before, seen, {text, advances, client: [1280, 720]});
  assert.equal(layout.startRule, 'hang');
  assert.deepEqual(layout.width, [28 * 20, 28 * 21]);
  assert.deepEqual(L.place(layout, text, advances).breaks, [0, 21]);
});

test('the layout follows the game window to another size', () => {
  const layout = layoutOf(byName('syn-adv-3lines-outline-shadow')), half = L.scaled(layout, [640, 360]);
  assert.ok(Math.abs(half.origin[0] - layout.origin[0] / 2) < 1e-9); assert.ok(Math.abs(half.em - layout.em / 2) < 1e-9);
  assert.ok(Math.abs(half.linePitch - layout.linePitch / 2) < 1e-9);
  assert.equal(L.scaled(layout, layout.client), layout);
});

test('a check line the game drew elsewhere does not agree with the layout', () => {
  const s = byName('syn-adv-3lines-outline-shadow'), r = fit(s), layout = layoutOf(s);
  assert.equal(L.agrees(layout, r), true);
  assert.equal(L.agrees(Object.assign({}, layout, {origin: [layout.origin[0] + 12, layout.origin[1]]}), r), false);
});

/* a line whose font size nobody reported (a text stream without a glyph layer): the em is searched */
test('without advances: monospace lines are fitted to within 2 px, a proportional font is not calibrated', () => {
  const L = require('../core/layout-calibrate.cjs'), all = require('./fixtures/layout-calibrate/samples.json');
  const list = Array.isArray(all) ? all : all.samples || Object.values(all), by = name => list.find(c => c.name === name);
  for (const name of ['fate-nvl-3lines', 'fate-nvl-1line', 'senren-adv-1line-scaled', 'syn-adv-3lines-outline-shadow', 'syn-adv-ruby', 'syn-nvl-9lines', 'syn-vertical-3columns']) {
    const c = by(name), r = L.fitLine({text: c.text, rows: c.rows, vertical: c.vertical});
    assert.equal(r.ok, true, name + ': ' + r.reason);
    assert.deepEqual(r.cuts.slice(1), c.truth.breaks, name);
    const off = Math.max(...r.cells.map((cell, i) => Math.abs((c.vertical ? cell.y : cell.x) - c.truth.pens[i])));
    assert.ok(off <= 2, `${name}: ${off.toFixed(2)} px`);
  }
  for (const name of ['rpgm-2lines-proportional', 'syn-proportional-spacing3', 'web-a', 'syn-adv-3lines-busy-shadow']) assert.equal(L.fitLine({text: by(name).text, rows: by(name).rows, vertical: by(name).vertical}).ok, false, name);
});

/* five lines one after the other in one window (LOOPERS): the 「 is half as wide as its cell, the blank after a ？ a third of a character,
   the first of two rows is spread to the box's edge, and the scene shows through beside the text */
test('a font with narrow brackets and blanks, rows spread to the edge: every line is fitted and agrees with the layout of the first', () => {
  const lines = require('./fixtures/layout-calibrate/half-bracket.json'), client = [1920, 1080]; let layout = null;
  for (const l of lines) {
    let r = layout && L.fitLine({text: l.text, rows: l.rows, vertical: false, em: layout.em, spacing: layout.spacing, blank: layout.blank});
    if (!r?.ok || !L.agrees(layout, r, 0, l.text)) r = L.fitLine({text: l.text, rows: l.rows, vertical: false});
    assert.equal(r.ok, true, l.text + ': ' + r.reason);
    if (layout) assert.equal(L.agrees(layout, r, 0, l.text), true, l.text);
    layout = L.observe(layout, r, {text: l.text, advances: r.advances, client});
  }
  const start = text => L.place(layout, text, L.estimateAdvances(text, layout.em, layout.blank), [], true).cells;
  /* the ink of a line begins at 480: narration stands there, a spoken line's bracket cell half a character further left, its second row under the narration */
  const told = start('入院中の母親のお見舞いに来ていた少年は暇を持て余し'), said = start(lines[1].text), second = said.findIndex((c, i) => i && c.y > said[0].y);
  assert.ok(Math.abs(told[0].x - 477) <= 4, 'narration starts at ' + told[0].x); assert.ok(Math.abs(said[0].x - 454) <= 4, 'a spoken line at ' + said[0].x);
  assert.ok(Math.abs(said[second].x - 477) <= 4, 'its second row at ' + said[second].x);
});

/* サクラノ詩 -櫻の森の上を舞う-（樱之诗）, live 2026-12-25: black letters on a see-through box over grass and paving. The grey of their edges was taken
   for the letters' colour of one line, the lines then seemed to have two colours, and the hidden ones were written in white */
test('the letters\' own colour, not the grey of their edges, behind a box whose colour changes along the row', () => {
  const s = samples.find(x => !REJECTED[x.name] && !x.vertical && x.rows.length === 1), inv = c => [...c].map(v => v === '1' ? '0' : '1').join('');
  const core = (row, colour, cols) => ({ink: row.ink, from: row.from, cols, colour});
  const rows = s.rows.map(r => ({...r, cores: [core(r, [184, 205, 169], inv(r.cols)), core(r, [141, 143, 139], r.cols), core(r, [48, 49, 47], r.cols), core(r, [3, 3, 3], r.cols)]}));
  const r = L.fitLine({text: s.text, advances: s.advances, rows, vertical: false});
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.ink, [3, 3, 3]);
});

/* 2027-01-02: a pale paper box with grey letters and grey butterflies beside them. The box alone was too short, followed both ways it began at the butterflies */
test('a row whose dashes and dots the detector left out is read to its end, without the picture left of it', () => {
  const s = require('./fixtures/layout-calibrate/pale-box.json'), r = L.fitLine({text: s.text, rows: s.rows, vertical: false, em: 0});
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.cuts.slice(1), s.breaks);
  assert.ok(Math.abs(r.lines[0].origin - r.lines[1].origin) <= 3, 'both rows start at one place'); assert.ok(r.cells[28].x + r.cells[28].w < s.rows[0].ink[0] + s.rows[0].ink[2], 'inside the box');
  const known = {...s, rows: s.rows.map(row => ({...row, cores: row.cores.filter(c => !c?.tail)}))}; assert.equal(L.fitLine({text: s.text, rows: known.rows, vertical: false, em: 0}).ok, false, 'not by the readings there were');
});
