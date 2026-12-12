// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class BlankReplyReplay {
 public static void Main(string[] args) { HookBridge.ReplayBlankReply(args); }
}

public static partial class HookBridge {
 public static void ReplayBlankReply(string[] args) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  OutTarget = TextWriter.Null;
  Pid = 42;
  Connected = Enabled = ReplacementEnabled = MemorySaved = true;
  HookTarget.SetSourceLanguage("ja");
  SessionFileFor = "session.json";
  UnsafeFileFor = "unsafe.json";
  _Luna_UseEmbed = (tp, on) => {};
  _Luna_QueryThreadHistory = (tp, latest, callback) => {};
  EmbedSyncDispatch = run => run();

  // Drive the old protocol through the normal input handler. EOF ends each batch.
  Action<string> input = batch => {
   Console.SetIn(new StringReader(batch));
   Input();
   Quit = false;
  };
  input(args[2] + "\n{\"type\":\"embedMode\",\"mode\":\"translate\"}");
  var stream = new ThreadParam { processId=Pid, addr=1 };
  if (args.Length == 4) {
   var native = new List<bool>();
   var allowed = new List<bool>();
   var repliesWhenRevoked = new List<string>();
   _Luna_UseEmbed = (t, enabled) => { if (t.Key() == stream.Key()) native.Add(enabled); };
   _Luna_EmbedCallback = (t, original, replacement) => { repliesWhenRevoked.Add(replacement); };
   if (args[3] == "resume") {
    Resume = new Dictionary<string, object> { {"addr", "1"}, {"name", "Game"}, {"code", args[0]}, {"ctx", "0"}, {"ctx2", "0"} };
    FromMemory = true;
    OnInsert(Pid, stream.addr, args[0]);
    ThreadParam restored;
    bool early = WantEmbed(stream.Key(), out restored);
    DrainOutput();
    Console.Write(Json.Serialize(new { early, armed = native.Contains(true) }));
    return;
   }
   OnCreate(args[0], "Game", stream, args[3] == "writer");
   Selected = stream.Key();
   ThreadParam target;
   foreach (bool grant in new [] { false, true, false, true, false }) {
    input("{\"type\":\"profile\",\"emulatorGuestWrite\":" + (grant ? "true" : "false") + "}");
    allowed.Add(WantEmbed(Selected, out target));
    // A request already in transit must also release the line when the permission goes away.
    if (!grant) OnEmbedAnswer(args[1], stream);
   }
   DrainOutput();
   Console.Write(Json.Serialize(new { allowed, native, repliesWhenRevoked }));
   return;
  }
  OnCreate(args[0], "Dialogue", stream, true);
  Selected = stream.Key();
  var replies = new List<string>();
  _Luna_EmbedCallback = (tp, original, replacement) => { replies.Add(replacement); };
  ThreadParam selected;
  if (WantEmbed(Selected, out selected)) OnEmbedAnswer(args[1], selected);
  int immediate = replies.Count;
  input("{\"type\":\"embedReply\",\"id\":1,\"trans\":\"翻译文本\"}");
  DrainOutput();
  Console.Write(Json.Serialize(new { immediate, replies }));
 }
}
