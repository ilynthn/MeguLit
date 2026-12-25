// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

/* args: the profile the reader sends, then name + text pairs. Each pair is one line a hook stream of that name delivers; the name of
   the stream HookBridge has chosen after it is printed, "-" when none is chosen. A pair "profile" sends another profile instead; a pair "quiet" prints how long the text host now waits for
   more of a line before it hands the line over (ms). */
static class YurisStreamReplay {
 public static int Main(string[] args) { try { HookBridge.ReplayYurisStreams(args); return 0; } catch (Exception e) { Console.Error.WriteLine(e); return 1; } }
}

public static partial class HookBridge {
 public static void ReplayYurisStreams(string[] args) {
  OutTarget = TextWriter.Null;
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
  ApplyProfile(Json.Deserialize<Dictionary<string, object>>(args[0]));
  var streams = new Dictionary<string, ThreadParam>();
  for (int i = 1; i + 1 < args.Length; i += 2) {
   if (args[i] == "quiet") { Console.WriteLine(quiet); continue; }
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
