// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { HookNative } = require('../core/hook-native.cjs');
const { profileFor } = require('../core/profiles/index.cjs');

test('WHITE ALBUM2 clears the previous line after a short line returns with different prefixes', () => {
  const profile = profileFor({
    exe: 'WA2.exe',
    exeSha256: 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b',
  });
  assert.equal(profile.gameKey, 'white-album-2');
  assert.equal(profile.match, 'exe');

  const bridge = { galStatus() {} };
  const document = {
    documentElement: {},
    body: { classList: { toggle() {} } },
    head: { append() {} },
    createElement: () => ({}),
    querySelectorAll: () => [],
  };
  const timers = new Map();
  let now = 1_000_000;
  const reader = fs.readFileSync(path.join(__dirname, '../web/reader/modules/hook-reader.js'), 'utf8');
  vm.runInNewContext(reader, {
    window: { __megulitChinese: bridge },
    document,
    Date: { now: () => now },
    MutationObserver: class { observe() {} },
    setTimeout: (fn, ms) => { timers.set(fn, now + ms); return fn; },
    clearTimeout: fn => timers.delete(fn),
  });
  bridge.galStatus({ hookActive: true });

  const hook = new HookNative({ native: __dirname, hook: __dirname }, event => {
    if (event.type === 'hookPage') bridge.hookPage(event);
    else if (event.hookSource) bridge.galStatus(event);
  }, () => {}, () => now);
  hook.trace = () => {};
  hook.send = () => {};
  hook.setProfile(profile);

  function push(text, gap) {
    now += gap;
    hook.emitSource(text, 'live');
    now += 200;
    for (const [fn, due] of timers) {
      if (due <= now) {
        timers.delete(fn);
        fn();
      }
    }
  }

  // The log had a seven-character line, two copies with different two-character
  // prefixes, then distinct new lines. All text here is synthetic.
  const first = '「また来て…」';
  const next = '雨がやんだので窓を開けた。';
  const last = '風が静かな部屋に入ってきた。';
  push(first, 4000);
  push('鈴木' + first, 3200);
  push('佐藤' + first, 4500);
  push(next, 1500);
  assert.equal(bridge.hookReaderStatus().chars, next.length);
  push(last, 4000);
  assert.equal(bridge.hookReaderStatus().chars, last.length);
  assert.deepEqual(Array.from(bridge.hookPageLines()), [], 'the previous line is absent from the reader');
});
