// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;
using System.Globalization;

// A striped scene makes comparing different parts of the same picture observable.
static class SceneViewportReplay {
 static Bitmap Picture(int w,int h,Color bars){
  var image=new Bitmap(w,h);
  int cw=Math.Min(w,h*4/3),ch=Math.Min(h,w*3/4);
  using(var g=Graphics.FromImage(image)){
   g.Clear(bars);
   for(int i=0;i<12;i++)g.FillRectangle(i%2==0?Brushes.Blue:Brushes.Yellow,
    (w-cw)/2+i*cw/12,(h-ch)/2,cw/12,ch);
  }
  return image;
 }
 static string Run(double aspect,Bitmap from,Bitmap to,Bitmap transition=null){
  using(var probe=new GameSceneProbe())
  using(var menu=new Bitmap(from.Width,from.Height))
  using(var resized=new Bitmap(to.Width,to.Height)){
   // Older bridges ignore the optional reference and still replay the same frames.
   if(aspect>0)typeof(GameSceneProbe).GetProperty("ReferenceAspect").SetValue(probe,aspect,null);
   using(var g=Graphics.FromImage(menu))g.Clear(Color.DarkRed);
   using(var g=Graphics.FromImage(resized))g.Clear(Color.DarkRed);
   var t=new DateTime(2026,1,1);
   probe.Step(transition??from,t);
   var settled=typeof(GameSceneProbe).GetMethod("SettledFrame");
   if(transition!=null&&settled!=null)settled.Invoke(probe,new object[]{from});
   probe.Input(t);
   if(transition!=null&&settled!=null)settled.Invoke(probe,new object[]{transition});
   probe.Step(menu,t.AddMilliseconds(100));probe.Step(menu,t.AddMilliseconds(500));
   if(probe.Step(menu,t.AddMilliseconds(1800))!=false)return "not-hidden";
   if(probe.Step(resized,t.AddMilliseconds(2100))!=null||probe.Step(resized,t.AddMilliseconds(2400))!=null)return "menu";
   // A late hash response must not count as either of the two return frames.
   if(transition!=null&&settled!=null)settled.Invoke(probe,new object[]{to});
   if(probe.Step(to,t.AddMilliseconds(2800))!=null)return "too-early";
   return probe.Step(to,t.AddMilliseconds(3200))==true?"restored":"hidden";
  }
 }
 public static void Main(string[] args){
  double aspect=double.Parse(args[0],CultureInfo.InvariantCulture);
  using(var game=Picture(480,360,Color.Black))
  using(var wide=Picture(640,360,Color.Black))
  using(var tall=Picture(480,600,Color.Black))
  using(var other=Picture(640,360,Color.Orange))
  using(var transition=new Bitmap(game.Width,game.Height)){
   using(var g=Graphics.FromImage(transition))g.Clear(Color.Green);
   Console.WriteLine(String.Join(" ",Run(aspect,wide,game),Run(aspect,game,wide),Run(aspect,tall,game),
    Run(aspect,other,game),Run(aspect,game,wide,transition)));
  }
 }
}
