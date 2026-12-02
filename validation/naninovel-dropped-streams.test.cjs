// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { compileRoslyn } = require('./helpers/roslyn-compile.cjs');

test('HookBridge records dropped Naninovel streams within both limits without forwarding them', t => {
 const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-naninovel-drop-'));
 t.after(() => fs.rmSync(root, {recursive:true, force:true}));
 const bin = path.join(root, 'native');
 fs.mkdirSync(bin);
 const exe = path.join(bin, 'fixture.exe');
 const fixture = path.join(bin, 'fixture.cs');
 fs.writeFileSync(fixture, String.raw`
// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;

static class NaninovelDropFixture {
 static void Main() { HookBridge.ExerciseNaninovelDrops(); }
}

public static partial class HookBridge {
 public static void ExerciseNaninovelDrops() {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var messages = new StringWriter();
  OutTarget = messages;
  Pid = 42;
  KnownNaninovel = true;
  Enabled = true;

  var printer = new ThreadParam { processId = Pid, addr = 1 };
  const string printerCode = "EHMF2@Elringus.Naninovel.Runtime:Naninovel.UI:RevealableText:SetTextValue:1:JIT:UNITY";
  OnCreate(printerCode, "Printer", printer, false);
  Selected = printer.Key();
  OnOutput(printerCode, "Printer", printer, "「これは本編の台詞だよ。」");

  var body = new ThreadParam { processId = Pid, addr = 3 };
  const string bodyCode = "HMF2@Game:UI:Printer:SetBody:1:JIT:UNITY";
  _Luna_InsertHookCode = (pid, code) => {};
  ApplyProfile(new Dictionary<string,object>{{"naninovelUi",new object[]{bodyCode}}});
  OnCreate(bodyCode, "Body", body, false);
  OnOutput(bodyCode, "Body", body, "正文を表示します。");
  ApplyProfile(new Dictionary<string,object>());
  OnCreate(bodyCode, "Body", body, false);
  OnOutput(bodyCode, "Body", body, "切り替え後の旧ストリーム");
  Emit(new{type="fixtureNaninovelState",selected=Selected,printer=printer.Key(),bodyCandidate=Candidates.ContainsKey(body.Key())});

  var trial = new ThreadParam { processId = Pid, addr = 2, ctx = 0x37 };
  var other = new ThreadParam { processId = Pid, addr = 2, ctx = 0x38 };
  const string setter = "@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY";
  const string stream = "TMP_Text:set_text";
  const string first = "12345678901\U0001F408\r\n二行目の秘密";
  OnCreate("EXHMF2" + setter, stream, trial, false);
  OnCreate("EHMF2" + setter, stream, other, false);

  long now = 0;
  var field = typeof(HookBridge).GetField("NaninovelDrops", BindingFlags.Static | BindingFlags.NonPublic);
  // The same fixture runs on the base commit, where the drop observer does not exist.
  if (field != null) {
   var log = Activator.CreateInstance(field.FieldType, new Func<long>(() => now));
   field.SetValue(null, log);
   var accept = field.FieldType.GetMethod("AcceptNative");
   accept.Invoke(log, new object[] { NativeSample(trial, "無関係な項目", 9, "999") });
   accept.Invoke(log, new object[] { NativeSample(trial, first, 2, "123,456") });
   accept.Invoke(log, new object[] { NativeSample(trial, "追加行", 3, "789") });
  }
  OnOutput("EXHMF2" + setter, stream, trial, first + "\n追加行\n");
  now = Stopwatch.Frequency;
  OnOutput("EXHMF2" + setter, stream, trial, "追加行");
  for (int i = 2; i <= 5; i++)
   OnOutput("EHMF2" + setter, stream, other, "supplemental" + i);
  now = 60 * Stopwatch.Frequency - 1;
  OnOutput("EXHMF2" + setter, stream, trial, "premature retry");
  now++;
  OnOutput("EXHMF2" + setter, stream, trial, "one minute later");

  for (int i = 0; i < 300; i++)
   OnOutput("EHMF2@Game:Catalog:Panel" + i + ":set_text:1:JIT:UNITY", "Catalog" + i, other, "encyclopedia sample");
  now += 60 * Stopwatch.Frequency;
  OnOutput("EXHMF2" + setter, stream, trial, "after session cap");
  DrainOutput();
  FlushDiagnostics();
  Console.Write(messages.ToString());
 }

 static string NativeSample(ThreadParam tp, string text, int component, string rvas) {
  ulong hash = 14695981039346656037UL;
  foreach (char c in text) hash = unchecked((hash ^ c) * 1099511628211UL);
  return "MeguLit_NANINOVEL_DROP " + tp.Key() + " " + text.Length + " " + hash.ToString("x") + " " + component + " " + rvas;
 }
}
`);
 const sources = ['HookBridge', 'CaptureSchedule', 'EmbedTextPolicy', 'HookSourceFrames', 'WaitRenderHook', 'HookTarget',
  'HookSignature', 'TextPathCanary', 'GpuHideLayer'].map(name => path.join(__dirname, '../native', name + '.cs'));
 compileRoslyn(['/nologo', '/codepage:65001', '/langversion:5', '/main:NaninovelDropFixture', '/out:' + exe,
  ...['System', 'System.Core', 'System.Drawing', 'System.Web.Extensions', 'System.Windows.Forms'].map(name => '/reference:' + name + '.dll'),
  fixture, ...sources]);
 const result = spawnSync(exe, [], {cwd:bin, env:{...process.env, MEGULIT_ROOT:root, MEGULIT_WORK:root},
  encoding:'utf8', windowsHide:true, timeout:10000});
 assert.ifError(result.error);
 assert.equal(result.status, 0, result.stdout + result.stderr);
 const reader = result.stdout.trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
 assert.ok(reader.some(message => message.type === 'hookSource' && message.text.includes('本編の台詞')));
 assert.deepEqual(reader.filter(message => message.type === 'hookNaninovelUi'), [{
  type:'hookNaninovelUi',code:'HMF2@Game:UI:Printer:SetBody:1:JIT:UNITY',ctx:'0',text:'正文を表示します。'
 }], 'the bridge forwards only the declared body as a separate read-only source');
 const state = reader.find(message => message.type === 'fixtureNaninovelState');
 assert.equal(state.selected, state.printer);
 assert.equal(state.bodyCandidate, false);
 assert.doesNotMatch(result.stdout, /切り替え後の旧ストリーム/);
 assert.doesNotMatch(result.stdout, /12345678901|supplemental|二行目の秘密|追加行|encyclopedia sample|one minute later/);

 const log = fs.readFileSync(path.join(root, 'logs', 'hook-diagnostics.log'), 'utf8');
 const rows = log.split(/\r?\n/).filter(line => line.includes(' naninovel-drop ')).map(line => {
  const [data, preview] = line.split(' naninovel-drop ')[1].split('\tpreview=');
  return {...JSON.parse(data), preview:JSON.parse(preview)};
 });
 assert.ok(rows.length > 0, 'the dropped output must appear in the on-disk diagnostic log');
 assert.equal(rows.length, 300);
 assert.deepEqual(rows[0], {
  setter:'Unity.TextMeshPro:TMPro:TMP_Text:set_text:1', stream:'TMP_Text:set_text',
  reason:'not-naninovel-printer', component:2, gameAssemblyRvas:'123,456',
  length:'12345678901🐈\r\n二行目の秘密\n追加行\n'.length, lines:3, preview:'12345678901🐈'
 });
 const setterRows = rows.filter(row => row.setter === rows[0].setter);
 assert.equal(setterRows.length, 6, 'five records across both hook contexts, then one after the rolling minute');
 assert.equal(setterRows[1].component, null, 'a later string in a batch cannot identify the next output');
 assert.equal(setterRows[2].component, null, 'missing metadata does not invent an object identifier');
 assert.equal(setterRows[5].preview, 'one minute l');
 assert.equal(rows.at(-1).stream, 'Catalog293', 'the session quota counts across setters');
 assert.doesNotMatch(log, /正文を表示|切り替え後|二行目の秘密|supplemental5|premature retry|after session cap|MeguLit_NANINOVEL_DROP/);
});
