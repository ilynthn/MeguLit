// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.Reflection;

// One line of a game in virtual time, with the bridge's frame plan (GalWindowBridge.ObserveWindow) on the real capture schedule:
// the line comes (a new page), its wait marker shows from markerOn ms until the click at clickAt ms, and the frames the plan
// takes feed GameWaitMarker's presence filter. An older build uses the previous two-hit, six-miss counter.
// Prints "frames:<before the click>/<after>" and every markerPresence change as "present@<ms>" / "gone@<ms>".
// A build without ObservationPlan replays the frame budget the bridge had before it (#1562): one frame a page, four after an input.
static class MarkerWatchReplay {
 static long now;
 static void Main(string[] args) {
  bool slow=args.Length>0&&args[0]=="slow";
  bool blink=args.Length>0&&args[0]=="blink";
  bool wanted=slow||blink||(args.Length>0&&args[0]=="marker");
  var filter=Type.GetType("ObservationPlan+MarkerPresence");
  object counter=filter==null?null:Activator.CreateInstance(filter);
  int markerOn=1200,clickAt=4000,end=7000;
  var origin=new DateTime(2026,12,14,9,40,57,DateTimeKind.Utc);
  var planType=Type.GetType("ObservationPlan");
  object plan=planType==null?null:Activator.CreateInstance(planType);
  int observed=0;CaptureSchedule.FrameGroup scene=null;long confirmAt=long.MaxValue;
  int seen=0,miss=0;bool? present=null;int before=0,after=0;var output=new System.Text.StringBuilder();
  using(var gate=new CaptureSchedule((uint)Process.GetCurrentProcess().Id,null,()=>now)) {
   gate.Bind();
   gate.Next();
   for(now=0;now<=end;now+=16){
    if(now==clickAt)gate.Next();
    // During a busy transition the game only supplied a usable frame about every 200 ms.
    if(slow&&now%208!=0)continue;
    bool awaiting=now>=clickAt&&now-clickAt<1900;
    int epoch=gate.Epoch;CaptureSchedule.Use use=CaptureSchedule.Use.Scene;CaptureSchedule.FrameGroup group=null;bool take;
    if(plan!=null){
     var a=new object[]{epoch,false,wanted,origin.AddMilliseconds(now),null,null,null};
     take=(bool)planType.GetMethod("Take").Invoke(plan,a);
     if(take){use=(CaptureSchedule.Use)a[4];group=(CaptureSchedule.FrameGroup)a[5];}
    }else{
     take=!(epoch==observed&&scene!=null&&(scene.Remaining==0||now<confirmAt));
     if(take){if(epoch!=observed)scene=new CaptureSchedule.FrameGroup(epoch,4);observed=epoch;confirmAt=long.MaxValue;group=scene;}
    }
    if(!take)continue;
    bool watch=use==CaptureSchedule.Use.Marker;
    long at=now;
    gate.Run(use,()=>{
     if(at<clickAt)before++;else after++;
     bool marker=at>=markerOn&&(at<clickAt||blink&&at>=clickAt+430);
     bool? change=null;
     if(counter!=null){
      change=(bool?)filter.GetMethod("Observe").Invoke(counter,new object[]{marker,at>=clickAt&&!blink});
     }else{
      if(marker){seen++;miss=0;}else{miss++;seen=0;}
      if(present!=true&&seen>=2)change=true;
      else if(present!=false&&miss>=6)change=false;
     }
     if(change.HasValue){present=change;output.Append(change.Value?" present@":" gone@").Append(at);}
     return true;
    },group:group);
    if(awaiting&&!watch){if(plan!=null)planType.GetMethod("Confirm").Invoke(plan,new object[]{origin.AddMilliseconds(now)});else confirmAt=now+825;}
   }
  }
  Console.Write("frames:"+before+"/"+after+output);
 }
}
