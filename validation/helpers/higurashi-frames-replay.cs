// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;

static class FramesReplay {
 public static void Main(string[] args) { HookBridge.ReplayFrames(args[0], args[1], args[2]); }
}

public static partial class HookBridge {
 // Feeds the host's outputs of the script stream, as captured from the game, to the bridge and prints what it emits.
 public static void ReplayFrames(string profile, string file, string key) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var messages = new StringWriter();
  OutTarget = messages;
  Pid = 42;
  Connected = Enabled = ReplacementEnabled = true;
  _Luna_UseEmbed = (thread, on) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(profile));
  var script = new ThreadParam {processId=Pid, addr=1};
  Candidates[script.Key()] = new Candidate {tp=script,name="MeguLitHigurashi",code="HQXFN0",created=true};
  var captured = Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(file));
  foreach (object output in (IEnumerable)captured[key]) HigurashiOutput(script, (string)output, 0);
  DrainOutput();
  Console.Write(messages.ToString());
 }
}
