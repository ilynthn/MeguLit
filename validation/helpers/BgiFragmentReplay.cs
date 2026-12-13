// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;

static class BgiFragmentReplay {
 public static void Main(string[] args) { HookBridge.ReplayBgiFragments(args[0], args[1]); }
}

public static partial class HookBridge {
 public static void ReplayBgiFragments(string profile, string test) {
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
  const string code = "EXHSXN8:20@3B350:BGI.exe";
  string name = test == "other" ? "AnotherStream" : "EmbedBGI";
  var story = new ThreadParam {processId=Pid,addr=0x43b350,ctx2=1};
  OnCreate(code,name,story,true);
  Select(story.Key());
  // The first three clicks flush individually. Only the last two callbacks share a flush.
  string[] starts = test=="closed" ? new[]{"「話はおしまい。」"} : new[]{"「やっぱり……いい女には、","たばこと","屋上と"};
  for(int i=0;i<starts.Length;i++){
   EmbedBatch.Add(starts[i], DateTime.UtcNow.AddMilliseconds(-4900+i*1600));
   OnOutput(code,name,story,starts[i]);
  }
  string a = "……そして", b = "ヒラヒラ服だわね……」";
  if(test=="new")b="「次のページだよ」";
  if(test=="repeat")b=a;
  if(test=="mismatch")b="別のせりふだね』";
  if(test=="skip")SkipHeld=true;
  DateTime now = DateTime.UtcNow;
  EmbedBatch.Add(a,now.AddMilliseconds(test=="stale"?-750:-50));
  EmbedBatch.Add(b,now);
  OnOutput(code,name,story,(test=="unknown"?"未記録":"")+a+b);
  DrainOutput();
  Console.Write(output.ToString());
 }
}
