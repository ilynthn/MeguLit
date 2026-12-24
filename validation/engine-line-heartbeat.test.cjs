// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (a cloud run, RPG Maker VX Ace): six of eight sentences stood on the page without a translation, although it had come after
   0.1 s. The engine had told the sentence, the bridge's idle text streams then said hookActive:false, and the reader dropped the sentence
   the translation belongs to. Whoever tells the lines (source.engineLines) keeps them until its reader loses them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const Profiles = require('../core/profiles/index.cjs');
const { HookNative } = require('../core/hook-native.cjs');

const TEXT = '僕は友達と旅行に来ている。';
const chars = (engine, text) => `ToMe_CHARS engine=${engine} line=1 hidden=1 sw=544 sh=416 vx=0 vy=0 vw=0 vh=0 n=${text.length} rects=${
  [...text].map((_, i) => `${12 + i * 18},163,18,18`).join(';')} text=${text}`;

for (const engine of ['rgss', 'renpy']) test(`${engine}: the idle streams' heartbeat does not retire the engine's sentence; the engine losing its lines does`, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-line-heartbeat-'));
  for (const file of ['HookBridge.exe', 'LunaHost64.dll', 'LunaHook32.dll', 'LunaHook64.dll']) fs.writeFileSync(path.join(dir, file), '');
  const exe = path.join(dir, 'Game.exe'), told = [], bridge = new EventEmitter();
  Object.assign(bridge, { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill() {} });
  bridge.stdin.on('finish', () => bridge.emit('exit', 0));
  const h = new HookNative({ native: dir, hook: dir, logs: dir }, m => told.push(m), () => bridge);
  t.after(() => { h.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  h.setProfile(Profiles.profileFor({ engine, exe, title: 'zz-no-seed' }), { exe });
  h.configure({ hookAutoStart: true, bindEnabled: true, hookProfile: 'read', hookHide: true },
    { gameProcessId: process.pid, gameHwnd: '123', processName: 'Game', gameStarted: '6393074252169613', bound: true, clientWidth: 544, clientHeight: 416 });
  const settle = () => new Promise(done => setTimeout(done, 60));
  const beat = async () => {
    bridge.stdout.write(JSON.stringify({ type: 'hookHeartbeat', processAttached: true, streamSelected: false, receivedText: false, hookActive: false }) + '\n');
    await settle();
  };
  bridge.stdout.write(JSON.stringify({ type: 'hookProcess', path: exe }) + '\n');
  await settle();
  await beat();
  assert.notEqual(h.state.hookActive, true, 'no sentence yet');
  h.charRects(chars(engine, TEXT));
  await settle();
  assert.deepEqual([h.state.hookActive, h.state.hookSource], [true, TEXT]);
  told.length = 0;
  await beat(); await beat();
  assert.deepEqual([h.state.hookActive, h.state.receivedText, h.state.hookSource], [true, true, TEXT]);
  assert.equal(told.some(m => m.hookActive === false), false, 'the reader is never told of an inactive source');
  /* a menu over the sentence: no line is on the screen, and the sentence is still the reader's when the menu closes */
  h.charRects(`ToMe_CHARS engine=${engine} line=1 hidden=0 sw=544 sh=416 vx=0 vy=0 vw=0 vh=0 n=0 rects= text=`);
  await beat();
  assert.deepEqual([h.state.hookActive, h.state.receivedText], [true, false]);
  h.charRects(chars(engine, TEXT));
  await beat();
  assert.deepEqual([h.state.hookActive, h.state.receivedText, h.state.hookSource], [true, true, TEXT]);
  require('../core/engine-lines.cjs').lost(h, 'run');
  await beat();
  assert.equal(h.state.hookActive, false, 'from here on the streams speak for themselves');
});

/* the same cloud run: the picture said the text window was gone 3 ms before the next sentence stood in it. The reader waited out 0.7 s for a
   proof that the sentence is on the screen, although the script in the game had just put it there, and drew it a second time */
test('a sentence the RPG Maker script placed brings the reader back at once; one the engine only laid out waits as before', () => {
  const { Immersion } = require('../core/immersion.cjs'), EngineLines = require('../core/engine-lines.cjs'), TP = require('../core/text-paths.cjs');
  for (const [engine, hidden, at] of [['rgss', 1, 0], ['rgss', 0, 700], ['renpy', 1, 700]]) {
    let now = 1000; const shown = [];
    const hooks = { profile: Profiles.profileFor({ engine, exe: 'D:/g/Game.exe' }), gamePid: () => 42, state: {}, trace() {}, notify() {}, originalTextFor: t => t, deliverSource: t => im.source(t, engine) };
    const im = new Immersion(m => { if (typeof m.dialogVisible === 'boolean') shown.push([now, m.dialogVisible]); }, () => now);
    im.engineDrew = () => EngineLines.placed(hooks);
    im.configure({ immersion: true, dialogDetection: 'hook' });
    im.source('前の文。', engine); im.window(false, 'text window hidden: box 100%, picture 6%');
    shown.length = 0;
    const start = now;
    EngineLines.receive(hooks, TP.parseChars(chars(engine, TEXT).replace('hidden=1', 'hidden=' + hidden)));
    for (; now < start + 1500; now += 100) im.tick();
    assert.deepEqual(shown.map(([t, v]) => [t - start, v]), [[at, true]], engine + ' hidden=' + hidden);
  }
});
