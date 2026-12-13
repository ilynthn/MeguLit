// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class BgiBacklogReplay {
 public static void Main(string[] args) { HookBridge.ReplayBgi(args[0]); }
}

public static partial class HookBridge {
 public static void ReplayBgi(string profile) {
  Console.OutputEncoding = new System.Text.UTF8Encoding(false);
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  BoundProcess = "BGI";
  HookTarget.SetSourceLanguage("ja");
  HookTarget.ExePath = Path.GetFullPath("BGI.exe");
  SessionFileFor = "session.json";
  MemorySaved = Enabled = true;
  _Luna_UseEmbed = (tp,on) => {};
  _Luna_QueryThreadHistory = (tp,latest,callback) => {};
  _Luna_Settings = (delay,cp,buffer,hist,pcHooks) => {};
  _Luna_SettingsEx = (pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir) => {};
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(profile));
  const string code = "HAC:-14@25900:BGI.exe", conversion = "HQ@0:kernel32.dll:WideCharToMultiByte";
  var story = new ThreadParam {processId=Pid,addr=0x425900,ctx=1,ctx2=2};
  var api = new ThreadParam {processId=Pid,addr=0x600000,ctx=3};
  OnCreate(code,"BGI",story,false);
  OnOutput(code,"BGI",story,"《特別被災地区》──");
  OnOutput(code,"BGI",story,"通称《牢獄》。");
  OnCreate(conversion,"WideCharToMultiByte",api,false);
  // A read-only rival needs five distinct, spaced lines against a hide-only stream.
  LastSelectedLineAt = DateTime.MinValue;
  for (int i=1; i<=5; i++) {
   OnOutput(conversion,"WideCharToMultiByte",api,"「これは以前に表示された文章です。」" + i);
   lock (Gate) {
    DialogueRival rival;
    if (DialogueRivals.TryGetValue(api.Key(),out rival)) rival.at = DateTime.MinValue;
   }
  }
  OnOutput(conversion,"WideCharToMultiByte",api,"ＭＳ 明朝ＭＳ 明朝");
  OnOutput(code,"BGI",story,"やがて夜が明けた。");
  DrainOutput();
  Console.Write(output.ToString());
 }
}
