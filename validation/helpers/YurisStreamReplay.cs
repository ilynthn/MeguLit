// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

/* args: the profile the reader sends, then name + text pairs. Each pair is one line a hook stream of that name delivers; the name of
   the stream HookBridge has chosen after it is printed, "-" when none is chosen. A pair "profile" sends another profile instead; a pair "quiet" prints how long the text host now waits for
   more of a line before it hands the line over (ms). "ask:<name>" is the game asking what to write in place of a message, "host:<name>" the text
   host handing a text over; both print the lines the reader was sent for it, joined by "|", "-" for none. */
static class YurisStreamReplay {
 public static int Main(string[] args) { Console.OutputEncoding = new System.Text.UTF8Encoding(false); try { HookBridge.ReplayYurisStreams(args); return 0; } catch (Exception e) { Console.Error.WriteLine(e); return 1; } }
}

public static partial class HookBridge {
 public static void ReplayYurisStreams(string[] args) {
  var said = new SelfTestOutput();
  OutTarget = said;
  Pid = 42;
  Connected = Enabled = ReplacementEnabled = true;
  HookTarget.SetSourceLanguage("ja");
  SessionFileFor = "session.json";
  UnsafeFileFor = "unsafe.json";
  int quiet = 180;
  _Luna_Settings = (delay, codepage, buffer, history, pc) => { quiet = delay; };
  _Luna_UseEmbed = (tp, on) => {};
  _Luna_QueryThreadHistory = (tp, latest, callback) => {};
  EmbedSyncDispatch = run => run();
  _Luna_EmbedCallback = (tp, text, trans) => {};
  var now = typeof(HookBridge).GetField("HandDispatch", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static);
  if (now != null) now.SetValue(null, (Action<Action>)(run => run()));
  ApplyProfile(Json.Deserialize<Dictionary<string, object>>(args[0]));
  var streams = new Dictionary<string, ThreadParam>();
  for (int i = 1; i + 1 < args.Length; i += 2) {
   if (args[i] == "quiet") { Console.WriteLine(quiet); continue; }
   if (args[i].StartsWith("ask:") || args[i].StartsWith("host:")) {
    bool ask = args[i][0] == 'a';
    string name = args[i].Substring(args[i].IndexOf(':') + 1);
    int from = said.Snapshot().Length;
    if (ask) OnEmbed(args[i + 1], streams[name]); else OnOutput("H" + name, name, streams[name], args[i + 1]);
    var lines = new List<string>();
    foreach (string row in said.Snapshot().Substring(from).Split('\n')) {
     if (row.IndexOf("\"hookSource\"") < 0) continue;
     object text; if (Json.Deserialize<Dictionary<string, object>>(row).TryGetValue("text", out text)) lines.Add(Convert.ToString(text));
    }
    Console.WriteLine(lines.Count == 0 ? "-" : String.Join("|", lines.ToArray()));
    continue;
   }
   if (args[i] == "profile") ApplyProfile(Json.Deserialize<Dictionary<string, object>>(args[i + 1]));
   else {
    ThreadParam tp;
    if (!streams.TryGetValue(args[i], out tp)) {
     tp = new ThreadParam { processId = Pid, addr = (ulong)(0x1000 * (streams.Count + 1)) };
     streams[args[i]] = tp;
     Candidates[tp.Key()] = new Candidate { name = args[i], code = "H" + args[i], tp = tp, embed = true };
    }
    OutputFrame("H" + args[i], args[i], tp, args[i + 1], 0, true);
   }
   Candidate chosen;
   Console.WriteLine(Selected != "" && Candidates.TryGetValue(Selected, out chosen) ? chosen.name : "-");
  }
 }
}
