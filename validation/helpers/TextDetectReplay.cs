// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;

// Compiled with the reader bridge (validation/text-detect-native.test.cjs). Cover mode finds the box of a game without its area
// (GameTextMask locate, native/TextDetect.cs):
//  --fallback <dir>        no model file, then a file Windows ML cannot load: there is no detector and the box is read with Windows
//                          OCR as before (reader "ocr"; on a Windows without Japanese OCR, OCR's own message)
//  --samples <model> <dir> the annotated game pictures in <dir>/annotations.json: the box and lines found on each, with the time of
//                          every run on the GPU and on the CPU
//  --relocate              the reader drops its box (another profile for the game): Cover off, then locate again, and the same
//                          scene is answered again (#2573 review: the bridge kept its box and the reader waited for ever)
//  --vertical [model]      a game with vertical text in a box on the right, readings beside its columns and a row of buttons:
//                          the box and the columns are found, not the buttons (#2573 review: columns were dropped); with a model,
//                          also from what the model finds on the picture
// Prints one JSON line per check; exit 0 when the check holds.
static class TextDetectReplay {
 const BindingFlags Flags=BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public;
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer{MaxJsonLength=int.MaxValue};
 static Dictionary<string,object> Read(object o){return Json.Deserialize<Dictionary<string,object>>(Json.Serialize(o));}
 // a game picture: a scene, a dark box at the bottom and two lines of Japanese on it
 static Bitmap Scene(){
  var image=new Bitmap(1280,720,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(image)){
   using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),Color.FromArgb(150,180,215),Color.FromArgb(70,90,60),90f))g.FillRectangle(sky,0,0,1280,720);
   using(var box=new SolidBrush(Color.FromArgb(28,30,48)))g.FillRectangle(box,80,500,1120,200);
   g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
   using(var font=new Font("Yu Gothic UI",30f,FontStyle.Bold,GraphicsUnit.Pixel)){
    g.DrawString("去っていく馬車を見送りながら、",font,Brushes.White,150,540);
    g.DrawString("懐のロザリオを握り締める。",font,Brushes.White,150,590);}
  }
  return image;
 }
 static object Find(Bitmap frame){
  var mask=new GameTextMask(o=>{});var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);
  try{return Read(find.Invoke(mask,new object[]{frame,26}));}
  catch(TargetInvocationException error){return new Dictionary<string,object>{{"message",error.InnerException.Message}};}
 }
 static int Fallback(string dir){
  bool ok=true;var report=new Dictionary<string,object>();
  using(var frame=Scene()){
   TextDetect.Open(Path.Combine(dir,"none.onnx"),false);
   var missing=Read(Find(frame));missing["available"]=TextDetect.Available;missing["device"]=TextDetect.Device;report["missing"]=missing;
   string broken=Path.Combine(dir,"broken.onnx");File.WriteAllBytes(broken,new byte[]{1,2,3,4,5,6,7,8});
   TextDetect.Open(broken,false);
   var bad=Read(Find(frame));bad["available"]=TextDetect.Available;bad["device"]=TextDetect.Device;report["broken"]=bad;
   foreach(var r in new[]{missing,bad}){
    bool ocr=r.ContainsKey("reader")&&(string)r["reader"]=="ocr",noOcr=r.ContainsKey("message")&&((string)r["message"]).Contains("OCR");
    if((bool)r["available"]||!(ocr||noOcr))ok=false;
   }
   if((string)missing["device"]!="missing"||!((string)bad["device"]).StartsWith("failed"))ok=false;
  }
  report["ok"]=ok;Console.WriteLine("FALLBACK "+Json.Serialize(report));
  return ok?0:1;
 }
 static int Samples(string model,string dir){
  var list=Json.Deserialize<List<Dictionary<string,object>>>(File.ReadAllText(Path.Combine(dir,"annotations.json")));
  foreach(var cpu in new[]{false,true}){
   TextDetect.Open(model,cpu);if(!TextDetect.Available){Console.WriteLine("SAMPLES "+Json.Serialize(new{device=TextDetect.Device,cpu}));continue;}
   var results=new List<object>();
   foreach(var sample in list){
    using(var image=new Bitmap(Path.Combine(dir,(string)sample["file"])))
    using(var frame=image.Clone(new Rectangle(0,0,image.Width,image.Height),PixelFormat.Format32bppArgb)){
     var times=new List<double>();List<Rectangle> lines=null;
     for(int i=0;i<11;i++){lines=TextDetect.Lines(frame);times.Add(TextDetect.LastMs);}
     var found=TextDetect.Locate(frame,lines,Convert.ToInt32(sample["chars"]));
     var rows=new List<int[]>();if(found!=null)foreach(var r in found.Lines)rows.Add(new[]{r.Left,r.Top,r.Right,r.Bottom});
     results.Add(new{file=sample["file"],box=found==null?null:new[]{found.Box.Left,found.Box.Top,found.Box.Right,found.Box.Bottom},lines=rows,ms=times.GetRange(1,10)});
    }
   }
   Console.WriteLine("SAMPLES "+Json.Serialize(new{device=TextDetect.Device,cpu,results}));
  }
  return 0;
 }
 static int Relocate(){
  GameTextMask.Locator=delegate(Bitmap b){return new List<Rectangle>{new Rectangle(146,536,440,44),new Rectangle(146,586,400,44)};};
  var mask=new GameTextMask(o=>{});var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);bool ok;object first,same,again;
  using(var frame=Scene()){
   mask.Cover(true,80,500,1120,200,false,true);
   first=find.Invoke(mask,new object[]{frame,26});same=find.Invoke(mask,new object[]{frame,26});
   mask.Cover(false,0,0,0,0,false,false);mask.Cover(true,80,500,1120,200,false,true);
   again=find.Invoke(mask,new object[]{frame,26});
  }
  Func<object,bool> located=o=>o!=null&&Read(o)["located"]!=null;
  ok=located(first)&&same==null&&located(again);
  Console.WriteLine("RELOCATE "+Json.Serialize(new{ok,first=located(first),same=same!=null,again=located(again)}));
  return ok?0:1;
 }
 // a game with vertical text: a dark box on the right of the picture, two columns read from the right, readings beside the first
 // column's kanji, and a row of buttons at the top left
 static readonly Rectangle VerticalBox=new Rectangle(900,60,320,600);
 static Bitmap VerticalScene(){
  var image=new Bitmap(1280,720,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(image)){
   using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),Color.FromArgb(150,180,215),Color.FromArgb(70,90,60),90f))g.FillRectangle(sky,0,0,1280,720);
   using(var box=new SolidBrush(Color.FromArgb(28,30,48)))g.FillRectangle(box,VerticalBox);
   g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
   using(var font=new Font("Yu Mincho",34f,FontStyle.Bold,GraphicsUnit.Pixel))using(var small=new Font("Yu Mincho",15f,GraphicsUnit.Pixel))
   using(var down=new StringFormat(StringFormatFlags.DirectionVertical)){
    g.DrawString("去っていく馬車を見送りながら",font,Brushes.White,1120,110,down);
    g.DrawString("懐の数珠を握り締める。",font,Brushes.White,1060,110,down);
    g.DrawString("ばしゃ",small,Brushes.White,1166,318,down);
    using(var ui=new Font("Segoe UI",22f,FontStyle.Bold,GraphicsUnit.Pixel))g.DrawString("SAVE   LOAD   CONFIG",ui,Brushes.White,40,24);
   }
  }
  return image;
 }
 static Rectangle Ink(Bitmap image,Rectangle area){int l=int.MaxValue,t=int.MaxValue,r=-1,b=-1;
  for(int y=area.Top;y<area.Bottom;y++)for(int x=area.Left;x<area.Right;x++){var c=image.GetPixel(x,y);if(c.R+c.G+c.B<600)continue;if(x<l)l=x;if(y<t)t=y;if(x>r)r=x;if(y>b)b=y;}
  return r<0?Rectangle.Empty:Rectangle.FromLTRB(l,t,r+1,b+1);}
 static double Overlap(Rectangle a,Rectangle b){var i=Rectangle.Intersect(a,b);if(i.IsEmpty)return 0;double n=(double)i.Width*i.Height;return n/((double)a.Width*a.Height+(double)b.Width*b.Height-n);}
 static int Vertical(string model){
  bool ok=true;var report=new Dictionary<string,object>();
  using(var frame=VerticalScene()){
   /* the truth: the ink of each column, of the readings and of the buttons on the picture; given as a detector reports them, a
      little round their ink */
   Rectangle[] columns={Ink(frame,new Rectangle(1110,90,54,560)),Ink(frame,new Rectangle(1050,90,60,560))};
   var given=new List<Rectangle>();foreach(var r in new[]{columns[0],columns[1],Ink(frame,new Rectangle(1164,300,40,100)),Ink(frame,new Rectangle(20,10,500,60))})given.Add(Rectangle.Inflate(r,3,3));
   report["truth"]=Array.ConvertAll(columns,r=>new[]{r.Left,r.Top,r.Right,r.Bottom});
   Func<List<Rectangle>,Dictionary<string,object>> check=lines=>{
    var found=lines==null?null:TextDetect.Locate(frame,lines,22);var r=new Dictionary<string,object>();
    if(found==null){r["found"]=false;return r;}
    r["box"]=new[]{found.Box.Left,found.Box.Top,found.Box.Right,found.Box.Bottom};bool down=found.Lines.TrueForAll(c=>c.Height>c.Width);r["vertical"]=down; /* columns, from what was found */
    var cols=new List<int[]>();foreach(var c in found.Lines)cols.Add(new[]{c.Left,c.Top,c.Right,c.Bottom});r["lines"]=cols;
    double box=Overlap(found.Box,VerticalBox);r["boxIoU"]=Math.Round(box,2);
    var each=new List<double>();foreach(var c in columns){double best=0;foreach(var l in found.Lines)best=Math.Max(best,Overlap(c,l));each.Add(Math.Round(best,2));}r["linesIoU"]=each;
    r["ok"]=down&&box>=.7&&each.TrueForAll(v=>v>=.7)&&found.Lines.Count==2&&found.Lines[0].Left>found.Lines[1].Left;
    return r;};
   var stated=check(given);report["given"]=stated;if(!stated.ContainsKey("ok")||!(bool)stated["ok"])ok=false;
   if(model!=null){TextDetect.Open(model,false);
    if(TextDetect.Available){var lines=TextDetect.Lines(frame);var m=check(lines);m["detected"]=lines.ConvertAll(r=>new[]{r.Left,r.Top,r.Right,r.Bottom});report["model"]=m;if(!m.ContainsKey("ok")||!(bool)m["ok"])ok=false;}
    else report["model"]=TextDetect.Device;}
  }
  report["ok"]=ok;Console.WriteLine("VERTICAL "+Json.Serialize(report));
  return ok?0:1;
 }
 static int Main(string[] args){
  TextDetect.LogPath=null; // no log file next to a test build
  if(args.Length==2&&args[0]=="--fallback")return Fallback(args[1]);
  if(args.Length==3&&args[0]=="--samples")return Samples(args[1],args[2]);
  if(args.Length==1&&args[0]=="--relocate")return Relocate();
  if(args.Length>=1&&args[0]=="--vertical")return Vertical(args.Length>1?args[1]:null);
  Console.Error.WriteLine("usage: --fallback <dir> | --samples <model> <dir> | --relocate | --vertical [model]");return 2;
 }
}
