// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;

static class HookBridgeHangReplay {
 public static void Main(string[] args) {
  Console.OutputEncoding = new UTF8Encoding(false);
  HookBridge.ReplayMenu(args[0]);
 }
}

public static partial class HookBridge {
 public static void ReplayMenu(string engine) {
  var output = new StringWriter();
  OutTarget = output;
  Pid = 42;
  BoundProcess = engine;
  HookTarget.SetSourceLanguage("ja");
  HookTarget.ExePath = Path.GetFullPath(engine + ".exe");
  SessionFileFor = "session.json";
  MemorySaved = Enabled = true;
  _Luna_UseEmbed = (tp,on) => {};
  _Luna_QueryThreadHistory = (tp,latest,callback) => {};
  _Luna_Settings = (delay,cp,buffer,hist,pcHooks) => {};
  _Luna_SettingsEx = (pid,wait,charset,setCharset,font,display,skip,clear,setSize,size,veh,unitydir) => {};
  bool bgi = engine == "BGI";
  string code = bgi ? "HSN4@3B350:BGI.exe" : "HW-4@15D2EC:SiglusEngine_Steam.exe";
  string name = bgi ? "BGI" : "SiglusEngine3";
  var story = new ThreadParam {processId=Pid,addr=0x500000,ctx=1};
  var menu = new ThreadParam {processId=Pid,addr=0x500000,ctx=2};
  OnCreate(code,name,story,false);
  OnCreate(code,name,menu,false);
  Select(story.Key());
  OnOutput(code,name,story,"「セーブしよう。」");
  OnOutput(code,name,menu,"_system_loadsave");
  DrainOutput();
  output.GetStringBuilder().Clear();

  // Model the host: timer callbacks and the reader dispatch under one mutex.
  // These are the two menu flush lengths in the dumps. Warm the bridge above
  // so compiler startup and first-use initialization aren't part of the replay.
  var repeated = new StringBuilder();
  while(repeated.Length < 5248) repeated.Append("_system_loadsave");
  string[] samples = {repeated.ToString(3,4909),repeated.ToString(0,5239)};
  var host = new object();
  var counts = new object();
  int active = 0, peak = 0;
  const int flushes = 7;
  using(var drained = new CountdownEvent(flushes)) {
   for(int i=0; i<flushes; i++) {
    ThreadPool.QueueUserWorkItem(sample => {
     lock(counts) { peak = Math.Max(peak, ++active); }
     try { lock(host) OnOutput(code,name,menu,(string)sample); }
     finally { lock(counts) { --active; } drained.Signal(); }
    }, samples[i%2]);
    Thread.Sleep(40);
   }
   // The next line needs the same reader. Measure actual dispatch, even
   // if all of the menu callbacks eventually finish.
   var next = Stopwatch.StartNew();
   lock(host) OnOutput(code,name,story,"「続きから始めよう。」");
   next.Stop();
   drained.Wait();
   DrainOutput();
   Console.Write(output.ToString());
   Console.WriteLine(Json.Serialize(new {
    type="replay", peak, blockedMs=next.ElapsedMilliseconds,
    containers=Array.ConvertAll(new[]{"日本？？？中文","前の行??? \n次の行","あい\uE000\uFFFF\uFFFDうえ",
       "はい？？？？？？  台詞","%l   ;简;繁%l","%l日本語","？？？","何？？？  誰か","はい？？？ 文",
       "日本？？ 中文","%l  ;;\n%l ","%l  ;;;","ただの台詞。"},EmbedTextPolicy.Container)
   }));
  }
 }
}
