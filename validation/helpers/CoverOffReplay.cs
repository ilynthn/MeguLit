// SPDX-License-Identifier: GPL-3.0-or-later
// One run of a game through the bridge's own message loop and its graphics layer switch, compiled with the bridge's sources by
// validation/cover-off-restart.test.cjs. stdin, one JSON a line: what HookNative sent the bridge, or {"say":text}, a sentence of the game.
// stdout: after every step, whether the graphics layer leaves the sentence on the screen out of the game's picture.
using System;
using System.Collections.Generic;
using System.IO;

static class CoverOffReplay {
 public static void Main() { HookBridge.ReplayCover(); }
}

public static partial class HookBridge {
 public static void ReplayCover() {
  Console.InputEncoding = Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  OutTarget = new StringWriter();
  Pid = 42;
  Connected = Enabled = MemorySaved = true;
  ReplacementEnabled = false;
  HookTarget.SetSourceLanguage("ja");
  SessionFileFor = "session.json";
  UnsafeFileFor = "unsafe.json";
  _Luna_InsertHookCode = (pid, hook) => {};
  _Luna_UseEmbed = (tp, use) => {};
  EmbedSyncDispatch = run => run();
  ProfileFromEnv();
  var stream = new ThreadParam { processId=Pid, addr=0x45a2b0, ctx=0, ctx2=0 };
  lock (Gate) {
   Candidates.Clear();
   Candidates[stream.Key()] = new Candidate { tp=stream, name="text", code="HS932#-1C@45A2B0:game.exe", gdiProbe=true, created=true };
   Selected = stream.Key();
  }
  var steps = Console.In.ReadToEnd().Split(new[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
  var hidden = new List<bool>();
  foreach (string step in steps) {
   object text;
   if (Json.Deserialize<Dictionary<string,object>>(step).TryGetValue("say", out text)) GpuLine((string)text);
   else { Console.SetIn(new StringReader(step)); Input(); Quit = false; }
   lock (GpuGate) hidden.Add(GpuSent);
  }
  Console.WriteLine(Json.Serialize(hidden));
 }
}
