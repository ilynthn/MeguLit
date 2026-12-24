// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: a Unity game started with learning mode showed a black window, then ended with a corrupted heap (0xc0000374). Two threads
   of the hook DLL inserted hooks at once and shared one slot of the hook table: the refused one freed the text buffer the live one writes to.
   native/megulithook/selftest/hookslots.cpp runs the shipped insert code on two threads; this keeps the code and that replay in place. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const body = (src, name) => { const at = src.indexOf(name); assert.ok(at >= 0, name); return src.slice(at, src.indexOf('\n}', at)); };

test('an insert takes its slot once and only ever touches that one', () => {
  const insert = body(read('native/megulithook/main.cc'), 'bool NewHook_1(');
  assert.match(insert, /const LONG slot = InterlockedIncrement\(&currentHook\);/);
  assert.equal(insert.match(/\bcurrentHook\b/g).length, 1, 'the shared counter is not read again');
  assert.equal(insert.match(/\(\*hooks\)\[slot\]\.(?:Insert|Clear)\(/g).length, 2);
});

test('a hook stub is filled in its own copy, never in the shared template', () => {
  const src = read('native/megulithook/texthook.cc');
  assert.equal(src.match(/const BYTE common_hook\[\]/g)?.length, 2, 'the template is constant, 32- and 64-bit');
  assert.doesNotMatch(body(src, 'bool TextHook::InsertHookCode()'), /\(common_hook \+/);
});

test('the two-thread replay belongs to the native self-tests', () => {
  assert.match(read('native/megulithook/selftest/run.cmd'), /run-hookslots\.cmd" \|\| exit \/b 1/);
});
