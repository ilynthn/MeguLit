// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

/* The user's hamidashi.exe session with the original hidden: Artemis2 asks once per glyph (every piece answered blank), then
   LunaHost flushes the whole line. args: bridge profile JSON, lines joined by '\n', optionally "skip" (skip key held: every
   piece passed through). Writes the bridge's messages as JSON lines. */
static class ArtemisGlyphPieceReplay {
 public static void Main(string[] args) { HookBridge.ReplayArtemisGlyphPieces(args); }
}

public static partial class HookBridge {
 public static void ReplayArtemisGlyphPieces(string[] args) {
  string profile = args[0], lines = args[1];
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  BoundProcess = "hamidashi";
  HookTarget.SetSourceLanguage("ja");
  HookTarget.ExePath = Path.GetFullPath("hamidashi.exe");
  SessionFileFor = "session.json";
  MemorySaved = Enabled = Connected = true;
  ReplacementEnabled = true;
  _Luna_UseEmbed = (tp,on) => {};
  _Luna_EmbedCallback = (tp,text,trans) => {};
  _Luna_QueryThreadHistory = (tp,latest,callback) => {};
  _Luna_Settings = (delay,cp,buffer,hist,pcHooks) => {};
  _Luna_SettingsEx = (pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(profile));
  const string code = "ENHSXN4:-8@14EFF0:hamidashi.exe";
  var story = new ThreadParam {processId=Pid,addr=0x54eff0,ctx=0,ctx2=0x53ca3e0};
  OnCreate(code,"Artemis2",story,true);
  Select(story.Key());
  SkipHeld = args.Length > 2 && args[2] == "skip";
  foreach (string line in lines.Split('\n')) {
   // the hook asks once per glyph; a glyph repeated within the line is answered from its own cache (MeguLitEmbedArm)
   var asked = new HashSet<char>();
   foreach (char glyph in line) if (asked.Add(glyph)) OnEmbed(glyph.ToString(), story);
   OnOutput(code,"Artemis2",story,line);
  }
  FlushEmbedSync();
  DrainOutput();
  Console.Write(output.ToString());
 }
}
