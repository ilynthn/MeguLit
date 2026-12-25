// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (a line came up 0.6 s late, and its shape shrank and grew again): the page reports the places of its text while the window that
   shows them is busy; the reports queued up in the bridge, which then put every old shape on the window in turn. Only the newest one of a
   kind is put on, and its number is answered (the page takes that answer for the earlier numbers too). The whole-layer shape of a lookup
   drag is another kind, and nothing is passed over across the lookup closing. MEGULIT_BRIDGE_SOURCES: another version's native folder. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');

test('reports waiting in the bridge: the window gets the newest shape, not every old one', { skip: process.platform !== 'win32', timeout: 300000 }, async t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-region-')); t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const fw = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319'), meta = path.join(process.env.SystemRoot, 'System32', 'WinMetadata'), native = process.env.MEGULIT_BRIDGE_SOURCES || path.join(root, 'native');
  const files = JSON.parse(fs.readFileSync(path.join(root, 'native', 'native-builds.json'), 'utf8')).find(x => x.name === 'galwindowbridge').sources.filter(f => f.endsWith('.cs')).map(f => path.join(native, path.relative('native', f)));
  const refs = ['System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.Web.Extensions.dll',
    ...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll'].map(f => path.join(fw, f)).filter(fs.existsSync),
    ...fs.readdirSync(meta).filter(f => f.endsWith('.winmd')).map(f => path.join(meta, f))];
  const exe = path.join(work, 'BridgeRegionQueue.exe');
  const built = spawnSync(path.join(fw, 'csc.exe'), ['/nologo', '/langversion:5', '/codepage:65001', '/platform:x64', '/main:BridgeRegionQueue', '/out:' + exe, ...refs.map(f => '/reference:' + f), ...files,
    path.join(__dirname, 'helpers', 'BridgeRegionQueue.cs')], { encoding: 'utf8', windowsHide: true, timeout: 240000, maxBuffer: 4 << 20 });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const ran = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true, timeout: 60000, env: { ...process.env, MEGULIT_WORK: work, MEGULIT_ROOT: work, MEGULIT_NO_HOTKEYS: '1' } });
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  const r = JSON.parse(ran.stdout);
  await t.test('four reports queued: one shape, the last number answered', () => assert.deepEqual(r.queued, { shapes: ['300x40'], shown: [4] }));
  await t.test('a report on its own is put on and answered, sent again it is answered again', () => assert.deepEqual([r.alone.shown, r.again.shown, r.alone.shapes.length], [[5], [5], 1]));
  await t.test('text, a drag, text again: each kind once, in that order', () => assert.deepEqual(r.drag.shown, [7, 9, 11]));
  await t.test('nothing is passed over across the lookup closing', () => assert.deepEqual(r.lookup.shown, [12, 13]));
});
