// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class WrongEncodingReplay {
 public static void Main(string[] args) { HookBridge.ReplayWrongEncoding(); }
}

/* Two contexts of one hook: the line as the game draws it, and the same line decoded with the wrong code page. Prints what goes to
   the reader and which context is chosen after every step. */
public static partial class HookBridge {
 public static void ReplayWrongEncoding() {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var sent = new StringWriter();
  SessionFileFor = "session.json"; UnsafeFileFor = "unsafe.json";
  _Luna_Settings = (delay,codepage,buffer,hist,pcHooks) => {};
  _Luna_SettingsEx = (pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir) => {};
  _Luna_UseEmbed = (tp, on) => {};
  _Luna_EmbedCallback = (tp, text, reply) => {};
  _Luna_QueryThreadHistory = (tp, latest, callback) => {};
  _Luna_InsertHookCode = (pid, c) => {};
  Pid = 42; Enabled = true;
  HookTarget.SetSourceLanguage("ja");
  HookTarget.ExePath = Path.Combine(Path.GetTempPath(), "fixture.exe");
  const string code = "HQ4@2000:kernel32.dll:MultiByteToWideChar", name = "MultiByteToWideChar";
  ulong n = 0x1000;
  Func<string, ThreadParam> context = id => { var tp = new ThreadParam { processId = Pid, addr = 0x2000, ctx = n++, ctx2 = 0 }; OnCreate(code, name, tp, false); return tp; };
  ThreadParam right = default(ThreadParam), wrong = right, chapter = right;
  Action<string, ThreadParam, string> say = (step, tp, text) => {
   DrainOutput(); lock (OutputGate) sent.GetStringBuilder().Clear();
   OnOutput(code, name, tp, text); DrainOutput();
   string source = "", other = "";
   lock (OutputGate) foreach (string line in sent.ToString().Split('\n')) if (line.Contains("\"hookSource\"")) source += Convert.ToString(Json.Deserialize<Dictionary<string, object>>(line)["text"]); else if (line.Contains("\"hookAuxText\"")) other += Convert.ToString(Json.Deserialize<Dictionary<string, object>>(line)["text"]);
   Console.WriteLine(Json.Serialize(new { step = step, chosen = Selected == "" ? "" : Selected == right.Key() ? "right" : Selected == wrong.Key() ? "wrong" : "chapter", source = source, other = other }));
  };
  /* the player reads for a while */
  Action pause = () => { LastSourceAt = DateTime.UtcNow.AddSeconds(-20); LastSelectedLineAt = DateTime.UtcNow.AddSeconds(-20); SelectedTextAt = DateTime.UtcNow.AddSeconds(-20); };
  OutTarget = sent;
  Action start = () => { lock (Gate) { Candidates.Clear(); DialogueRivals.Clear(); SameHookHits.Clear(); SameHookSeen.Clear(); } EmbedBatch.Clear(); SourceFrames.Clear(); Selected = ""; ManualPick = false; FromMemory = false; RememberedCode = ""; SelectedUnreadableRun = 0; SelectedReadableRun = 0; };

  start(); right = context("right"); wrong = context("wrong"); chapter = context("chapter");
  say("first line", right, "　それは、稲妻のような切っ先だった。");
  say("its wrong copy at once", wrong, "縺昴ｌ縺ｯ縲∫ｨｲ螯ｻ縺ｮ繧医≧縺ｪ蛻・▲蜈医□縺｣縺溘・");
  pause(); say("its wrong copy", wrong, "縲縺昴ｌ縺ｯ縲∫ｨｲ螯ｻ縺ｮ繧医≧縺ｪ蛻・▲蜈医□縺｣縺溘・");
  say("second line", right, "　心臓を串刺しにせんと迫る。");
  foreach (string copy in new[] { "縲蠢・∮繧剃ｸｲ蛻ｺ縺励↓縺帙ｓ縺ｨ霑ｫ繧九・", "縲髣・ｒ蠑ｾ縺丞｣ｰ縺ｧ縲∝ｽｼ螂ｳ縺ｯ險縺｣縺溘・", "縲闖ｯ鄒弱↑髻ｿ縺阪↑縺ｩ譛峨ｋ遲医′縺ｪ縺・・" }) { pause(); lock (Gate) SameHookSeen[wrong.Key()] = DateTime.UtcNow.AddSeconds(-1); say("another wrong copy", wrong, copy); }
  pause(); say("a new chapter", chapter, "　それは、昨日のことのように思い出せる。");

  start(); right = context("right"); wrong = context("wrong");
  say("wrong copy first", wrong, "縲縺昴ｌ縺ｯ縲∫ｨｲ螯ｻ縺ｮ繧医≧縺ｪ蛻・▲蜈医□縺｣縺溘・");
  say("then the line", right, "　それは、稲妻のような切っ先だった。");
  Environment.Exit(0);
 }
}
