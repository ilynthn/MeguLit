// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;

static class IetReplay {
 public static void Main(string[] args) { HookBridge.ReplayIet(args[0], args[1]); }
}

public static partial class HookBridge {
 // The EmbedArtemis printer's draw calls (each answered: hidden or kept) and LunaHost's packets of them, in the order the
 // game sent them; prints what the bridge answered and emitted.
 public static void ReplayIet(string profile, string file) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var messages = new StringWriter();
  OutTarget = messages;
  Pid = 42;
  Connected = Enabled = ReplacementEnabled = true;
  _Luna_UseEmbed = (thread, on) => {};
  string answer = null;
  _Luna_EmbedCallback = (thread, text, trans) => { answer = trans; };
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(profile));
  var printer = new ThreadParam {processId=Pid, addr=0x6146b0, ctx=0x156944};
  const string code = "ENHSX4@2146B0:Ricordo.exe";
  Candidates[printer.Key()] = new Candidate {tp=printer,name="EmbedArtemis",code=code,created=true,embed=true};
  Selected = printer.Key();
  foreach (object item in (IEnumerable)Json.Deserialize<object[]>(File.ReadAllText(file))) {
   var step = (Dictionary<string,object>)item;
   object text;
   if (step.TryGetValue("draw", out text)) {
    answer = null;
    OnEmbedAnswer((string)text, printer);
    // the bridge's own messages reach this writer from its output thread (Emit -> DrainOutput, under OutputGate): a line written
    // here takes the same gate, or the two interleave inside one line
    lock (OutputGate) messages.WriteLine(Json.Serialize(new {type = "draw", text = (string)text, hidden = !String.IsNullOrEmpty(answer)}));
   } else if (step.TryGetValue("packet", out text)) {
    OnOutput(code, "EmbedArtemis", printer, (string)text);
    DrainOutput();
   } else if (step.TryGetValue("wait", out text)) {
    System.Threading.Thread.Sleep(Convert.ToInt32(text));
   } else if (step.TryGetValue("info", out text)) {
    // A line the hook logged (Msg::Log), as the bridge's info callback reads it: the message it becomes, or null.
    DrainOutput();
    messages.WriteLine(Json.Serialize(new {type = "info", message = EngineInfo((string)text)}));
   }
  }
  DrainOutput();
  lock (OutputGate) Console.Write(messages.ToString());
 }
}
