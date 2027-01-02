// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class PlaceholderLineReplay {
 public static void Main(string[] args) { HookBridge.ReplayPlaceholder(args); }
}

public static partial class HookBridge {
 // args: the profile, the stream's hook code and name, then what the stream hands over, one output each
 public static void ReplayPlaceholder(string[] args) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  BoundProcess = "game";
  HookTarget.SetSourceLanguage("ja");
  HookTarget.ExePath = Path.GetFullPath("game.exe");
  SessionFileFor = "session.json";
  MemorySaved = Enabled = true;
  _Luna_UseEmbed = (tp,on) => {};
  _Luna_QueryThreadHistory = (tp,latest,callback) => {};
  _Luna_Settings = (delay,cp,buffer,hist,pcHooks) => {};
  _Luna_SettingsEx = (pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(args[0]));
  var stream = new ThreadParam {processId=Pid,addr=0x6a159c,ctx=1};
  OnCreate(args[1],args[2],stream,false);
  for (int i=3; i<args.Length; i++) OnOutput(args[1],args[2],stream,args[i]);
  DrainOutput();
  Console.Write(output.ToString());
 }
}
