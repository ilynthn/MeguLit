// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: two AliceSoft System4 games were not read at all, or had the names of their data files taken for sentences, once the game
   waited at its first window (hide.startHold): the engine's DLLs are loaded after that window, and engine detection had already looked.
   native/megulithook/selftest/latemodules.cpp loads such DLLs in a held program, run-hold.cmd `loading` has one write in the window while
   it is being loaded. This keeps the wiring and those replays in place. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('a held game whose engine is not known yet, or only half of it, has detection look again', () => {
  const src = read('native/megulithook/enginecontrol.cpp'), hijack = src.slice(src.indexOf('static void DetectFirst()\n{'));
  assert.match(hijack, /LateModules::Before\(\);\s+if \(!DetectSafely\(\)\)/);
  assert.match(hijack, /if \(!EngineWhole\(\)\)\s+LateModules::Start\(DetectLate\);/);
  assert.match(src, /EngineTook != "Alice" \|\| MeguLitVmHooked/);
});

test('the hooks for a game without an engine go once the engine is found', () => {
  const src = read('native/megulithook/enginecontrol.cpp');
  assert.match(src, /if \(DetectSafely\(\) && GenericLast > GenericAfter\)\s+\{\s+MeguLitDropHooks\(GenericAfter, GenericLast\);/);
});

test('both replays belong to the native self-tests, and the header reaches the hook build', () => {
  assert.match(read('native/megulithook/selftest/run.cmd'), /run-latemodules\.cmd" \|\| exit \/b 1/);
  assert.match(read('native/fontprobe/selftest/run-hold.ps1'), /Run 'loading' 1500/);
  for (const f of ['build-x86.cmd', 'build-x64.cmd']) assert.match(read('native/megulithook/' + f), /for %%F in \([^)]*\bLateModules\.h\b[^)]*\) do copy/);
});
