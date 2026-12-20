// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

/* ときめきメモリアル Girl's Side 4th Heart on Eden with its table rows off: the host outputs HookBridge received from the hook's
   generic Unity setters (validation/fixtures/gs4-yuzu-unity-setters.json), replayed in order through OnCreate and OnOutput.
   The bridge took the dialogue stream live after three of its lines, seconds apart (OnOutput's rival switch, on the wall clock); the
   replay has no such seconds, so it selects that stream (args[2]) when it first appears, as the switch did.
   args: bridge profile JSON, fixture path, dialogue stream key. Writes each bridge message but the stream lists as {"t":<ms of the output that caused it>,"m":<message>}. */
static class YuzuUnitySetterReplay {
 public static void Main(string[] args) { HookBridge.ReplayYuzuUnitySetters(args); }
}

public static partial class HookBridge {
 public static void ReplayYuzuUnitySetters(string[] args) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  BoundProcess = "eden";
  HookTarget.SetSourceLanguage("ja");
  HookTarget.ExePath = Path.GetFullPath("eden.exe");
  SessionFileFor = "session.json";
  MemorySaved = Connected = true;
  _Luna_UseEmbed = (tp,on) => {};
  _Luna_EmbedCallback = (tp,text,trans) => {};
  _Luna_QueryThreadHistory = (tp,latest,callback) => {};
  _Luna_Settings = (delay,cp,buffer,hist,pcHooks) => {};
  _Luna_SettingsEx = (pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(args[0]));
  var fixture = Json.Deserialize<Dictionary<string,object>>(File.ReadAllText(args[1]));
  var created = new HashSet<string>();
  int done = 0;
  var lines = new System.Text.StringBuilder();
  foreach (var o in (System.Collections.ArrayList)fixture["outputs"]) {
   var row = (Dictionary<string,object>)o;
   string key = (string)row["key"], code = (string)row["code"], name = (string)row["name"];
   string[] part = key.Split(':');
   var tp = new ThreadParam {processId=(uint)Pid,addr=Convert.ToUInt64(part[0],16),ctx=Convert.ToUInt64(part[1],16),ctx2=Convert.ToUInt64(part[2],16)};
   if (created.Add(key)) { OnCreate(code,name,tp,false); if (key == args[2]) Select(key); }
   OnOutput(code,name,tp,(string)row["text"]);
   DrainOutput();
   // the bridge's output thread writes here too (Emit -> DrainOutput, under OutputGate): read it under the same lock
   string all;
   lock (OutputGate) all = output.ToString();
   foreach (string m in all.Substring(done).Split(new[]{'\n'},StringSplitOptions.RemoveEmptyEntries))
    if (m.Trim().Length > 0 && !m.StartsWith("{\"type\":\"hookThreads\"")) lines.Append("{\"t\":").Append(Convert.ToInt64(row["at"])).Append(",\"m\":").Append(m.Trim()).Append("}\n");
   done = all.Length;
  }
  Console.Write(lines.ToString());
 }
}
