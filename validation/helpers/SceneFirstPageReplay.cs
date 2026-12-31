// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;

// The game's settings page takes 3 s to load after the click. args: what the host told the probe 5 s after the click
// ("dialogSceneLook", "dialogSceneLine" or "none"). Prints what the probe says while the page is up and once the line's picture is back.
static class SceneFirstPageReplay {
 static Bitmap Picture(Color scene,Color box){
  var image=new Bitmap(480,360);
  using(var g=Graphics.FromImage(image)){g.Clear(scene);using(var b=new SolidBrush(box))g.FillRectangle(b,0,250,480,110);}
  return image;
 }
 static string Say(bool? visible){return visible==null?"":visible.Value?"shown":"hidden";}
 public static void Main(string[] args){
  using(var probe=new GameSceneProbe())
  using(var line=Picture(Color.LightSkyBlue,Color.DarkBlue))
  using(var page=Picture(Color.Beige,Color.White)){
   var t=new DateTime(2026,1,1,0,0,0,DateTimeKind.Utc);
   probe.Line(t);probe.Step(line,t.AddMilliseconds(800));probe.Step(line,t.AddMilliseconds(2100));
   var click=t.AddMilliseconds(5000);probe.Input(click);string open="",back="";
   foreach(int ms in new[]{100,925,1750,2575})open+=Say(probe.Step(line,click.AddMilliseconds(ms)));
   open+=Say(probe.Step(page,click.AddMilliseconds(3400)));
   var told=click.AddMilliseconds(5000);
   if(args[0]=="dialogSceneLine")probe.Line(told);
   else if(args[0]=="dialogSceneLook"){typeof(GameSceneProbe).GetMethod("Look").Invoke(probe,new object[]{told});
    foreach(int ms in new[]{50,875,1700,2525})open+=Say(probe.Step(page,told.AddMilliseconds(ms)));}
   bool own=probe.InputMillis==new DateTimeOffset(click).ToUnixTimeMilliseconds();
   var leave=click.AddMilliseconds(15000);probe.Input(leave);back+=Say(probe.Step(page,leave.AddMilliseconds(100)));
   foreach(int ms in new[]{925,1750,2575})back+=Say(probe.Step(line,leave.AddMilliseconds(ms)));
   Console.WriteLine("page:"+open+" click:"+own+" return:"+back);
  }
 }
}
