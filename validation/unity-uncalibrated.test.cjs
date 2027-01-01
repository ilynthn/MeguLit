// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 a Unity game no seed knows (core/profiles/engines/unity.cjs `uncalibrated`): the reports of the hook's dialogue
   component reader (native/megulithook/UnityLines.h, run by selftest/run-unitylines.cmd) through HookNative and OverlayPlacement,
   as the player sees them: what is read, what the reader draws in place and where. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ED = require('../core/engine-draw.cjs');
const Profiles = require('../core/profiles/index.cjs');
const { HookNative } = require('../core/hook-native.cjs');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');
const { receive } = require('../core/unity-lines.cjs');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const bare = Profiles.profileFor({ engine: 'unity', exe: 'D:/g/Unknown.exe' });
/* ext.engineLayout: the seed measured nothing of where the text stands and leaves it to the engine layer */
const seeds = Profiles.games().filter(g => g.seed && Profiles.engineId(g.engine) === 'unity' && g.ext?.engineLayout !== true)
  .map(g => Profiles.profileFor({ engine: g.engine, exe: 'D:/g/' + g.match.exe?.[0], exeSha256: g.match.exeSha256?.[0] }));

/* the hook's messages for a text of rows: every character 24 px wide, rows 40 px apart; readings = [row, x, y offset, text] */
function cells(role, page, rows, { x = 160, y = 500, hidden = 1, readings = [], colors = {}, split = 12 } = {}) {
  const out = [];
  rows.forEach((row, i) => {
    if (i) out.push('0,0,0,0,a;');
    [...row].forEach((ch, j) => out.push([x + j * 24, y + i * 40, 24, 24, ch.charCodeAt(0).toString(16)].join(',') + (colors[ch] ? ',' + colors[ch] : '') + ';'));
    for (const [at, rx, text] of readings) if (at === i) [...text].forEach((ch, j) => out.push([rx + j * 12, y + i * 40 - 12, 12, 12, ch.charCodeAt(0).toString(16)].join(',') + 'r;'));
  });
  const messages = [];
  for (let at = 0; at < out.length; at += split)
    messages.push(['ToMe_UNITYLINE cells', role, page, hidden, 1280, 720, 24, 'ffeedd', at, out.length, out.slice(at, at + split).join('')].join('\t'));
  return messages;
}
const gone = (role, page) => ['ToMe_UNITYLINE gone', role, page].join('\t');

function reader(t, profile) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1e12 });
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-unity-uncalibrated-'));
  const said = [], names = new Map();
  let page = [], extras = [];
  const tracker = new ED.UiTracker(), shown = list => { for (const m of list) if (m.visible) names.set(m.id, m); else names.delete(m.id); };
  const placement = new OverlayPlacement({
    root: dir, hidden: line => hook.placedHidden(line.text, line),
    send: message => { if (message.type === 'textPlacePage') page = message.lines || []; if (message.type === 'textPlaceExtra') extras = message.items; },
  });
  const hook = new HookNative({ native: dir, hook: dir, config: dir, logs: dir }, message => {
    placement.hook(message);
    if (message.type === 'hookGlyphExtra') placement.extras(hook.state.hookGlyphExtras); // as core/gal-native.cjs
    if (message.type === 'hookDrawUi') tracker.feed(message, shown).forEach(m => shown([m])); // as services/reader.cjs
    if (message.type === 'hook' && message.hookSource && message.hookSequence !== said.at(-1)?.[0]) said.push([message.hookSequence, message.hookSource]);
  }, () => { throw new Error('Native helper started in replay'); });
  hook.setProfile(profile);
  hook.windowState = { bound: true, gameProcessId: 4242 };
  placement.profile = profile;
  placement.configure({}, { bound: true, clientWidth: 1280, clientHeight: 720 });
  t.after(async () => { placement.stop(); await hook.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  return {
    hook, names,
    said: () => said.map(([, text]) => text.replace(/\n/g, '')),
    page: () => page.map(l => l.text),
    extras: () => extras,
    boxes: () => page.map(l => l.rects[0].slice(0, 2).map(Math.round)),
    tell(...messages) {
      for (const line of messages.flat()) receive(hook, line);
      t.mock.timers.tick(1500);
    },
    stream(text, sourceName = 'Text.set_text') {
      hook.sourcePage({ sourceName, sourceCode: 'EXHMXF2@UnityEngine.UI:UnityEngine.UI:Text:set_text:1:JIT:UNITY', origin: 'live', text }, 'game');
      t.mock.timers.tick(1000);
    },
  };
}

/* a record the build before this layer left on this PC (data/config/auto-profiles, core/auto-profile.cjs calibrate) */
const oldRecord = mode => ({ calibrate: { positionSource: 'engine', textBox: { x: 100, y: 480, w: 900, h: 120, client: [1280, 720] }, hideMethod: mode },
  page: { effectFrames: null }, hide: { textEffectsRead: mode === 'read' }, placement: { firstLineAnchor: 'box' } });

test('only a Unity game nobody calibrated has its dialogue component followed; a seeded game keeps every byte', () => {
  for (const engine of ['unity', 'Unity (Utage)', 'Unity (Naninovel)']) {
    const p = Profiles.profileFor({ engine });
    assert.match(p.layers, /engine-uncalibrated/, engine);
    assert.equal(p.draw.unityLines, true, engine);
    assert.equal(p.source.engineLines, true, engine);
  }
  assert.equal(Profiles.DEFAULTS.draw.unityLines, false);
  assert.ok(seeds.length >= 10);
  for (const p of seeds) {
    assert.doesNotMatch(p.layers, /engine-uncalibrated/);
    assert.equal(p.draw.unityLines, false);
    assert.doesNotMatch(ED.krkrControlText(ED.settings(p)), /unityLines/);
  }
});

/* 2026-12-31 (player, 蒼の彼方のフォーリズム（苍之彼方的四重奏）: the game's line stood under MeguLit's reading and translation, with 「这个游戏暂时不能隐藏原文」). Its seed
   held nothing but its name, and kept it off the layer every Unity game without a seed gets: only the write-back was left, which stops for
   the run as soon as a third text (the backlog) shows the current line. */
const aokana = Profiles.games().find(g => g.key === 'aokana'), aokanaBuild = '9c6a938189d4e18dfdbd1891204e35d7b3ed1f8325f24386d354b5838721eb91';
for (const engine of ['Unity (Aokana)', 'Unity', 'aokana', '']) for (const [build, exeSha256] of [['the measured build', aokanaBuild], ['another build', 'ab'.repeat(32)]])
  test('苍彼按引擎自己的文字组件藏原文、原位画：引擎名 ' + (engine || '未知') + '，' + build, t => {
    const p = Profiles.profileFor({ engine, exe: 'D:/g/Aokana.exe', exeSha256, title: aokana.match.titles[1] });
    assert.equal(p.gameKey, 'aokana'); assert.equal(p.engine, 'unity');
    assert.equal(p.lang.ja.annotation, 'ruby', "the seed's own values stay");
    const texts = [], draw = new ED.EngineDraw({ profile: p, transport: { write(c) { texts.push(ED.krkrControlText(c)); }, stop() {} } });
    draw.setHiding(true);
    assert.match(texts.at(-1), / unityLines=2 /, 'the game is told to leave its own line undrawn');
    const r = reader(t, p);
    r.tell(cells('line', 1, ['「両足を前後に緩く開いて」']));
    assert.deepEqual([r.page(), r.boxes()], [['「両足を前後に緩く開いて」'], [[160, 500]]], 'the reader draws it where the game had it');
  });

test('the hook is told to hide only while the original is hidden, and to touch the name plate only when the player asked', () => {
  const texts = [], draw = new ED.EngineDraw({ profile: bare, transport: { write(c) { texts.push(ED.krkrControlText(c)); }, stop() {} } });
  assert.match(texts.at(-1), / unityLines=1 /, 'read only: the game draws its own line');
  draw.setHiding(true);
  assert.match(texts.at(-1), / unityLines=2 /);
  draw.setHiding(false);
  assert.match(texts.at(-1), / unityLines=1 /, 'Alt+H: the original is back');
  const plate = require('../core/name-plate.cjs').profile;
  assert.doesNotMatch(ED.krkrControlText(ED.settings(plate(bare, false))), /unityNameHide/);
  assert.match(ED.krkrControlText(ED.settings(plate(bare, true))), / unityNameHide=1/);
});

test('a sentence is read once, stands where the game put it, and leaves with it', t => {
  const r = reader(t, bare);
  r.stream('セーブしますか');
  r.tell(cells('line', 1, ['今日は晴れだから、', '散歩に行こう。']));
  assert.deepEqual([r.said().at(-1), r.page(), r.boxes()], ['今日は晴れだから、散歩に行こう。', ['今日は晴れだから、散歩に行こう。'], [[160, 500]]]);
  const count = r.said().length;
  r.stream('<b>今日は</b>晴れ');
  r.tell(cells('line', 1, ['今日は晴れだから、', '散歩に行こう。'], { y: 460 }));
  assert.deepEqual([r.said().length, r.boxes()], [count, [[160, 460]]], 'moved with the window, not read again');
  r.tell(gone('line', 1));
  assert.deepEqual(r.page(), [], 'nothing of the line is left over the menu');
  r.tell(cells('line', 1, ['今日は晴れだから、', '散歩に行こう。']));
  assert.deepEqual([r.said().length, r.page().length], [count, 1], 'back with the window, not read again');
  r.tell(gone('line', 1), cells('line', 2, ['そうだね。']));
  assert.deepEqual([r.said().at(-1), r.page()], ['そうだね。', ['そうだね。']]);
});

test('a sentence of another component still reaches the reader through its stream; one the hook reports as well is read once', t => {
  const r = reader(t, bare);
  r.tell(cells('line', 1, ['今日は晴れだから、散歩に行こう。']));
  r.stream('遠くで<b>鐘</b>が鳴った。');
  assert.deepEqual(r.said(), ['今日は晴れだから、散歩に行こう。', '遠くで<b>鐘</b>が鳴った。'].map(s => s.replace(/<[^>]*>/g, '')));
  r.hook.sourcePage({ sourceName: 'Text.set_text', origin: 'live', text: 'そうだね。' }, 'game');
  r.tell(cells('line', 2, ['そうだね。']));
  assert.equal(r.said().filter(text => text === 'そうだね。').length, 1);
  r.stream('そうだ');
  assert.equal(r.said().at(-1), 'そうだね。', 'a typewriter behind the reported line adds nothing');
});

test('a line the hook cannot place is read from its stream at once, the next one it can place in its place again', t => {
  const r = reader(t, bare);
  r.tell(cells('line', 1, ['今日は晴れだから、散歩に行こう。']));
  r.tell(gone('line', 1), 'ToMe_UNITYLINE lost');
  r.hook.sourcePage({ sourceName: 'Text.set_text', origin: 'live', text: '影の付いた文字です。' }, 'game');
  t.mock.timers.tick(50);
  assert.deepEqual([r.said().at(-1), r.page()], ['影の付いた文字です。', []]);
  t.mock.timers.tick(1500);
  r.tell(cells('line', 2, ['そうだね。']));
  assert.deepEqual([r.said().at(-1), r.page()], ['そうだね。', ['そうだね。']]);
});

test('the speaker the hook found on the name plate goes with the line, not with the narration after it', t => {
  const r = reader(t, bare);
  r.tell('ToMe_UNITYLINE who\t7f8e;54b2;', cells('line', 1, ['「行こう」']));
  assert.equal(r.hook.state.hookSpeaker, '美咲');
  r.tell(cells('line', 2, ['彼女は歩き出した。']));
  assert.equal(r.hook.state.hookSpeaker, '');
});

test('a line the hook could not hide is not drawn over', t => {
  const r = reader(t, bare);
  r.tell(cells('line', 1, ['読めない行です。'], { hidden: 0 }));
  assert.deepEqual(r.page(), []);
});

test('a click wait makes the sentence longer; a new row under a finished one is the next sentence of the page', t => {
  const r = reader(t, bare);
  r.tell(cells('line', 1, ['はい。']));
  r.tell(cells('line', 1, ['はい。いいえ。']));
  assert.deepEqual([r.said(), r.page()], [['はい。', 'はい。いいえ。'], ['はい。いいえ。']]);
  r.tell(cells('line', 1, ['はい。いいえ。', '「それで、どうする？」']));
  assert.deepEqual([r.said().at(-1), r.page(), r.boxes()], ['「それで、どうする？」', ['はい。いいえ。', '「それで、どうする？」'], [[160, 500], [160, 540]]]);
  r.tell(cells('line', 1, ['はい。いいえ。', '「それで、どうする？」', '彼は黙っていた。']));
  assert.deepEqual([r.page().length, r.said().length], [3, 4]);
  const scrolled = ['「それで、どうする？」', '彼は黙っていた。', '夜が来た。'];
  r.tell(gone('line', 1), cells('line', 2, scrolled));
  assert.deepEqual([r.page(), r.boxes()[0], r.said().slice(3)], [scrolled, [160, 500], ['彼は黙っていた。', '夜が来た。']], 'the page scrolled: its rows are not read again');
});

test('a reading the game sets above a word is that word\'s reading, not part of the sentence', t => {
  const r = reader(t, bare), records = [];
  const emit = r.hook.emit; r.hook.emit = m => { if (m.type === 'hookCharRects') records.push(m); return emit.call(r.hook, m); };
  r.tell(cells('line', 1, ['この彼岸花は宵闇に咲く。'], { readings: [[0, 208 + 6, 'ひがんばな'], [0, 304 + 1, 'よいやみ']] }));
  assert.equal(r.said().at(-1), 'この彼岸花は宵闇に咲く。');
  assert.deepEqual(records.at(-1).ruby, [[2, 3, 'ひがんばな'], [6, 2, 'よいやみ']]);
  assert.equal(records.at(-1).color, '#ffeedd');
  assert.equal(records.at(-1).em, 24);
});

test('a hidden name plate is drawn in its place, without a second plate, and leaves when the window does', t => {
  const r = reader(t, bare);
  r.tell(cells('name', 1, ['美咲'], { x: 120, y: 440 }));
  const [name] = r.names.values();
  assert.deepEqual([name.text, name.role, name.originalHidden, name.rows[0].x, name.rows[0].y], ['美咲', 'name', true, 120, 440]);
  r.tell(gone('name', 1));
  assert.equal(r.names.size, 0);
  r.hook.enabled = true; r.hook.preferences = { hookHideNames: true };
  assert.equal(r.hook.speakerPlate('美咲'), false);
});

/* 2026-12-24 (live, TextMeshPro): 「資料が更新された。」 opens beside the line and is set by the same call; it was read as the next line */
test('what the text setters say beside the followed component is no line, until the hook loses it', t => {
  const r = reader(t, bare), notice = '「案内人」の資料が更新された。';
  r.tell(cells('line', 1, ['こちらのメニューでは記録を見られる。']));
  r.stream(notice, 'TMP_Text:set_text');
  assert.deepEqual([r.said(), r.page()], [['こちらのメニューでは記録を見られる。'], ['こちらのメニューでは記録を見られる。']]);
  r.tell(gone('line', 1), 'ToMe_UNITYLINE lost');
  r.stream('影の付いた文字です。', 'TMP_Text:set_text');
  assert.equal(r.said().at(-1), '影の付いた文字です。');
});

/* 2027-01-01 (player, 逆転裁判123 成歩堂セレクション（逆转裁判123）): every row of the window is a component of its own, and the game's typewriter
   (MessageText.Append, one letter at a time) gives a stream that runs on over rows and pages. Its pieces took the place of the sentence and were
   drawn at the reader's own width and size */
test('a window of one component per row is one sentence, each row in its place; the typewriter\'s stream does not take its place', t => {
  const r = reader(t, bare), typed = text => r.stream(text, 'MessageText:Append');
  const first = ['駅前で地図を買った。'], second = ['大通りの人に見られない', 'ように、裏の道を通った。'];
  r.tell(cells('line', 1, first));
  r.tell(gone('line', 1), cells('line', 2, second));
  assert.deepEqual([r.said().at(-1), r.page(), r.boxes()], [second.join(''), [second.join('')], [[160, 500]]]);
  typed(first[0] + second[0]);
  assert.deepEqual([r.said(), r.page()], [[first[0], second.join('')], [second.join('')]], 'the end of one page and the start of the next');
  typed('地図を買った。' + second.join(''));
  assert.deepEqual([r.said().length, r.page()], [2, [second.join('')]]);
  typed('遠くで鐘が鳴った。');
  assert.equal(r.said().at(-1), '遠くで鐘が鳴った。', 'other words still come from a stream');
});

test('a piece of the typewriter that came before its second page was told is dropped with it', t => {
  const r = reader(t, bare), first = '駅前で地図を買った。', second = '大通りの人に見られない';
  r.tell(cells('line', 1, [first]));
  r.hook.sourcePage({ sourceName: 'MessageText:Append', origin: 'live', text: first + second }, 'game');
  t.mock.timers.tick(200);
  r.tell(gone('line', 1), cells('line', 2, [second, 'ように、裏の道を通った。']));
  assert.deepEqual(r.said(), [first, second + 'ように、裏の道を通った。']);
});

/* 2026-12-24 (live): the game's script commands ("ui.menu", "flg") passed for the labels of another screen, and a line read for 12 s went */
test('a line that stands is not taken for a screen that was left; one gone with the menu is back whole after it', async t => {
  const r = reader(t, bare), line = 'こちらのメニューでは記録を見られる。';
  const menu = n => { r.hook.state = { ...r.hook.state, hookThreads: ['ui.menu', 'flg', 'ui.oat', 'タイトル'].map((s, i) => ({ id: 'x' + i, sample: s + n })) }; return r.hook.leaveCheck(); };
  r.tell(cells('line', 1, [line]));
  menu('a'); t.mock.timers.tick(15000);
  assert.deepEqual([menu('b'), r.hook.state.hookSource], [false, line]);
  r.tell(gone('line', 1));
  menu('c'); t.mock.timers.tick(15000); menu('d');
  r.tell(cells('line', 1, [line]));
  await null;
  assert.deepEqual([r.hook.state.hookSource, r.page()], [line, [line]]);
});

/* 2026-12-24 (live): the coloured words of the game are its hints, and MeguLit drew the whole line white */
test('a word the game draws in another colour keeps it in the reader; a line of one colour carries none', t => {
  const r = reader(t, bare), colors = { 鍵: 'ffcc00', 扉: '44dd88' };
  const words = () => (r.hook.state.hookSourceColors || []).map(s => [r.hook.state.hookSource.slice(s.start, s.end), s.color]);
  r.tell(cells('line', 1, ['こちらに鍵がございます。', '鍵は扉に合います。'], { colors }));
  assert.deepEqual(words(), [['鍵', '#ffcc00'], ['鍵', '#ffcc00'], ['扉', '#44dd88']]);
  r.tell(gone('line', 1), cells('line', 2, ['そうだね。']));
  assert.deepEqual(words(), []);
  const count = r.said().length;
  r.tell(gone('line', 2), cells('line', 3, ['鍵を開けた。']));
  assert.deepEqual(words(), []);
  r.tell(cells('line', 3, ['鍵を開けた。'], { colors }));
  assert.deepEqual([words(), r.said().length], [[['鍵', '#ffcc00']], count + 1], 'the colour comes after the words: the same line, not read again');
});

test('the name plate the game draws itself is told to the page as a place to keep clear of, not as a name to draw', t => {
  const r = reader(t, bare);
  r.tell(cells('line', 1, ['そうだね。']), cells('name', 1, ['美咲'], { x: 120, y: 440, hidden: 0 }));
  assert.deepEqual(r.extras().map(i => [i.kind, i.text, i.game, i.rects[0].slice(0, 2).map(Math.round)]), [['n', '美咲', true, [120, 440]]]);
  assert.deepEqual([r.names.size, r.hook.namePlaced()], [0, false]);
  r.tell(gone('name', 1));
  assert.deepEqual(r.extras(), []);
});

test('a calibration left by the version before: the line is hidden by one hand and drawn once, never blank', t => {
  for (const mode of ['hide', 'read']) {
    const p = Profiles.profileFor({ engine: 'unity', exe: 'D:/g/Unknown.exe', auto: oldRecord(mode) });
    assert.match(p.layers, /engine-uncalibrated\+auto/);
    assert.match(ED.krkrControlText(ED.settings(p)), / unityLines=1/, mode);
  }
  const both = Profiles.profileFor({ engine: 'unity', exe: 'D:/g/Unknown.exe', auto: oldRecord('hide'), user: { draw: { unityUiHide: true } } });
  assert.doesNotMatch(ED.krkrControlText(ED.settings(both)), /unityUiHide/, 'the older renderer hide stands back');
  const r = reader(t, both);
  r.tell(cells('line', 1, ['今日は晴れだから、', '散歩に行こう。']));
  assert.deepEqual([r.said(), r.page(), r.boxes()], [['今日は晴れだから、散歩に行こう。'], ['今日は晴れだから、散歩に行こう。'], [[160, 500]]]);
  r.tell(cells('line', 1, ['今日は晴れだから、', '散歩に行こう。'], { hidden: 0 }));
  assert.equal(r.said().length, 1);
  r.tell(gone('line', 1), cells('line', 2, ['そうだね。'], { hidden: 0 }));
  assert.deepEqual([r.said().at(-1), r.page()], ['そうだね。', []], 'hide off: read, and the game draws it');
});

test('a wait mark blinking behind the text is no part of it', t => {
  const r = reader(t, bare);
  r.tell(cells('line', 1, ['夜が来た。▼'])); r.tell(cells('line', 1, ['夜が来た。'])); r.tell(cells('line', 1, ['夜が来た。▼']));
  assert.deepEqual([r.said(), r.page()], [['夜が来た。'], ['夜が来た。']]);
});

test('broken or incomplete reports change nothing', t => {
  const r = reader(t, bare), long = cells('line', 1, ['一二三四五六七八九十一二三。']);
  assert.ok(long.length > 1);
  r.tell(long.slice(1), 'ToMe_UNITYLINE cells\tline\t1', 'ToMe_UNITYLINE cells\tmenu\t1\t1\t1280\t720\t24\tffffff\t0\t1\t1,1,1,1,3042;',
    'ToMe_UNITYLINE cells\tline\t1\t1\t1280\t720\t24\tffffff\t0\t1\t1,1,1,1,zz;');
  assert.deepEqual([r.said(), r.page()], [[], []]);
});

test('games with a seed read the text stream as before', t => {
  const r = reader(t, seeds.find(p => !p.source.scriptSemantics && !p.hide.textTarget));
  r.stream('古いフックでも読める。');
  assert.deepEqual(r.said(), ['古いフックでも読める。']);
});

test('the DLL and the bridge speak this wire, and the self-test of the DLL side runs with the native builds', () => {
  assert.match(read('native/megulithook/LineReport.h'), /ToMe_UNITYLINE cells\\t%ls\\t%u\\t%u\\t%ls/);
  assert.match(read('native/HookBridge.cs'), /ToMe_UNITYLINE cells\\t/);
  assert.match(read('core/hook-native.cjs'), /m\.type==='hookEngineDraw'&&m\.engine==='unity'\)\{require\('\.\/unity-lines\.cjs'\)\.receive\(this,m\.line\)/);
  assert.match(read('native/native-builds.json'), /run-unitylines\.cmd/);
  for (const b of ['build-x86.cmd', 'build-x64.cmd']) assert.match(read('native/megulithook/' + b), /UnityLines\.h/);
});
