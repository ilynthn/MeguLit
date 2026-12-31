// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Calibrate, then hide: what the bridge sends for a line while the game still draws it (native/GameTextMask.cs Calibrate,
   {type:"layoutRows"}), and that core/layout-calibrate.cjs puts every character where the game drew it from that message alone.
   The bridge sources are compiled with a small driver (helpers/LayoutRowsReplay.cs): pictures drawn there and windows of its own on a
   desktop of its own, no model.
   Windows only. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const L = require('../core/layout-calibrate.cjs');
const root = path.join(__dirname, '..');
const windows = process.platform === 'win32';

let cases;
function replay(t) {
  if (cases) return cases;
  const work = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'layout-rows-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const fw = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319'), meta = path.join(process.env.SystemRoot, 'System32', 'WinMetadata');
  const files = JSON.parse(fs.readFileSync(path.join(root, 'native', 'native-builds.json'), 'utf8')).find(x => x.name === 'galwindowbridge').sources.filter(f => f.endsWith('.cs'));
  const refs = ['System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.Web.Extensions.dll',
    ...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll'].map(f => path.join(fw, f)).filter(fs.existsSync),
    ...fs.readdirSync(meta).filter(f => f.endsWith('.winmd')).map(f => path.join(meta, f))];
  const exe = path.join(work, 'LayoutRowsReplay.exe');
  const compiled = spawnSync(path.join(fw, 'csc.exe'), ['/nologo', '/optimize+', '/langversion:5', '/codepage:65001', '/platform:x64', '/main:LayoutRowsReplay', '/out:' + exe,
    ...refs.map(f => '/reference:' + f), ...files.map(f => path.join(root, f)), path.join(__dirname, 'helpers', 'LayoutRowsReplay.cs')], { encoding: 'utf8', windowsHide: true, timeout: 240000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(compiled.status, 0, compiled.stdout + compiled.stderr);
  const ran = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, MEGULIT_WORK: work, MEGULIT_ROOT: work, MEGULIT_NO_HOTKEYS: '1' } });
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  const window = spawnSync(process.execPath, [path.join(root, 'tools', 'run-isolated.cjs'), exe, '--capture'], { encoding: 'utf8', windowsHide: true, timeout: 120000, env: { ...process.env, MEGULIT_WORK: work, MEGULIT_ROOT: work, MEGULIT_NO_HOTKEYS: '1' } });
  assert.equal(window.status, 0, window.stdout + window.stderr);
  cases = Object.fromEntries((ran.stdout + '\n' + window.stdout).trim().split(/\r?\n/).filter(l => /^[A-Z]+ \{/.test(l)).map(l => { const i = l.indexOf(' '); return [l.slice(0, i), JSON.parse(l.slice(i + 1))]; }));
  return cases;
}
function fitted(c) {
  const r = L.calibrate({ text: c.text, advances: c.advances, rows: c.sent.rows, vertical: c.sent.vertical });
  assert.equal(r.ok, true, `not calibrated: ${r.reason}`);
  assert.deepEqual(r.cuts.slice(1), c.truth.breaks);
  const off = r.cells.map((cell, i) => Math.abs(cell.x - c.truth.pens[i]));
  assert.ok(Math.max(...off) <= 2, `largest offset ${Math.max(...off).toFixed(2)} px`);
  /* and in which colour the game writes: the reader writes the hidden lines in it */
  const ink = L.fitLine({ text: c.text, rows: c.sent.rows, vertical: c.sent.vertical, em: 0 }).ink;
  assert.ok(ink && [250, 250, 246].every((v, i) => Math.abs(ink[i] - v) <= 16), 'colour ' + ink);
}

test('a line the game draws is sent as its rows, and every character is found within 2 px', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).LINE;
  assert.equal(c.sent.type, 'layoutRows'); assert.equal(c.sent.source, c.text); assert.deepEqual([c.sent.cw, c.sent.ch], [1280, 720]);
  assert.equal(c.sent.rows.length, 2, JSON.stringify(c.sent));
  assert.equal(JSON.stringify(c.sent).includes('png'), false, 'no picture leaves the bridge');
  fitted(c);
});

test('a line in a window is read once it stands still: one page may take the pictures that needs', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).SHOT;
  assert.equal(c.sent?.reason, undefined, JSON.stringify(c.sent)); assert.equal(c.sent.rows.length, 2);
  assert.equal(c.sent.searched, 1, 'an unchanged picture is not searched for text again');
  fitted(c);
  const typed = replay(t).TYPED;
  assert.equal(typed.sent.rows?.length, 2, 'a line still being typed is read when all of it is there: ' + JSON.stringify(typed.sent));
  fitted(typed);
  const typing = replay(t).TYPING;
  fitted(typing);
  assert.equal(typing.sent.searched, 1, 'the search starts when the line stands: on a machine without a graphics card one takes seconds');
});

test('a line in a box one can see a moving picture through is read too, and only when all of it is there', { skip: !windows, timeout: 400000 }, t => {
  const { MOVING, MOVINGTYPED } = replay(t);
  for (const c of [MOVING, MOVINGTYPED]) { assert.equal(c.sent?.rows?.length, 2, JSON.stringify(c.sent)); fitted(c); }
});

test('a line of a game whose window DC is black (flip model) is read from the window\'s own surface', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).FLIP;
  assert.equal(c.sent?.rows?.length, 2, JSON.stringify(c.sent)); fitted(c);
});

test('a calibration of such a game takes its pictures through one capture session, closed when the calibration ends', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).HELPER;
  assert.deepEqual(c.during, ['start'], 'two lines, one helper: a helper for every picture took a processor core for the start of every line');
  assert.deepEqual(c.after, ['start', 'end']);
});

test('the game\'s own question over the line of such a game is seen after Escape, and its end too', { skip: !windows, timeout: 400000 }, t => {
  const { hidden, back, why } = replay(t).ASKED;
  assert.ok(hidden > 0 && hidden < 5000, 'the line stood over the question: ' + hidden + ' ' + why);
  assert.ok(back > 0 && back < 5000, 'the line stayed away when the question was answered: ' + back);
});

test('where Windows would draw its border round the game for such a session, none is taken and the helper is asked once', { skip: !windows, timeout: 400000 }, t => {
  assert.deepEqual(replay(t).BORDER, { starts: 1, pictures: 0 });
});

test('on a page the line before stays on screen: only the new line\'s rows are sent', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).PAGE;
  assert.equal(c.sent.rows.length, 1, JSON.stringify(c.sent));
  fitted(c);
});

test('the same speaker\'s name over the next line: not one of the new rows, sent beside them, and the line is placed from its draw calls', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).SPEAKER, { LayoutLearn } = require('../core/layout-learn.cjs');
  assert.equal(c.sent.rows.length, 1, JSON.stringify(c.sent)); assert.equal(c.sent.stood?.length, 1, 'the row that stood there');
  const said = [], learn = new LayoutLearn({ trace: s => said.push(s) });
  const dots = [...c.text].map((ch, i) => ({ i, ch, k: 'd', h: 28, b: 24, a: 28, at: { x: c.truth.pens[i], y: c.truth.cross[i] - 14, space: 'm1280x720' } }));
  learn.line(c.text, { client: [1280, 720] }); learn.rows(c.sent, { pens: { text: c.text, dots } });
  assert.equal(learn.state, 'ready', 'learned from this one line: ' + said.join('; '));
  assert.deepEqual([learn.layout.place.dx, learn.layout.place.dy], [0, 0]);
});

test('a name plate above the line and a wait mark after it are not the line; a row the detector cut at a space is read whole, one beside a bright picture ends where the text does', { skip: !windows, timeout: 400000 }, t => {
  for (const c of [replay(t).PLATE, replay(t).CUT, replay(t).WALL]) {
    const r = L.fitLine({ text: c.text, rows: c.sent.rows, vertical: false, em: 0 });
    assert.equal(r.ok, true, c.text + ': ' + r.reason);
    const off = r.cells.map((cell, i) => Math.abs(cell.x - c.truth.pens[i]));
    assert.ok(Math.max(...off) <= 2, c.text + ': largest offset ' + Math.max(...off).toFixed(2) + ' px');
    assert.deepEqual(r.cuts.slice(1), c.truth.breaks);
  }
});

test('a picture without text says so, and nothing is calibrated from it', { skip: !windows, timeout: 400000 }, t => {
  const c = replay(t).NONE;
  assert.equal(c.sent.rows, null); assert.equal(c.sent.reason, 'no text');
});

test('a line on a game window that stands still is read, and the next one too', { skip: !windows, timeout: 400000 }, t => {
  const { lines } = replay(t).WINDOW;
  assert.equal(lines.length, 2);
  for (const c of lines) { assert.ok(c.sent?.rows, c.text + ': ' + JSON.stringify(c.sent)); fitted(c); }
});

test('a hidden line is seen to be gone soon, also where each picture takes long', { skip: !windows, timeout: 400000 }, t => {
  const { sent } = replay(t).GONE;
  assert.equal(sent?.reason, 'no text', JSON.stringify(sent)); assert.ok(sent.waited < 7000, sent.waited + ' ms');
});
