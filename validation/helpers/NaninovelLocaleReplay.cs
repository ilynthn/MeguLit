// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class NaninovelLocaleReplay {
 public static void Main(string[] args) { HookBridge.ReplayLocale(args[0], args[1]); }
}

public static partial class HookBridge {
 public static void ReplayLocale(string assemblyHash, string mode) {
  Console.InputEncoding = Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  OutTarget = new StringWriter();
  Pid = 42;
  KnownNaninovel = true;
  Connected = Enabled = MemorySaved = true;
  ReplacementEnabled = mode != "read";
  HookTarget.SetSourceLanguage(mode == "zh!" ? "zh!" : "ja");
  SessionFileFor = "session.json";
  UnsafeFileFor = "unsafe.json";
  NaninovelAssemblyHash = assemblyHash;
  _Luna_InsertHookCode = (pid, hook) => {};
  var history = new Dictionary<string,string>();
  _Luna_QueryThreadHistory = (tp, latest, callback) => {
   string previous;
   lock (history) history.TryGetValue(tp.Key(), out previous);
   if (previous != null) callback(previous);
  };
  var armed = new Dictionary<string,bool>();
  _Luna_UseEmbed = (tp, use) => armed[tp.Key()] = use;
  EmbedSyncDispatch = run => run();
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(Console.In.ReadToEnd()));

  const string code = "EHMXF2@Elringus.Naninovel.Runtime:Naninovel.UI:RevealableText:SetTextValue:1:JIT:UNITY";
  const string name = "Naninovel:RevealableText.SetTextValue";
  var story = new ThreadParam { processId=Pid, addr=1, ctx=0x49d036 };
  var repaint = new ThreadParam { processId=Pid, addr=1, ctx=0x49cd2b };
  string japanese = mode == "short-kanji" ? "「何？」" : mode == "punctuation" ? "「……」" : "あるときは集団リンチにあった。";
  const string chinese = "有时被集体暴打施以私刑。";
  const string next = "あるときは縛られてさらしものにされた。";
  var visible = new List<bool>();
  string reply = null;
  string waiting = null;
  _Luna_EmbedCallback = (tp, original, replacement) => {
   if (tp.Key() != waiting) throw new InvalidOperationException("answered a different printer call");
   reply = replacement;
  };
  Action<ThreadParam,string> draw = (tp, line) => {
   reply = null;
   waiting = tp.Key();
   bool use;
   if (armed.TryGetValue(tp.Key(), out use) && use) OnEmbedAnswer(line, tp);
   visible.Add(reply != "<size=0>" + line + "</size>");
   OnOutput(code, name, tp, line + "\n");
   lock (history) history[tp.Key()] = line;
   LastSourceAt = SelectedTextAt = LastSelectedLineAt = DateTime.UtcNow.AddSeconds(-12);
  };
  if (mode == "saved-redraw") {
   OnCreate(code, name, repaint, true);
   Select(repaint.Key(), false);
   OnCreate(code, name, story, true);
   Select(repaint.Key(), false);
  } else {
   OnCreate(code, name, story, true);
   Select(story.Key(), false);
  }
  draw(story, japanese);
  if (mode != "saved-redraw") OnCreate(code, name, repaint, true);
  draw(repaint, chinese);
  if (mode == "inferred-zh") HookTarget.SetSourceLanguage("zh");
  if (mode == "calibrating") ReplacementEnabled = false;
  lock (Gate) MarkAllEmbedDirty();
  ScheduleEmbedSync();
  draw(repaint, japanese);
  bool keptStory = Selected == story.Key();
  if (mode == "calibrating") {
   ReplacementEnabled = true;
   lock (Gate) MarkAllEmbedDirty();
   ScheduleEmbedSync();
  }
  draw(story, next);
  DrainOutput();
  var lines = new List<string>();
  var auxiliary = new List<string>();
  foreach (string row in OutTarget.ToString().Split('\n')) {
   if (String.IsNullOrWhiteSpace(row)) continue;
   var message = Json.Deserialize<Dictionary<string,object>>(row);
   if (Equals(message["type"], "hookSource")) lines.Add(Convert.ToString(message["text"]));
   if (Equals(message["type"], "hookAuxText")) auxiliary.Add(Convert.ToString(message["text"]).Trim());
  }
  Console.WriteLine(Json.Serialize(new {visible, keptStory, auxiliary, source=String.Join("\n", lines.ToArray())}));
 }
}
