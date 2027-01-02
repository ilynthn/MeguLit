// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;

// The player puts the game's text window away and brings it back, the scene behind it unchanged: what becomes of MeguLit's line. One picture every 170 ms.
static class SceneWindowReplay {
 static DateTime t=new DateTime(2026,1,1);
 static Bitmap Picture(Color scene,Color box){
  var image=new Bitmap(640,360);
  using(var g=Graphics.FromImage(image))using(var low=new SolidBrush(box)){g.Clear(scene);g.FillRectangle(low,0,252,640,108);}
  return image;
 }
 static string Show(GameSceneProbe probe,Bitmap image,int ms){
  for(int i=0;i<ms/170+1;i++){t=t.AddMilliseconds(170);probe.Step(image,t);}
  return probe.Hidden?"hidden":"shown";
 }
 static void Main(){
  // a clear text window over a bright scene, and a dark see-through one over a dark scene
  foreach(var look in new[]{new[]{Color.SkyBlue,Color.FromArgb(30,30,60)},new[]{Color.FromArgb(50,50,60),Color.FromArgb(25,25,35)}})
  using(var line=Picture(look[0],look[1]))using(var bare=Picture(look[0],look[0]))using(var other=Picture(Color.Orange,look[1]))
  foreach(bool full in new[]{true,false})foreach(bool pages in new[]{true,false}){
   var probe=new GameSceneProbe{Full=full,ClickPages=pages};
   Action click=()=>{probe.Line(t);Show(probe,line,2400);probe.Input(t);};
   click();string away=Show(probe,bare,1000),back=Show(probe,line,600);
   click();string blink=Show(probe,bare,340);if(blink=="shown")blink=Show(probe,line,1200);
   click();string behind=Show(probe,other,3000);
   Console.WriteLine("away "+away+", back "+back+", blink "+blink+", scene behind it "+behind);
   probe.Dispose();
  }
 }
}
