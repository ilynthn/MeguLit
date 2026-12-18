// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

// Cover mode in place (native/TextErase.cs) on pictures of a game's dialogue box, as GameTextMask's in-place read does it: the rows
// a detector finds on the box, the dialogue's rows among them (TextDetect.Dialogue), their glyphs erased (TextErase.Erase).
//  (no arguments) [out]   synthetic boxes, a line per case: "<case> {json}" with how far the erased rows are from the same box
//                         without the line (mean / 99th percentile per channel, on the erased pixels), whether the buttons and the
//                         click-wait mark kept their pixels, whether the box reads as textured and what follows the fast fill
//                         with and without a GPU; the stand-in detector takes light pixels, so no model is needed. With out, the
//                         pictures (game, erased, empty) are written there.
//  --files <manifest> <model> [out]   real game pictures (a manifest of lines: name|text png|empty png|box x,y,w,h|characters);
//                         the detector is the text detection model at <model>; with a GPU (and MEGULIT_TEXT_ERASE_MODEL) the AOT
//                         refinement too. "<name> {json}" per picture, the same measures and the milliseconds of each step.
static class TextEraseReplay {
 const int W=960,H=540;static readonly Rectangle Box=new Rectangle(60,372,840,150);
 static void Glyph(Graphics g,Brush b,int x,int y,int n,int size){
  int k=(n*7919)%97,s=size;float u=s/18f;
  g.FillRectangle(b,x,y+(k%3)*6*u,16*u,2*u);g.FillRectangle(b,x+(2+k%11)*u,y,2*u,18*u);
  if(k%2==0)g.FillRectangle(b,x,y+16*u,16*u,2*u);if(k%3!=1)g.FillRectangle(b,x+((k/3)%10)*u,y+4*u,2*u,12*u);if(k%5<3)g.FillRectangle(b,x+3*u,y+9*u,(10-k%4)*u,2*u);
 }
 // the text: white strokes with a dark drop shadow, as most games draw it; size 26 px, advance 28
 static void Line(Graphics g,int[] chars){
  using(var shadow=new SolidBrush(Color.FromArgb(200,0,0,0)))using(var white=new SolidBrush(Color.FromArgb(250,250,246)))
   for(int row=0;row<chars.Length;row++)for(int c=0;c<chars[row];c++){int x=Box.Left+40+c*28,y=Box.Top+26+row*44;Glyph(g,shadow,x+2,y+2,row*40+c,26);Glyph(g,white,x,y,row*40+c,26);}
 }
 // Backlog / Menu at the box's right (smaller labels), and the click-wait mark after the line's last character
 static readonly Rectangle Backlog=new Rectangle(790,386,90,18),Menu=new Rectangle(790,486,90,18);
 static Rectangle Mark(int[] chars){int row=chars.Length-1;return new Rectangle(Box.Left+40+chars[row]*28+8,Box.Top+26+row*44,20,26);}
 static void Chrome(Graphics g,int[] chars){
  using(var white=new SolidBrush(Color.FromArgb(240,236,220))){
   for(int i=0;i<5;i++){Glyph(g,white,Backlog.Left+i*18,Backlog.Top,900+i,15);Glyph(g,white,Menu.Left+i*18,Menu.Top,950+i,15);}
   var m=Mark(chars);g.FillPolygon(white,new[]{new Point(m.Left,m.Top+4),new Point(m.Right,m.Top+4),new Point(m.Left+m.Width/2,m.Bottom-2)});
  }
 }
 // kind: solid (an opaque box of one colour), gradient (a dark gradient over a plain scene, no box edge), textured (a see-through
 // box over a busy scene)
 static Bitmap Picture(string kind,int[] chars,bool text){
  var b=new Bitmap(W,H,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(b)){
   if(kind=="textured"){g.Clear(Color.FromArgb(90,110,140));var r=new Random(7);
    for(int i=0;i<60;i++)using(var br=new SolidBrush(Color.FromArgb(60+r.Next(150),60+r.Next(150),60+r.Next(150))))g.FillEllipse(br,r.Next(W),r.Next(H),20+r.Next(90),10+r.Next(60));
    /* foliage, tiles: small marks of their own colours everywhere */
    for(int i=0;i<2500;i++)using(var br=new SolidBrush(Color.FromArgb(40+r.Next(180),40+r.Next(180),40+r.Next(180))))g.FillEllipse(br,r.Next(W),r.Next(H),3+r.Next(9),2+r.Next(7));
    using(var br=new SolidBrush(Color.FromArgb(140,16,18,40)))g.FillRectangle(br,Box);}
   else if(kind=="gradient"){
    using(var sky=new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0,0,W,H),Color.FromArgb(120,150,190),Color.FromArgb(70,90,120),90f))g.FillRectangle(sky,0,0,W,H);
    using(var dark=new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0,Box.Top-60,W,H-Box.Top+61),Color.FromArgb(0,0,0,0),Color.FromArgb(210,0,0,0),90f))g.FillRectangle(dark,0,Box.Top-60,W,H-Box.Top+60);}
   else{g.Clear(Color.FromArgb(80,100,130));using(var br=new SolidBrush(Color.FromArgb(22,26,44)))g.FillRectangle(br,Box);}
   Chrome(g,chars);if(text)Line(g,chars);
  }
  return b;
 }
 // the stand-in detector: light pixels, grown across short gaps, one rectangle per run (as the model gives a line's box)
 static List<Rectangle> Light(Bitmap image){
  var px=TextErase.Bytes(image);int w=image.Width,h=image.Height;var on=new bool[w*h];
  for(int i=0;i<w*h;i++)on[i]=px[i*4]+px[i*4+1]+px[i*4+2]>=3*200;
  var grown=TextErase.Dilate(on,w,h,6);var seen=new bool[w*h];var found=new List<Rectangle>();var stack=new int[w*h];
  for(int s=0;s<w*h;s++){if(!grown[s]||seen[s])continue;int top=0,l=w,r=-1,t=h,b=-1;stack[top++]=s;seen[s]=true;
   while(top>0){int p=stack[--top],x=p%w,y=p/w;if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
    foreach(int q in new[]{p-1,p+1,p-w,p+w}){if(q<0||q>=w*h||Math.Abs(q%w-x)>1||seen[q]||!grown[q])continue;seen[q]=true;stack[top++]=q;}}
   found.Add(Rectangle.FromLTRB(l+3,t+3,r-2,b-2));}
  return found;
 }
 static string Json(Dictionary<string,object> d){return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(d);}
 // one picture through the in-place read: rows on the box, the dialogue's rows, erased; measured against the empty box
 static Dictionary<string,object> Measure(Bitmap game,Bitmap empty,Rectangle box,int chars,Func<Bitmap,List<Rectangle>> detect,List<Rectangle> keep,string outDir,string name,bool refine){
  var d=new Dictionary<string,object>();var clock=Stopwatch.StartNew();
  List<Rectangle> lines;using(var crop=game.Clone(box,PixelFormat.Format32bppArgb))lines=detect(crop);
  d["detectMs"]=Math.Round(clock.Elapsed.TotalMilliseconds,1);
  var rows=TextDetect.Dialogue(lines,box.Width,box.Height,chars);
  d["lines"]=lines.Count;d["rows"]=rows==null?0:rows.Count;
  if(rows==null){d["patch"]=false;return d;}
  for(int i=0;i<rows.Count;i++){var r=rows[i];r.Offset(box.Location);rows[i]=r;}
  byte[] px=TextErase.Bytes(game),gt=empty==null?null:TextErase.Bytes(empty);
  clock.Restart();var patch=TextErase.Erase(px,game.Width,game.Height,rows,chars,box);d["eraseMs"]=Math.Round(clock.Elapsed.TotalMilliseconds,1);
  if(patch==null){d["patch"]=false;return d;}
  d["patch"]=true;d["maskMs"]=patch.MaskMs;d["fillMs"]=patch.FillMs;d["texture"]=patch.Texture;d["textured"]=patch.Textured;d["planGpu"]=TextErase.Plan(patch,true);d["planCpu"]=TextErase.Plan(patch,false);
  d["size"]=patch.Size;d["pitch"]=patch.Pitch;d["color"]=patch.Color;d["area"]=new[]{patch.Area.X,patch.Area.Y,patch.Area.Width,patch.Area.Height};
  var bands=new List<int[]>();foreach(var b in patch.Rows)bands.Add(new[]{b.X,b.Y,b.Width,b.Height});d["bands"]=bands;
  // how the game would look with the patch over it
  var shown=(byte[])px.Clone();
  Action apply=()=>{var a=patch.Area;for(int y=0;y<a.Height;y++)for(int x=0;x<a.Width;x++){int o=(y*a.Width+x)*4,i=((a.Top+y)*game.Width+a.Left+x)*4;int al=patch.Pixels[o+3];
    for(int c=0;c<3;c++)shown[i+c]=(byte)((patch.Pixels[o+c]*al+px[i+c]*(255-al)+127)/255);}};
  apply();
  if(gt!=null)Diff(d,"",shown,gt,game.Width,patch);
  if(keep!=null){bool kept=true;foreach(var k in keep)for(int y=k.Top;y<k.Bottom;y++)for(int x=k.Left;x<k.Right;x++){int i=(y*game.Width+x)*4;if(shown[i]!=px[i]||shown[i+1]!=px[i+1]||shown[i+2]!=px[i+2])kept=false;}d["kept"]=kept;}
  if(refine&&patch.Textured&&TextErase.Available){
   TextErase.Warm(()=>true);
   clock.Restart();bool ok=TextErase.Refine(patch,px,game.Width,game.Height);d["refineMs"]=Math.Round(clock.Elapsed.TotalMilliseconds,1);d["refined"]=ok;
   if(ok){shown=(byte[])px.Clone();apply();if(gt!=null)Diff(d,"Refined",shown,gt,game.Width,patch);}
  }
  if(outDir!=null){Directory.CreateDirectory(outDir);game.Save(Path.Combine(outDir,name+"-game.png"),ImageFormat.Png);
   using(var b=TextErase.Bitmap(shown,game.Width,game.Height))b.Save(Path.Combine(outDir,name+"-erased.png"),ImageFormat.Png);
   if(empty!=null)empty.Save(Path.Combine(outDir,name+"-empty.png"),ImageFormat.Png);}
  return d;
 }
 // per channel, over the erased pixels: the mean and the 99th percentile of |shown - empty|
 static void Diff(Dictionary<string,object> d,string suffix,byte[] shown,byte[] gt,int w,TextErase.Patch patch){
  var a=patch.Area;var hist=new long[256];long sum=0,n=0;
  for(int y=0;y<a.Height;y++)for(int x=0;x<a.Width;x++){if(!patch.Mask[y*a.Width+x])continue;int i=((a.Top+y)*w+a.Left+x)*4;
   for(int c=0;c<3;c++){int v=Math.Abs(shown[i+c]-gt[i+c]);hist[v]++;sum+=v;n++;}}
  long seen=0;int p99=0;for(int v=0;v<256;v++){seen+=hist[v];if(seen>=n*.99){p99=v;break;}}
  d["mean"+suffix]=n>0?Math.Round((double)sum/n,2):0;d["p99"+suffix]=p99;
 }
 static int Main(string[] args){
  if(args.Length>0&&args[0]=="--files"){
   TextDetect.Open(args[2],false);string env=Environment.GetEnvironmentVariable("MEGULIT_TEXT_ERASE_MODEL");if(!String.IsNullOrEmpty(env))TextErase.Open(env);
   string outDir=args.Length>3?args[3]:null;
   foreach(var raw in File.ReadAllLines(args[1])){if(raw.Trim().Length==0||raw.StartsWith("#"))continue;var f=raw.Split('|');var b=Array.ConvertAll(f[3].Split(','),int.Parse);
    using(var game=Load(f[1]))using(var empty=f[2].Length>0?Load(f[2],game.Size):null){
     var d=Measure(game,empty,new Rectangle(b[0],b[1],b[2],b[3]),int.Parse(f[4]),TextDetect.Lines,null,outDir,f[0],true);d["device"]=TextDetect.Device;d["eraseDevice"]=TextErase.Device;
     Console.WriteLine(f[0]+" "+Json(d));}}
   return 0;
  }
  string dir=args.Length>0?args[0]:null;
  int[] chars={20,14};
  foreach(var kind in new[]{"solid","gradient","textured"})
   using(var game=Picture(kind,chars,true))using(var empty=Picture(kind,chars,false)){
    var keep=new List<Rectangle>{Backlog,Menu,Mark(chars)};
    Console.WriteLine(kind+" "+Json(Measure(game,empty,Box,34,Light,keep,dir,kind,false)));
   }
  // the line's text gone (a CG, the box emptied), the box's buttons still there: nothing of the line found, no patch
  using(var gone=Picture("solid",chars,false))Console.WriteLine("gone "+Json(Measure(gone,null,Box,34,Light,null,null,"gone",false)));
  // a line still typing out: 9 of its 34 characters drawn; the patch reaches where the rest will be
  using(var game=Picture("solid",new[]{9},true))using(var whole=Picture("solid",chars,true)){
   var d=Measure(game,null,Box,34,Light,null,dir,"typing",false);
   var bands=(List<int[]>)d["bands"];int right=0,bottom=0;foreach(var b in bands){right=Math.Max(right,b[0]+b[2]);bottom=Math.Max(bottom,b[1]+b[3]);}
   int lastRight=Box.Left+40+20*28,secondBottom=Box.Top+26+44+26;
   d["coversLine"]=right>=lastRight-28&&bottom>=secondBottom-4;Console.WriteLine("typing "+Json(d));
  }
  using(var game=Picture("solid",chars,true)){var px=TextErase.Bytes(game);var clock=Stopwatch.StartNew();int n=0;
   var rows=new List<Rectangle>{new Rectangle(Box.Left+36,Box.Top+22,20*28+8,34),new Rectangle(Box.Left+36,Box.Top+66,14*28+8,34)};
   while(clock.ElapsedMilliseconds<600){TextErase.Erase(px,W,H,rows,34,Box);n++;}
   Console.WriteLine("TIMING {\"eraseMs\":"+Math.Round(clock.Elapsed.TotalMilliseconds/n,1)+"}");}
  return 0;
 }
 static Bitmap Load(string path){using(var b=new Bitmap(path)){var o=new Bitmap(b.Width,b.Height,PixelFormat.Format32bppArgb);using(var g=Graphics.FromImage(o))g.DrawImage(b,0,0,b.Width,b.Height);return o;}}
 static Bitmap Load(string path,Size size){using(var b=new Bitmap(path)){var o=new Bitmap(size.Width,size.Height,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(o)){g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;g.DrawImage(b,0,0,size.Width,size.Height);}return o;}}
}
