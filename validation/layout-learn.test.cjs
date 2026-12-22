// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Calibrate, then hide (placement.calibrateThenHide; core/layout-learn.cjs in core/hook-native.cjs). A game whose lines come with
   their text but with no place on the screen: until now the hide was on from the first line and the reader drew the line in a
   box of its own. With the key the game draws its first lines itself, the window bridge reads them, and once they agree the hide
   comes on and every line is laid out character by character where the game would draw it.
   The bridge's readings are made here from the cells a game would draw at (rows, ink, the blank columns between the glyphs),
   the form native/GameTextMask.cs sends (validation/layout-rows-native.test.cjs covers the picture itself). */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { HookNative } = require('../core/hook-native.cjs');
const Profiles = require('../core/profiles/index.cjs');
const { LayoutLearn, CHECK_EVERY, GIVE_UP } = require('../core/layout-learn.cjs');
const auto = require('../core/auto-profile.cjs');

const GAME = {x0: 170, y0: 545, em: 28, pitch: 44, perRow: 23, client: [1280, 720]};
const START = {'「': .5, '『': .5, '（': .5}, END = {'。': .42, '、': .4, '」': .5, '』': .5, '）': .5};
/* the game's own layout: rows of perRow cells, 、。」 hung on the row above */
function wrap(text, g = GAME) {
  const rows = [], chars = [...text]; let row = [];
  for (const ch of chars) { if (row.length >= g.perRow && !'、。」』）'.includes(ch)) { rows.push(row); row = []; } row.push(ch); }
  if (row.length) rows.push(row); return rows;
}
/* what the window bridge sends for a line the game drew that way */
function reading(text, g = GAME, shift = [0, 0]) {
  const rows = wrap(text, g).map((row, k) => {
    const y = g.y0 + shift[1] + k * g.pitch, spans = [];
    row.forEach((ch, i) => { if (/\s/.test(ch)) return; const x = g.x0 + shift[0] + i * g.em, a = START[ch] === undefined ? .04 : START[ch], b = END[ch] === undefined ? .96 : END[ch]; spans.push([Math.round(x + a * g.em), Math.round(x + b * g.em)]); });
    const from = spans[0][0] - 3, to = spans.at(-1)[1] + 3, cols = new Array(to - from).fill('0');
    for (const [a, b] of spans) for (let q = a; q < b; q++) cols[q - from] = '1';
    return {box: [from - 2, y - 3, to - from + 4, g.em + 6], ink: [spans[0][0], y + 2, spans.at(-1)[1] - spans[0][0], g.em - 4], from, cols: cols.join('')};
  });
  return {type: 'layoutRows', source: text, cw: g.client[0], ch: g.client[1], vertical: false, rows};
}
const LINES = ['「昨日の夜、駅前の本屋で偶然先生に会ったんだけど、なんだか様子がおかしくて」', '窓の外では雨が降り続いていて、遠くの街灯だけがぼんやりと光っていた。',
  '彼女はしばらく黙ったまま、手元の本の表紙を指でなぞっていた', '「それで、結局どうすることにしたの」', '返事を待つあいだ、時計の音だけが部屋に響いていた。それはとても長い時間のように思えた。'];
const cellsOf = (text, g = GAME) => wrap(text, g).flatMap((row, k) => row.map((ch, i) => [g.x0 + i * g.em, g.y0 + k * g.pitch]));

function rig({profile = {placement: {calibrateThenHide: true}}, threads = [{id: 'a', name: 'stream', selected: true, embeddable: true}], storage = null} = {}) {
  const sent = [], events = [], traces = [], reads = [];
  const hook = new HookNative({native: __dirname, hook: __dirname, logs: 'Z:/no-fixture-log'}, m => events.push(m), () => {}, () => 1000);
  clearInterval(hook.timer);
  hook.send = m => sent.push(m); hook.trace = t => traces.push(t);
  hook.setProfile(Profiles.profileFor({settings: profile}).layers ? {...Profiles.profileFor({}), placement: {...Profiles.profileFor({}).placement, ...profile.placement}} : Profiles.profileFor({}));
  hook.ownTextFn = () => true; hook.compositedFn = () => false;
  const state = {bound: true, gameProcessId: 123, gameStarted: '1', gameHwnd: '456', coverEnabled: true, layout: {clientWidth: GAME.client[0], clientHeight: GAME.client[1]}};
  const preferences = {hookProfile: 'embed', hookHide: true, hookAutoStart: true, bindEnabled: true, maskMode: 'hook'};
  hook.process = {kill() {}}; hook.pid = 123; hook.started = '1'; hook.identity = '123|1'; hook.enabled = true; hook.route = 'embed';
  hook.state.hookThreads = threads; hook.layoutRead = t => reads.push(t);
  if (storage) hook.layoutStorage = {run: HookNative.runOf(123, '1'), ...storage};
  hook.configure(preferences, state);
  const game = (text, shift) => {
    /* the game gets the line, hidden or not; then the bridge reads what the game drew */
    const hidden = hook.enabled === true; hook.state = {...hook.state, hookSequence: (hook.state.hookSequence || 0) + 1}; hook.layoutLine(text);
    if (!hidden && reads.at(-1) === text.replace(/\n/g, '')) hook.layoutRows(reading(text, GAME, shift));
    return {hidden, placed: events.filter(e => e && e.type === 'hookCharRects' && e.engine === 'layout').at(-1)};
  };
  return {hook, sent, events, traces, reads, game, switches: () => sent.filter(m => m.type === 'enable' || m.type === 'disable'),
    placed: () => events.filter(e => e && e.type === 'hookCharRects' && e.engine === 'layout')};
}

test('the key is off in the kernel: a game without it is hidden from the first line and nothing is read or laid out', () => {
  assert.equal(Profiles.profileFor({}).placement.calibrateThenHide, false);
  const r = rig({profile: {placement: {}}});
  assert.deepEqual(r.switches().map(m => m.type), ['enable'].filter(() => r.switches().length), 'no give way');
  for (const l of LINES) assert.equal(r.game(l).hidden, true);
  assert.deepEqual(r.reads, []); assert.deepEqual(r.placed(), []);
});

test('the first lines stay the game\'s and are read; then the hide comes on and each line is laid out where the game draws it', () => {
  const r = rig();
  assert.deepEqual(r.switches().at(-1), {type: 'disable', reason: 'layout-calibration'}, 'every hide layer gives way while the layout is learned');
  const first = r.game(LINES[0]), second = r.game(LINES[1]);
  assert.equal(first.hidden, false); assert.equal(second.hidden, false);
  assert.deepEqual(r.placed(), [], 'nothing is drawn over a line the game is showing');
  assert.equal(r.switches().at(-1).type, 'enable', 'two lines agree and one wrapped: ' + r.traces.filter(t => t.startsWith('layout')).join(' | '));
  for (const text of LINES.slice(2)) {
    const {hidden, placed} = r.game(text);
    assert.equal(hidden, true, text);
    assert.equal(placed.text, text); assert.equal(placed.hidden, true); assert.deepEqual([placed.sw, placed.sh], GAME.client);
    const want = cellsOf(text);
    assert.equal(placed.rects.length, want.length);
    placed.rects.forEach((c, i) => { assert.ok(Math.abs(c[0] - want[i][0]) <= 2 && Math.abs(c[1] - want[i][1]) <= 2, `character ${i} of ${text}: ${c.slice(0, 2)} for ${want[i]}`); });
  }
});

test('a line whose row breaks are not certain is not laid out, and the next line is left to the game and read', () => {
  const r = rig();
  /* two one-row lines, then four more: no line has wrapped, so how wide a row may get is not known */
  const short = ['彼女はしばらく黙ったまま手元の本を見ていた', '窓の外では雨が静かに降り続いていた', '時計の音だけが部屋に響いていたのだった', '「それで結局どうすることにしたのかな」', '返事を待つあいだ紅茶はすっかり冷めていた', '遠くの街灯だけがぼんやりと光っていた'];
  for (const l of short) assert.equal(r.game(l).hidden, false);
  assert.equal(r.switches().at(-1).type, 'enable');
  const before = r.placed().length, long = r.game(LINES[4]);
  assert.equal(long.hidden, true);
  assert.equal(r.placed().length, before, 'not drawn at a guessed place');
  assert.ok(r.traces.some(t => /^layout: line not laid out \(width unknown\)/.test(t)), r.traces.at(-1));
  assert.deepEqual(r.switches().at(-1), {type: 'disable', reason: 'layout-calibration'});
  assert.equal(r.game(LINES[0]).hidden, false, 'the game draws the next line, and it is read');
  assert.equal(r.switches().at(-1).type, 'enable');
  const again = r.game(LINES[4]);
  assert.equal(again.placed.text, LINES[4], 'the same long line is laid out now that a line was seen to wrap');
});

test('a layout that no longer holds is found on the line that is let through, dropped, and learned again', () => {
  const r = rig();
  r.game(LINES[0]); r.game(LINES[1]);
  for (let i = 0; i < CHECK_EVERY - 1; i++) assert.equal(r.game(LINES[2 + i % 3]).hidden, true);
  assert.equal(r.game(LINES[3]).hidden, true);
  /* the game moved its text box down by 60 px: the line that is let through shows it */
  const moved = r.game(LINES[0], [0, 60]);
  assert.equal(moved.hidden, false, 'every ' + CHECK_EVERY + ' lines one is left to the game');
  assert.ok(r.traces.some(t => /is not where the layout puts it/.test(t)));
  const n = r.placed().length;
  assert.equal(r.game(LINES[1], [0, 60]).hidden, false, 'learning again: the game keeps its text');
  assert.equal(r.placed().length, n);
  const after = r.game(LINES[2], [0, 60]);
  assert.equal(after.hidden, true); assert.ok(Math.abs(after.placed.rects[0][1] - (GAME.y0 + 60)) <= 2, 'laid out at the new place');
});

test('lines that never fit: the game keeps its own text for the run and nothing is hidden', () => {
  const r = rig();
  for (let i = 0; i < GIVE_UP; i++) { r.hook.state = {...r.hook.state, hookSequence: i + 1}; r.hook.layoutLine(LINES[i % 5]); r.hook.layoutRows({type: 'layoutRows', source: LINES[i % 5], cw: 1280, ch: 720, rows: null, reason: 'no text'}); }
  assert.ok(r.traces.some(t => /this game keeps its own text for this run/.test(t)));
  assert.equal(r.hook.layoutWaits, true, 'the hide stays away'); assert.deepEqual(r.placed(), []);
  assert.deepEqual(r.switches().filter(m => m.type === 'enable').length, 0);
});

test('a read-only stream on an engine that keeps its glyphs: stored, this run keeps the game\'s text, one notice; hidden from the first line of the next start', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'c'.repeat(64);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)}, threads = [{id: 'a', name: 'stream', selected: true, embeddable: false}];
  const r = rig({threads, storage}); const notices = [];
  r.hook.notify = m => { if (m.hookMessage) notices.push(m.hookMessage); };
  r.hook.state.hookGlyphHide = 'cached';
  for (const l of LINES) assert.equal(r.game(l).hidden, false, 'this run: ' + l);
  assert.deepEqual(r.switches().filter(m => m.type === 'enable'), []);
  assert.equal(notices.length, 1, 'one notice'); assert.match(notices[0], /重新启动游戏后从第一句开始隐藏/);
  assert.equal(auto.layoutLoad(root, key).fromStart, true);
  const next = rig({threads, storage});
  assert.equal(next.switches().at(-1)?.type !== 'disable', true, 'the next start does not give way');
  const first = next.game(LINES[2]);
  assert.equal(first.hidden, true); assert.equal(first.placed.text, LINES[2]);
});

test('a stored layout is checked on the first line of a run, then used; 重新校准 drops it', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'd'.repeat(64);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)};
  const a = rig({storage}); a.game(LINES[0]); a.game(LINES[1]);
  assert.ok(auto.layoutLoad(root, key), 'kept on this PC');
  const b = rig({storage});
  assert.equal(b.game(LINES[3]).hidden, false, 'the first line is the game\'s and is compared with the stored layout');
  assert.equal(b.game(LINES[2]).hidden, true);
  auto.store(root, key, {schema: auto.SCHEMA, key, settings: {}});
  assert.deepEqual(auto.list(root).map(r => r.key), [key], 'the layout file is not a calibration record');
  auto.clear(root, key); assert.equal(auto.layoutLoad(root, key), null);
});

test('the layout never leaves this PC: a calibration report carries none of it', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'e'.repeat(64);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  fs.mkdirSync(path.join(root, 'data', 'config'), {recursive: true});
  fs.writeFileSync(path.join(root, 'data', 'config', 'library.json'), JSON.stringify({sharedAdaptation: true, autoProfileShare: true}));
  const learn = new LayoutLearn({save: l => auto.layoutStore(root, key, l)});
  for (const l of LINES.slice(0, 2)) { learn.line(l, {client: GAME.client, hidden: false}); learn.rows(reading(l), {writable: true}); }
  const layout = auto.layoutLoad(root, key); assert.ok(layout);
  const record = auto.record({key, engine: 'yuris', exe: 'game.exe', result: {mode: 'hide', settings: {page: {effectFrames: true}}, score: {lines: 20, metrics: {}}, candidates: []}});
  auto.store(root, key, record);
  const bodies = [], feed = require('../services/auto-profile-feed.cjs');
  await feed.report(root, auto.load(root, key), {fetcher: async (url, init) => { bodies.push(String(init && init.body || '')); return new Response('{}', {status: 200, headers: {'content-type': 'application/json'}}); }}).catch(() => {});
  for (const body of bodies) { assert.doesNotMatch(body, /linePitch|startRule|"origin"|layout/); }
  assert.equal(JSON.stringify(auto.load(root, key)).includes('linePitch'), false, 'the record a report is made from holds no layout');
});

test('a game whose engine reports where its characters are is not calibrated from the picture', () => {
  const r = rig();
  r.game(LINES[0]);
  r.hook.layoutNotNeeded('engine');
  assert.equal(r.hook.layoutWaits, false); assert.equal(r.switches().at(-1).type, 'enable', 'the hide is back as before');
  assert.equal(r.game(LINES[1]).hidden, true); assert.deepEqual(r.placed(), []);
});
