// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* placement.placeFromOneLine without a Windows compiler: pictures from a random synthetic set (a line drawn on a surface that stands
   somewhere in the window, read by native/LayoutInk.cs as the bridge reads it), each kept with the place the surface really had. The
   place core/one-line-place.cjs gives must put this line and the other rows of the same surface where they are, or there must be none.
   validation/fixtures/one-line-place/synthetic.jsonl: {id, tags, text, client, em, truth: {space,kx,ky,dx,dy}, rows (the bridge's, each
   column profile as run lengths from a '0'; the readings by flat colour (cores) only for the two short lines, the others are answered
   the same without them), pens: {space, h, b, at: [[x, y, advance]]} (the draw calls), own: [[x,y]] (this line's
   characters on the surface), other: [[x,y]] (where later rows of the same surface stand)}. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const O = require('../core/one-line-place.cjs');
const runs = s => typeof s === 'string' ? s.split(',').map((n, i) => (i % 2 ? '1' : '0').repeat(Number(n))).join('') : s;
const row = r => r && {...r, cols: runs(r.cols), ...(r.other !== undefined && {other: runs(r.other)}), ...(r.cores && {cores: r.cores.map(row)})};
const cases = Object.fromEntries(fs.readFileSync(path.join(__dirname, 'fixtures', 'one-line-place', 'synthetic.jsonl'), 'utf8').trim().split('\n').map(l => {
  const c = JSON.parse(l), chars = [...c.text], {space, h, b, at} = c.pens;
  return [c.id, {...c, rows: c.rows.map(row), dots: at.map(([x, y, a], i) => ({i, ch: chars[i], a, h, b, k: 'd', at: {space, x, y}}))}];
}));
const solve = c => O.solve({text: c.text, dots: c.dots, rows: c.rows, client: c.client});
/* every point of the surface the case knows of lands within 0.15 em along and 0.25 em across of where it is */
function lands(c, r) {
  assert.equal(r.ok, true, r.reason);
  const along = Math.max(2, c.em * .15), across = Math.max(3, c.em * .25);
  for (const [x, y] of [...c.own, ...c.other]) {
    const got = [x * r.place.kx + r.place.dx, y * r.place.ky + r.place.dy], is = [x * c.truth.kx + c.truth.dx, y * c.truth.ky + c.truth.dy];
    assert.ok(Math.abs(got[0] - is[0]) <= along && Math.abs(got[1] - is[1]) <= across, `${c.id}: (${x.toFixed(0)},${y.toFixed(0)}) lands at ${got.map(v => v.toFixed(1))}, is at ${is.map(v => v.toFixed(1))}`);
  }
}

test('a back buffer shown stretched out of its shape: the window\'s own stretch, across and down apart (one row)', () => {
  const c = cases['10:2637']; assert.notEqual(c.truth.kx, c.truth.ky); lands(c, solve(c));
});

test('a back buffer shown stretched out of its shape: the window\'s own stretch, across and down apart (two rows)', () => {
  const c = cases['10:2514']; assert.notEqual(c.truth.kx, c.truth.ky); lands(c, solve(c));
});

test('two rows that do not stand where one stretch puts them: a surface stretched down more than across, no place', () => {
  const c = cases['12:1810']; assert.notEqual(c.truth.kx, c.truth.ky);
  assert.equal(solve(c).ok, false);
});

test('a short line on a stretched surface, as wide at its own size as a name plate is: no place', () => {
  const c = cases['12:1720']; assert.equal(solve(c).ok, false);
});

test('a short line on a back buffer of the window\'s shape, shown smaller: at the window\'s stretch', () => {
  const c = cases['12:1151']; assert.equal(c.truth.kx, c.truth.ky); assert.notEqual(c.truth.kx, 1); lands(c, solve(c));
});

test('a line of two rows on a surface of its own, under a name plate: still placed', () => {
  const c = cases['12:432']; lands(c, solve(c));
});
