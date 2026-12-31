// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* placement.placeFromOneLine, the picture side: core/one-line-place.cjs finds where the surface a game drew one line into stands in its
   window. The pictures are drawn (validation/helpers/LayoutInkReplay.cs: no game, no model) at known cells, light on dark, dark on light,
   with an outline and a shadow, and read by native/LayoutInk.cs as in a game; the draw calls are those cells in another coordinate system. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const O = require('../core/one-line-place.cjs');
const ROOT = path.join(__dirname, '..');
const csc = path.join(process.env.SystemRoot || '', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const skip = !(process.platform === 'win32' && fs.existsSync(csc)) && 'needs the .NET Framework compiler';
let cases;
function replay(t) {
  if (cases) return cases;
  const work = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'one-line-')); t.after(() => fs.rmSync(work, {recursive: true, force: true}));
  const exe = path.join(work, 'ink.exe');
  execFileSync(csc, ['/nologo', '/optimize+', '/langversion:5', '/codepage:65001', '/platform:x64', '/out:' + exe, '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Drawing.dll', '/reference:System.Web.Extensions.dll',
    ...['native/LayoutInk.cs', 'validation/helpers/LayoutInkReplay.cs'].map(f => path.join(ROOT, f))], {windowsHide: true, timeout: 240000});
  const out = execFileSync(exe, [], {windowsHide: true, timeout: 120000, encoding: 'utf8'});
  return cases = Object.fromEntries(out.trim().split(/\r?\n/).filter(l => /^[a-z-]+ \{/.test(l)).map(l => { const i = l.indexOf(' '); return [l.slice(0, i), JSON.parse(l.slice(i + 1))]; }));
}
/* the draw calls of a replayed line: its cells on a surface that stands at [ox,oy] in the window, stretched by k; rows: only these */
function draws(c, {ox = 0, oy = 0, k = 1, space = 'm900x180', rows = null} = {}) {
  const chars = [...c.text], dots = []; let text = '', i = 0;
  chars.forEach((ch, j) => {
    const row = c.truth.breaks.findIndex(b => j < b); if (rows && !rows.includes(row)) return; text += ch;
    const em = c.advances[j]; dots.push({i: i++, ch, h: Math.round(em / k), b: Math.round(em * .86 / k), a: Math.round(em / k), k: 'd', at: {x: (c.truth.pens[j] - ox) / k, y: (c.truth.cross[j] - em / 2 - oy) / k, space}});
  });
  return {text, dots, rows: rows ? rows.map(r => c.rows[r]) : c.rows, client: c.client, truth: chars.map((_, j) => j).filter(j => !rows || rows.includes(c.truth.breaks.findIndex(b => j < b))).map(j => [c.truth.pens[j], c.truth.cross[j]])};
}
function near(r, d, px = 1.5) {
  assert.equal(r.ok, true, r.reason);
  const off = r.fit.cells.map((c, i) => Math.abs(c.x - d.truth[i][0])), down = r.fit.cells.map((c, i) => Math.abs(c.y + c.h / 2 - d.truth[i][1]));
  assert.ok(Math.max(...off) <= px, 'along ' + Math.max(...off).toFixed(2)); assert.ok(Math.max(...down) <= 3, 'across ' + Math.max(...down).toFixed(2));
}

for (const name of ['plain', 'outline-shadow', 'spacing', 'light-box']) {
  test(`one line (${name}) says where the surface stands, to 1.5 px along the row`, {skip}, t => {
    const d = draws(replay(t)[name], {ox: 143, oy: 521}); near(O.solve(d), d);
  });
  /* on a stretched surface one row says how far it is stretched across, not how far down: two rows do, or an earlier line did */
  test(`one row alone (${name}) is enough on a surface shown at its size; a stretched one takes two rows`, {skip}, t => {
    const one = draws(replay(t)[name], {ox: 143, oy: 521, rows: [1]}); near(O.solve(one), one);
    const wide = draws(replay(t)[name], {ox: 143, oy: 521, rows: [1], k: 1.25}); assert.equal(O.solve(wide).reason, 'one row does not say the stretch down');
    near(O.solve({...wide, scale: {kx: 1.25, ky: 1.25}}), wide, 2.5);
    const both = draws(replay(t)[name], {ox: 143, oy: 521, k: 1.25}); near(O.solve(both), both, 2.5);
  });
}
test('the window\'s own coordinates are exact; found elsewhere they are not this line\'s', {skip}, t => {
  const c = replay(t).plain, d = draws(c, {space: 'c'}), r = O.solve(d);
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.place, {space: 'c', kx: 1, ky: 1, dx: 0, dy: 0});
  assert.equal(O.solve(draws(c, {space: 'c', ox: 60, oy: 0})).reason, 'not in the window\'s place');
});
test('two rows of the same width: the characters tell them apart; the same row twice is no answer', {skip}, t => {
  const c = replay(t).plain, d = draws(c, {ox: 143, oy: 521, rows: [0]}), row = c.rows[0];
  const again = {...row, ink: [row.ink[0], row.ink[1] - 90, row.ink[2], row.ink[3]], box: [row.box[0], row.box[1] - 90, row.box[2], row.box[3]], cores: []};
  assert.equal(O.solve({...d, rows: [row, again]}).reason, 'two places');
  /* as wide, but fewer characters: large letters with their gaps elsewhere */
  const cols = [...row.cols].map((v, q) => { const p = (q + row.from - row.ink[0]) % 47; return q + row.from < row.ink[0] || q + row.from >= row.ink[0] + row.ink[2] ? '0' : p < 42 ? '1' : '0'; }).join('');
  near(O.solve({...d, rows: [{...again, cols, other: null}, row]}), d);
});
test('white letters told from a light box only by their outline are not placed wrong', {skip}, t => {
  const d = draws(replay(t).hollow, {ox: 143, oy: 521}), r = O.solve(d); if (r.ok) near(r, d);
});
test('no place without a surface that holds the whole line', () => {
  const text = '雨の中を歩いていた', dot = (i, x, y, space = 'm900x180') => ({i, ch: [...text][i], h: 28, b: 24, a: 28, at: {x, y, space}});
  const all = f => [...text].map((_, i) => f(i));
  assert.ok(O.pensOf(text, all(i => dot(i, 10 + i * 28, 4))));
  assert.equal(O.pensOf(text, all(i => dot(i, 0, 0))), null, 'a surface of its own per character');
  assert.equal(O.pensOf(text, all(i => dot(i, 10 + i % 5 * 28, 4))), null, 'a surface of its own per row');
  assert.equal(O.pensOf(text, all(i => dot(i, 4, 10 + i * 28))), null, 'a column');
  assert.equal(O.pensOf(text, all(i => dot(i, 10 + i * 28, 4)).slice(1)), null, 'a character nobody saw drawn');
  assert.equal(O.pensOf(text, all(i => dot(i, 10 + i * 28, 4, i ? 'm900x180' : 'm400x180'))), null, 'two surfaces');
});
test('blanks in the line get the room between the characters around them', () => {
  const text = '　「雨だ」 と彼', bare = '「雨だ」と彼', xs = [10, 38, 66, 94, 136, 164];
  const pens = O.pensOf(text, [...bare].map((ch, i) => ({i, ch, h: 28, b: 24, a: 28, at: {x: xs[i], y: 4, space: 'm900x180'}})));
  const cells = O.cellsOf(text, pens, {space: 'm900x180', kx: 2, ky: 2, dx: 100, dy: 300});
  assert.equal(cells.length, [...text].length); assert.equal(cells[1].x, 120); assert.equal(cells[0].x + cells[0].w, 120); assert.equal(cells[5].x, 344); assert.equal(cells[5].w, 28); assert.equal(cells[6].x, 372);
});
/* 2026-12-31, a Direct2D window of the project's own: the reader's font was not the game's, and the letters stood 9 px low. Where the letters go is checked in the
   page by cover-frame.test.cjs and layout-learn.test.cjs for the consoles; a game nobody calibrated has the same rule */
test('a game nobody calibrated has its line on the middle of the game\'s own row', () => {
  const Profiles = require('../core/profiles/index.cjs'), placement = require('../core/profiles/uncalibrated.cjs').placement;
  assert.equal(placement.placeFromOneLine, true); assert.equal(placement.lineOnItsPlace, true); assert.equal(Profiles.DEFAULTS.placement.lineOnItsPlace, false);
});
