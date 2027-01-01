// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 a Ren'Py game no seed knows (core/profiles/engines/renpy.cjs `uncalibrated`): the production script
   native/MeguLitRenpy.py in the stand-in Ren'Py (native/renpytext/selftest/host.py --sink-follow, no game), driven by the control
   text the kernel writes for that game's profile, its records through HookNative and OverlayPlacement. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ED = require('../core/engine-draw.cjs');
const { ScriptLineSync } = require('../core/script-line-sync.cjs');
const TP = require('../core/text-paths.cjs');
const Profiles = require('../core/profiles/index.cjs');
const EngineLines = require('../core/engine-lines.cjs');
const { HookNative } = require('../core/hook-native.cjs');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');
const { seededInput } = require('./helpers/kirikiri-seeded.cjs');

const root = path.join(__dirname, '..');
const python = [['python', ['-I']], ['py', ['-3', '-I']]].find(([cmd, args]) => {
  const r = spawnSync(cmd, [...args, '-c', 'import sys;print(sys.version_info[0])'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 && r.stdout.trim() === '3';
});
const skip = !python && 'no Python 3';
const bare = Profiles.profileFor({ engine: 'renpy', exe: 'D:/g/Unknown.exe' });
const SAVE = 'セーブ', FIRST = '今日は晴れ';

const host = (mode, control) => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-renpy-follow-'));
  try {
    const r = spawnSync(python[0], [...python[1], path.join(root, 'native/renpytext/selftest/host.py'), mode,
      path.join(root, 'native/MeguLitRenpy.py'), path.join(dir, 'ctl.txt'), control], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 20 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};
let replayed = null;
function steps() {
  return replayed ||= new Map(host('--sink-follow', ED.krkrControlText(ED.settings(bare))).map(([name, lines, drawn]) => [name, { lines, drawn }]));
}

/* the kernel and the reader's placement, fed step by step; page = what the reader draws in place now */
function reader(t, profile) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1e12 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-renpy-uncalibrated-'));
  const said = [], windows = [];
  let page = [];
  const placement = new OverlayPlacement({
    root: dir, hidden: line => hook.placedHidden(line.text, line),
    send: message => { if (message.type === 'textPlacePage') page = message.lines || []; },
  });
  const hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, message => {
    placement.hook(message);
    if (message.type === 'hook' && message.hookSource) windows.push(message.hookSourceLayout || null);
    if (message.type === 'hook' && message.hookSource && message.hookSequence !== said.at(-1)?.[0]) said.push([message.hookSequence, message.hookSource]);
  }, () => { throw new Error('Native helper started in replay'); });
  hook.setProfile(profile);
  hook.windowState = { bound: true, gameProcessId: 4242 };
  placement.profile = profile;
  placement.configure({}, { bound: true, clientWidth: 1280, clientHeight: 720 });
  t.after(async () => { placement.stop(); await hook.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const native = message => (message.type === 'hookName' ? hook.recordSpeaker(message.text) : EngineLines.lost(hook, message.what));
  return {
    hook, windows,
    speaker: () => hook.state.hookSpeaker,
    said: () => said.map(([, text]) => text.replace(/\n/g, '')),
    page: () => page.map(l => l.text),
    boxes: () => page.map(l => l.rects[0].slice(0, 2).map(Math.round)),
    stream: text => hook.sourcePage({ sourceName: 'PyUnicode_Format', sourceCode: 'EXHQXFN0@106920:libpython3.9.dll', origin: 'live', text }, 'game'),
    begin: line => hook.pageLine({ engine: 'renpy', phase: 'begin', line, same: false, nvl: false }),
    wait: ms => t.mock.timers.tick(ms),
    step(name) {
      for (const line of steps().get(name).lines) {
        if (line.startsWith('ToMe_CHARS ')) hook.charRects(line);
        const lost = /^ToMe_RENPY lost what=(line|run)$/.exec(line), who = /^ToMe_RENPY who text=(.+)$/.exec(line); // HookBridge.cs PagePipe
        if (lost) native({ type: 'hookEngineLost', engine: 'renpy', what: lost[1] });
        if (who) native({ type: 'hookName', text: who[1] });
        const begin = /^ToMe_RENPY (begin|end) line=(\d+) same=([01]) nvl=([01])/.exec(line);
        if (begin) hook.pageLine({ engine: 'renpy', phase: begin[1], line: Number(begin[2]), same: begin[3] === '1', nvl: begin[4] === '1' });
      }
      t.mock.timers.tick(1500);
    },
  };
}

test('only a Ren\'Py game nobody calibrated gets the advice, and its keys keep the kernel as it was', () => {
  assert.match(bare.layers, /engine-uncalibrated/);
  for (const key of ['source.engineLines', 'hide.engineOnly', 'page.reportClear', 'page.engineRows', 'draw.renpyChoiceHide'])
    assert.equal(Profiles.get(bare, key), true, key);
  for (const key of ['source.engineLines', 'hide.engineOnly']) assert.equal(Profiles.get(Profiles.DEFAULTS, key), false, key);
  const seeds = Profiles.games().filter(g => g.seed && Profiles.engineId(g.engine) === 'renpy');
  assert.ok(seeds.length >= 2);
  for (const g of seeds) {
    const p = Profiles.profileFor({ engine: 'renpy', exe: 'D:/g/' + g.match.exe[0], exeSha256: g.match.exeSha256?.[0] });
    assert.doesNotMatch(p.layers, /engine-uncalibrated/, g.key);
    assert.equal(p.source.engineLines, false, g.key);
    /* a seed that only names the game waits for the engine side, which says ready only once it follows the sentences (seed-build-evidence.test.cjs) */
    assert.equal(ED.krkrControlText(ED.settings(p)), '#cfg roles=0 embed=0 zh=1\r\n' + (p.layoutDecides ? '#clearline\r\n' : ''), g.key + ': its script is told what it was told before');
    assert.equal(p.layoutDecides === true, g.key === 'inkya-lovecome', g.key);
  }
});

test('the game\'s own words never show while a sentence is shown again, moves, waits or comes back; buttons stay the game\'s', { skip }, () => {
  for (const name of ['line', 'shown again', 'moved', 'game menu', 'back', 'up to {w}', 'after {w}', 'page gone'])
    assert.deepEqual(steps().get(name).drawn, [SAVE], name);
  for (const name of ['nvl 1', 'nvl 2', 'nvl 3', 'nvl scrolled', 'hide on']) assert.deepEqual(steps().get(name).drawn, [], name);
  assert.deepEqual(steps().get('hide off').drawn, ['二二二', '三三三', '四四四'], 'Alt+H: the whole page is the game\'s again');
  assert.deepEqual(steps().get('no glyphs').drawn, ['読めない行', SAVE], 'a sentence MeguLit cannot place stays the game\'s');
  const first = TP.parseChars(steps().get('line').lines.at(-1));
  assert.equal(first.hidden, true);
  assert.equal(first.color, '#ffcc00', 'the colour the say screen draws it in');
  assert.equal(first.em, 24, 'the size it draws it in');
});

test('each sentence is read once, stands where the game put it, and leaves with it', { skip }, t => {
  const r = reader(t, bare);
  r.step('line');
  assert.deepEqual([r.said(), r.page(), r.boxes()], [[FIRST], [FIRST], [[160, 550]]]);
  r.stream('[who]%s'); r.stream(FIRST.slice(0, 4) + '%s{w}'); r.stream(FIRST);
  r.step('shown again'); r.step('moved');
  assert.deepEqual([r.said(), r.page(), r.boxes()], [[FIRST], [FIRST], [[160, 510]]], 'moved with the window, not read again');
  r.step('game menu');
  assert.deepEqual(r.page(), [], 'nothing of the line is left over the game menu');
  r.step('back');
  assert.deepEqual([r.said(), r.page()], [[FIRST], [FIRST]], 'back with the say window, not read again');
  r.step('up to {w}');
  assert.deepEqual(r.page(), ['はい。いいえ。'], 'a lower window starts a page of its own');
  r.step('after {w}');
  assert.deepEqual([r.said(), r.page()], [[FIRST, 'はい。いいえ。'], ['はい。いいえ。']], 'a click wait inside a sentence: read (and translated) once, whole');
  r.step('no glyphs');
  assert.deepEqual(r.page(), []);
});

/* the names and captions the reader draws in their places (services/reader.cjs) */
function placed(r) {
  const plates = new Map(), tracker = new ED.UiTracker(), emit = r.hook.emit.bind(r.hook);
  const put = m => (m.visible ? plates.set(m.id, m) : plates.delete(m.id));
  r.hook.emit = message => { if (message.type === 'hookDrawUi') tracker.feed(message, gone => gone.forEach(put)).forEach(put); return emit(message); };
  return { plates, names: () => [...plates.values()].map(p => p.text) };
}

test('the speaker\'s name leaves with the sentence when a page of the game stands there, and comes back with it', { skip }, t => {
  const r = reader(t, bare), { plates, names } = placed(r);
  r.step('named');
  assert.deepEqual([r.page(), names()], [['富士山'], ['春香']]);
  assert.equal([...plates.values()][0].originalHidden, true, 'drawn by the reader in its place');
  r.step('named, game menu');
  assert.deepEqual([r.page(), names()], [[], []], 'nothing of the line, nor of its speaker, over the settings page');
  r.step('named, back');
  assert.deepEqual([r.said(), r.page(), names()], [['富士山'], ['富士山'], ['春香']], 'both are back, not read again');
  for (const name of ['named', 'named, back']) assert.deepEqual(steps().get(name).drawn, [SAVE], name);
  r.step('named, gone');
  assert.deepEqual(names(), []);
});

test('the captions of a choice leave the same way', { skip }, t => {
  const r = reader(t, bare), { names } = placed(r), both = ['はい', 'いいえ'];
  r.step('choice'); assert.deepEqual(names(), both);
  r.step('choice, game menu'); assert.deepEqual(names(), []);
  r.step('choice, back'); assert.deepEqual(names(), both);
  r.step('choice, answered'); assert.deepEqual(names(), []);
});

test('a glyph that stands for two characters: the sentence is whole, every character has its place, and the stream with the script\'s tags stays out', { skip }, t => {
  const whole = '……あ——浮く——。', r = reader(t, bare), rec = TP.parseChars(steps().get('ligatures').lines.find(l => /text=…/.test(l)));
  assert.equal(rec?.text, whole);
  assert.deepEqual(rec.rects.map(b => b[0]), [...whole].map((_, i) => 160 + 24 * i));
  assert.ok(rec.rects.every(b => b[2] === 24));
  r.step('ligatures'); r.stream('……あ——{rb}浮{/rb}{rt}う{/rt}く——。'); r.wait(1500);
  assert.deepEqual([r.said(), r.page()], [[whole], [whole]]);
  r.step('left on its own');
  assert.deepEqual(r.page(), [], 'the scene goes on without the window: the sentence left with it');
  r.step('no glyphs'); r.stream('{size=30}{rb}読{/rb}{rt}よ{/rt}めない行{/size}、{{かっこ{w=0.5}'); r.wait(1500);
  assert.equal(r.said().at(-1), '読めない行、{かっこ', 'a sentence only the stream has: its words, without the tags');
  assert.ok(!steps().get('left on its own').lines.some(l => /lost/.test(l)), 'it was read; it is not a sentence nobody can place');
});

test('the history screen stays the game\'s, row for row, and the reader\'s line goes away while it is up', { skip }, () => {
  const OLD = '昔の台詞', log = name => steps().get(name).lines.filter(l => l.startsWith('ToMe_ENGINE_LOG '));
  const rows = name => steps().get(name).lines.map(l => TP.parseChars(l)).filter(r => r?.text && (r.role || r.rects[0][0] >= 400));
  assert.deepEqual(steps().get('history over the line').drawn, [FIRST, OLD, FIRST]);
  assert.deepEqual(log('history over the line'), ['ToMe_ENGINE_LOG engine=renpy ev=open']);
  assert.deepEqual(steps().get('history').drawn, [OLD, FIRST], 'the row of the sentence on screen is not that sentence');
  assert.deepEqual([rows('history over the line'), rows('history')], [[], []], 'no row is told to the reader');
  assert.deepEqual(steps().get('history closed').drawn, [SAVE], 'the sentence is the reader\'s again');
  assert.deepEqual(log('history closed'), ['ToMe_ENGINE_LOG engine=renpy ev=close']);
});

test('the sentence stands on the characters the game drew, not in the window its script files describe', { skip }, t => {
  const layout = { x: 454, y: 732, w: 1250, h: 260, size: 30, client: [1920, 1080] };
  const ready = reader(t, Profiles.profileFor({ engine: 'renpy', exe: 'D:/g/Unknown.exe', layoutReady: 'renpy' }));
  ready.hook.setScriptModel([{ records: [{ text: FIRST, index: 0, kind: 'dialogue', layout }] }]);
  ready.step('line');
  assert.deepEqual([ready.said(), ready.page()], [[FIRST], [FIRST]]);
  assert.deepEqual([...new Set(ready.windows)], [null]);
});

test('a script that sets readings over its words: the stream says the same sentence with its tags, it is not read a second time', { skip }, t => {
  const r = reader(t, bare);
  r.step('line');
  r.stream('{rb}今日{/rb}{rt}きょう{/rt}は{rb}晴{/rb}{rt}は{/rt}れ'); r.wait(1500);
  assert.deepEqual([r.said(), r.page()], [[FIRST], [FIRST]]);
});

test('a sentence only its text stream carries still reaches the reader; one the engine reports as well is read once', { skip }, t => {
  const r = reader(t, bare);
  r.step('line');
  r.stream('別の画面の文章です。'); r.wait(1500);
  assert.deepEqual(r.said(), [FIRST, '別の画面の文章です。'], 'another screen of the game, or a line the engine reader lost');
  r.stream('はい。{w}いいえ。'); r.step('up to {w}'); r.wait(1500);
  assert.deepEqual(r.said().slice(2), ['はい。いいえ。'], 'the stream ran ahead of the screen');
});

/* 2027-01-02 陰キャラブコメ, live: the options stood a second time in the text window, 1.3 s after they came up, and stayed there after the answer */
test('the captions of a choice come down the text stream as well: they are no sentence', { skip }, t => {
  const r = reader(t, bare);
  r.step('line'); r.step('choice');
  r.stream('はい\nいいえ'); r.wait(1500);
  r.stream('いいえ'); r.wait(1500);
  assert.deepEqual(r.said(), [FIRST]);
  r.step('choice, answered'); r.stream('はい\nいいえ'); r.wait(1500);
  assert.deepEqual(r.said(), [FIRST], 'late, after the answer');
  r.stream('はい。'); r.wait(1500);
  assert.deepEqual(r.said(), [FIRST, 'はい。'], 'other words are read as before');
});

/* 2027-01-02 陰キャラブコメ, live: 「あと本名は[name]、だっけ？」 is no row of the script once the player's name stands in it. The game's own text was hidden,
   the reader dropped the sentence and went on showing the one before */
test('a sentence the script file does not hold word for word is read all the same: the engine reported it', { skip }, t => {
  const r = reader(t, bare);
  r.hook.scriptSync = new ScriptLineSync([{ records: [FIRST, '別の画面の文章です。'].map((text, index) => ({ index, text, kind: 'narration', role: 'body' })), choices: [] }]);
  r.step('line');
  const record = text => 'ToMe_CHARS engine=renpy line=2 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=' + [...text].length +
    ' rects=' + [...text].map((_, i) => `${100 + i * 30},500,30,40`).join(';') + ' text=' + text;
  r.hook.charRects(record('本名はとおる、だっけ？')); r.wait(1500);
  assert.deepEqual(r.said(), [FIRST, '本名はとおる、だっけ？']);
});

const ready = () => Profiles.profileFor({ engine: 'renpy', exe: 'D:/g/Unknown.exe', layoutReady: 'renpy' });
test('the script formatted ahead of the first line is never read as a line', { skip }, t => {
  const r = reader(t, ready());
  r.stream('石段の先には、提灯に照らされた光景が広がっていた。'.repeat(55)); r.wait(240000); r.stream('別れの朝。桜が散る。'); r.wait(1500);
  assert.deepEqual(r.said(), [], 'nothing is on the screen yet');
  r.step('line');
  assert.deepEqual([r.said(), r.page()], [[FIRST], [FIRST]], 'the first line the reader gets is the one the game shows');
});

test('back on the title and begun again: the script formatted ahead does not take the first line\'s place', { skip }, t => {
  const r = reader(t, ready());
  r.step('line');
  r.stream('石段の先には、提灯に照らされた光景が広がっていた。'.repeat(55)); r.wait(1500);
  assert.deepEqual([r.said(), r.page()], [[FIRST], [FIRST]]);
  r.stream('別の画面の文章です。'); r.wait(1500);
  assert.deepEqual(r.said(), [FIRST, '別の画面の文章です。'], 'a sentence of another screen still comes');
});

test('a first sentence the script cannot place is read at once from the stream that waited', { skip }, t => {
  const r = reader(t, ready());
  r.stream('読めない行'); r.wait(1500);
  assert.deepEqual(r.said(), []);
  r.step('no glyphs');
  assert.deepEqual(r.said(), ['読めない行']);
});

/* 2026-12-26, the cloud run of a visual novel started again: the engine lost its first sentence, the reader showed "Screen sizes: …" and its translation,
   and the game's own words stood under MeguLit's for the twelve lines after it */
test('what the engine writes to its log is no line, and does not stop the hiding of the sentences after it', { skip }, t => {
  const r = reader(t, ready()), logs = [1, 2, 3, 4, 5].map(n => 'Screen sizes: virtual=(1280, 720) physical=(1280, 720) drawable=(1280, ' + n + ')');
  for (const text of logs) { r.stream(text); r.wait(1500); }
  assert.deepEqual(r.said(), [], 'nothing of it before the first sentence');
  r.step('no glyphs');
  assert.deepEqual(r.said(), [], 'nor when the engine lost that sentence');
  for (const text of logs) r.hook.japaneseGuard(text);
  assert.equal(r.hook.noJapaneseSource, true);
  r.step('line');
  assert.deepEqual([r.said(), r.page()], [[FIRST], [FIRST]]);
  assert.equal(r.hook.noJapaneseSource, false, 'a Japanese sentence the engine told: the game\'s text is hidden again');
});

test('a screen of the game\'s own the script never reports: read from the third piece on', { skip }, t => {
  const r = reader(t, ready());
  for (const text of ['一つ目の文章。', '二つ目の文章。', '三つ目の文章。', '四つ目の文章。']) { r.stream(text); r.wait(1500); }
  assert.deepEqual(r.said(), ['三つ目の文章。', '四つ目の文章。']);
});

test('a sentence the script cannot place, and a game it cannot follow any more, are read from the text stream', { skip }, t => {
  const r = reader(t, bare);
  r.step('line');
  assert.equal(r.speaker(), '春香', 'the engine knows who speaks');
  r.step('no glyphs'); r.stream('読めない行'); r.wait(50);
  assert.equal(r.said().at(-1), '読めない行', 'at once: nothing is waited for');
  r.step('before the fault'); r.step('fault');
  assert.deepEqual(r.page(), [], 'the game shows its text again, the reader takes its own away');
  r.begin(20); r.stream('夜が来た。'); r.wait(1500);
  assert.equal(r.said().at(-1), '夜が来た。', 'the next sentence of the stream is the line again');
  r.step('after the fault'); r.stream('次の台詞です。'); r.wait(1500);
  assert.deepEqual(r.said().slice(-2), ['夜が来た。', '次の台詞です。'], 'one the script still finds is read once');
});

test('a calibration left by the version before: the sentence is hidden by the script alone and drawn once', { skip }, t => {
  const auto = { calibrate: { positionSource: 'engine', textBox: null, hideMethod: 'hide' }, page: { effectFrames: null }, hide: { textEffectsRead: false }, placement: { firstLineAnchor: 'box' } };
  const p = Profiles.profileFor({ engine: 'renpy', exe: 'D:/g/Unknown.exe', auto });
  assert.match(p.layers, /engine-uncalibrated\+auto/);
  assert.equal(p.hide.engineOnly, true, 'no second hide through the text stream');
  assert.equal(ED.krkrControlText(ED.settings(p)), ED.krkrControlText(ED.settings(bare)));
  const r = reader(t, p);
  r.step('line');
  assert.deepEqual([r.said(), r.page(), r.boxes()], [[FIRST], [FIRST], [[160, 550]]]);
});

test('NVL: the page keeps every row on its own place, rows that scroll away leave it, a cleared page leaves nothing', { skip }, t => {
  const r = reader(t, bare);
  for (const name of ['nvl 1', 'nvl 2', 'nvl 3']) r.step(name);
  assert.deepEqual([r.page(), r.boxes()], [['一一一', '二二二', '三三三'], [[160, 150], [160, 190], [160, 230]]]);
  r.step('nvl scrolled');
  assert.deepEqual([r.page(), r.boxes()], [['二二二', '三三三', '四四四'], [[160, 150], [160, 190], [160, 230]]]);
  assert.deepEqual(r.said(), ['一一一', '二二二', '三三三', '四四四'], 'each row is read once');
  r.step('page gone');
  assert.deepEqual(r.page(), []);
});

test('a seeded Ren\'Py game still reads the text stream', { skip }, t => {
  const r = reader(t, seededInput({ engine: 'renpy' }));
  r.stream('古いフックでも読める。');
  t.mock.timers.tick(1000);
  assert.deepEqual(r.said(), ['古いフックでも読める。']);
});

const READY = 'ToMe_DRAWRUN engine=renpy ready';
test('MeguLit gone without a word: the game shows its sentence again', { skip: skip || process.platform !== 'win32' && 'needs the Windows named pipe' }, () => {
  const { first, hidden, back } = host('--pipe', ED.krkrControlText(ED.settings(bare)));
  assert.ok(first[0] === 'ToMe_RENPY status ok' && first.includes(READY), 'said before the first sentence');
  assert.deepEqual([hidden, back], [true, true]);
});

test('the reader hides first only once the script says it knows this Ren\'Py', { skip }, () => {
  assert.equal(bare.hide.preflight, Profiles.profileFor({ exe: 'D:/g/Unknown.exe' }).hide.preflight, 'nothing is taken over before that');
  assert.ok(steps().get('line').lines.includes(READY));
  assert.equal(steps().get('after the fault').lines.includes(READY), false, 'not after it lost the sentence');
  const known = Profiles.profileFor({ engine: 'renpy', exe: 'D:/g/Unknown.exe', layoutReady: 'renpy' });
  assert.deepEqual([known.hide.preflight, known.hide.drawsHidden, known.hide.glyphTrial], [false, true, false]);
  assert.match(known.layers, /engine-uncalibrated-ready/);
  assert.deepEqual(Profiles.profileFor(seededInput({ engine: 'renpy', layoutReady: 'renpy' })), Profiles.profileFor(seededInput({ engine: 'renpy' })), 'a seeded game is untouched');
});
