// SPDX-License-Identifier: GPL-3.0-or-later
using System;
// When the scene probe gets a picture while the line is away: the frames of one input, in ms after it.
static class PageReturnReplay {
 static void Main(){
  foreach(bool page in new[]{true,false}){
   var plan=new ObservationPlan();var start=new DateTime(2026,12,25,11,0,0,DateTimeKind.Utc);plan.Input(start);
   var frames=new System.Text.StringBuilder(page?"page":"window");
   for(int ms=0;ms<=20000;ms+=15){
    var now=start.AddMilliseconds(ms);bool hidden=ms>=1100;
#if PAGE
    if(hidden&&page)plan.Page(12345,now);
#endif
    CaptureSchedule.FrameGroup group;if(plan.TakeBoxReturn(1,hidden,now,out group))frames.Append(' ').Append(ms);
   }
   Console.WriteLine(frames);
  }
 }
}
