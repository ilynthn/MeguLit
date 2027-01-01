// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* core/reading-rules.cjs: the failures seen on real games are told from their logs, and the same scenes read right tell nothing. The fixtures are
   cut from such logs, every letter of the script replaced (docs/reading-rules.md) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const rules = require('../core/reading-rules.cjs');
const tool = require('../tools/reading-rules.cjs');

const DIR = path.join(__dirname, 'fixtures', 'reading-rules');
const fixture = name => JSON.parse(fs.readFileSync(path.join(DIR, name + '.json'), 'utf8'));
const told = logs => rules.run(logs).findings.map(f => `${f.rule}/${f.mechanism} ${f.engine} ${f.after}`);

for (const [name, what, expected] of [
  ['bgi-load', 'loaded from the title after a restart: the save slots are read as lines, then nine seconds of an empty box',
    ['outside/no-line bgi restart', 'outside/no-line bgi restart', 'blank/scene bgi restart']],
  ['bgi-reload', 'the reader\'s page loaded again: every line back in the default box', ['fallback/guessed bgi reload']],
  ['gpu-restart', 'an unknown engine: too large a size, and the original shown first after a restart',
    ['fallback/guessed gpu start', 'original/late-hide gpu restart', 'fallback/guessed gpu restart']],
  ['gpu-forgotten', 'what was learned is thrown away at the next start',
    ['fallback/guessed gpu start', 'original/late-hide gpu restart', 'forgotten/dropped gpu restart']],
  ['rugp-load', 'two sentences in one: the line lies off its place', ['fallback/guessed rugp restart']],
  ['artemis-reading', 'words with a reading are missing', ['missing/stream artemis start', 'missing/stream artemis start', 'missing/stream artemis start']],
  ['renpy-notes', 'the engine\'s own log is read as a line', ['outside/no-line renpy start']],
]) test(`${name}: ${what}`, () => assert.deepEqual(told(fixture(name)), expected));

for (const name of fs.readdirSync(DIR).filter(f => f.startsWith('right-')).map(f => f.slice(0, -5))) test(`${name}: read right, nothing to tell`, () => {
  const { findings, checked } = rules.run(fixture(name));
  assert.deepEqual(findings, []);
  for (const rule of ['blank', 'joined', 'missing', 'outside', 'fallback']) assert.ok(checked[rule] > 2, `${rule} had something to look at`);
});

/* a small log of one line, for what the fixtures do not hold */
const at = s => new Date(Date.UTC(2027, 0, 1) + s * 1000).toISOString();
const LINE = '昨日の夕方、港で翡翠を見つけた。', rects = t => [...t].map((_, i) => `${100 + i * 30},560,30,30`).join(';');
const game = s => JSON.stringify({ at: at(s), type: 'gameBound', pid: 1, started: 1 });
const engine = (s, line, text, hidden = 1) => `${at(s)} ToMe_CHARS engine=fvp line=${line} hidden=${hidden} sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n=${text.length} rects=${rects(text)} text=${text}`;
const source = (s, text) => `${at(s)} source chars=${text.length} sequence=1`;
const drawn = (s, text, more) => JSON.stringify({ at: at(s), type: 'layoutDiagnostic', clientY: 0, firstGlyphTop: 560, firstGlyphLeft: 100, textTop: 0, fontSize: 30, text, ...more });
const log = (...l) => l.join('\n');

test('a line never handed over, and one nobody saw', () => {
  const end = `${at(9)} replacement resumed`;
  assert.deepEqual(told({ 'hook-events': end, 'engine-draw': engine(1, 1, LINE), 'reader-host': game(0) }), ['blank/no-source fvp start']);
  assert.deepEqual(told({ 'hook-events': log(source(1, LINE), end), 'engine-draw': engine(1, 1, LINE), 'reader-host': log(game(0), JSON.stringify({ at: at(.5), type: 'dialogVisibility', visible: false, reason: 'scene changed' })) }), ['blank/scene fvp start']);
});
test('a page of the game over the line, the line left to the game, a fast skip: nothing is missing', () => {
  const end = `${at(9)} replacement resumed`, page = JSON.stringify({ at: at(1.1), type: 'dialogVisibility', visible: false, reason: 'window gone' });
  assert.deepEqual(told({ 'hook-events': log(source(1.2, LINE), end), 'engine-draw': engine(1, 1, LINE), 'reader-host': log(game(0), JSON.stringify({ at: at(.5), type: 'dialogVisibility', visible: false, reason: 'window gone' }), page) }), []);
  assert.deepEqual(told({ 'hook-events': end, 'engine-draw': engine(1, 1, LINE, 0), 'reader-host': game(0) }), []);
  assert.deepEqual(told({ 'hook-events': log(`${at(.8)} skip burst: holding lines`, end), 'engine-draw': engine(1, 1, LINE), 'reader-host': game(0) }), []);
});
test('MeguLit opened again over a running game: the line on the screen is the engine\'s, though nothing is hidden yet', () => {
  const known = [1, 5, 9].map(s => [source(s, LINE + s), engine(s, s, LINE + s)]), profile = `${at(.5)} profile auto-1 match=engine exe=1 engine=fvp`, again = JSON.stringify({ at: at(20), type: 'gameBound', pid: 1, started: 2 });
  const logs = (...drawn) => ({ 'hook-events': log(profile, ...known.map(k => k[0]), source(30, LINE), `${at(40)} replacement resumed`), 'engine-draw': log(...known.map(k => k[1]), ...drawn), 'reader-host': log(game(0), again) });
  assert.deepEqual(told(logs(engine(29.99, 1, LINE, 0))), []);
  assert.deepEqual(told(logs()), ['outside/no-line fvp restart'], 'no line of the engine at all');
  assert.deepEqual(told(logs(engine(29.99, 1, LINE.slice(0, 5), 0))), ['outside/no-line fvp restart'], 'a shorter one is not it');
});
test('the line before in front of this one, and the same line twice over', () => {
  const before = '駅前の店はもう閉まっていた。', hook = log(source(1, before), source(5, before + LINE)), lines = log(engine(1, 1, before), engine(3, 1, ''), engine(5, 2, LINE));
  assert.deepEqual(told({ 'hook-events': hook, 'engine-draw': lines, 'reader-host': log(game(0), drawn(7, before + LINE)) }), ['joined/stream fvp start']);
  assert.deepEqual(told({ 'hook-events': source(1, LINE), 'engine-draw': engine(1, 1, LINE), 'reader-host': log(game(0), drawn(3, LINE + LINE)) }).filter(f => /^doubled/.test(f)), ['doubled/stream fvp start']);
  assert.deepEqual(told({ 'hook-events': source(1, LINE), 'engine-draw': engine(1, 1, LINE), 'reader-host': log(game(0), drawn(3, LINE)) }), []);
});
test('the page writes of the line before a moment after the next one came: late, not put together', () => {
  const before = '約束は、ずっと前からここにある。', logs = s => ({ 'hook-events': log(source(1, before), source(5, LINE)), 'engine-draw': log(engine(1, 1, before), engine(5, 2, LINE)), 'reader-host': log(game(0), drawn(3, before), drawn(s, before), drawn(9, LINE)) });
  assert.deepEqual(told(logs(6.3)), []);
  assert.ok(told(logs(8)).length, 'still there after that, it is the line before standing in the place of this one');
});
test('a screen scaled by Windows: the page measures in other pixels than the engine', () => {
  const place = `${at(1)} placement placed: line 1, ${LINE.length} characters, first box 100,560,30,30 in client 1280x720`;
  const logs = top => ({ 'hook-events': log(place, source(1, LINE)), 'engine-draw': engine(1, 1, LINE), 'reader-host': log(game(0), drawn(3, LINE, { firstGlyphTop: top })), 'reader-pointer': JSON.stringify({ at: at(.5), type: 'pointerDiagnostic', dpr: 1.25 }) });
  assert.deepEqual(told(logs(448)), []);
  assert.deepEqual(told(logs(560)), ['fallback/position fvp start']);
});
test('nothing to look at is not a pass, and a finding keeps the script to itself unless asked', () => {
  assert.deepEqual(Object.values(rules.run({}).checked), rules.RULES.map(() => 0));
  const logs = fixture('artemis-reading');
  assert.equal(rules.run(logs).findings.some(f => 'text' in f), false);
  assert.equal(rules.run(logs, { text: true }).findings.every(f => f.text), true);
});
test('the command reads folders with the rotated part of a log, writes nothing, and says what it found', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-reading-rules-')), at = path.join(dir, 'a', 'logs'); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(at, { recursive: true });
  for (const [name, text] of Object.entries(fixture('renpy-notes'))) { const half = text.indexOf('\n', text.length >> 1) + 1; fs.writeFileSync(path.join(at, name + '.log.previous'), text.slice(0, half)); fs.writeFileSync(path.join(at, name + '.log'), text.slice(half)); }
  const before = fs.readdirSync(at).sort();
  assert.deepEqual(tool.folders(dir), [at]);
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'reading-rules.cjs'), dir], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /outside\/no-line renpy/);
  assert.deepEqual(fs.readdirSync(at).sort(), before);
});
