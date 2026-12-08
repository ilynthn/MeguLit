// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #1872 WHITE ALBUM2（白色相簿2）: the opening monologue is eight cards inside the video mv01. No script line carries them, so the
   reader showed whatever the art scan read off the picture: hook-events of the live run has 「ビうしてこうなるんだろう・」, 「嬉しいこどが」,
   「夢のように幸せな時間を手に人れたはずなの」, 「なのに、ビ)して、一ラなっちゃうんたろ, )、」, each translated as read.
   The game's seed now lists the eight lines with their times (source.movieTracks), the hook reports the script command that plays
   the video (hookCue), and the reader shows the lines by that clock. The replay drives the real GalNative / HookNative chain with
   the bridge's messages; only the bridge process and the clock are the test's. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { GalNative } = require('../core/gal-native.cjs');
const { HookNative } = require('../core/hook-native.cjs');
const { profileFor } = require('../core/profiles/index.cjs');
const { Reader } = require('../services/reader.cjs');
const { DOMAINS, okValue, clean } = require('../core/profiles/domains.cjs');

const WA2 = { exe: 'WA2.exe', exeSha256: 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b' };
const MONOLOGUE = [
  'どうしてこうなるんだろう…',
  '初めて、好きな人ができた。',
  '一生ものの友だちができた。',
  '嬉しいことが二つ重なって。',
  'その二つの嬉しさが、',
  'また、たくさんの嬉しさを連れてきてくれて。',
  '夢のように幸せな時間を手に入れたはずなのに…',
  'なのに、どうして、こうなっちゃうんだろう…',
];
const tick = () => new Promise(resolve => setImmediate(resolve));

async function bound(t) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'wa2-movie-'));
  const messages = [];
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
    kill() {}, exitCode: null,
  });
  child.stdin.resume();
  child.stdin.on('finish', () => { child.exitCode = 0; child.emit('exit', 0); child.emit('close', 0); });
  const gal = new GalNative({ native: root, hook: root, config: root, logs: root }, 0, m => messages.push(m));
  t.after(async () => { await gal.stop(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); });
  for (const file of ['HookBridge.exe', 'LunaHost64.dll', 'LunaHook32.dll', 'LunaHook64.dll']) fs.writeFileSync(path.join(root, file), '');
  const hook = gal.hooks;
  gal.setGameProfile(profileFor(WA2));
  hook.spawn = () => child;
  const clock = { now: 1000000 };
  hook.now = () => clock.now;
  gal.state = { bound: true, gameProcessId: process.pid, gameHwnd: '123', processName: 'WA2', gameStarted: '639320970317208548' };
  gal.preferences = { ...gal.preferences, hookAutoStart: true, bindEnabled: true, hookHide: true, maskMode: 'hook', hookProfile: 'embed', artText: true };
  hook.configure(gal.preferences, gal.state);
  await tick();
  hook.enabled = true;
  const emit = async message => { child.stdout.write(JSON.stringify(message) + '\n'); await tick(); };
  await emit({ type: 'hookStatus', processAttached: true, streamSelected: true, replacementState: 'clear-requested' });
  /* the video's clock: the test moves it and lets the track look at it, as its timer would */
  const at = async ms => { clock.now = 1000000 + ms; hook.movies.tick(); await tick(); };
  const line = () => hook.state.hookSourceOrigin === 'ocr' ? hook.state.hookSource : '';
  return { gal, hook, messages, emit, at, line, clock };
}

test('the reader shows the opening monologue line by line from the seed track, never what the art scan reads', async t => {
  const { gal, hook, messages, emit, at, line } = await bound(t);
  /* the reader service gets the art scan's items from the window bridge; its page events are collected here */
  const drawn = [];
  const reader = new Reader({ root: os.tmpdir(), folder: os.tmpdir(), config: () => ({}), services: () => ({}), emit: (event, payload) => { if (event === 'reader-event') drawn.push(payload); } });
  reader.gal = gal;
  assert.deepEqual(hook.bridgeProfile().movieCues, ['mv01'], 'the bridge is told which script command to report');

  await emit({ type: 'hookCue', cue: 'mv01', stream: '45151f:2:10001' });
  await emit({ type: 'hookCue', cue: 'mv01', stream: '451554:0:0' });
  assert.equal(hook.movies.active, true);
  assert.equal(line(), '', 'the video starts black: nothing to read yet');

  /* the art scan keeps reading the picture as it did in the live run; none of it reaches the reader */
  const misread = { type: 'artText', id: 7, source: 'ocr', visible: true, text: 'ビうしてこうなるんだろう・', sw: 1920, sh: 1080,
    rows: [{ text: 'ビうしてこうなるんだろう・', x: 590, y: 340, w: 740, h: 60 }] };
  const shown = [];
  const times = [3000, 8500, 14000, 20000, 24500, 29500, 35000, 44000];
  for (const [index, ms] of times.entries()) {
    if (index === 7) {
      /* between the seventh and the eighth card the picture is empty */
      await at(38400);
      assert.equal(line(), '', 'no card on the picture between 38.0 s and 38.8 s');
    }
    await at(ms);
    await reader.artText(misread);
    hook.ocrLine(misread);
    hook.ocrFlush();
    await tick();
    shown.push(line());
    assert.equal(line(), MONOLOGUE[index], 'card ' + (index + 1) + ' at ' + ms + ' ms');
  }
  assert.deepEqual(shown, MONOLOGUE);
  assert.deepEqual(drawn.filter(m => m.type === 'artText'), [], 'the misreading is not drawn over the picture either');
  assert.ok(!messages.some(m => typeof m.hookSource === 'string' && /[ビ・)]/.test(m.hookSource)), 'no misread line was ever the reader\'s line');

  /* after the last card the track is over */
  await at(48400);
  assert.equal(line(), '');
  assert.equal(hook.movies.active, false, 'the track ended with its last line');
});

test('the track ends when the player skips the video and when the script goes on', async t => {
  const first = await bound(t);
  await first.emit({ type: 'hookCue', cue: 'mv01', stream: '451554:0:0' });
  await first.at(9000);
  assert.equal(first.line(), MONOLOGUE[1]);
  /* live 2026-12-06 21:14:51: a click 7 s into mv01 ends it; the next string, 「あ…」, comes 4 s later */
  first.hook.movieInput();
  await tick();
  assert.equal(first.hook.movies.active, false);
  assert.equal(first.line(), '', 'no subtitle of the video stays over the scene that follows');
  await first.at(14000);
  assert.equal(first.line(), '', 'and none comes back');

  const second = await bound(t);
  await second.emit({ type: 'hookCue', cue: 'mv01', stream: '451554:0:0' });
  await second.at(9000);
  await second.emit({ type: 'hookSource', text: '「あ…」', sourceName: 'EmbedLeaf', sourceCode: 'EXHBXN0@51554:WA2.exe', hookActive: true });
  assert.equal(second.hook.movies.active, false, 'a line of the script is after the video');
  await second.at(14000);
  assert.notEqual(second.hook.state.hookSource, MONOLOGUE[2], 'the video\'s next card is not shown over the dialogue');
});

test('other games report no cue and read the picture as before', async () => {
  const none = profileFor({});
  assert.deepEqual(none.source.movieTracks, []);
  assert.equal('movieTracks' in none.draw, false, 'a subtitle track is no draw permission: every engine keeps its draw set');
  assert.equal('movieCues' in HookNative.prototype.bridgeProfile.call({ profile: none }), false);
  const other = profileFor({ engine: 'kirikiri', exe: 'D:/x/other.exe', title: 'other' });
  assert.equal('movieCues' in HookNative.prototype.bridgeProfile.call({ profile: other }), false);
  /* a cue of a game without that track starts nothing */
  let shown = 0;
  const track = new (require('../core/movie-track.cjs').MovieTrack)({ tracks: () => [], show: () => { shown++; }, clear() {} });
  assert.equal(track.cue('mv01'), false);
  assert.equal(track.active, false);
  assert.equal(shown, 0);
});

test('the track keeps time by itself: each line once, gaps cleared, a repeat of the cue is one playback', () => {
  const timers = [];
  let now = 0;
  const shown = [], cleared = [];
  const track = new (require('../core/movie-track.cjs').MovieTrack)({
    tracks: () => [{ cue: 'mv', lines: [{ start: 100, end: 200, ja: 'あ' }, { start: 200, end: 300, ja: 'い', zh: '乙' }, { start: 400, end: 500, ja: 'う' }] }],
    show: line => shown.push([now, line.ja]), clear: why => cleared.push(now),
    now: () => now, timer: (fn, ms) => { const timer = { fn, at: now + ms }; timers.push(timer); return timer; },
    cancel: timer => { timer.cancelled = true; },
  });
  const run = until => {
    for (;;) {
      const next = timers.filter(timer => !timer.cancelled && !timer.done).sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > until) break;
      now = next.at; next.done = true; next.fn();
    }
    now = until;
  };
  assert.equal(track.cue('mv'), true);
  now = 50;
  assert.equal(track.cue('mv'), true, 'the same command on the hook\'s second stream');
  run(1000);
  assert.deepEqual(shown, [[100, 'あ'], [200, 'い'], [400, 'う']]);
  assert.deepEqual(cleared, [300, 500], 'cleared in the gap and at the end, not between two lines that follow each other');
  assert.equal(track.active, false);
  assert.equal(require('../core/movie-track.cjs').translation([{ cue: 'mv', lines: [{ start: 0, end: 1, ja: 'い', zh: '乙' }, { start: 1, end: 2, ja: 'う' }] }], ' い '), '乙');
  assert.equal(require('../core/movie-track.cjs').translation([{ cue: 'mv', lines: [{ start: 1, end: 2, ja: 'う' }] }], 'う'), '', 'a line without a translation of its own is left to the translator');
});

test('the seed track is data only: its domain refuses anything else', () => {
  const domain = DOMAINS['source.movieTracks'];
  assert.equal(domain.layer, 'version');
  const good = [{ cue: 'mv01', skip: 'input', lines: [{ start: 0, end: 10, ja: 'あ' }, { start: 10, end: 20, ja: 'い', zh: '乙' }] }];
  assert.equal(okValue(domain, good), true);
  assert.equal(okValue(domain, []), true);
  for (const bad of [
    [{ cue: 'mv 01', lines: [{ start: 0, end: 1, ja: 'あ' }] }],
    [{ cue: 'mv01', skip: 'always', lines: [{ start: 0, end: 1, ja: 'あ' }] }],
    [{ cue: 'mv01', lines: [] }],
    [{ cue: 'mv01', lines: [{ start: 5, end: 10, ja: 'あ' }, { start: 9, end: 20, ja: 'い' }] }],
    [{ cue: 'mv01', lines: [{ start: 10, end: 10, ja: 'あ' }] }],
    [{ cue: 'mv01', lines: [{ start: 0, end: 1, ja: '' }] }],
    [{ cue: 'mv01', lines: [{ start: 0, end: 1, ja: 'あ', run: 'x' }] }],
    [{ cue: 'mv01', lines: [{ start: 0, end: 1, ja: 'あ' }], script: 'x' }],
    [{ cue: 'mv01', lines: [{ start: 0, end: 1, ja: 'あ' }] }, { cue: 'mv01', lines: [{ start: 0, end: 1, ja: 'い' }] }],
  ]) assert.equal(okValue(domain, bad), false, JSON.stringify(bad));
  const cleaned = clean({ source: { movieTracks: [{ cue: 'mv01', lines: [{ start: 0, end: 1, ja: 'あ', run: 'x' }] }] } });
  assert.deepEqual(cleaned.rejected, ['source.movieTracks']);
});

test('the WHITE ALBUM2 seed holds the eight cards of mv01 as they are drawn', () => {
  const tracks = profileFor(WA2).source.movieTracks;
  assert.equal('movieTracks' in profileFor(WA2).draw, false);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0].cue, 'mv01');
  assert.equal(tracks[0].skip, 'input');
  assert.deepEqual(tracks[0].lines.map(line => line.ja), MONOLOGUE);
  assert.equal(okValue(DOMAINS['source.movieTracks'], tracks), true);
  assert.equal(tracks[0].lines.at(-1).end, 48300, 'the video is 51.2 s long; its last card leaves at 48.3 s');
});

test("the opening monologue takes the Chinese patch's own wording where the script repeats the line, the rest goes to the translator", async t => {
  /* The script repeats cards 1 and 8 at the end of the introductory chapter as 『どうしてこうなるんだろう…』 and
     『なのに、どうして、こうなっちゃうんだろう…』; the CK-GAL patch translates them there. The six other cards are only in the video. */
  const { hook } = await bound(t);
  const translations = MONOLOGUE.map(text => hook.scriptTranslation(text));
  assert.equal(translations[0], '为什么会变成这样啊…');
  assert.equal(translations[7], '可是，为什么，却会变成这个样子啊…');
  assert.deepEqual(translations.slice(1, 7), ['', '', '', '', '', ''], "no translation of its own: the reader's translator translates the Japanese");
});

test('a picture line still waiting for its translation when the video starts is not drawn over the track', async t => {
  /* #1931 review: an OCR item read just before the cue waits on the translator; the movie starts; the translation comes back and the
     reader used to emit the picture's misreading, visible, over the seed's subtitle. */
  const { gal, emit, at } = await bound(t);
  const drawn = [];
  const reader = new Reader({ root: os.tmpdir(), folder: os.tmpdir(), config: () => ({}), services: () => ({}), emit: (event, payload) => { if (event === 'reader-event') drawn.push(payload); } });
  reader.gal = gal;
  let release;
  reader.chainTranslate = () => new Promise(resolve => { release = () => resolve({ text: '为什么会变成这样呢' }); });
  reader.zeroLatencyEnabled = () => false;
  const misread = { type: 'artText', id: 9, source: 'ocr', visible: true, text: 'ビうしてこうなるんだろう・', sw: 1920, sh: 1080,
    rows: [{ text: 'ビうしてこうなるんだろう・', x: 590, y: 340, w: 740, h: 60 }] };
  const pending = reader.artText(misread);
  await tick();
  assert.equal(typeof release, 'function', 'the picture line is waiting for the translator');
  const before = drawn.length;
  await emit({ type: 'hookCue', cue: 'mv01', stream: '451554:0:0' });
  await at(3000);
  release();
  await pending;
  assert.deepEqual(drawn.slice(before).filter(m => m.source === 'ocr' && m.visible === true), [], 'nothing read off the picture is drawn while the track runs');
  /* a later picture line for the same slot, during the video, is not drawn either */
  await reader.artText({ ...misread, text: '初めて、好きな人ができた' });
  assert.deepEqual(drawn.slice(before).filter(m => m.source === 'ocr' && m.visible === true), []);
});
