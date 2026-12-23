// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;

// Replays game pictures through CoverTextWatch (native/TextPresence.cs) as GalWindowBridge does: a line comes up, the watch arms
// CoverTextWatch.ArmMs later and checks every CoverTextWatch.IntervalMs, the frame being cover mode's box.
//  (no arguments)  synthetic pictures, one line per case: "<case> <decisions>", a decision per check (hide / show / -); the text
//                  is found by a stand-in detector (light rows on the frame's area), so the cases need no model and no OCR
//  --paused        "<mode> <Presence allowed> <Scene allowed>" per CaptureSchedule activity mode (native/CaptureSchedule.cs)
//  --timing        "TIMING {...}": milliseconds of a check on a 1280 x 720 picture with three rows (no detection), and of arming
//  --files <x,y,w,h> <model> <frame>...  real game pictures (client px PNGs) one check apart, the first being the line just up; "@line"
//                  before a frame is a new line. The detector is the text detection model at <model>. Prints a JSON line per check.
static class CoverTextReplay {
 static readonly Rectangle Box=new Rectangle(40,250,560,96);
 const int W=640,H=360;
 // a glyph: three to five strokes picked from the character's number, white (or as light as given)
 static void Glyph(Graphics g,int x,int y,int n,int light){
  using(var b=new SolidBrush(Color.FromArgb(light,light,light))){
   int k=(n*7919)%97;
   g.FillRectangle(b,x,y+((k%3)*6),16,2);
   g.FillRectangle(b,x+2+(k%11),y,2,18);
   if(k%2==0)g.FillRectangle(b,x,y+16,16,2);
   if(k%3!=1)g.FillRectangle(b,x+((k/3)%10),y+4,2,12);
   if(k%5<3)g.FillRectangle(b,x+3,y+9,10-(k%4),2);
  }
 }
 // scenery behind (shapes the colour of the scene, a little darker or lighter: no text on it), the dialogue box (or none), and
 // text: chars[row] characters on each row, as light as given; the whole picture shifted by (dx,dy) for a shaking screen
 static Bitmap Picture(int scene,bool box,int[] chars,int light=255,int dx=0,int dy=0,int seed=1){
  var b=new Bitmap(W,H,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(b)){
   g.Clear(Color.FromArgb(60+scene%40,70+scene%30,90));
   g.TranslateTransform(dx,dy);
   var r=new Random(seed);
   for(int i=0;i<8;i++)using(var br=new SolidBrush(Color.FromArgb(40+r.Next(60),50+r.Next(50),60+r.Next(60))))g.FillEllipse(br,r.Next(W),r.Next(H),60+r.Next(140),60+r.Next(140));
   if(box)using(var br=new SolidBrush(Color.FromArgb(170,10,10,30)))g.FillRectangle(br,Box);
   if(chars!=null)for(int row=0;row<chars.Length;row++)for(int c=0;c<chars[row];c++)Glyph(g,Box.Left+24+c*21,Box.Top+14+row*28,row*40+c,light);
  }
  return b;
 }
 // the game's menu over its page: the page darker, a panel in the middle with its items (text, but not where the line was)
 static Bitmap Menu(){
  var b=Picture(1,false,null);
  using(var g=Graphics.FromImage(b)){
   using(var dim=new SolidBrush(Color.FromArgb(150,0,0,0)))g.FillRectangle(dim,0,0,W,H);
   using(var panel=new SolidBrush(Color.FromArgb(40,40,70)))g.FillRectangle(panel,200,40,240,190);
   for(int i=0;i<5;i++)for(int c=0;c<6;c++)Glyph(g,250+c*21,56+i*34,500+i*10+c,255);
  }
  return b;
 }
 // the game's save page over its box: slots across the screen with text of their own, one row where the line was but another row
 static Bitmap SavePage(int top){
  var b=new Bitmap(W,H,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(b)){g.Clear(Color.FromArgb(30,40,70));
   for(int i=0;top+i*44<H-20;i++)for(int c=0;c<8;c++)Glyph(g,210+c*21,top+i*44,700+i*10+c,255);}
  return b;
 }
 // the stand-in detector: rows of light pixels on the picture (its pixels), as the model or OCR would give a line's box
 static List<Rectangle> Light(Bitmap image){
  var rows=new List<Rectangle>();int top=-1,left=int.MaxValue,right=-1;
  for(int y=0;y<=image.Height;y++){
   int l=int.MaxValue,r=-1;
   if(y<image.Height)for(int x=0;x<image.Width;x++){var p=image.GetPixel(x,y);if(p.R+p.G+p.B>=3*170){if(x<l)l=x;r=x;}}
   if(r>=0){if(top<0)top=y;left=Math.Min(left,l);right=Math.Max(right,r);}
   else if(top>=0){if(y-top>=6)rows.Add(Rectangle.FromLTRB(left,top,right+1,y));top=-1;left=int.MaxValue;right=-1;}
  }
  return rows;
 }
 sealed class Step{public Bitmap Picture;public bool Line,Off,Part;public List<Rectangle> Seen;}
 static Step S(Bitmap p){return new Step{Picture=p};}
 static Step L(Bitmap p){return new Step{Picture=p,Line=true};}
 // the bridge's own capture: only the frame's part of the picture
 static Step P(Bitmap p){return new Step{Picture=p,Part=true};}
 // one check per step, the first CoverTextWatch.ArmMs after the line, then every CoverTextWatch.IntervalMs (QuickMs in place)
 // (CoverTextWatch.Quick and QuickMs found by reflection: a watch from before 2026-12-18 runs as it did)
 static bool quick;
 static string Run(Func<Bitmap,List<Rectangle>> detect,params Step[] steps){
  var w=new CoverTextWatch{Detect=detect};var t=new DateTime(2026,12,18);var said=new List<string>();int every=CoverTextWatch.IntervalMs;
  var quickField=typeof(CoverTextWatch).GetField("Quick");var quickMs=typeof(CoverTextWatch).GetField("QuickMs");
  if(quick&&quickField!=null){quickField.SetValue(w,true);if(quickMs!=null)every=(int)quickMs.GetValue(null);}
  foreach(var s in steps){
   if(s.Line){w.Line(t);t=t.AddMilliseconds(CoverTextWatch.ArmMs);}
   if(s.Off){said.Add(w.Off()?"show":"-");t=t.AddMilliseconds(every);continue;}
   var frame=Box;
   if(!w.Due(t,frame)){said.Add(".");t=t.AddMilliseconds(every);continue;}
   bool? r;
   if(s.Part)using(var part=s.Picture.Clone(frame,PixelFormat.Format32bppArgb))r=w.Step(part,frame.Location,s.Picture.Size,frame,t,s.Seen);
   else r=w.Step(s.Picture,frame,t,s.Seen);
   said.Add(r==null?"-":r.Value?"show":"hide");
   t=t.AddMilliseconds(every);
  }
  return string.Join(" ",said);
 }
 static int Main(string[] args){
  if(args.Length>0&&args[0]=="--timing")return Timing();
  if(args.Length>0&&args[0]=="--paused")return Paused();
  if(args.Length>2&&args[0]=="--files")return Files(args);
  Func<Bitmap,List<Rectangle>> light=Light;
  var two=new[]{24,18};
  using(var text=Picture(1,true,two))using(var bare=Picture(1,false,null))using(var cg=Picture(7,false,null,255,0,0,9))using(var menu=Menu())
  using(var boxOnly=Picture(1,true,null))using(var white=new Bitmap(W,H))using(var dim=Picture(1,true,two,150))
  using(var other=Picture(1,true,new[]{12})){
   using(var g=Graphics.FromImage(white))g.Clear(Color.White);
   // the player hides the game's text window (right click): two misses, the detector sees no text there, hidden; the window back
   // with the same text shows it again
   Console.WriteLine("hide-window "+Run(light,L(text),S(text),S(bare),S(bare),S(bare),S(text),S(text)));
   // a click goes on into a CG with no dialogue box: hidden, and it stays so; the next line starts over
   Console.WriteLine("cg "+Run(light,L(text),S(text),S(cg),S(cg),S(cg),S(cg),L(other),S(other)));
   // the game's menu over the page (its items are text, elsewhere): hidden; closed, the line is back
   Console.WriteLine("menu "+Run(light,L(text),S(menu),S(menu),S(menu),S(text)));
   // 2026-12-23 a page of text over the whole screen (save, load, backlog): it has text in the box's place, not the line's
   foreach(int top in new[]{40,52,64,76,88})using(var save=SavePage(top))
    Console.WriteLine("save-page-"+(char)('a'+(top-40)/12)+" "+Run(light,L(text),S(text),S(save),S(save),S(save),S(text)));
   // a detected row against an old one (30 px tall, as a game draws it), called as it is
   var old=new Rectangle(100,560,700,30);Action<string,Rectangle,Rectangle> row=(name,a,b)=>Console.WriteLine("row-"+name+" "+(CoverTextWatch.SameRow(a,b)?"same":"other"));
   row("up-16",new Rectangle(100,544,700,30),old);row("up-19",new Rectangle(100,541,700,30),old);row("down-19-aside",new Rectangle(108,579,700,30),old);
   row("column-first-character",new Rectangle(900,80,30,240),new Rectangle(900,80,30,30));row("dash-first",new Rectangle(100,560,200,30),new Rectangle(102,572,26,6));
   row("typed-on",new Rectangle(100,560,700,30),new Rectangle(100,560,180,30));row("another-row",new Rectangle(100,604,700,30),old);row("a-page-row",new Rectangle(320,566,240,30),old);
   // the box stays but its text is cleared (the game waits for the next line with an empty box): hidden
   Console.WriteLine("box-emptied "+Run(light,L(text),S(text),S(boxOnly),S(boxOnly),S(boxOnly)));
   // cover mode turned off while hidden: the line is given back
   Console.WriteLine("off "+Run(light,L(text),S(bare),S(bare),new Step{Off=true}));
   // a new line while hidden: the watch starts over (the reader shows the new line on its own)
   Console.WriteLine("next-line "+Run(light,L(text),S(bare),S(bare),L(other),S(other),S(other)));
   // a detector that cannot answer decides nothing
   Console.WriteLine("no-detector "+Run(b=>null,new Step{Picture=text,Line=true,Seen=new List<Rectangle>{new Rectangle(64,264,500,18)}},S(bare),S(bare),S(bare),S(bare)));
   // nothing to follow (no text found for the line): given up after three tries, nothing hides
   Console.WriteLine("no-text "+Run(light,L(boxOnly),S(bare),S(bare),S(bare),S(bare),S(bare)));
   // the line's rows from the cover read (GameTextMask.CoverSeen) are followed as they are
   Console.WriteLine("seen-rows "+Run(b=>new List<Rectangle>(),new Step{Picture=text,Line=true,Seen=Light(text)},S(text),S(bare),S(bare)));
   // the scene probe's whole pictures and the bridge's own captures of the frame's part, in turn: they compare alike
   Console.WriteLine("part-capture "+Run(light,L(text),P(text),S(text),P(text),P(bare),S(bare),P(bare),S(text)));
   // 2026-12-18 in place (CoverTextWatch.Quick): the player hides the text window; one miss asks the detector, so the frame (a
   // picture of this line's box) leaves the empty scene a check after the box went, not two
   quick=true;
   Console.WriteLine("quick-hide-window "+Run(light,L(text),S(text),S(bare),S(bare),S(text),S(text)));
   var quickTyping=new List<Step>();int[] quickCounts={3,5,7,9,11,13,15,17,19,21,24,24};
   for(int i=0;i<quickCounts.Length;i++){var p=Picture(1,true,new[]{quickCounts[i]});quickTyping.Add(i==0?L(p):S(p));}
   Console.WriteLine("quick-typewriter "+Run(light,quickTyping.ToArray()));
   Console.WriteLine("quick-flash "+Run(light,L(text),S(text),S(white),S(text),S(text)));
   quick=false;
   // --- no false hides ---
   // typewriter: the line draws a few characters per check, then a second row
   var typing=new List<Step>();int[] counts={3,7,11,15,19,24,24,24};
   for(int i=0;i<counts.Length;i++){var p=Picture(1,true,new[]{counts[i]});typing.Add(i==0?L(p):S(p));}
   for(int i=1;i<=18;i+=6)typing.Add(S(Picture(1,true,new[]{24,i})));
   Console.WriteLine("typewriter "+Run(light,typing.ToArray()));
   // a flash: one white frame between two checks' worth of text
   Console.WriteLine("flash "+Run(light,L(text),S(text),S(white),S(text),S(text)));
   // blinking or dimmed text (a glow, a fade on the same line): the strokes are still where they were
   Console.WriteLine("dimmed "+Run(light,L(text),S(text),S(dim),S(dim),S(text),S(dim)));
   // a shaking screen: the whole picture a few pixels off for a few checks, then back
   var shake=new List<Step>{L(text),S(text)};int[][] offs={new[]{4,-3},new[]{-4,3},new[]{3,2},new[]{-3,-2},new[]{0,0},new[]{0,0}};
   foreach(var o in offs)shake.Add(S(Picture(1,true,two,255,o[0],o[1])));
   Console.WriteLine("shake "+Run(light,shake.ToArray()));
   // the same by more than half a row (18 px here), long enough each way for the detector to be asked
   var far=new List<Step>();foreach(int dy in new[]{0,0,-11,-11,-11,0,0,0})far.Add(far.Count==0?L(Picture(1,true,two,255,0,dy)):S(Picture(1,true,two,255,0,dy)));
   Console.WriteLine("shake-far "+Run(light,far.ToArray()));
   // the scene behind a see-through box changes while the line stays
   var scenery=new List<Step>{L(text)};for(int i=2;i<8;i++)scenery.Add(S(Picture(i*5,true,two,255,0,0,i)));
   Console.WriteLine("scenery "+Run(light,scenery.ToArray()));
  }
  return 0;
 }
 // the bridge's capture schedule (shared with the game's other capture helpers) per activity mode: the text check runs while the
 // page is paused with its box hidden (mode 3), the scene probe does not; nothing runs while skipping
 // (its own Blocked, the bridge's test for each capture, found by reflection)
 static int Paused(){
  using(var s=new CaptureSchedule((uint)(3000000000u+(uint)System.Diagnostics.Process.GetCurrentProcess().Id),x=>{})){
   var blocked=typeof(CaptureSchedule).GetMethod("Blocked",BindingFlags.NonPublic|BindingFlags.Instance);
   Func<CaptureSchedule.Use,bool> allows=use=>!(bool)blocked.Invoke(s,new object[]{use,false});
   Func<string> both=()=>allows(CaptureSchedule.Use.Presence)+" "+allows(CaptureSchedule.Use.Scene);
   s.Bind();
   s.Activity(false);Console.WriteLine("running "+both());
   s.Activity(true,false,true);Console.WriteLine("box-hidden "+both());
   s.Activity(true);Console.WriteLine("paused "+both());
   s.Activity(false,true);Console.WriteLine("skip "+both());
  }
  return 0;
 }
 static int Timing(){
  var box=new Rectangle(160,520,960,160);
  using(var b=new Bitmap(1280,720,PixelFormat.Format32bppArgb)){
   using(var g=Graphics.FromImage(b)){g.Clear(Color.FromArgb(70,80,100));using(var br=new SolidBrush(Color.FromArgb(20,20,40)))g.FillRectangle(br,box);
    for(int row=0;row<3;row++)for(int c=0;c<40;c++)Glyph(g,box.Left+30+c*22,box.Top+20+row*40,row*40+c,255);}
   var rows=new List<Rectangle>();for(int row=0;row<3;row++)rows.Add(new Rectangle(box.Left+28,box.Top+18+row*40,40*22,24));
   var w=new CoverTextWatch{Detect=x=>new List<Rectangle>()};var t=new DateTime(2026,12,18);w.Line(t);t=t.AddMilliseconds(CoverTextWatch.ArmMs);
   var clock=System.Diagnostics.Stopwatch.StartNew();w.Step(b,box,t,rows);double arm=clock.Elapsed.TotalMilliseconds;
   int n=200;clock.Restart();for(int i=0;i<n;i++){t=t.AddMilliseconds(CoverTextWatch.IntervalMs);w.Step(b,box,t,rows);}
   double check=clock.Elapsed.TotalMilliseconds/n;
   Console.WriteLine("TIMING {\"armMs\":"+arm.ToString("0.00",System.Globalization.CultureInfo.InvariantCulture)+",\"checkMs\":"+check.ToString("0.00",System.Globalization.CultureInfo.InvariantCulture)+",\"rows\":3,\"picture\":\"1280x720\",\"frame\":\"960x160\"}");
  }
  return 0;
 }
 static int Files(string[] args){
  var a=Array.ConvertAll(args[1].Split(','),int.Parse);var frame=new Rectangle(a[0],a[1],a[2],a[3]);
  TextDetect.Open(args[2],false);
  var w=new CoverTextWatch{Detect=TextDetect.Lines};var t=new DateTime(2026,12,18);bool line=true;
  for(int i=3;i<args.Length;i++){
   if(args[i]=="@line"){line=true;continue;}
   if(line){w.Line(t);t=t.AddMilliseconds(CoverTextWatch.ArmMs);line=false;}
   using(var b=new Bitmap(args[i])){
    bool due=w.Due(t,frame);bool? r=due?w.Step(b,frame,t,null):null;
    Console.WriteLine("{\"frame\":\""+Path.GetFileName(args[i])+"\",\"decision\":\""+(!due?".":r==null?"-":r.Value?"show":"hide")+"\",\"reason\":\""+w.Reason.Replace("\"","'")+"\",\"checkMs\":"+w.CheckMs.ToString(System.Globalization.CultureInfo.InvariantCulture)+",\"detectMs\":"+w.DetectMs.ToString(System.Globalization.CultureInfo.InvariantCulture)+"}");
   }
   t=t.AddMilliseconds(CoverTextWatch.IntervalMs);
  }
  return 0;
 }
}
