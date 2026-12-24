// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Two things the reader bridge kept from an earlier moment (2026-12-25): the time of an Alt+H taken by its mouse or keyboard hook was the time the
   main loop got to it, so on a slow machine a second press handled together with the first was dropped as a bounce; and the property that
   hands a press to a DirectInput game was not set on a new reader window. MEGULIT_BRIDGE_SOURCES: another version's native folder. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');

test('presses the hooks took are told apart by when they were made, and a new reader window gets the pointer property', { skip: process.platform !== 'win32', timeout: 300000 }, async t => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-input-')); t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const fw = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319'), meta = path.join(process.env.SystemRoot, 'System32', 'WinMetadata'), native = process.env.MEGULIT_BRIDGE_SOURCES || path.join(root, 'native');
  const files = JSON.parse(fs.readFileSync(path.join(root, 'native', 'native-builds.json'), 'utf8')).find(x => x.name === 'galwindowbridge').sources.filter(f => f.endsWith('.cs')).map(f => path.join(native, path.relative('native', f)));
  const refs = ['System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll', 'System.Web.Extensions.dll',
    ...['System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll'].map(f => path.join(fw, f)).filter(fs.existsSync),
    ...fs.readdirSync(meta).filter(f => f.endsWith('.winmd')).map(f => path.join(meta, f))];
  const exe = path.join(work, 'BridgeInputReplay.exe');
  const built = spawnSync(path.join(fw, 'csc.exe'), ['/nologo', '/langversion:5', '/codepage:65001', '/platform:x64', '/main:BridgeInputReplay', '/out:' + exe, ...refs.map(f => '/reference:' + f), ...files,
    path.join(__dirname, 'helpers', 'BridgeInputReplay.cs')], { encoding: 'utf8', windowsHide: true, timeout: 240000, maxBuffer: 4 << 20 });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const ran = spawnSync(exe, [], { encoding: 'utf8', windowsHide: true, timeout: 60000, env: { ...process.env, MEGULIT_WORK: work, MEGULIT_ROOT: work, MEGULIT_NO_HOTKEYS: '1' } });
  assert.equal(ran.status, 0, ran.stdout + ran.stderr);
  const r = JSON.parse(ran.stdout);
  await t.test('keys and mouse buttons: four presses, one of them a bounce', () => assert.deepEqual([r.mouse, r.key], [3, 3]));
  await t.test('the property: on the first window, on the one that replaces it, gone once the pointer is elsewhere', () => assert.deepEqual([r.first, r.second, r.left], [true, true, false]));
});
