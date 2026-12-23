// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {compileRoslyn} = require('./helpers/roslyn-compile.cjs');
const {replay} = require('./helpers/hook-replay.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {HookNative} = require('../core/hook-native.cjs');
const {EngineDraw, krkrControlText} = require('../core/engine-draw.cjs');
const {HookControl} = require('../core/hook-control.cjs');

const ep1 = '7bd024621f91d3d30c8c7598472d25e00bf0e1d3d6a54eca9d88eef7cfba1034';
const profile = (exeSha256, user) => profileFor({engine:'NScripter', exe:'renamed.exe', exeSha256, user});

function control(p, hiding) {
 let wire = '';
 const draw = new EngineDraw({profile:p, hiding, transport:{
  write(cfg) { wire = krkrControlText(cfg); }, stop() {}
 }});
 draw.stop();
 return wire;
}

test('EP1 keeps the first piece hidden while the reader starts, with no automatic reveal for calibration', t => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nscripter-start-'));
 const hooks = new HookNative(root, () => {});
 clearInterval(hooks.timer);
 const state = {gameProcessId:42, gameHwnd:'1', bound:true};
 const preferences = {textRenderer:'overlay', hookProfile:'embed', hookHide:true, bindEnabled:true, hookAutoStart:true};
 let wire = '';
 const p = profile(ep1);
 Object.assign(hooks, {profile:p, pid:42, drawPid:42, started:'', process:{}, trace(){}, send(){}, ownTextFn:() => true,
  engineDraw:new EngineDraw({profile:p, transport:{write(cfg){wire=krkrControlText(cfg);}, stop(){}}})});
 t.after(() => {
  hooks.engineDraw.stop();
  clearTimeout(hooks.giveWayTimer);
  fs.rmSync(root, {recursive:true, force:true});
 });
 // The controller starts in 'read' with Hide original already on. It cannot
 // upgrade to 'embed' until the first body callback creates a stream.
 const discovering = {...preferences, hookProfile:'read'};
 hooks.state.processAttached = true;
 hooks.configure(discovering, state);
 assert.doesNotMatch(wire, /nscripterHide/);
 hooks.state.hookEmbedPending = true;
 hooks.configure(discovering, state);
 assert.match(wire, / nscripterRoles=1 nscripterHide=1\r?\n/);
 hooks.configure({...discovering, hookHide:false}, state);
 assert.doesNotMatch(wire, /nscripterHide/);
 hooks.configure(discovering, {...state, coverEnabled:false});
 assert.doesNotMatch(wire, /nscripterHide/);
 hooks.state.streamSelected = true;
 hooks.preflight = true;
 hooks.configure(preferences, state);
 assert.match(wire, / nscripterRoles=1 nscripterHide=1\r?\n/);
 const host = {hooks, state, preferences, styleSync:{status(){}}};
 new HookControl(host).beginStyleSync(false);
 assert.equal(hooks.preflight, false);
 assert.match(wire, / nscripterRoles=1 nscripterHide=1\r?\n/);
 hooks.configure({...preferences, hookProfile:'read'}, state);
 assert.doesNotMatch(wire, /nscripterHide/);
});

test('EP1 hides only the native dialogue and respects Show original and version boundaries', () => {
 assert.match(control(profile(ep1), true), / nscripterRoles=1 nscripterHide=1\r?\n/);
 assert.match(control(profile(ep1), false), / nscripterRoles=1\r?\n/);
 const off = profile(ep1, {draw:{nscripterBody:false}});
 assert.doesNotMatch(control(off, true), /nscripterRoles/);
 assert.equal(HookNative.prototype.bridgeProfile.call({profile:off}).nscripterBody, undefined);
 for (const key of ['', 'a'.repeat(64)]) {
  const other = profile(key);
  /* 2026-12-22 a build no seed knows is not EP1's measured one: it gets the engine file's advice (dialogue and select menu from
     the interpreter, found by structure), not EP1's dialogue-only grant */
  assert.match(control(other, true), / nscripterRoles=3 nscripterHide=1 nscripterPlaced=1\r?\n/);
  assert.match(other.layers, /engine-uncalibrated/);
 }
});

/* Replay the original callback order through HookBridge, including text conversion
   before the first dialogue, and the second font spelling from the glyph lookup. */
test('EP1 selects whole dialogue once instead of font names, menu labels or TextOutA fragments',
 {skip:process.platform !== 'win32'}, t => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nscripter-stream-'));
 t.after(() => fs.rmSync(root, {recursive:true, force:true}));
 const bin = path.join(root, 'native');
 fs.mkdirSync(bin);
 const fixture = path.join(bin, 'fixture.cs'), exe = path.join(bin, 'fixture.exe');
 fs.writeFileSync(fixture, String.raw`
// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
class Replay { static void Main() { HookBridge.ReplayDialogue(); } }
public static partial class HookBridge {
 public static void ReplayDialogue() {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  Enabled = true;
  string answer = null;
  _Luna_QueryThreadHistory = (tp, latest, callback) => {};
  _Luna_UseEmbed = (tp, use) => {};
  _Luna_EmbedCallback = (tp, text, reply) => { answer = reply; };
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(Console.ReadLine()));
  var font = new ThreadParam { processId=Pid, addr=1, ctx=0x5079 };
  var menu = new ThreadParam { processId=Pid, addr=2 };
  var glyph = new ThreadParam { processId=Pid, addr=3 };
  var part = new ThreadParam { processId=Pid, addr=4, ctx=0x26b14 };
  var story = new ThreadParam { processId=Pid, addr=5, ctx2=1 };
  var other = new ThreadParam { processId=Pid, addr=5, ctx2=0 };
  const string getFont = "HSC@0:kernel32.dll:MultiByteToWideChar";
  const string indices = "HQ8@0:gdi32.dll:GetGlyphIndicesW";
  const string draw = "HS10@0:gdi32.dll:TextOutA";
  const string caption = "HQ8@0:user32.dll:DrawTextExW";
  const string body = "EXHSXN0@26340:renamed.exe";
  OnCreate(getFont, "MultiByteToWideChar", font, false);
  OnCreate(caption, "DrawTextExW", menu, false);
  OnOutput(getFont, "MultiByteToWideChar", font, "ＭＳ ゴシック");
  OnOutput(caption, "DrawTextExW", menu, "画面フォント文字速度選択肢まで進む");
  OnCreate(indices, "GetGlyphIndicesW", glyph, false);
  OnOutput(indices, "GetGlyphIndicesW", glyph, "ＭＳゴシック");
  OnCreate(draw, "TextOutA", part, false);
  OnOutput(draw, "TextOutA", part, "級そうなベッドがあり、");
  OnCreate(body, "NScripter", other, true);
  OnOutput(body, "NScripter", other, "戻る");
  OnCreate(body, "NScripter", story, true);
  OnOutput(body, "NScripter", story, "「…………また。");
  // The menu has already used GDI. Passing this piece through to test
  // the font layer makes the engine draw its first glyphs a second time.
  Connected = ReplacementEnabled = GlyphAll = GdiFontSeen = true;
  OnEmbed("…どこへ行きましたか？」", story);
  OnOutput(body, "NScripter", story, "…どこへ行きましたか？」");
  OnOutput(body, "NScripter", story, "高級そうなベッドがあり、窓は開いていた。");
  OnOutput(draw, "TextOutA", part, "窓は開いていた。");
  OnOutput(getFont, "MultiByteToWideChar", font, "ＭＳ ゴシック");
  OnOutput(body, "NScripter", story, "向こうに海が見えた。");
  DrainOutput();
  Console.Write(output.ToString());
  Console.WriteLine(Json.Serialize(new {type="fixtureAnswer", answer=answer}));
 }
}
`);
 const sources = ['HookBridge', 'CaptureSchedule', 'EmbedTextPolicy', 'HookSourceFrames', 'WaitRenderHook',
  'HookTarget', 'HookSignature', 'TextPathCanary', 'GpuHideLayer'].map(name => path.join(__dirname, '../native', name+'.cs'));
 compileRoslyn(['/nologo', '/codepage:65001', '/langversion:5', '/main:Replay', '/out:'+exe,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(s => '/reference:'+s+'.dll'),
  fixture, ...sources]);
 const p = profile(ep1);
 const result = spawnSync(exe, [], {cwd:bin, windowsHide:true, encoding:'utf8', timeout:10000,
  input:JSON.stringify(HookNative.prototype.bridgeProfile.call({profile:p}))+'\n',
  env:{...process.env, MEGULIT_ROOT:root, MEGULIT_WORK:root}});
 assert.ifError(result.error);
 assert.equal(result.status, 0, result.stderr);
 const messages = result.stdout.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
 let now = 10000;
 const rows = messages.map(m => ({t:now += m.type === 'hookSource' ? 1000 : 1, m}));
 const {events} = replay(rows, {profile:p, name:'renamed.exe'});
 assert.deepEqual(events.filter(e => e.hookSource).map(e => e.hookSource),
  ['「…………また。','…どこへ行きましたか？」','高級そうなベッドがあり、窓は開いていた。','向こうに海が見えた。']);
 assert.ok(messages.filter(m => m.type === 'hookSource').every(m => m.sourceName === 'NScripter'));
 assert.match(messages.find(m => m.type === 'fixtureAnswer').answer, /^[\s　]+$/, 'the engine receives blanks for the next piece');
});
