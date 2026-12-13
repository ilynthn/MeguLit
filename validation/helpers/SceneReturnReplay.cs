// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;

static class SceneReturnReplay {
 static void Main(string[] requests) {
  using(var gate=new CaptureSchedule((uint)Process.GetCurrentProcess().Id,null)) {
   gate.Bind();
   gate.Activity(true,false,true);
   gate.Next();
   Func<bool> capture=()=>true;
   // The older bridge used the ordinary sentence slot for every check.
   var probe=typeof(CaptureSchedule).GetMethod("ProbeReturn");
   Func<bool> ordinary=()=>gate.Run(CaptureSchedule.Use.Sentence,capture);
   Func<bool> check=()=>probe==null?ordinary():(bool)probe.Invoke(gate,new object[]{capture});
   foreach(string kind in requests)Console.Write((kind=="return"?check():ordinary())?"1":"0");
   for(int i=requests.Length;i<8;i++)check();
   Console.Write(" {0}{1}{2}",check()?1:0,ordinary()?1:0,gate.Run(CaptureSchedule.Use.Art,capture)?1:0);
   gate.Next();
   Console.Write(" "+(check()?1:0));
   gate.Activity(true,true);
   Console.Write(" "+(check()?1:0));
   gate.Activity(false);
   Console.Write(" "+(check()?1:0));
  }
 }
}
