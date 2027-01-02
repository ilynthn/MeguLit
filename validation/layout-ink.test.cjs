// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Calibrate, then hide, from the picture to the cells: native/LayoutInk.cs reads the rows of a line drawn at known cells
   (validation/helpers/LayoutInkReplay.cs: no game and no model; the text the way games draw it, with outline and drop
   shadow, light on a dark box and dark on a light one, with letter spacing, as vertical columns), and core/layout-calibrate.cjs puts every
   character within 2 px of where it was drawn. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const L = require('../core/layout-calibrate.cjs');
const ROOT = path.join(__dirname, '..');
const csc = path.join(process.env.SystemRoot || '', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const windows = process.platform === 'win32' && fs.existsSync(csc);

let cases;
function replay(t) {
  if (cases) return cases;
  const work = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'layout-ink-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const exe = path.join(work, 'ink.exe');
  execFileSync(csc, ['/nologo', '/optimize+', '/langversion:5', '/codepage:65001', '/platform:x64', '/out:' + exe, '/reference:System.dll', '/reference:System.Core.dll', '/reference:System.Drawing.dll', '/reference:System.Web.Extensions.dll',
    ...['native/LayoutInk.cs', 'validation/helpers/LayoutInkReplay.cs'].map(f => path.join(ROOT, f))], { windowsHide: true, timeout: 240000 });
  const out = execFileSync(exe, [], { windowsHide: true, timeout: 120000, encoding: 'utf8' });
  cases = Object.fromEntries(out.trim().split(/\r?\n/).filter(l => /^[a-z-]+ \{/.test(l)).map(l => { const i = l.indexOf(' '); return [l.slice(0, i), JSON.parse(l.slice(i + 1))]; }));
  return cases;
}

test('the bridge builds the row reading in', () => {
  for (const f of ['native/Build-GalWindowBridge.ps1', 'native/native-builds.json', 'tools/build-reader-bridge.ps1']) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /LayoutInk\.cs/, f);
});

for (const name of ['plain', 'outline-shadow', 'spacing', 'light-box', 'vertical']) {
  test(`a line the game draws (${name}) is read off its picture to within 2 px of every character`, { skip: !windows && 'needs the .NET Framework compiler' }, t => {
    const c = replay(t)[name];
    assert.ok(c, 'the replay drew the case');
    assert.equal(c.rows.length, c.truth.breaks.length, 'every row of the line has ink');
    const r = L.calibrate({ text: c.text, advances: c.advances, rows: c.rows, vertical: c.vertical });
    assert.equal(r.ok, true, `not calibrated: ${r.reason}`);
    assert.deepEqual(r.cuts.slice(1), c.truth.breaks);
    const off = r.cells.map((cell, i) => Math.abs((c.vertical ? cell.y : cell.x) - c.truth.pens[i]));
    assert.ok(Math.max(...off) <= 2, `largest offset ${Math.max(...off).toFixed(2)} px`);
    assert.ok(Math.abs(r.spacing - c.truth.spacing) <= .3, `spacing ${r.spacing}, drawn with ${c.truth.spacing}`);
    const across = r.cells.map((cell, i) => Math.abs((c.vertical ? cell.x + cell.w / 2 : cell.y + cell.h / 2) - c.truth.cross[i]));
    assert.ok(Math.max(...across) <= r.em * .25, `across ${Math.max(...across).toFixed(2)} px`);
  });
}

/* 2027-01-02: on a pale paper box with grey butterflies beside the text, a line that ends in dashes and dots. The detector leaves those out */
test('a row that goes on after the detected box, with pictures of the text\'s colour left of it, is read whole and no further', { skip: !windows && 'needs the .NET Framework compiler' }, t => {
  const c = replay(t).beside, r = L.fitLine({ text: c.text, rows: c.rows, vertical: false, em: 0 });
  assert.equal(r.ok, true, `not calibrated: ${r.reason}`); assert.deepEqual(r.cuts.slice(1), c.truth.breaks);
  const off = r.cells.slice(0, c.truth.breaks[0]).map((cell, i) => Math.abs(cell.x - c.truth.pens[i]));
  assert.ok(Math.max(...off) <= 2, `largest offset ${Math.max(...off).toFixed(2)} px`);
});

test('white text told from a light box only by its outline (hollow) is not calibrated from', { skip: !windows && 'needs the .NET Framework compiler' }, t => {
  const c = replay(t).hollow, r = L.calibrate({ text: c.text, advances: c.advances, rows: c.rows, vertical: c.vertical });
  assert.equal(r.ok, false); assert.equal(r.reason, 'gaps');
});
