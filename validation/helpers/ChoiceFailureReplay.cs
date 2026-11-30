// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
class ChoiceFailureReplay {
 static int Main(){
  using(var gate=new CaptureSchedule((uint)Process.GetCurrentProcess().Id,null)){
   gate.Bind();
   int attempts=0;
   gate.Run(CaptureSchedule.Use.Choices,()=>++attempts>1,current:()=>true,retryCurrent:true);
   Console.WriteLine("stationary failed choice requests="+attempts);
   if(attempts!=1)return 1;
   gate.Next();
   bool success=gate.Run(CaptureSchedule.Use.Choices,()=>{attempts++;return true;},current:()=>true,retryCurrent:true);
   return success&&attempts==2?0:1;
  }
 }
}
