// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Collections.Generic;

/* One run of a KiriKiri game: what MeguLit answers for each line the game is about to draw. args[0] is the profile, then
   "line <text>" (a click later than the one before), "engine <report>" (a line the engine side writes into its own pipe),
   "drawn <report>" (the same, only when the line before was left to the engine side: it reports no line it got blank).
   Prints for each line: engine = left to the engine side (drawn invisible, its place reported), blank = written back blank. */
public static partial class HookBridge {
 public static void ReplayRetrial(string[] args){
  OutTarget=new StringWriter();Pid=(uint)System.Diagnostics.Process.GetCurrentProcess().Id;
  lock(EngineHides)EngineHides["KRKR"]=null; /* no hide event of this process: the hide is simply on */
  ApplyProfile(Json.Deserialize<Dictionary<string,object>>(args[0]));
  string name="MeguLitRetrial-"+Guid.NewGuid().ToString("N")+"-";PagePipe(name,"KRKR");
  using(var game=new System.IO.Pipes.NamedPipeClientStream(".",name+Pid,System.IO.Pipes.PipeDirection.Out)){
   game.Connect(20000);var w=new StreamWriter(game,new System.Text.UTF8Encoding(false)){AutoFlush=true};
   bool left=false;
   for(int i=1;i<args.Length;i++){
    string a=args[i];if(a.StartsWith("drawn ",StringComparison.Ordinal)){if(!left)continue;a="engine "+a.Substring(6);}
    if(a.StartsWith("engine ",StringComparison.Ordinal)){w.WriteLine(a.Substring(7));game.WaitForPipeDrain();System.Threading.Thread.Sleep(300);continue;}
    EngineHideOn=1;EngineBatchAt=DateTime.UtcNow.AddSeconds(-5);left=EngineAllOk(a.Substring(5));Console.WriteLine(left?"engine":"blank");
   }
  }
  Quit=true;
 }
}

static class KrkrRetrialReplay {
 public static int Main(string[] args){
  try{HookBridge.ReplayRetrial(args);Console.Out.Flush();Environment.Exit(0);return 0;}
  catch(Exception e){Console.Error.WriteLine(e);Environment.Exit(1);return 1;}
 }
}
