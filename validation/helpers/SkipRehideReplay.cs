// SPDX-License-Identifier: GPL-3.0-or-later
// Replay of a fast-forward through the bridge's real answer path (HookBridge.OnEmbedAnswer), compiled with the bridge's sources by
// validation/skip-rehide.test.cjs: one line read at normal pace, the skip key held for a run of lines, the line the game stops on
// asked while the key is still down, the key let go, then the next line at normal pace. Every line is the selected stream asking
// once, as a stream that draws the answer into the game's text layer and never asks again for that line.
// args: <stream name> <hide|translate> <skipped lines>; stdin: the bridge profile (core HookNative.bridgeProfile).
// stdout: [{text, reply, requested}] in order; reply null = not answered (waits for the reader), requested = an embedRequest went out.
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;

static class SkipRehideReplay {
 public static void Main(string[] args) { HookBridge.ReplaySkip(args[0], args[1], Int32.Parse(args[2])); }
}

public static partial class HookBridge {
 public static void ReplaySkip(string streamName, string mode, int skipped) {
  Console.InputEncoding = Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  OutTarget = new StringWriter();
  Pid = 42;
  Connected = Enabled = MemorySaved = true;
  ReplacementEnabled = true;
  TranslateMode = mode == "translate";
  HookTarget.SetSourceLanguage("ja");
  SessionFileFor = "session.json";
  UnsafeFileFor = "unsafe.json";
  _Luna_InsertHookCode = (pid, hook) => {};
  _Luna_UseEmbed = (tp, use) => {};
  EmbedSyncDispatch = run => run();
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(Console.In.ReadToEnd()));

  var stream = new ThreadParam { processId=Pid, addr=0x45a2b0, ctx=0, ctx2=0 };
  lock (Gate) {
   Candidates.Clear();
   Candidates[stream.Key()] = new Candidate { tp=stream, name=streamName, code="HS932#-1C@45A2B0:YSCLIB.exe", embed=true, created=true };
   Selected = stream.Key();
  }
  string reply = null;
  _Luna_EmbedCallback = (tp, original, replacement) => { reply = replacement; };
  var rows = new List<Dictionary<string,object>>();
  Action<string> ask = line => {
   reply = null;
   OnEmbedAnswer(line, stream);
   rows.Add(new Dictionary<string,object> { {"text", line}, {"reply", reply} });
  };

  ask("「おはよう。今日も早いね」");
  Thread.Sleep(400);
  SetSkipHeld(true);
  for (int i = 1; i <= skipped; i++) ask("飛ばした台詞その" + i + "です。");
  ask("「ここで止まった台詞だよ」");
  SetSkipHeld(false);
  Thread.Sleep(400);
  ask("「次の台詞。普通に読んだ」");

  DrainOutput();
  var requested = new HashSet<string>();
  foreach (string row in OutTarget.ToString().Split('\n')) {
   if (String.IsNullOrWhiteSpace(row)) continue;
   var message = Json.Deserialize<Dictionary<string,object>>(row);
   if (Equals(message["type"], "embedRequest")) requested.Add(Convert.ToString(message["text"]));
  }
  foreach (var r in rows) r["requested"] = requested.Contains((string)r["text"]);
  Console.WriteLine(Json.Serialize(rows));
 }
}
