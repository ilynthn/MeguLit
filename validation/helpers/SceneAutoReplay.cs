// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;

// Plays lines at a scene probe with the pictures it asks for, at the bridge's pace: one as a page comes, then one every 100 ms at most while it watches.
static class SceneAutoReplay {
 static Bitmap Picture(Color scene,Color box){
  var image=new Bitmap(640,360);
  using(var g=Graphics.FromImage(image))using(var low=new SolidBrush(box)){g.Clear(scene);g.FillRectangle(low,0,252,640,108);}
  return image;
 }
 static DateTime t=new DateTime(2026,1,1);
 static int pictures;
 // from: the picture while the line stands; to: what is there from `at` on. Returns what the probe says of the line, or "shown".
 static string Play(GameSceneProbe probe,Bitmap from,Bitmap to,int at,int ms){
  string said="shown";DateTime began=t,watch=t.AddMilliseconds(100);pictures=0;probe.Step(from,t);
  for(;(t-began).TotalMilliseconds<ms;t=t.AddMilliseconds(17)){
   if(t<watch||!probe.Watches(t,false))continue;
   watch=t.AddMilliseconds(100);pictures++;
   bool? now=probe.Step((t-began).TotalMilliseconds<at?from:to,t);
   if(now.HasValue)said=now.Value?"shown":"hidden";
  }
  return said;
 }
 static void Main(){
  Color window=Color.FromArgb(30,30,60);
  using(var day=Picture(Color.SkyBlue,window))using(var night=Picture(Color.Black,window))
  using(var cg=Picture(Color.Orange,Color.Orange))using(var bare=Picture(Color.SkyBlue,Color.SkyBlue))
  foreach(bool pages in new[]{false,true}){
   var probe=new GameSceneProbe{ClickPages=pages};
   Action click=()=>{probe.Input(t);probe.Line(t);};Action auto=()=>probe.Line(t);
   click();string own=Play(probe,day,day,0,3000);int waiting=0;
   for(int i=0;i<2;i++){click();Play(probe,day,day,0,3000);Play(probe,day,day,0,5000);waiting+=pictures;}
   auto();string scene=Play(probe,day,cg,3000,6000);
   auto();string box=Play(probe,day,bare,5000,7500);
   auto();string behind=Play(probe,day,night,3000,7000);
   auto();string still=Play(probe,day,day,0,8000);bool cheap=pictures<=22;
   Console.WriteLine("clicked "+own+", waiting "+waiting+", scene "+scene+", window "+box+", background "+behind+", still "+still+(cheap?"":" ("+pictures+" pictures)"));
   probe.Dispose();
  }
 }
}
