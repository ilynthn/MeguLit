// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 (core/reading-rules.cjs over the cloud runs, samples that had passed): the engine had told its sentence and the reader showed it, then
   a text stream of the same game said something else and took its place. Artemis: the sentence without the words the game sets a reading over.
   Ren'Py: what the engine writes to its own log while the game starts over. All engines that tell their sentences share the rule (source.engineLines).
   KiriKiri: the names of the layers of a settings page (source.drawnPieces) */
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

/* KiriKiri has its own way in (source.drawnPieces): a row the engine never draws is delivered by itself after a moment */
function kirikiri(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let now = 100000, line = 0; const shown = [];
  const h = new HookNative({ native: __dirname, hook: __dirname, logs: 'Z:/no-fixture-log' }, m => { if (m.hookSource) shown.push(m.hookSource); }, () => {}, () => now);
  clearInterval(h.timer); h.trace = () => {}; h.send = () => {}; t.after(() => h.stop()); h.setProfile(Profiles.profileFor({ engine: 'kirikiri' }));
  h.pid = 7; h.started = 's'; h.learnedStorage = { run: HookNative.runOf(7, 's'), load: what => what === 'pieces' ? 'v=1 split=1' : null, save: () => true }; // the second start of the game, as in the log
  const tick = ms => { now += ms; t.mock.timers.tick(ms); };
  const say = (phase, text = '') => h.pageLine({ type: 'hookEngineLine', engine: 'krkr', phase, line, same: false, nvl: false, x0: 56, y0: 459, x1: 748, y1: 459, size: 22, sw: 804, sh: 604, count: text.length, text });
  const stream = text => { h.deliverSource(text, 'live', '', 0, { type: 'hookSource', origin: 'live', hookSource: text }); tick(3000); };
  const draw = text => { line++; say('begin'); tick(100); say('end', text); tick(3000); };
  stream('静かだ。次だ。'); draw('静かだ。'); draw('次だ。'); shown.length = 0;
  return { shown, stream, draw };
}
for (const name of ['スライダー背景' + 'スライダータブ'.repeat(20), '選択肢ボタン']) test(`kirikiri: the name of the game's own layer is no line (${name.slice(0, 7)})`, t => {
  const g = kirikiri(t); g.stream(name); assert.deepEqual(g.shown, []);
  g.draw('「もうすぐだね」'); assert.deepEqual(g.shown, ['「もうすぐだね」']);
});
test('kirikiri: a sentence the engine did not draw still comes from its stream', t => {
  const g = kirikiri(t); g.stream('駅前の店はもう閉まっていた。'); assert.deepEqual(g.shown, ['駅前の店はもう閉まっていた。']);
});
