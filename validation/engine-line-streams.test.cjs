// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 (core/reading-rules.cjs over the cloud runs, samples that had passed): the engine had told its sentence and the reader showed it, then
   a text stream of the same game said something else and took its place. Artemis: the sentence without the words the game sets a reading over.
   Ren'Py: what the engine writes to its own log while the game starts over. All engines that tell their sentences share the rule (source.engineLines) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const Profiles = require('../core/profiles/index.cjs');
const TP = require('../core/text-paths.cjs');
const { HookNative } = require('../core/hook-native.cjs');

const ENGINES = ['artemis', 'renpy', 'unity'];
const wait = ms => new Promise(done => setTimeout(done, ms));
function game(t, engine) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-line-streams-')), bridge = new EventEmitter();
  for (const file of ['HookBridge.exe', 'LunaHost64.dll', 'LunaHook32.dll', 'LunaHook64.dll']) fs.writeFileSync(path.join(dir, file), '');
  Object.assign(bridge, { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill() {} });
  bridge.stdin.on('finish', () => bridge.emit('exit', 0));
  const exe = path.join(dir, 'Game.exe'), h = new HookNative({ native: dir, hook: dir, logs: dir }, () => {}, () => bridge);
  t.after(() => { h.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  h.setProfile(Profiles.profileFor({ engine, exe, title: 'zz-no-seed' }), { exe });
  h.configure({ hookAutoStart: true, bindEnabled: true, hookProfile: 'read', hookHide: true },
    { gameProcessId: process.pid, gameHwnd: '123', processName: 'Game', gameStarted: '6393074252169613', bound: true, clientWidth: 1280, clientHeight: 720 });
  let line = 0;
  return {
    shown: () => h.state.hookSource,
    tell(text, ruby) { h.charRects(TP.formatChars({ engine, line: ++line, hidden: true, sw: 1280, sh: 720, rects: [...text].map((_, i) => [100 + i * 30, 560, 30, 30]), text, ...(ruby && { ruby }) })); },
    stream(text) { h.source({ text, sourceName: 'Stream', sourceCode: 'HS@1', gameProcessId: process.pid }, 'Stream'); },
  };
}

for (const engine of ENGINES) {
  test(`${engine}: a stream without the words that have a reading does not take the place of the whole sentence`, async t => {
    const g = game(t, engine), whole = '昨日の夕方、港で翡翠を見つけた。';
    g.tell(whole, [[8, 2, 'カワセミ']]); await wait(30);
    assert.equal(g.shown(), whole);
    g.stream('昨日の夕方、港でを見つけた。'); await wait(550);
    assert.equal(g.shown(), whole, 'the word is left out');
    g.stream('昨日の夕方、港でカワセミを見つけた。'); await wait(550);
    assert.equal(g.shown(), whole, 'the reading is in its place');
  });
  test(`${engine}: what the engine notes for itself is no line of a Japanese game`, async t => {
    const g = game(t, engine), line = '最初の文章はここにある。';
    g.tell(line); await wait(30);
    g.stream('Cleaning stores took 0.00s\nInit translation took 0.00s\nBuild styles took 0.01s'); await wait(550);
    assert.equal(g.shown(), line);
  });
  /* right before and right after: another sentence that only the stream carries */
  test(`${engine}: a sentence the engine did not tell still comes from its stream`, async t => {
    const g = game(t, engine), other = '駅前の店はもう閉まっていた。';
    g.tell('昨日の夕方、港で翡翠を見つけた。', [[8, 2, 'カワセミ']]); await wait(30);
    g.stream(other); await wait(550);
    assert.equal(g.shown(), other);
  });
}
