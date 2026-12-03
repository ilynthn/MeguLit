// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-04 (v1.4.28, ひぐらしのなく頃に奉 綿流し編, stock NVL): after a held Ctrl skip the reader showed
   「で、何か用か？」 followed by \u001e14\t2\t1\t\t and the lines after it. The shipped host keeps one copy of a line that
   comes twice in one flush; a script line break was a two-line frame whose second line is the frame end, so the host dropped
   that end (and later breaks of the page whole) and the bridge read the next frame as text.
   The same run's first launch offered the NVL page as three options. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');

const captured = path.join(__dirname, 'helpers', 'higurashi-wata-skip-frames.json');
let built;
test.after(() => { if (built) fs.rmSync(built.root, {recursive:true, force:true}); });
const bridge = () => {
  if (built) return built;
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-higurashi-frames-'));
  const fixture = path.join(root, 'Replay.exe');
  const sources = ['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature','TextPathCanary','GpuHideLayer'];
  compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:FramesReplay','/out:' + fixture,
    ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name => '/reference:' + name + '.dll'),
    path.join(__dirname,'helpers','higurashi-frames-replay.cs'), ...sources.map(name => path.join(__dirname,'../native',name + '.cs'))]);
  return built = {root, fixture};
};
// The captured host outputs go through the bridge, then through the reader's source path; returns what the reader was given.
const replay = key => {
  const {root, fixture} = bridge();
  const shown = [];
  let now = 100000;
  const host = new HookNative({}, event => { if (event.hookSource) shown.push(event.hookSource); }, () => {}, () => now);
  clearInterval(host.timer);
  host.trace = () => {};
  host.profile = profileFor({engine:'unity', exe:'HigurashiEp02.exe'});
  const result = spawnSync(fixture, [JSON.stringify(host.bridgeProfile()), captured, key], {
    cwd:root, env:{...process.env, MEGULIT_ROOT:root, MEGULIT_WORK:root}, encoding:'utf8', windowsHide:true, timeout:15000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const frames = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line)).filter(m => m.type === 'hookSource');
  for (const frame of frames) { now += 2000; host.sourcePage(frame, frame.sourceName); }
  return {frames, shown};
};
const control = /[\u0000-\u0008\u000b-\u001f]|\t/;

test('skip burst from the installed hook: no line the reader shows carries frame data', () => {
  const {frames, shown} = replay('oldHook');
  assert.ok(shown.includes('「で、何か用か？」'), 'the line the user saw is shown: ' + shown.length + ' lines');
  assert.deepEqual(shown.filter(line => control.test(line)), []);
  assert.deepEqual(frames.filter(m => control.test(m.text)).map(m => m.text), []);
});

test('skip burst from the hook that sends one line per call: every script line break arrives and each row is shown alone', () => {
  const {frames, shown} = replay('newHook');
  assert.deepEqual(shown.filter(line => control.test(line) || line.includes('\\n')), []);
  const breaks = {};
  for (const m of frames) if (m.higurashiLanguage === 0 && /^\n+$/.test(m.text)) breaks[m.higurashiGeneration] = (breaks[m.higurashiGeneration] || 0) + 1;
  // Page 10 has three rows after its first; the old frames reached the bridge with at most one break a page.
  assert.equal(breaks[10], 3, JSON.stringify(breaks));
  // The row after a break starts alone: the line before it is not carried in front of it.
  assert.ok(shown.includes('「あっははは！'), JSON.stringify(shown.slice(18, 26)));
  assert.ok(!shown.some(line => line.includes('どちら様〜？」「あっははは！')));
});

test('the NVL page the text box redraws is not offered as options', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const traces = [];
  let now = 100000;
  const host = new HookNative({}, () => {}, () => {}, () => now);
  clearInterval(host.timer);
  host.trace = line => traces.push(line);
  host.profile = profileFor({engine:'unity', exe:'HigurashiEp02.exe'});
  host.process = {};
  host.send = () => {};
  const box = 'TextMeshPro:TextMeshPro:g:String:String:String:String:';
  host.state.hookThreads = [{id:'script', name:'MeguLitHigurashi', selected:true}, {id:'box', name:box, embeddable:true, textTarget:true}];
  // hook-events.log 18:26:00-18:26:05: the script lines the reader had, then the TMP page at 18:26:07.
  const rows = ['　……あれ。', '　…今日は日曜日じゃなかったっけ…？', '　土曜の晩はたっぷり夜更かしをして、日曜はたっぷり午前中を寝過ごすのが俺の基本スタイルじゃなかったっけ？'];
  for (const text of rows) {
    now += 2400;
    host.sourcePage({type:'hookSource', sourceName:'MeguLitHigurashi', text, higurashiGeneration:0, higurashiMode:2, higurashiLanguage:1}, 'MeguLitHigurashi');
    host.sourcePage({type:'hookSource', sourceName:'MeguLitHigurashi', text:'\n', higurashiGeneration:0, higurashiMode:3, higurashiLanguage:0}, 'MeguLitHigurashi');
  }
  now += 1900;
  const requested = [];
  host.requestChoices = round => requested.push(host.choice?.options());
  // The first 80 characters are the logged text; the rest of the page is the next script line of the same capture.
  host.auxText({type:'hookAuxText', sourceName:box, role:0,
    text:['　目覚まし代りは小鳥のさえずりだった。', ...rows, '　…何だってこんな健全な時間に起きちゃったんだ。'].join('\n')});
  t.mock.timers.tick(1000);
  assert.deepEqual(requested, [], 'no choice locate: ' + JSON.stringify(requested));
  assert.deepEqual(host.choice?.options() || [], []);
});
