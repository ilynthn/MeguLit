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
const { LayoutLearn, GIVE_UP, UNPLACED } = require('../core/layout-learn.cjs');
const auto = require('../core/auto-profile.cjs');
const { EventEmitter } = require('node:events'), { PassThrough } = require('node:stream');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');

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

function rig({profile = {placement: {calibrateThenHide: true}}, threads = [{id: 'a', name: 'stream', selected: true, embeddable: true}], storage = null, exe = ''} = {}) {
  const sent = [], events = [], traces = [], reads = [];
  /* cells for the reader's unpainted copy of a line the game draws */
  const unpainted = new Set();
  const hook = new HookNative({native: __dirname, hook: __dirname, logs: 'Z:/no-fixture-log'}, m => { events.push(m); if (m?.type === 'hookCharRects' && hook.state.hookGameLinePlaced === true) unpainted.add(m); }, () => {}, () => 1000);
  clearInterval(hook.timer);
  hook.send = m => sent.push(m); hook.trace = t => traces.push(t);
  hook.setProfile(Profiles.profileFor({settings: profile}).layers ? {...Profiles.profileFor({}), placement: {...Profiles.profileFor({}).placement, ...profile.placement}} : Profiles.profileFor({}));
  if (exe) hook.setProfile(Profiles.profileFor({exe}));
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
  const game = (text, shift, g = GAME, read = null, left = null, back = null, stays = false) => {
    /* the game gets the line, hidden or not; then the bridge reads what the game drew */
    const hidden = hook.enabled === true; hook.state = {...hook.state, hookSequence: (hook.state.hookSequence || 0) + 1}; hook.layoutLine(text);
    if (!hidden && reads.at(-1) === text.replace(/\n/g, '')) hook.layoutRows(read || reading(text, g, shift));
    if (hidden) for (let i = 0; i < 4 && reads.at(-1) === text.replace(/\n/g, '') && hook.layoutLearn?.held; i++) hook.layoutRows(left || {type: 'layoutRows', source: text, cw: g.client[0], ch: g.client[1], rows: null, reason: 'no text'});
    if (hidden) for (let i = 0; i < 4 && reads.at(-1) === text.replace(/\n/g, '') && hook.layoutLearn?.giving; i++) hook.layoutRows(back || reading(text, g, shift));
    /* the hide is told of the line on the screen again and the picture is read once more */
    for (let i = 0; i < 4 && reads.at(-1) === text.replace(/\n/g, '') && hook.layoutLearn?.held?.again; i++) hook.layoutRows(stays ? reading(text, g, shift) : {type: 'layoutRows', source: text, cw: g.client[0], ch: g.client[1], rows: null, reason: 'no text'});
    return {hidden, placed: events.filter(e => e && e.type === 'hookCharRects' && e.engine === 'layout' && !unpainted.has(e)).at(-1)};
  };
  /* does the reader keep off the line on screen (hookGameDraws) */
  const aside = () => hook.state.hookGameDraws === true;
  return {hook, sent, events, traces, reads, game, resize, aside, switches: () => sent.filter(m => m.type === 'enable' || m.type === 'disable'),
    placed: () => events.filter(e => e && e.type === 'hookCharRects' && e.engine === 'layout' && !unpainted.has(e)), over: () => [...unpainted]};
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

test('魔法使いの夜: a game known to stack its sentences down one page is hidden from the first line and stays hidden; VNDB\'s guess about a page changes nothing', () => {
  const r = rig(); r.hook.flowPage = true; r.hook.configure(r.hook.preferences, r.hook.windowState);
  /* each sentence stands under the last, and the picture still shows the page's earlier ones */
  LINES.forEach((text, k) => {
    const {hidden} = r.game(text, [0, k * GAME.pitch * 2], GAME, null, reading(LINES[0]));
    assert.equal(hidden, true, 'the original is hidden: ' + text); assert.equal(r.aside(), false, 'the reader draws it: ' + text);
  });
  assert.deepEqual(r.reads, [], 'nothing is learned off a page'); assert.deepEqual(r.events.filter(e => e.hookNoticeFor === 'layout'), []);
  const guess = rig(); guess.hook.profile = {...guess.hook.profile, vndbLayout: 'nvl'}; assert.equal(guess.hook.flowPage, true);
  assert.equal(guess.game(LINES[0]).hidden, false, 'a guess: the game is still asked where it draws');
});

test('while nobody knows where the game\'s text stands the reader shows nothing, its translation neither; the first line with a place has both', () => {
  const r = rig();
  r.game(LINES[0], null, GAME, {type: 'layoutRows', source: LINES[0], rows: null, reason: 'no picture'});
  assert.equal(r.aside(), true, 'no picture of the line: it is the game\'s');
  r.game(LINES[0]); r.game(LINES[1]); assert.equal(r.aside(), true);
  r.game(LINES[2]); assert.equal(r.aside(), false, 'the first line on its own place');
  assert.equal(r.hook.state.hookTranslationApart, undefined, 'no place, no translation: it is not put anywhere else');
});

test('lines whose row breaks are not certain are not laid out; after several in a row the next line is left to the game and read', () => {
  const r = rig();
  /* six one-row lines: no line has wrapped, so how wide a row may get is not known */
  const short = ['彼女はしばらく黙ったまま手元の本を見ていた', '窓の外では雨が静かに降り続いていた', '時計の音だけが部屋に響いていたのだった', '「それで結局どうすることにしたのかな」', '返事を待つあいだ紅茶はすっかり冷めていた', '遠くの街灯だけがぼんやりと光っていた'];
  for (const l of short) assert.equal(r.game(l).hidden, false);
  assert.equal(r.switches().at(-1).type, 'enable');
  const before = r.placed().length;
  for (let i = 0; i < UNPLACED; i++) assert.equal(r.game(LINES[4]).hidden, true, 'one such line does not bring the game\'s text back');
  assert.deepEqual(r.placed().slice(before).map(p => p.approx), Array(UNPLACED).fill(true), 'only sent as a guess: where it starts');
  assert.deepEqual(r.switches().at(-1), {type: 'disable', reason: 'layout-calibration'});
  assert.equal(r.game(LINES[0]).hidden, false, 'the game draws the next line, and it is read');
  assert.equal(r.switches().at(-1).type, 'enable');
  assert.equal(r.game(LINES[4]).placed.text, LINES[4], 'the same long line is laid out now that a line was seen to wrap');
});

test('once hidden the game\'s text does not come back on its own, however long the player reads', () => {
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]); r.game(LINES[2]); /* the first hidden line: is it given back */
  const n = r.switches().length;
  for (let i = 0; i < 200; i++) assert.equal(r.game(LINES[i % 5]).hidden, true, 'line ' + i);
  assert.equal(r.switches().length, n, 'the hide is never switched off and on again');
});

test('another window size: the next line is compared; one that is somewhere else drops the layout and it is learned again', () => {
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
  r.resize([1920, 1080]);
  assert.equal(r.game(LINES[2]).hidden, true);
  const big = {x0: 255, y0: 900, em: 42, pitch: 66, perRow: 23, client: [1920, 1080]};
  assert.equal(r.game(LINES[0], undefined, big).hidden, false, 'one line is the game\'s');
  assert.ok(r.traces.some(t => /is not where the layout puts it/.test(t)));
  assert.equal(r.game(LINES[1], undefined, big).hidden, false, 'learning again');
  const after = r.game(LINES[2], undefined, big);
  assert.equal(after.hidden, true); assert.ok(Math.abs(after.placed.rects[0][1] - big.y0) <= 2, 'laid out at the new place');
});

test('another font: one line is compared, once per font; the font of a stored layout is known on the next start', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'b'.repeat(64);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)};
  const font = (r, face) => r.hook.glyphHide({state: 'key', face, size: 28});
  const r = rig({storage}); font(r, 'Mincho'); r.game(LINES[0]); r.game(LINES[1]);
  assert.equal(r.game(LINES[2]).hidden, true);
  font(r, 'Gothic'); assert.equal(r.game(LINES[0]).hidden, false); assert.equal(r.game(LINES[1]).hidden, true);
  for (const face of ['Mincho', 'Gothic', 'Mincho']) { font(r, face); assert.equal(r.game(LINES[2]).hidden, true, 'back to a font that was compared: ' + face); }
  const same = rig({storage}); font(same, 'Mincho'); assert.equal(same.game(LINES[0]).hidden, true);
  const other = rig({storage}); font(other, 'Kaisho'); assert.equal(other.game(LINES[0]).hidden, false);
});

test('lines that never fit: the game keeps its own text for the run and nothing is hidden', () => {
  const r = rig(), notices = [], notify = r.hook.notify.bind(r.hook), before = JSON.stringify(r.hook.preferences);
  r.hook.notify = m => { if (m.hookNotice) notices.push(m.hookNotice); notify(m); };
  for (let i = 0; i < GIVE_UP + 5; i++) { r.hook.state = {...r.hook.state, hookSequence: i + 1}; r.hook.layoutLine(LINES[i % 5]); r.hook.layoutRows({type: 'layoutRows', source: LINES[i % 5], cw: 1280, ch: 720, rows: null, reason: 'no text'}); }
  assert.ok(r.traces.some(t => /this game keeps its own text for this run/.test(t)));
  assert.equal(r.hook.layoutWaits, true, 'the hide stays away'); assert.deepEqual(r.placed(), []);
  assert.deepEqual(r.switches().filter(m => m.type === 'enable').length, 0);
  assert.equal(notices.length, 1, 'said once in the reader'); assert.match(notices[0], /点这里反馈/); assert.doesNotMatch(notices[0], /悬浮框/);
  const i18n = fs.readFileSync(path.join(__dirname, '../web/reader/modules/i18n.js'), 'utf8'), row = i18n.split("'" + notices[0] + "':[")[1];
  assert.match(row.slice(0, 400), /at the top of the main window[\s\S]*メイン画面上部/, 'in English and Japanese too');
  assert.equal(JSON.stringify(r.hook.preferences), before, 'the display mode is the player\'s: nothing is switched');
  r.hook.layoutRecheck(); r.game(LINES[0]); r.game(LINES[1]);
  assert.equal(r.game(LINES[2]).hidden, true, '重新校准 learns the game again');
});

test('a game no picture can be had of: the player is told once after as many lines, and it is learned all the same when a picture comes', () => {
  const r = rig(), notices = [], notify = r.hook.notify.bind(r.hook); r.hook.notify = m => { if (m.hookNotice) notices.push(m.hookNotice); notify(m); };
  const blind = i => { r.hook.state = {...r.hook.state, hookSequence: i + 1}; r.hook.layoutLine(LINES[i % 5]); for (let k = 0; k < 4; k++) r.hook.layoutRows({type: 'layoutRows', source: LINES[i % 5], cw: 1280, ch: 720, rows: null, reason: 'no picture'}); };
  for (let i = 0; i < GIVE_UP - 1; i++) blind(i);
  assert.equal(notices.length, 0, 'not in the first lines');
  for (let i = GIVE_UP - 1; i < GIVE_UP * 3; i++) blind(i);
  assert.equal(notices.length, 1); assert.doesNotMatch(notices[0], /悬浮框/);
  r.game(LINES[0]); r.game(LINES[1]); assert.equal(r.game(LINES[2]).hidden, true);
});

/* 2026-12-23 あやかしびと（妖人）体験版, live: the hide was tried, did not reach the whole line and was taken back; the glyphs blanked
   meanwhile stayed in the engine's sheet and the game's own lines had holes until it was restarted. An engine is a sheet of glyphs
   here: a character is rasterised on first use, blank while the layer blanks (keeps), or for every line (redraws). */
function sheet(r, keeps) {
  const have = new Map(), seen = new Set(), shown = [];
  const use = () => r.sent.filter(m => m.type === 'glyphUse').at(-1)?.use;
  return {shown, use, line(text, left = null) {
    const blanking = r.hook.enabled === true && use() === 'blank', watching = use() === 'watch';
    let repeat = 0, kept = 0;
    for (const c of new Set(text)) { if (seen.has(c)) { repeat++; if (keeps) kept++; } if (!keeps || !have.has(c)) have.set(c, !blanking); }
    for (const c of text) seen.add(c);
    if (watching) r.hook.glyphHide({state: 'watch', fresh: 1, late: 0, repeat, kept});
    const visible = [...text].map(c => have.get(c) ? c : '_').join(''); shown.push(visible);
    return {...r.game(text, undefined, GAME, null, /[^_]/.test(visible) ? {...reading(text), ...(left || {})} : null), visible};
  }};
}
test('an engine that keeps its glyphs: none is ever blanked, so the lines the game goes on drawing are whole', () => {
  const r = rig({threads: [{id: 'a', name: 'stream', selected: true, embeddable: false}]}), game = sheet(r, true);
  for (let k = 0; k < 3; k++) for (const l of LINES) { const g = game.line(l); assert.equal(g.visible, l, 'the line on screen has no holes'); assert.equal(g.placed, undefined, 'and nothing is drawn over it'); }
  assert.equal(r.hook.layoutLearn.state, 'off'); assert.equal(game.use(), 'keep');
  assert.match(r.hook.state.hookNotice, /原文藏不住/);
});

test('an engine that rasterises every line again: its glyphs are blanked once that was seen, on the next start from the first line', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'c'.repeat(64);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)}, threads = [{id: 'a', name: 'stream', selected: true, embeddable: false}];
  const r = rig({threads, storage}), game = sheet(r, false);
  assert.equal(game.use(), 'watch', 'before the first line');
  assert.equal(game.line(LINES[0]).visible, LINES[0]);
  let k = 1; while (game.use() === 'watch' && k < 12) game.line(LINES[k++ % LINES.length]);
  assert.ok(k <= 6, 'told after ' + k + ' lines');
  const g = game.line(LINES[4]); assert.match(g.visible, /^_+$/); assert.equal(g.placed.text, LINES[4]);
  const at = r.sent.findIndex(m => m.type === 'glyphUse' && m.use === 'blank'), on = r.sent.map(m => m.type).lastIndexOf('enable');
  assert.ok(at >= 0 && at < on, 'said before the hide comes on');
  const next = rig({threads, storage}), first = sheet(next, false);
  const f = first.line(LINES[2]); assert.match(f.visible, /^_+$/, 'the next start hides the first line'); assert.equal(f.placed.text, LINES[2]);
});

/* 2026-12-24 樟屋敷の物語（樟屋敷物语）, blind test: the bridge tried the hide while the places were still being read. The GDI hide of the hook DLL
   (MeguLitGdiHide.h Mode) then left characters out that the engine draws once and keeps, and the core believed the game drew its lines. */
test('the bridge is told whose line it is: the GDI hide leaves nothing out while the game draws, nor after the game was given up on', () => {
  const r = rig({threads: [{id: 'a', name: 'stream', selected: true, embeddable: false}]}), game = sheet(r, true);
  const said = () => r.sent.filter(m => m.type === 'glyphUse').at(-1);
  assert.equal(said().waits, true, 'before the first line');
  let hidden = 0;
  for (let k = 0; k < 3; k++) for (const l of LINES) { const waits = r.hook.layoutWaits; assert.equal(said().waits, waits); if (!waits) hidden++; game.line(l); }
  assert.ok(hidden > 0, 'the hide was tried');
  assert.equal(r.hook.layoutLearn.state, 'off'); assert.equal(said().waits, true, 'the game keeps its own text for this run');
});

test('a game that is not calibrated keeps its glyph layer as it was', () => {
  const r = rig({profile: {placement: {}}}); r.game(LINES[0]);
  assert.deepEqual(r.sent.filter(m => m.type === 'glyphUse'), []);
});

test('a stored layout is used from the first line of the next start; 重新校准 compares it; clearing one script keeps it', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'd'.repeat(64), script = 'a'.repeat(64);
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)};
  const a = rig({storage}); a.game(LINES[0]); a.game(LINES[1]);
  assert.ok(auto.layoutLoad(root, key), 'kept on this PC');
  const b = rig({storage}), first = b.game(LINES[3]);
  assert.equal(first.hidden, true); assert.equal(first.placed.text, LINES[3]);
  b.hook.layoutRecheck();
  assert.equal(b.game(LINES[0]).hidden, false); assert.equal(b.game(LINES[2]).hidden, true);
  auto.store(root, key, {schema: auto.SCHEMA, key, settings: {}}); auto.store(root, key, {schema: auto.SCHEMA, key, settings: {}}, script);
  assert.ok(auto.list(root).every(r => r.key === key) && auto.list(root).length <= 2, 'the layout file is not a calibration record');
  auto.clear(root, key, script);
  assert.equal(auto.load(root, key, script), null); assert.ok(auto.layoutLoad(root, key), 'the layout is the whole program\'s');
  auto.clear(root, key); assert.equal(auto.layoutLoad(root, key), null);
});

test('the second start draws its first line at once and never lets the hide go for a look; text of the game still there: the reader steps aside and lines are held again', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layout-learn-')), key = 'e'.repeat(64); t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)};
  const lines = r => { for (const l of LINES.slice(0, 5)) r.game(l, undefined, GAME, null, null, {type: 'layoutRows', source: l, rows: null, reason: 'no text'}); };
  lines(rig({storage})); const kept = auto.layoutLoad(root, key); assert.deepEqual([kept.proved, kept.looked, kept.returns], [true, true, null]);
  const b = rig({storage}); b.hook.state = {...b.hook.state, hookSequence: 1}; b.hook.layoutLine(LINES[3]);
  assert.equal(b.placed().at(-1)?.text, LINES[3], 'drawn with no picture read yet'); assert.equal(b.aside(), false); assert.equal(b.reads.at(-1), LINES[3], 'and looked at all the same');
  b.hook.layoutRows({type: 'layoutRows', source: LINES[3], cw: GAME.client[0], ch: GAME.client[1], rows: null, reason: 'no text'}); b.hook.layoutRows({type: 'layoutRows', source: LINES[3], cw: GAME.client[0], ch: GAME.client[1], rows: null, reason: 'no text'});
  assert.equal(b.switches().filter(m => m.type === 'disable').length, 0, 'the hide is not taken off for a look again');
  const c = rig({storage}); c.game(LINES[3], undefined, GAME, null, reading(LINES[3])); assert.equal(c.aside(), true, 'the picture still has the game\'s text: the line is the game\'s');
  assert.equal(auto.layoutLoad(root, key).proved, undefined);
  const d = rig({storage}); d.hook.layoutLine(LINES[0]); assert.deepEqual([d.placed().length, d.aside()], [0, true], 'the next start looks first again');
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

const record = (role = '') => 'ToMe_CHARS engine=krkr line=1 hidden=0 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=2 rects=170,545,28,28;198,545,28,28' + (role && ' role=' + role + ' id=L0:0 box=170,545,56,28') + ' text=時計';
test('an engine that reports only where its names and choices are: the lines are still calibrated and drawn in place', () => {
  const r = rig();
  for (const role of ['name', 'choice']) r.hook.charRects(record(role));
  assert.deepEqual(r.events.filter(e => e.type === 'hookDrawUi').map(e => e.role), ['name', 'choice'], 'the engine\'s reports arrived');
  r.game(LINES[0]); r.game(LINES[1]);
  const {hidden, placed} = r.game(LINES[2]);
  assert.equal(hidden, true); assert.equal(placed?.text, LINES[2]);
});

test('the laid out line reaches the reader overlay with every character on the game\'s own cell', () => {
  const r = rig(), sent = [], place = new OverlayPlacement({send: m => sent.push(m)});
  place.configure({textRenderer: 'compositor', hookProfile: 'embed', hookHide: true}, {bound: true, gameProcessId: 123, layout: {clientWidth: GAME.client[0], clientHeight: GAME.client[1]}});
  for (const l of LINES) { const n = r.placed().length; r.game(l); for (const m of r.placed().slice(n)) place.hook(m); }
  const got = sent.filter(m => m.type === 'textPlace' && m.rects);
  assert.deepEqual(got.map(m => m.text), LINES.slice(2));
  for (const m of got) cellsOf(m.text).forEach(([x, y], i) => assert.ok(Math.abs(m.rects[i][0] - x) <= 2 && Math.abs(m.rects[i][1] - y) <= 2, m.text + ' character ' + i));
});

test('a game whose engine reports where its characters are is not calibrated from the picture', () => {
  const r = rig();
  r.game(LINES[0]);
  r.hook.charRects(record());
  assert.equal(r.hook.layoutWaits, false); assert.equal(r.switches().at(-1).type, 'enable', 'the hide is back as before');
  assert.equal(r.game(LINES[1]).hidden, true); assert.deepEqual(r.placed(), []);
});

/* Dark Blue (LiLiM), live 2026-12-25: the typewriter's first character came as a line of its own, the GPU layer found one quad for it (the
   page-turn mark), and the game was taken for one with places: its text stayed on the screen from the first line to the last */
test('one character the GPU layer found a quad for is no place of the lines: the game is still calibrated', () => {
  const gpu = (rects, text) => 'ToMe_CHARS engine=gpu line=2 hidden=0 sw=800 sh=600 vx=0 vy=0 vw=800 vh=600 n=' + rects.length + ' rects=' + rects.map(q => q.join()).join(';') + ' text=' + text;
  const r = rig();
  r.game(LINES[0]);
  r.hook.charRects(gpu([[634, 568, 24, 33]], 'そ'));
  assert.equal(r.hook.layoutOther || '', ''); assert.equal(r.hook.layoutWaits, true, 'the game still draws its lines while they are read');
  r.hook.charRects(gpu([...'その男は'].map((c, i) => [70 + i * 21, 500, 20, 20]), 'その男は'));
  assert.equal(r.hook.layoutOther, 'gpu', 'a whole line does say it');
});

/* euphoria (YU-RIS), live 2026-12-23: every glyph is rasterised on a 128x128 surface of its own */
const dots = (text, seq, space) => ({state: 'dots', seq, path: 'text', dots: [...text].map((ch, i) => ({i, ch, h: 28, b: 24, a: 28, x: 4, y: 4, s: 0, k: 'd', at: {x: 4, y: 4, space}}))});
test('glyphs drawn on small surfaces of their own are no screen position: the lines are calibrated, and stay on the game\'s cells', () => {
  const r = rig(), sent = [], place = new OverlayPlacement({send: m => sent.push(m)});
  place.configure({textRenderer: 'compositor', hookProfile: 'embed', hookHide: true}, {bound: true, gameProcessId: 123, layout: {clientWidth: GAME.client[0], clientHeight: GAME.client[1]}});
  LINES.forEach((text, k) => {
    const n = r.placed().length; r.game(text); for (const m of r.placed().slice(n)) place.hook(m);
    r.hook.glyphDots({state: 'line', seq: k + 1, text}); r.hook.glyphDots(dots(text, k + 1, 'm128x128')); place.glyph(r.hook.state.hookGlyphDots);
    if (k < 2) return;
    const last = sent.filter(m => m.type === 'textPlace' && m.text === text).at(-1), want = cellsOf(text);
    assert.ok(last?.rects, text + ' is placed'); want.forEach(([x, y], i) => assert.ok(Math.abs(last.rects[i][0] - x) <= 2 && Math.abs(last.rects[i][1] - y) <= 2, text + ' character ' + i));
  });
  assert.equal(r.hook.layoutOther || '', '');
});

test('glyphs drawn on the frame are a screen position: the picture is not calibrated', () => {
  const r = rig(); r.game(LINES[0]);
  r.hook.glyphDots({state: 'line', seq: 1, text: LINES[0]}); r.hook.glyphDots(dots(LINES[0], 1, 'm1280x720'));
  assert.equal(r.game(LINES[1]).hidden, true); assert.deepEqual(r.placed(), []);
});

/* what the layers of core/profiles say for a game of this engine nobody calibrated */
const started = input => Profiles.profileFor({exe: 'C:/x/none.exe', ...input}).placement;
const OWN_PLACES = ['kirikiri', 'rpgmaker', 'tyrano', 'unity', 'utage', 'naninovel', 'yuris', 'catsystem2'];
/* the engine side says when it found this build's own text layout (input.layoutReady); a build it does not know is calibrated like any other */
const SAYS_READY = ['nscripter', 'renpy', 'rgss', 'reallive', 'siglus', 'bgi', 'majiro', 'mages', 'softpal', 'advhd', 'fvp', 'malie', 'nexas', 'wolf', 'livemaker', 'dxlib', 'cmvs', 'ddsystem', 'lightvn','horkeye','med','qlie','luca','hunex','silky','rugp','gdi','keptglyphs'];
test('a game nobody calibrated starts with it, unless its engine reports where a line is; a calibrated game is as before', () => {
  for (const engine of ['qlie', 'nitroplus', undefined]) assert.equal(started({engine}).calibrateThenHide, true, engine || 'an unknown engine');
  for (const engine of OWN_PLACES) assert.equal(started({engine}).calibrateThenHide, false, engine);
  for (const engine of SAYS_READY) { assert.equal(started({engine}).calibrateThenHide, true, engine + ', a build the engine side does not know'); assert.equal(started({engine, layoutReady: engine}).calibrateThenHide, false, engine); }
  assert.equal(started({engine: 'yuris', verifiedLocal: {page: {holdMs: 5}}}).calibrateThenHide, false, 'calibrated on this PC');
});

test('an engine that reports its places: hidden from the first line, on the engine\'s own cells, never a cell read off the picture', () => {
  for (const engine of [...OWN_PLACES, ...SAYS_READY]) {
    const r = rig({profile: {placement: started({engine, layoutReady: engine})}});
    LINES.forEach(text => { assert.equal(r.game(text).hidden, true, engine); r.hook.charRects(record()); });
    assert.deepEqual(r.reads.filter(Boolean), [], engine); assert.deepEqual(r.placed(), [], engine);
  }
});

test('an unknown game whose engine starts reporting after the layout was learned: its cells are the engine\'s from then on', () => {
  const r = rig({profile: {placement: started({})}});
  for (const text of LINES.slice(0, 3)) r.game(text);
  assert.equal(r.placed().length, 1);
  r.hook.charRects(record());
  for (const text of LINES) assert.equal(r.game(text).hidden, true);
  assert.equal(r.placed().length, 1, 'no second place for a line'); assert.equal(r.hook.layoutWaits, false);
});

test('another font with the same start and size but wider letter spacing: the lines after the check stand where the game draws them', () => {
  const r = rig(), font = face => r.hook.glyphHide({state: 'key', face, size: 28}); font('Mincho'); r.game(LINES[0]); r.game(LINES[1]);
  assert.equal(r.game(LINES[2]).hidden, true);
  const wide = {...GAME, em: 29}, spaced = (text, shift) => reading(text, wide, shift, 28);
  font('Gothic');
  const seen = [];
  for (const text of [LINES[0], LINES[1], LINES[4], LINES[2]]) {
    const g = r.game(text, undefined, wide, spaced(text)); if (!g.hidden) { seen.push(text); continue; }
    cellsOf(text, wide).forEach(([x, y], i) => assert.ok(Math.abs(g.placed.rects[i][0] - x) <= 2 && Math.abs(g.placed.rects[i][1] - y) <= 2, text + ' character ' + i + ': ' + g.placed.rects[i].slice(0, 2) + ' for ' + [x, y]));
  }
  assert.ok(seen.length >= 1 && seen.length < 4, 'shown to be read: ' + seen.length);
});

test('a font that cannot be read: the old font\'s layout is never used for it, the game keeps showing its text', () => {
  const r = rig(), font = face => r.hook.glyphHide({state: 'key', face, size: 28}); font('Mincho'); r.game(LINES[0]); r.game(LINES[1]);
  const n = r.placed().length; font('Proportional');
  for (let i = 0; i < 20; i++) { const g = r.game(LINES[i % 5], undefined, GAME, {type: 'layoutRows', source: LINES[i % 5], cw: 1280, ch: 720, rows: null, reason: 'no text'}); assert.equal(g.hidden, false, 'line ' + i); }
  assert.equal(r.placed().length, n);
});

test('the reader keeps off the lines the game draws itself, and off the first hidden lines until the picture is without the game\'s text', () => {
  const r = rig();
  for (const text of LINES.slice(0, 2)) { r.game(text); assert.equal(r.aside(), true, 'the game shows this line'); }
  /* the hide is on; the line has come, the picture is not read yet */
  r.hook.state = {...r.hook.state, hookSequence: 9}; r.hook.layoutLine(LINES[2]);
  assert.equal(r.aside(), true); assert.deepEqual(r.placed(), []); assert.equal(r.reads.at(-1), LINES[2]);
  const none = {type: 'layoutRows', source: LINES[2], cw: 1280, ch: 720, rows: null, reason: 'no text'};
  r.hook.layoutRows(none); assert.deepEqual(r.placed(), [], 'the game may not have begun to draw it');
  r.hook.layoutRows(none); assert.equal(r.aside(), true, 'the hide goes off for a look'); r.hook.layoutRows(reading(LINES[2])); assert.equal(r.aside(), true, 'and comes on over it again');
  r.hook.layoutRows(none); r.hook.layoutRows(none); assert.equal(r.aside(), false); assert.equal(r.placed().at(-1).text, LINES[2]);
  r.game(LINES[3]); const n = r.reads.filter(Boolean).length;
  for (const text of LINES) { const g = r.game(text); assert.equal(g.hidden, true); assert.equal(g.placed.text, text); assert.equal(r.aside(), false); }
  assert.equal(r.reads.filter(Boolean).length, n, 'seen twice; no picture is read after that');
});

const cut = (text, keep) => { const m = reading(text); for (const [k, row] of m.rows.entries()) row.cols = [...row.cols].map((c, q) => keep.some(i => { const [x, y] = cellsOf(text)[i]; return y === GAME.y0 + k * GAME.pitch && row.from + q >= x && row.from + q < x + GAME.em; }) ? c : '0').join(''); m.rows = m.rows.filter(row => row.cols.includes('1')); return m; };
test('the line a hide took away is the game\'s again when the hide goes off, seen once on the first one; the hide stays in use', () => {
  const saved = [], r = rig({storage: {load: () => null, save: l => saved.push(l && {...l})}}); r.game(LINES[0]); r.game(LINES[1]);
  const at = r.switches().length; assert.equal(r.game(LINES[2]).placed?.text, LINES[2]); assert.equal(r.aside(), false);
  assert.deepEqual(r.switches().slice(at).map(m => m.type), ['disable', 'enable']); assert.equal(saved.at(-1).returns, true);
  for (const text of LINES) { const g = r.game(text); assert.equal(g.hidden, true); assert.equal(g.placed.text, text); }
  assert.equal(r.switches().length, at + 2, 'not tried again');
});

/* 2026-12-31, a window that draws its sentence anew every frame (native/fontprobe/selftest/onelinegame.cpp), whole chain: after the look the hide came on
   again, the glyph layer had forgotten the line, and the reader drew it over the game's. Two copies, a little apart */
test('the line the game had back is taken from it again: the glyph layer is told of it, and the reader draws it once the picture is without it', () => {
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]); const g = r.game(LINES[2]);
  assert.deepEqual(r.switches().at(-1), {type: 'enable', line: LINES[2]}); assert.equal(g.placed?.text, LINES[2]); assert.equal(r.aside(), false);
  const s = rig(); s.game(LINES[0]); s.game(LINES[1]); const kept = s.game(LINES[2], undefined, GAME, null, null, null, true);
  assert.equal(kept.placed, undefined, 'the game goes on showing it: one copy, its own'); assert.equal(s.aside(), true);
  assert.equal(s.game(LINES[3]).placed?.text, LINES[3], 'and the next one is hidden all the same');
});
test('the window changes size while a line is hidden: the game shows it for the check, never under the reader\'s, and the same line is hidden again', () => {
  const r = rig(), big = {x0: 255, y0: 817.5, em: 42, pitch: 66, perRow: 23, client: [1920, 1080]}; for (const l of LINES.slice(0, 3)) r.game(l);
  r.resize(big.client); const n = r.placed().length; r.hook.state = {...r.hook.state, hookSequence: 40}; r.hook.layoutLine(LINES[3]);
  assert.equal(r.hook.enabled, false); assert.equal(r.aside(), true, 'the hide is off and the game draws the line'); assert.equal(r.reads.at(-1), LINES[3], 'this line is the check');
  r.hook.layoutRows(reading(LINES[3], big)); assert.deepEqual(r.switches().at(-1), {type: 'enable', line: LINES[3]}); assert.equal(r.aside(), true);
  const none = {type: 'layoutRows', source: LINES[3], cw: 1920, ch: 1080, rows: null, reason: 'no text'}; r.hook.layoutRows(none); r.hook.layoutRows(none);
  assert.equal(r.aside(), false); assert.ok(r.placed().length > n); const truth = cellsOf(LINES[3], big), at = r.placed().at(-1);
  assert.equal(at.text, LINES[3]); at.rects.forEach((c, i) => assert.ok(Math.abs(c[0] - truth[i][0]) <= 3 && Math.abs(c[1] - truth[i][1]) <= 3, i + ': ' + c + ' for ' + truth[i]));
});
test('the next start: a first line that came before the hide was on is hidden as well', () => {
  let stored = null; const storage = {load: () => stored, save: l => { stored = l && {...l}; }}, a = rig({storage}); for (const l of LINES.slice(0, 3)) a.game(l); assert.equal(stored.returns, true);
  const r = rig({storage}), window = r.hook.windowState; r.hook.configure(r.hook.preferences, {...window, bound: false}); assert.equal(r.hook.enabled, false);
  r.hook.state = {...r.hook.state, hookSequence: 1}; r.hook.layoutLine(LINES[4]); assert.deepEqual(r.placed(), [], 'the game draws it');
  r.hook.configure(r.hook.preferences, window); assert.deepEqual(r.switches().at(-1), {type: 'enable', line: LINES[4]});
  const none = {type: 'layoutRows', source: LINES[4], cw: 1280, ch: 720, rows: null, reason: 'no text'}; r.hook.layoutRows(none);
  assert.equal(r.aside(), false); assert.equal(r.placed().at(-1)?.text, LINES[4]);
  assert.ok(r.events.some(m => m?.type === 'hookPageLine'), 'what went with the game\'s text does not count as its waiting mark');
});

/* 乙女理論とその周辺 -Bon Voyage-（少女理论及其周边）, サクラノ詩 -櫻の森の上を舞う-（樱之诗）: a line written back blank stays blank after the hide went off;
   the game draws again with its next line. On サクラノ詩 that one line ended the hide for the run and, stored, for every start after it */
const lost = t => ({type: 'layoutRows', source: t, cw: 1280, ch: 720, rows: null, reason: 'no text'});
const other = t => ({...reading('SAVELOADAUTOSKIP', {...GAME, x0: 700, y0: 500, em: 14}), source: t});
for (const [name, back] of [['nothing', lost], ['other rows of the picture', other]])
  test('a line that does not come back when the hide goes off (' + name + ' read): the reader keeps it, the hide stays, nothing is stored against it', () => {
    let stored = null; const storage = {load: () => stored, save: l => { stored = l && {...l}; }};
    let r = rig({storage}); r.game(LINES[0]); r.game(LINES[1]);
    assert.equal(r.game(LINES[2], undefined, GAME, null, null, back(LINES[2])).placed?.text, LINES[2], 'the one line that is blank in the game is drawn by the reader');
    assert.equal(r.aside(), false);
    const n = r.switches().length;
    for (const text of [...LINES, ...LINES]) { const g = r.game(text); assert.equal(g.hidden, true, text); assert.equal(g.placed.text, text); assert.equal(r.aside(), false); }
    assert.equal(r.switches().length, n, 'not tried again in this run');
    assert.equal(r.events.filter(e => e && e.hookNotice).length, 0);
    assert.equal(stored.returns, undefined);
    r = rig({storage}); assert.equal(r.game(LINES[0]).hidden, true, 'and hidden from the first line of the next start');
  });
test('a verdict against the hide that an earlier version stored is dropped', () => {
  let stored = null; const storage = {load: () => stored, save: l => { stored = l && {...l}; }};
  const a = rig({storage}); a.game(LINES[0]); a.game(LINES[1]); stored = {...stored, returns: false};
  const r = rig({storage}), g = r.game(LINES[2]); assert.equal(g.hidden, true); assert.equal(g.placed?.text, LINES[2]); assert.equal(stored.returns, true, 'seen anew');
});

test('a game given up on after a line it hid: the next lines are the game\'s alone; the reader\'s copy lies unpainted on its characters, for lookups', () => {
  for (const drawSkipped of [0, 40]) {
    const r = rig({threads: [{id: 'a', name: 'stream', selected: true, embeddable: true, drawSkipped}]}); r.game(LINES[0]); r.game(LINES[1]); r.game(LINES[2]);
    r.hook.layoutLearn.layout.returns = undefined; r.hook.layoutLearn.state = 'off'; r.hook.configure(r.hook.preferences, r.hook.windowState);
    assert.equal(r.switches().at(-1).type, 'disable'); assert.equal(r.aside(), false, 'the line that was hidden stays the reader\'s');
    r.hook.state = {...r.hook.state, hookSequence: 9}; r.hook.layoutLine(LINES[4]);
    if (drawSkipped) { assert.equal(r.aside(), false, 'a hook that may go on leaving the text out: until the game was seen drawing'); continue; }
    assert.equal(r.aside(), true, 'one Japanese line on screen'); assert.equal(r.hook.state.hookGameLinePlaced, true);
    const at = r.over().at(-1); assert.equal(at.text, LINES[4]); cellsOf(LINES[4]).forEach(([x, y], i) => assert.ok(Math.abs(at.rects[i][0] - x) <= 2 && Math.abs(at.rects[i][1] - y) <= 2));
  }
  const css = fs.readFileSync(path.join(__dirname, '../web/reader/modules/gal.js'), 'utf8');
  assert.match(css, /megulit-game-line-placed \.sentence-window[^{]*\.char-token \{ -webkit-text-fill-color:transparent!important/);
});

test('a hidden line is written in the colour the game was seen to write in; more than one colour says none', () => {
  const ink = (text, c) => { const m = reading(text), flip = s => [...s].map(v => v === '1' ? '0' : '1').join('');
    for (const row of m.rows) row.cores = [{ink: row.ink, from: row.from, cols: flip(row.cols), colour: [240, 240, 230]}, {ink: row.ink, from: row.from, cols: row.cols, colour: c}]; return m; };
  const styles = r => r.events.filter(e => e?.type === 'lineStyleSample');
  let r = rig(); r.game(LINES[0], undefined, GAME, ink(LINES[0], [8, 6, 7])); r.game(LINES[1], undefined, GAME, ink(LINES[1], [10, 8, 8]));
  assert.equal(r.game(LINES[2]).hidden, true);
  assert.deepEqual([styles(r).at(-1)?.text, styles(r).at(-1)?.style], [LINES[2], {fill: '#080607', alpha: 1, own: true, edge: '#ffffff', edgeAlpha: 1}], 'black text, with the outline dark text gets');
  r = rig(); r.game(LINES[0], undefined, GAME, ink(LINES[0], [8, 6, 7])); r.game(LINES[1], undefined, GAME, ink(LINES[1], [90, 120, 250]));
  assert.equal(r.game(LINES[2]).hidden, true); assert.deepEqual(styles(r), []);
});

test('a hide that does not reach the game\'s text, or only some of its characters: never a line of the reader over it, the game keeps its text', () => {
  for (const [name, left] of [['all of it', t => reading(t)], ['four characters', t => cut(t, [3, 9, 10, 15])], ['still being typed', t => ({type: 'layoutRows', source: t, cw: 1280, ch: 720, rows: null, reason: 'moving'})]]) {
    const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
    for (let i = 0; i < 15; i++) { r.game(LINES[i % 5], undefined, GAME, null, left(LINES[i % 5])); assert.equal(r.aside(), true, name + ', line ' + i); }
    assert.deepEqual(r.placed(), [], name);
    assert.equal(r.switches().at(-1).type, 'disable', name + ': the game keeps its text');
    assert.equal(r.switches().filter(m => m.type === 'enable').length, 2, name + ': tried twice, not on and off for ever');
    assert.equal(r.events.filter(e => e && e.hookNotice).length, 1, name + ': said once');
  }
});

test('other text of the game near a hidden line (a button row, a wait mark) is not the line', () => {
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
  const buttons = {...reading('SAVELOADAUTOSKIP', {...GAME, x0: 700, y0: 672, em: 14}), source: LINES[2]}, mark = {...cut(LINES[4], [0]), source: LINES[4]};
  assert.equal(r.game(LINES[2], undefined, GAME, null, buttons).placed?.text, LINES[2]);
  assert.equal(r.game(LINES[4], undefined, GAME, null, mark).placed?.text, LINES[4]);
});

test('MeguLit\'s layer switched off and on again: the next line is looked at before it is drawn', () => {
  const r = rig(); for (const text of LINES) r.game(text);
  const n = r.placed().length, set = on => r.hook.configure(r.hook.preferences, {...r.hook.windowState, coverEnabled: on});
  set(false); r.game(LINES[0]); set(true); assert.equal(r.aside(), true, 'the line on screen is the game\'s');
  r.game(LINES[1], undefined, GAME, null, reading(LINES[1])); assert.equal(r.placed().length, n, 'the game\'s text is still there: not drawn over');
  r.game(LINES[2]); assert.equal(r.game(LINES[3]).placed.text, LINES[3], 'and hidden again on the lines after');
});

test('an engine side that hides the line on screen itself (Light.vn): switched off and on again, the reader is not kept off that line', () => {
  const r = rig(), set = on => r.hook.configure(r.hook.preferences, {...r.hook.windowState, coverEnabled: on});
  r.game(LINES[0]); assert.equal(r.aside(), true, 'the first line came before the engine side was found');
  /* found: the profile takes the places from the engine (core/profiles/index.cjs uncalibratedReady) */
  r.hook.profile = {...r.hook.profile, placement: {...r.hook.profile.placement, calibrateThenHide: false}};
  r.hook.layoutLine(LINES[1]); assert.equal(r.aside(), false);
  set(false); set(true); assert.equal(r.aside(), false, 'the game leaves the line out again: it is the reader\'s to draw');
});

test('an engine that starts reporting while a line is held: the reader is let back in', () => {
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]); r.hook.layoutLine(LINES[2]); assert.equal(r.aside(), true);
  r.hook.charRects(record()); assert.equal(r.aside(), false);
});

test('while the game draws the line, what the picture scan reads of it is not translated over it; other text on the picture still is', () => {
  const {GalNative} = require('../core/gal-native.cjs');
  const r = rig(), shown = [], gal = Object.create(GalNative.prototype);
  Object.assign(gal, {state: {gameProcessId: 123}, preferences: {artText: true}, hooks: r.hook, onEvent: m => shown.push(m)});
  r.hook.sayaOcrGroup = () => false; r.hook.ocrLine = () => {};
  const line = LINES[1]; r.hook.state = {...r.hook.state, hookSource: line}; r.game(line);
  assert.equal(r.aside(), true);
  const read = text => { shown.length = 0; gal.pictureText({type: 'artText', source: 'ocr', id: 'a1', visible: true, text, rows: []}); return shown.some(m => m.type === 'artText' && m.visible === true); };
  assert.equal(read(line), false, 'the whole line'); assert.equal(read(line.slice(0, 15)), false, 'its first row');
  assert.equal(read(line.replace('遠', '速').replace('雨', '南')), false, 'read with slips');
  assert.equal(read('第一章　始まりの朝'), true, 'a title card');
  r.hook.layoutHold(false); assert.equal(read(line), true, 'the rule holds only while the game draws the line');
});

test('the screen locator taking the line for its own does not end the calibration; a picture that could not be taken is asked for again', () => {
  const r = rig(), failed = {type: 'layoutRows', source: LINES[0], rows: null, reason: 'read failed'};
  r.hook.state = {...r.hook.state, hookSequence: 1}; r.hook.layoutLine(LINES[0]);
  r.hook.pageLine({engine: 'ocr', nvl: false, phase: 'begin', line: 1, text: LINES[0]}); r.hook.pageLine({engine: 'ocr', nvl: false, phase: 'end', line: 1, text: LINES[0]});
  r.hook.configure(r.hook.preferences, r.hook.windowState);
  assert.equal(r.switches().at(-1).type, 'disable', 'the game still draws its text'); assert.equal(r.aside(), true);
  r.hook.layoutRows(failed); r.hook.layoutRows(failed); r.hook.layoutRows(reading(LINES[0]));
  r.game(LINES[1]); const g = r.game(LINES[2]);
  assert.equal(g.hidden, true); assert.equal(g.placed.text, LINES[2]);
});

test('the indent of a paragraph that is missing from some lines (あやかしびと（妖人） trial): every character still stands where the game draws it, and rows break where the game breaks them', () => {
  const narration = LINES.filter(l => l[0] !== '「'), r = rig(), whole = l => '　' + l;
  /* the game draws every paragraph with its indent; the line that comes in has lost it */
  for (const l of narration) r.game(l, [0, 0], GAME, {...reading(whole(l)), source: l});
  r.game('そして朝になっても、誰ひとりとして部屋から出てくる者はいなかった。', [0, 0]); /* settles the two lines watched after the hide came on */
  const next = '彼を含む十数名の警備員は、監視カメラの映像を何度も見返していたが、手がかりは見つからなかった。';
  for (const text of [next, whole(next)]) {
    for (let i = 0; i < 2; i++) r.game('問う' + 'かどうか'.repeat(i + 1), [0, 0]);
    const {placed} = r.game(text), drawn = cellsOf(whole(next)).slice(text === next ? 1 : 0);
    assert.equal(placed?.text, text, r.traces.join('\n'));
    placed.rects.forEach((c, i) => assert.ok(Math.abs(c[0] - drawn[i][0]) <= 2 && Math.abs(c[1] - drawn[i][1]) <= 3, [text[i], c, drawn[i]].join(' ')));
  }
  /* a spoken line opens at the edge of the box */
  assert.ok(Math.abs(r.game('「問う」').placed.rects[0][0] - GAME.x0) <= 2);
});

test('a reading that comes when the player is a line further is learned from: a machine without a graphics card needs seconds for one', () => {
  const r = rig();
  for (let i = 0; i < 4; i++) {
    r.hook.state = {...r.hook.state, hookSequence: i + 1}; r.hook.layoutLine(LINES[i]);
    if (i) r.hook.layoutRows(reading(LINES[i - 1]));
  }
  const g = r.game(LINES[4]);
  assert.equal(g.hidden, true, r.traces.join('\n')); assert.equal(g.placed.text, LINES[4]);
  const drawn = cellsOf(LINES[4]); g.placed.rects.forEach((c, i) => assert.ok(Math.abs(c[0] - drawn[i][0]) <= 2, [i, c, drawn[i]].join(' ')));
});

test('a hidden line that cannot be laid out for certain is still sent to be drawn from where lines start', () => {
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
  /* a row that would end one character past the longest one seen, and may or may not wrap there */
  r.hook.layoutLearn.layout.width = [GAME.em * 21, GAME.em * 24]; r.hook.layoutLearn.layout.startRule = null;
  const text = '彼女はしばらく黙ったまま、手元の本の表紙を指でなぞっていたが、やがて口を開いた';
  for (let i = 0; i < 2; i++) r.game('問うかどうか');
  const {hidden, placed} = r.game(text);
  assert.equal(hidden, true); assert.equal(placed.text, text); assert.equal(placed.approx, true);
  assert.ok(Math.abs(placed.rects[0][0] - GAME.x0) <= 2 && Math.abs(placed.rects[0][1] - GAME.y0) <= 2, String(placed.rects[0]));
  const sent = [], place = new OverlayPlacement({send: m => sent.push(m)}); place.wanted = () => true; place.configure({}, {bound: true, clientWidth: GAME.client[0], clientHeight: GAME.client[1]}); place.hook(placed);
  assert.deepEqual([sent.at(-1).text, sent.at(-1).approx], [text, true]);
});

/* LOOPERS: a picture took 0.6 s, the player clicked on before one was read, and twelve lines were neither the game's nor the reader's */
test('a hidden line nobody has read off the picture yet is drawn after a moment, and stays the game\'s when the picture still shows it', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
  for (const [k, text] of [LINES[2], LINES[3], LINES[4]].entries()) {
    r.hook.state = {...r.hook.state, hookSequence: 9 + k}; r.hook.writeback = {serial: r.hook.serial, replaced: true, text}; r.hook.layoutLine(text); assert.equal(r.aside(), true);
    t.mock.timers.tick(1500);
    assert.equal(r.aside(), false, 'one whole line is on the screen'); assert.equal(r.placed().at(-1)?.text, text);
  }
  r.hook.layoutRows(reading(LINES[4])); assert.equal(r.aside(), true, 'the hide did not reach it: the game\'s line alone');
});

/* Dark Blue (LiLiM), live 2026-12-25: the picture answered after 1.8 s, and from 1.2 s on the reader's line lay over the game's */
test('an engine that keeps its glyphs: the reader does not draw over the game\'s line while the picture is still out', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
  /* the count of the line before comes just after the text of this one */
  r.hook.state = {...r.hook.state, hookSequence: 9}; r.hook.layoutLine(LINES[2]); r.hook.layoutLearn.glyphs({repeat: 4, kept: 4});
  t.mock.timers.tick(1800); assert.deepEqual(r.placed(), [], 'the game\'s line alone');
  t.mock.timers.tick(8000); assert.deepEqual(r.placed(), [], 'no layer says it left the line out: only the picture tells');
  /* a layer does say so: the longer wait has an end */
  const e = rig(); e.game(LINES[0]); e.game(LINES[1]); e.hook.leftOut = () => true;
  e.hook.state = {...e.hook.state, hookSequence: 9}; e.hook.layoutLine(LINES[2]); e.hook.layoutLearn.glyphs({repeat: 4, kept: 4});
  t.mock.timers.tick(1800); assert.deepEqual(e.placed(), []); t.mock.timers.tick(3000); assert.equal(e.placed().at(-1)?.text, LINES[2]);
  const q = rig(); q.game(LINES[0]); q.game(LINES[1]); q.hook.layoutLearn.glyphs({repeat: 4, kept: 4});
  q.hook.state = {...q.hook.state, hookSequence: 9}; q.hook.layoutLine(LINES[2]); t.mock.timers.tick(1800); q.hook.layoutRows(reading(LINES[2]));
  t.mock.timers.tick(5000); assert.deepEqual(q.placed(), [], 'the picture still shows it: it stays the game\'s');
});

test('a game whose text the hide did not reach: the next run waits for the picture as well, and forgets it once the hide does reach', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reach-')), key = 'c'.repeat(64);
  const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)};
  try {
    const r = rig({storage}); r.game(LINES[0]); r.game(LINES[1]); r.game(LINES[2], undefined, GAME, null, reading(LINES[2]));
    assert.equal(auto.layoutLoad(root, key).reaches, false);
    const q = rig({storage}); q.hook.state = {...q.hook.state, hookSequence: 1}; q.hook.layoutLine(LINES[0]);
    t.mock.timers.tick(20000); assert.deepEqual(q.placed(), [], 'the game\'s line alone');
    q.hook.layoutLearn.checked({rows: null, reason: 'no text'}); q.hook.layoutLearn.checked({rows: null, reason: 'no text'});
    assert.equal('reaches' in auto.layoutLoad(root, key), false);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});

test('the engine is recognised while a line is held for the picture: the held line is not drawn afterwards', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]);
  r.hook.state = {...r.hook.state, hookSequence: 9}; r.hook.layoutLine(LINES[2]); assert.equal(r.hook.layoutLearn.held?.text, LINES[2]);
  r.hook.setProfile({...r.hook.profile, placement: {...r.hook.profile.placement, calibrateThenHide: false}}); r.hook.layoutNotNeeded('keptglyphs');
  t.mock.timers.tick(6000); assert.deepEqual(r.placed(), [], 'the line is not drawn over the game\'s');
  /* 2026-12-25 (Dark Blue: taken off the picture before the reader had a place for it, the line was on nobody's screen for 0.15 to 1.8 s) */
  assert.equal(r.aside(), true, 'the game\'s line stands until the next one');
  r.hook.state = {...r.hook.state, hookSequence: 10}; r.hook.layoutLine(LINES[0]); assert.equal(r.aside(), false, 'from there on the reader has the lines');
});

/* 3days（三天） 2026-12-25: the hide did not reach the game's text, no picture had said so yet, and the Japanese stood there twice */
test('a line no layer left out is not drawn before the picture says it is gone', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]); const before = r.placed().length;
  r.hook.state = {...r.hook.state, hookSequence: 9, hookSource: LINES[2]}; r.hook.layoutLine(LINES[2]); assert.equal(r.aside(), true);
  t.mock.timers.tick(5000);
  assert.equal(r.aside(), true, 'the game may be drawing it'); assert.equal(r.placed().length, before);
  r.hook.layoutNotNeeded('gdi'); assert.equal(r.aside(), true, 'an engine side that begins later says nothing of the line on screen');
});

/* サクラノ詩 -櫻の森の上を舞う-（樱之诗）, live 2026-12-25 */
test('a page the engine adds to 0.4 s later: the hide does not come back on between its two halves', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = rig(); r.game(LINES[0]); r.game(LINES[1]); r.game(LINES[2]); assert.equal(r.switches().at(-1).type, 'enable');
  r.hook.pageAdds = r.hook.identity; r.hook.layoutLearn.through = true; r.hook.layoutSync(false); assert.equal(r.switches().at(-1).type, 'disable');
  const line = text => { r.hook.state = {...r.hook.state, hookSequence: r.hook.state.hookSequence + 1}; r.hook.layoutLine(text); };
  r.hook.layoutLearn.through = false; r.hook.layoutResume = true; line(LINES[3]);
  t.mock.timers.tick(400); assert.equal(r.switches().at(-1).type, 'disable', 'the second half is the game\'s as well'); line(LINES[3] + '\n' + LINES[4]);
  assert.equal(r.aside(), true, 'one Japanese text on the screen');
  t.mock.timers.tick(1000); assert.equal(r.switches().at(-1).type, 'enable', 'the lines after it are hidden');
});

test('a game that does not draw the blank before a paragraph: seen on a line of two rows, and kept with the layout', () => {
  let stored = null; const r = rig({storage: {load: () => null, save: l => { stored = l; }}}); r.hook.cameIndented = true;
  r.game(LINES[1]); r.game(LINES[2]); r.game(LINES[1]); assert.equal(stored?.flush, true);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flush-')), key = 'b'.repeat(64);
  auto.layoutStore(root, key, stored); assert.equal(auto.layoutLoad(root, key)?.flush, true); fs.rmSync(root, {recursive: true, force: true});
});

/* 2026-12-31 (a PSP disc image in PPSSPP: the game ran on, the lines were read, and the reader was nowhere for the first twenty of them) */
const EMULATORS = ['PPSSPPWindows64.exe', 'Vita3K.exe', 'pcsx2-qt.exe', 'eden.exe'];
test('an emulator\'s game nobody calibrated: while its layout is learned the reader stands at the edge the game does not write at, and follows every line', () => {
  for (const exe of EMULATORS) {
    const r = rig({exe});
    assert.equal(r.game(LINES[0], undefined, GAME, {type: 'layoutRows', source: LINES[0], rows: null, reason: 'no picture'}).hidden, false);
    assert.equal(r.hook.state.hookGameDraws, true); assert.equal(r.hook.state.hookGameAside, 'top', exe + ': the reader is shown, off the text');
    const top = {...GAME, y0: 60}; r.game(LINES[1], undefined, top);
    assert.equal(r.hook.state.hookGameAside, 'bottom', exe + ': the game writes at the top');
    /* a short line under a staff credit: the reading has the credit, not the line; where the game writes is known by then */
    const c = rig({exe}); c.game(LINES[1], undefined, GAME); assert.equal(c.hook.state.hookGameAside, 'top');
    c.game('……。', undefined, GAME, {...reading('スタッフ', top), source: '……。'}); assert.equal(c.hook.state.hookGameAside, 'top', exe + ': the reader does not go down onto the text');
  }
});

test('an emulator says nothing about glyphs: two lines that agree and one that wrapped are enough, then the original is hidden and ours stands on its place', () => {
  for (const exe of EMULATORS) {
    const r = rig({exe}); r.game(LINES[0]); r.game(LINES[1]);
    const {hidden, placed} = r.game(LINES[2]);
    assert.equal(hidden, true, exe); assert.equal(placed.text, LINES[2]);
    assert.equal(r.aside(), false); assert.equal(r.hook.state.hookGameAside || '', '', 'no longer beside it');
  }
});

test('an emulator\'s text that stays although it was to be hidden: every later line is either the reader beside it or the unpainted copy on it, none is without the reader', () => {
  const r = rig({exe: 'PPSSPPWindows64.exe'}), kept = text => reading(text);
  for (let i = 0; i < 24; i++) {
    const text = LINES[i % 5]; r.game(text, undefined, GAME, null, kept(text));
    const s = r.hook.state; assert.ok(s.hookGameDraws !== true || s.hookGameLinePlaced === true || ['top', 'bottom'].includes(s.hookGameAside), 'line ' + i + ' ' + JSON.stringify([s.hookGameDraws, s.hookGameLinePlaced, s.hookGameAside]));
  }
  assert.equal(r.hook.layoutLearn.state, 'off'); assert.equal(r.hook.state.hookGameLinePlaced, true, 'given up on: the copy lies unpainted on the game\'s own line');
});

test('an emulator\'s window made full screen: the line whose hiding is taken back while it types is the game\'s, the reader beside it; two lines later ours are in place again', () => {
  const r = rig({exe: 'PPSSPPWindows64.exe'}), big = {...GAME, x0: 255, y0: 817.5, em: 42, pitch: 66, client: [1920, 1080]};
  for (const l of LINES) r.game(l); assert.equal(r.aside(), false);
  r.resize(big.client); r.hook.layoutLine(LINES[0]);
  assert.equal(r.switches().at(-1).type, 'disable'); assert.deepEqual([r.hook.state.hookGameDraws, r.hook.state.hookGameAside], [true, 'top'], 'not on top of the game\'s');
  r.game(LINES[1], undefined, big); r.game(LINES[2], undefined, big);
  assert.equal(r.switches().at(-1).type, 'enable'); assert.equal(r.game(LINES[3], undefined, big).hidden, true); assert.equal(r.aside(), false);
});

test('one emulator, two games: each keeps its own layout, and the next start has the right one from the first line', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-emu-layout-')), key = 'e'.repeat(64);
  const storage = {load: game => auto.layoutLoad(root, key, game), save: (l, game) => auto.layoutStore(root, key, l, game)};
  const threads = disc => [{id: disc, name: disc, code: 'EXBQXN0@880F240:JIT:PPSSPP', selected: true, embeddable: true}], exe = 'PPSSPPWindows64.exe';
  const other = {...GAME, x0: 90, y0: 80, em: 34, pitch: 50, perRow: 20};
  const a = rig({exe, storage, threads: threads('ULJM00001')}); for (const l of LINES) a.game(l);
  const b = rig({exe, storage, threads: threads('ULJM00002')});
  assert.equal(b.game(LINES[0], undefined, other).hidden, false, 'the other game: nothing known of it, its text is not hidden with the first one\'s layout');
  for (const l of LINES.slice(1)) b.game(l, undefined, other);
  const again = (disc, g) => { const r = rig({exe, storage, threads: threads(disc)}), x = r.game(LINES[2], undefined, g); assert.equal(x.hidden, true, disc); assert.ok(Math.abs(x.placed.rects[0][0] - g.x0) <= 2 && Math.abs(x.placed.rects[0][1] - g.y0) <= 2, disc + JSON.stringify(x.placed.rects[0])); return r; };
  again('ULJM00001', GAME); const r = again('ULJM00002', other);
  /* a start as it goes: the stream is found by the first line, and the game has drawn that one before the hide is on */
  for (const configureFirst of [false, true]) { /* the settings are applied again before the check (a remembered stream) */
  const s = rig({exe, storage, threads: []}); s.hook.state = {...s.hook.state, hookThreads: threads('ULJM00001')}; if (configureFirst) s.hook.configure(s.hook.preferences, s.hook.windowState); s.hook.layoutGameCheck();
  s.hook.layoutLine(LINES[0]); assert.deepEqual([s.hook.state.hookGameDraws, s.hook.state.hookGameAside, s.placed().length], [true, 'top', 0], 'the first line: the reader beside it, no second copy on it');
  const second = s.game(LINES[2]); assert.equal(second.hidden, true); assert.equal(second.placed.text, LINES[2], 'the second line on its place'); }
  /* the game is changed while the emulator runs on */
  r.hook.state = {...r.hook.state, hookThreads: threads('ULJM00001')}; r.hook.layoutGameCheck(); assert.equal(Math.round(r.hook.layoutLearn.layout.origin[0]), GAME.x0);
  auto.clear(root, key); assert.deepEqual(fs.readdirSync(auto.dir(root)), [], 'clearing the program\'s record clears them all'); fs.rmSync(root, {recursive: true, force: true});
});

/* the real message path (HookNative.start), only the bridge process is a stand-in */
const bridge = (t, r, root, exe = 'PPSSPPWindows64.exe') => {
  t.mock.method(HookNative, 'syncShippedHook', () => {}); t.mock.method(HookNative, 'fetchRuntimeDump', () => {});
  const child = new EventEmitter(); Object.assign(child, {stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill() {}});
  for (const name of ['HookBridge.exe', 'LunaHost64.dll', 'LunaHook32.dll', 'LunaHook64.dll']) fs.writeFileSync(path.join(root, name), 'never executed');
  Object.assign(r.hook, {folder: root, layout: {...r.hook.layout, hook: root}, process: null, spawn: () => child, drawSync() {}}); const known = r.hook.state.hookThreads;
  r.hook.start({pid: 123, hwnd: '456', name: exe, started: '1796289433000'}); clearInterval(r.hook.timer); assert.ok(r.hook.bridgeLine, 'started');
  t.after(() => { child.stdout.end(); r.hook.process = null; }); if (r.hook.layoutStorage) r.hook.layoutStorage.run = HookNative.runOf(123, '1796289433000'); r.hook.state = {...r.hook.state, hookThreads: known};
  return (...hookThreads) => r.hook.bridgeLine(JSON.stringify({type: 'hookThreads', hookThreads}));
};
test('a savestate is loaded: the emulator compiles the text function again, and reading goes on with the new stream from its first line', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-emu-state-')), key = 'f'.repeat(64), exe = 'PPSSPPWindows64.exe';
  const storage = {load: game => auto.layoutLoad(root, key, game), save: (l, game) => auto.layoutStore(root, key, l, game)};
  const CODE = 'EXBQXN0@880F240:JIT:PPSSPP', T = (id, selected, more) => ({id, name: 'ULJM00001', code: CODE, selected, embeddable: true, ...more});
  const r = rig({exe, storage, threads: [T('7ff1:0:0', true)]}); for (const l of LINES) r.game(l);
  assert.equal(r.game(LINES[0]).hidden, true, 'learned: hidden, ours in its place');
  let clock = 1e6; r.hook.now = () => clock;
  const threads = bridge(t, r, root), read = (id, text) => (clock += 3000, r.hook.bridgeLine(JSON.stringify({type: 'hookSource', sourceName: 'ULJM00001', sourceCode: id, origin: 'live', hookActive: true, text}))), shown = () => r.hook.state.hookSource;
  for (const l of LINES.slice(0, 3)) read('7ff1:0:0', l); assert.equal(shown(), LINES[2]);
  const picked = () => r.sent.filter(m => m.type === 'select').map(m => m.id);
  threads(T('7ff1:0:0', true), T('7ff1:0:4e', false), T('7ff5:0:0', false, {name: 'other'})); assert.deepEqual(picked(), [], 'another split or another name is no new copy of the stream');
  threads(T('7ff1:0:0', true), T('7ff9:0:0', false)); assert.deepEqual(picked(), ['7ff9:0:0'], 'the new copy is read at once, not three lines later');
  threads(T('7ff1:0:0', false), T('7ff9:0:0', true));
  read('7ff9:0:0', LINES[1]); assert.equal(shown(), LINES[1], 'a line read before the load is the line now, no backlog and no page drawn again');
  assert.deepEqual([r.hook.state.hookGameDraws, r.hook.state.hookGameAside], [true, 'top'], 'the game has drawn that first line: the reader stands beside it, not on it');
  const n = r.placed().length, next = r.game(LINES[2]); assert.equal(next.hidden, true); assert.ok(r.placed().slice(n).every(p => p.text === LINES[2])); assert.equal(next.placed.text, LINES[2], 'the line after it is hidden and on its place, with the layout learned before');
  assert.equal(r.hook.state.hookGameDraws, false); assert.equal(picked().length, 1);
  /* a PC game with a second hook of the same name: as before */
  const pc = rig({threads: [T('1:0:0', true, {code: 'HSX:JIT:UNITY'})]}), pcThreads = bridge(t, pc, root); pcThreads(T('1:0:0', true, {code: 'HSX:JIT:UNITY'}), T('2:0:0', false, {code: 'HSX:JIT:UNITY'}));
  assert.deepEqual(pc.sent.filter(m => m.type === 'select'), []); fs.rmSync(root, {recursive: true, force: true});
});

test('the player switches the hide off in an emulator: the game\'s line stays alone on screen, readings and translation stand by it', () => {
  const exe = 'PPSSPPWindows64.exe', r = rig({exe}); for (const l of LINES) r.game(l);
  const off = {hookProfile: 'read', hookHide: false, hookAutoStart: true, bindEnabled: true, maskMode: 'hook'};
  r.hook.configure(off, r.hook.windowState); const n = r.placed().length, own = r.over().length;
  assert.equal(r.game(LINES[0]).hidden, false); assert.deepEqual([r.hook.state.hookGameDraws, r.hook.state.hookGameLinePlaced], [true, true], 'the reader\'s copy is not painted');
  assert.equal(r.placed().length, n, 'nothing of ours painted on the game\'s line'); assert.ok(r.over().length > own && r.over().at(-1).text === LINES[0], 'its places are known: the readings and the translation go by them');
  r.hook.configure({...off, hookProfile: 'embed', hookHide: true}, r.hook.windowState); const back = r.game(LINES[2]); assert.equal(back.hidden, true); assert.equal(back.placed.text, LINES[2]); assert.equal(r.hook.state.hookGameDraws, false);
  /* nothing learned yet: beside it */
  const fresh = rig({exe}); fresh.hook.configure(off, fresh.hook.windowState); fresh.game(LINES[0]); assert.deepEqual([fresh.hook.state.hookGameDraws, fresh.hook.state.hookGameAside], [true, 'top']);
  /* a PC game: as before */
  const pc = rig(); for (const l of LINES) pc.game(l); pc.hook.configure(off, pc.hook.windowState); pc.game(LINES[0]); assert.equal(pc.hook.state.hookGameDraws, false);
});

test('an emulated game goes back over its sentences in the box: the reader has the one that stands there', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-emu-back-')), r = rig({exe: 'PPSSPPWindows64.exe', threads: [{id: '7ff1:0:0', name: 'ULJM00001', code: 'EXBQXN0@880F240:JIT:PPSSPP', selected: true, embeddable: true}]});
  let clock = 1e6; r.hook.now = () => clock; bridge(t, r, root); t.mock.timers.enable({apis: ['setTimeout']});
  const read = (text, after = 3000) => { clock += after; r.hook.bridgeLine(JSON.stringify({type: 'hookSource', sourceName: 'ULJM00001', sourceCode: '7ff1:0:0', origin: 'live', hookActive: true, text})); }, wait = ms => { clock += ms; t.mock.timers.tick(ms); }, shown = () => r.hook.state.hookSource;
  for (const l of LINES) read(l); assert.equal(shown(), LINES.at(-1));
  read(LINES.at(-2)); wait(500); assert.equal(shown(), LINES.at(-2), 'one sentence back');
  read(LINES.at(-3)); read(LINES.at(-4), 300); wait(2000); assert.equal(shown(), LINES.at(-4), 'two quick presses: the last one, not the line from before them'); assert.notEqual(r.hook.state.hookNativeLog, true);
  read(LINES.at(-3)); wait(500); assert.equal(shown(), LINES.at(-3), 'and on again'); fs.rmSync(root, {recursive: true, force: true});
});

test('back from the emulated game\'s own save page the line is looked for again: nobody else would draw it before the next one', () => {
  const { GalNative } = require('../core/gal-native.cjs');
  const looks = (exe, line, profile) => {
    const hook = rig(exe ? {exe} : {}).hook, sent = []; if (profile) hook.setProfile(profile); hook.state = {...hook.state, hookSource: line};
    GalNative.prototype.visualEvent.call({hooks: hook, send: m => sent.push(m), artScan() {}}, {type: 'dialogScene', visible: false, page: false, box: false, reason: 'scene changed 93%, box 89%'});
    return sent.filter(m => m.type === 'visualActivity').at(-1).lineStands === true;
  };
  assert.equal(looks('PPSSPPWindows64.exe', LINES[0]), true, 'the scene probe goes on looking for the picture of the line');
  assert.equal(looks('PPSSPPWindows64.exe', ''), false, 'no line was read: nothing to come back to');
  assert.equal(looks('', LINES[0]), false, 'a PC game: as before');
  const seeded = Profiles.profileFor({exe: 'eden.exe'}); assert.equal(looks('', LINES[0], {...seeded, placement: {...seeded.placement, calibrateThenHide: false}}), false, 'a calibrated Switch game: as before');
});

test('emulator profiles: the engine by the program, the write-back on before a stream comes; a calibrated Switch game and PC games as before', () => {
  for (const [exe, engine] of [['PPSSPPWindows64.exe', 'ppsspp'], ['PPSSPPWindows.exe', 'ppsspp'], ['Vita3K.exe', 'vita3k'], ['pcsx2-qt.exe', 'pcsx2'], ['yuzu.exe', 'yuzu'], ['eden.exe', 'yuzu']]) {
    const p = Profiles.profileFor({exe});
    assert.equal(p.engine, engine, exe); assert.equal(p.source.emulatorGuestWrite, true, exe); assert.equal(p.placement.calibrateThenHide, true, exe); assert.equal(p.placement.learnAside, true, exe);
  }
  for (const input of [{}, {exe: 'Game.exe'}, {exe: 'ppss.exe'}]) { const p = Profiles.profileFor(input); assert.equal(p.placement.learnAside, false); assert.equal(p.placement.learnGlyphs, true); assert.equal(p.source.emulatorGuestWrite, false); }
  const r = rig(); r.game(LINES[0]); assert.equal(r.hook.state.hookGameAside, undefined, 'a PC game: the original alone, as before');
});

test('choices in one string are told from a sentence the game broke where its row was full', () => {
  const { LayoutLearn } = require('../core/layout-learn.cjs');
  const stored = { client: [960, 544], vertical: false, origin: [32, 436], em: 36, spacing: 0, linePitch: 41, width: [864, null], startRule: null, seen: 13, wrapped: 2, proved: true, looked: true };
  const line = text => { const learn = new LayoutLearn({ stored: JSON.parse(JSON.stringify(stored)) }); return learn.line(text, { client: [960, 544], hidden: true }); };
  const choice = line('上書きで何か吹き込む\nやめておく');
  assert.equal(choice.listed, true); assert.equal(choice.cells.length, 15);
  const wrapped = line('流れてきたのは、一昔前に流行った、歌謡ヒップホッ\nプ。');
  assert.equal(wrapped.cells.length, 26); assert.equal(wrapped.listed, undefined);
  assert.equal(line('朋也（ダッサ…）').listed, undefined);
});

/* ---- placement.placeFromOneLine (core/one-line-place.cjs): the game's own draw calls and one picture ---- */
const FIRST = '「そうか、それならそうするしかない」';
const ONE = {placement: {calibrateThenHide: true, placeFromOneLine: true}};
/* the game draws its rows into a surface that stands at [100,520] in the window; what the glyph layer reports of a line drawn on it */
const drawn = (text, {at = [100, 520], space = 'm1000x200', g = GAME} = {}) => {
  const cells = cellsOf(text, g), chars = [...text], dots = []; let i = 0;
  chars.forEach((ch, j) => { if (!/\s/.test(ch)) dots.push({i: i++, ch, h: g.em, b: Math.round(g.em * .86), a: g.em, x: 0, y: 0, s: 0, k: 'd', at: {x: cells[j][0] - at[0], y: cells[j][1] - at[1], space}}); });
  return {text: text.replace(/\s/g, ''), dots};
};
function oneLine(options = {}) {
  const r = rig({profile: ONE, ...options}); let seq = 0;
  /* shown: the game draws the line itself; the layer has seen it do so before the picture is read. hidden: what the layer left out */
  const say = (text, {pens = drawn(text), late = false, rest = []} = {}) => {
    const hidden = r.hook.enabled === true, left = () => { r.hook.glyphDots({type: 'hookGlyphDots', state: 'line', seq: ++seq, text: pens.text}); r.hook.glyphDots({type: 'hookGlyphDots', state: 'dots', seq, path: 'text', dots: pens.dots}); };
    if (pens && !hidden) r.hook.glyphSeen?.({type: 'hookGlyphSeen', path: 'text', ...pens});
    if (pens && hidden && !late) left();
    const out = r.game(text, ...rest); if (pens && hidden && late) left(); return {...out, placed: r.placed().at(-1)};
  };
  return {...r, say};
}
const exact = (placed, text, px = 1) => { assert.equal(placed?.text, text); const truth = cellsOf(text); placed.rects.forEach((c, i) => { if (/\s/.test([...text][i])) return; assert.ok(Math.abs(c[0] - truth[i][0]) <= px && Math.abs(c[1] + c[3] / 2 - truth[i][1] - GAME.em / 2) <= 3, text + ' ' + i + ': ' + c.map(Math.round) + ' for ' + truth[i]); }); };

test('one line the game drew is enough: the second is hidden and stands where the game would draw it, rows and all', () => {
  /* one row, so nothing on the picture says where a row breaks */
  const r = oneLine(), first = r.say(FIRST); assert.equal(first.hidden, false); assert.deepEqual(r.placed(), []);
  assert.equal(r.switches().at(-1).type, 'enable', r.traces.filter(t => t.startsWith('layout')).join(' | '));
  for (const text of [LINES[0], LINES[4], LINES[1]]) { const {hidden, placed} = r.say(text); assert.equal(hidden, true); exact(placed, text); assert.notEqual(placed.approx, true); }
  assert.equal(r.aside(), false);
});
test('without the key two lines are asked for, as before', () => {
  const r = rig(); r.hook.glyphSeen?.({type: 'hookGlyphSeen', path: 'text', ...drawn(FIRST)}); r.game(FIRST);
  assert.equal(r.hook.enabled, false); assert.equal(Profiles.profileFor({}).placement.placeFromOneLine, false);
});
test('the place is kept: after a restart the first line is hidden and stands on its place', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'one-line-')), key = 'a'.repeat(64); try {
    const storage = {load: () => auto.layoutLoad(root, key), save: l => auto.layoutStore(root, key, l)};
    oneLine({storage}).say(FIRST); const kept = auto.layoutLoad(root, key); assert.equal(kept.place.space, 'm1000x200'); assert.ok(Math.abs(kept.place.dx - 100) <= 1);
    const again = oneLine({storage}), {hidden, placed} = again.say(LINES[4]); assert.equal(hidden, true); exact(placed, LINES[4]);
    assert.equal(auto.layoutStore(root, key, {...kept, place: {...kept.place, dx: 1e9}}), false, 'a broken place is not kept');
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});
test('draw calls that come after the line are waited for; a line without them is learned from more lines', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = oneLine(); r.say(FIRST); r.say(LINES[0]); r.say(LINES[1]);
  const before = r.placed().length, late = r.say(LINES[4], {late: true}); exact(late.placed, LINES[4]); assert.equal(r.placed().length, before + 1, 'drawn once');
  /* whatever leaves this game's text out, the glyph layer does not see it: back to learning, the line itself is drawn once the wait is over */
  const n = oneLine(); n.say(FIRST); n.say(LINES[0]); n.say(LINES[1]); n.hook.layoutLearn.layout.seen = 1; const shown = n.placed().length;
  n.say(LINES[4], {pens: null}); assert.equal(n.placed().length, shown); t.mock.timers.tick(500); assert.equal(n.placed().length, shown + 1); assert.equal(n.hook.layoutLearn.layout.place, undefined); assert.equal(n.hook.enabled, false);
});
test('a line that fits two rows, or has no character twice, teaches as before', () => {
  const same = FIRST, r = oneLine(), m = reading(same), row = m.rows[0]; m.rows = [{...row, ink: [row.ink[0], row.ink[1] - 100, row.ink[2], row.ink[3]], box: [row.box[0], row.box[1] - 100, row.box[2], row.box[3]]}, row];
  r.say(same, {rest: [[0, 0], GAME, m]}); assert.equal(r.hook.enabled, false);
  const single = '窓の外では雨が降り続いた', s = oneLine(); s.say(single); assert.equal(s.hook.enabled, false, 'it may be a sheet of characters being filled');
});
test('another surface of the same size shown elsewhere is not drawn at the line\'s place', () => {
  const r = oneLine(); r.say(FIRST); r.say(LINES[0]); r.say(LINES[1]); const before = r.placed().filter(e => e.approx !== true).length;
  r.say(LINES[4], {pens: drawn(LINES[4], {at: [100, 320]})}); assert.ok(r.placed().slice(before).every(e => { const y = e.rects[0][1]; return Math.abs(y - GAME.y0) < 10; }));
});
test('the window has another size: the next line is the game\'s and is read, then its draw calls count again', () => {
  const r = oneLine(); r.say(FIRST); r.say(LINES[0]); r.say(LINES[1]); r.resize([1920, 1080]);
  const g = {...GAME, x0: 255, y0: 817.5, em: 42, pitch: 66, client: [1920, 1080]};
  const pens = drawn(LINES[4]); r.say(LINES[4], {pens, rest: [[0, 0], g]}); r.say(LINES[2], {rest: [[0, 0], g]});
  const {hidden, placed} = r.say(LINES[0], {rest: [[0, 0], g]}); assert.equal(hidden, true, r.traces.slice(-5).join(' | ')); const truth = cellsOf(LINES[0], g); placed.rects.forEach((c, i) => assert.ok(Math.abs(c[0] - truth[i][0]) <= 3, i + ': ' + c[0] + ' ' + truth[i][0]));
});
/* a window of the project's own, played at three sizes (2026-12-31): the wait for the hidden line's draw calls went on after that line was handed to the game for the
   check, ran out and dropped the place; and a line with steps of its own (widths given with the call) was read as another layout. Both began the learning again */
test('the window has another size while a line is hidden: the place is kept, the check goes by that line\'s own draw calls, and it is hidden again', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const r = oneLine(); r.say(FIRST); r.say(LINES[0]); r.say(LINES[1]); assert.equal(r.hook.layoutLearn.layout.returns, true); r.resize([1920, 1080]);
  const line = LINES[2], own = {...GAME, em: GAME.em + 1}, big = {...GAME, x0: 255, y0: 817.5, em: own.em * 1.5, pitch: 66, client: [1920, 1080]}, n = r.placed().length;
  r.hook.state = {...r.hook.state, hookSequence: 90}; r.hook.layoutLine(line); assert.equal(r.hook.enabled, false);
  assert.deepEqual(r.sent.filter(m => m.type === 'glyphUse').at(-1), {type: 'glyphUse', use: 'watch', waits: true, line}, 'the glyph layer is told which line to watch');
  t.mock.timers.tick(5000); assert.ok(r.hook.layoutLearn.layout.place, 'nobody waits for draw calls of a line the game draws'); assert.equal(r.placed().length, n); assert.equal(r.aside(), true);
  r.hook.glyphSeen({type: 'hookGlyphSeen', path: 'text', ...drawn(line, {g: own})}); r.hook.layoutRows(reading(line, big));
  assert.deepEqual(r.switches().at(-1), {type: 'enable', line}, r.traces.slice(-3).join(' | ')); assert.equal(r.sent.filter(m => m.type === 'glyphUse').at(-1).use, 'blank');
  const seq = 91; r.hook.glyphDots({type: 'hookGlyphDots', state: 'line', seq, text: line}); r.hook.glyphDots({type: 'hookGlyphDots', state: 'dots', seq, path: 'text', dots: drawn(line, {g: own}).dots});
  const none = {type: 'layoutRows', source: line, cw: 1920, ch: 1080, rows: null, reason: 'no text'}; r.hook.layoutRows(none); r.hook.layoutRows(none);
  const at = r.placed().at(-1), truth = cellsOf(line, big); assert.equal(at.text, line); assert.equal(r.aside(), false); assert.notEqual(at.approx, true); at.rects.forEach((c, i) => assert.ok(Math.abs(c[0] - truth[i][0]) <= 3, i + ': ' + c[0] + ' ' + truth[i][0]));
});
/* the name of our own event ("MeguLitHold-%lu") went through a call every text hook reads, and stood as the game's text for fifteen seconds */
test('what is put into the game formats no text of its own through user32', () => {
  const native = path.join(__dirname, '../native'), files = [...fs.readdirSync(path.join(native, 'fontprobe')).filter(f => /\.(cpp|h)$/.test(f) && f !== 'Launch.cpp').map(f => 'fontprobe/' + f), 'megulithook/LateModules.h'];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(native, f), 'utf8'), /\bw?v?wv?sprintf[AW]\s*\(/, f);
});
