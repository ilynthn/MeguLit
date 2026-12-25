// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 编号 26 复审：先校准再隐藏（core/layout-learn.cjs）。隐藏开着的第一句画面还没答复时，过了 HELD_MS 阅读层先把这句画上（overdue）；
   接着画面说游戏的字不在，隐藏关一下看这句回不回来（giving）。以前这时阅读层不让开：游戏把这句画回来，阅读层的同一句还画在同一个位置，
   两份日文叠着，直到看完（validation/layout-learn.test.cjs 里没过 HELD_MS 的同一段，阅读层是让开的）。
   下面的 rig 抄自 validation/layout-learn.test.cjs。 */
const test = require('node:test'), assert = require('node:assert/strict');
const { HookNative } = require('../core/hook-native.cjs');
const Profiles = require('../core/profiles/index.cjs');

const GAME = {x0: 170, y0: 545, em: 28, pitch: 44, perRow: 23, client: [1280, 720]};
const START = {'「': .5, '『': .5, '（': .5}, END = {'。': .42, '、': .4, '」': .5, '』': .5, '）': .5};
/* the game's own layout: rows of perRow cells, 、。」 hung on the row above */
function wrap(text, g = GAME) {
  const rows = [], chars = [...text]; let row = [];
  for (const ch of chars) { if (row.length >= g.perRow && !'、。」』）'.includes(ch)) { rows.push(row); row = []; } row.push(ch); }
  if (row.length) rows.push(row); return rows;
}
/* what the window bridge sends for a line the game drew that way */
function reading(text, g = GAME, shift = [0, 0], glyph = g.em) {
  const rows = wrap(text, g).map((row, k) => {
    const y = g.y0 + shift[1] + k * g.pitch, spans = [];
    row.forEach((ch, i) => { if (/\s/.test(ch)) return; const x = g.x0 + shift[0] + i * g.em, a = START[ch] === undefined ? .04 : START[ch], b = END[ch] === undefined ? .96 : END[ch]; spans.push([Math.round(x + a * glyph), Math.round(x + b * glyph)]); });
    const from = spans[0][0] - 3, to = spans.at(-1)[1] + 3, cols = new Array(to - from).fill('0');
    for (const [a, b] of spans) for (let q = a; q < b; q++) cols[q - from] = '1';
    return {box: [from - 2, y - 3, to - from + 4, glyph + 6], ink: [spans[0][0], y + 2, spans.at(-1)[1] - spans[0][0], glyph - 4], from, cols: cols.join('')};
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
  const resize = client => { hook.configure(preferences, {...state, layout: {clientWidth: client[0], clientHeight: client[1]}}); };
  /* left: what the picture still shows of a line that was hidden (none: the hide reaches the game's text) */
  /* back: what the picture shows once the hide went off for the line it hid (default: the game draws it again) */
  const game = (text, shift, g = GAME, read = null, left = null, back = null) => {
    /* the game gets the line, hidden or not; then the bridge reads what the game drew */
    const hidden = hook.enabled === true; hook.state = {...hook.state, hookSequence: (hook.state.hookSequence || 0) + 1}; hook.layoutLine(text);
    if (!hidden && reads.at(-1) === text.replace(/\n/g, '')) hook.layoutRows(read || reading(text, g, shift));
    if (hidden) for (let i = 0; i < 4 && reads.at(-1) === text.replace(/\n/g, '') && hook.layoutLearn?.held; i++) hook.layoutRows(left || {type: 'layoutRows', source: text, cw: g.client[0], ch: g.client[1], rows: null, reason: 'no text'});
    if (hidden) for (let i = 0; i < 4 && reads.at(-1) === text.replace(/\n/g, '') && hook.layoutLearn?.giving; i++) hook.layoutRows(back || reading(text, g, shift));
    return {hidden, placed: events.filter(e => e && e.type === 'hookCharRects' && e.engine === 'layout').at(-1)};
  };
  /* does the reader keep off the line on screen (hookGameDraws) */
  const aside = () => hook.state.hookGameDraws === true;
  return {hook, sent, events, traces, reads, game, resize, aside, switches: () => sent.filter(m => m.type === 'enable' || m.type === 'disable'),
    placed: () => events.filter(e => e && e.type === 'hookCharRects' && e.engine === 'layout')};
}

test('隐藏关一下看这句回不回来时，阅读层已经画上的这句先让开，游戏画回来的字上没有第二份', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  /* drawSkipped: the engine left the line undrawn, so an overdue line may be painted (core/hook-native.cjs leftOut) */
  const r = rig({threads: [{id: 'a', name: 'stream', selected: true, embeddable: true, drawSkipped: 1}]}); r.game(LINES[0]); r.game(LINES[1]);
  r.hook.state = {...r.hook.state, hookSequence: 9}; r.hook.layoutLine(LINES[2]);
  t.mock.timers.tick(1300);
  assert.equal(r.placed().at(-1)?.text, LINES[2], '画面迟迟不答，阅读层先画上');
  assert.equal(r.aside(), false);
  const none = {type: 'layoutRows', source: LINES[2], cw: 1280, ch: 720, rows: null, reason: 'no text'};
  r.hook.layoutRows(none); r.hook.layoutRows(none);
  assert.equal(r.switches().at(-1).type, 'disable', '隐藏关一下');
  assert.equal(r.aside(), true, '阅读层让开：游戏可能正把这句画回来');
  const n = r.placed().length; t.mock.timers.tick(1300);
  assert.equal(r.placed().length, n, '看的时候不因为等太久又画上');
  r.hook.layoutRows(reading(LINES[2]));
  assert.equal(r.switches().at(-1).type, 'enable'); assert.equal(r.aside(), false); assert.equal(r.placed().at(-1).text, LINES[2], '看完隐藏回来，阅读层画这句');
});
