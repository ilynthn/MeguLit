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
//  --prewarm <dir> [model] cover mode turned on to find the box: the model loaded then, before the first line, not with the game's
//                          box, let go on cover off; with a model, the time of the first line's read and of the reads after it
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
 // CoverFind with the line it reads (its source since 2026-12-18; the count of its characters only, before)
 static object Find(MethodInfo find,GameTextMask mask,Bitmap frame,int chars,string source){
  return find.Invoke(mask,find.GetParameters().Length==3?new object[]{frame,chars,source}:new object[]{frame,chars});}
 static object Find(Bitmap frame){
  var mask=new GameTextMask(o=>{});var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);
  try{return Read(Find(find,mask,frame,26,"去っていく馬車を見送りながら、懐のロザリオを握り締める。"));}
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
   first=Find(find,mask,frame,26,"a");same=Find(find,mask,frame,26,"a");
   mask.Cover(false,0,0,0,0,false,false);mask.Cover(true,80,500,1120,200,false,true);
   again=Find(find,mask,frame,26,"a");
  }
  Func<object,bool> located=o=>o!=null&&Read(o)["located"]!=null;
  ok=located(first)&&same==null&&located(again);
  Console.WriteLine("RELOCATE "+Json.Serialize(new{ok,first=located(first),same=same!=null,again=located(again)}));
  return ok?0:1;
 }
 // Cover mode turned on for a game that has to find its box, with the game at 1280x720: the model is loaded before the first line
 // (TextDetect.Device says what the load found; "" = not tried), not on cover mode with the game's box, and let go when cover is
 // turned off. With a model: the first line's read against the reads after it.
 static void Warmed(GameTextMask mask){var t=typeof(GameTextMask).GetField("CoverWarming",Flags);var thread=t==null?null:(System.Threading.Thread)t.GetValue(mask);if(thread!=null)thread.Join();}
 static GameTextMask Sized(){var mask=new GameTextMask(o=>{});
  typeof(GameTextMask).GetField("LastWidth",Flags).SetValue(mask,1280);typeof(GameTextMask).GetField("LastHeight",Flags).SetValue(mask,720);return mask;}
 static void LetGo(){for(int i=0;i<100&&TextDetect.Device!="";i++)System.Threading.Thread.Sleep(50);}
 // The model is being warmed when cover mode is turned off: the bridge's thread, which turns it off, does not wait for the warm-up;
 // when the warm-up is done the model is let go.
 static int ReleaseBusy(string dir){
  TextDetect.Open(Path.Combine(dir,"none.onnx"),false);bool there=TextDetect.Available;
  var entered=new System.Threading.ManualResetEvent(false);var hold=new System.Threading.ManualResetEvent(false);
  var warm=new System.Threading.Thread(delegate(){TextDetect.Warm(1280,720,delegate{entered.Set();hold.WaitOne();return false;});}){IsBackground=true};
  var mask=Sized();typeof(GameTextMask).GetField("CoverOn",Flags).SetValue(mask,true);typeof(GameTextMask).GetField("CoverLocate",Flags).SetValue(mask,true);
  warm.Start();entered.WaitOne();
  var off=new System.Threading.Thread(delegate(){mask.Cover(false,0,0,0,0,false,false);}){IsBackground=true};off.Start();
  bool prompt=off.Join(3000);string during=TextDetect.Device;hold.Set();off.Join();warm.Join();LetGo();
  bool ok=!there&&prompt&&during=="missing"&&TextDetect.Device=="";
  Console.WriteLine("RELEASEBUSY "+Json.Serialize(new{ok,prompt,during,after=TextDetect.Device}));return ok?0:1;
 }
 static int Prewarm(string dir,string model){
  var report=new Dictionary<string,object>();
  TextDetect.Open(Path.Combine(dir,"none.onnx"),false);
  var mask=Sized();
  mask.Cover(true,80,500,1120,200,false,false);Warmed(mask);report["boxGiven"]=TextDetect.Device;
  mask.Cover(false,0,0,0,0,false,false);
  mask.Cover(true,80,500,1120,200,false,true);Warmed(mask);report["locate"]=TextDetect.Device;
  mask.Cover(false,0,0,0,0,false,false);Warmed(mask);LetGo();report["off"]=TextDetect.Device;
  bool ok=(string)report["boxGiven"]==""&&(string)report["locate"]=="missing"&&(string)report["off"]=="";
  if(model!=null){
   TextDetect.Open(model,false);var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);
   var timed=Sized();var clock=Stopwatch.StartNew();
   timed.Cover(true,80,500,1120,200,false,true);Warmed(timed);double warm=clock.Elapsed.TotalMilliseconds;
   using(var frame=Scene()){
    var first=Read(Find(find,timed,frame,26,"a"));
    var after=new List<double>();for(int i=0;i<3;i++){var c=Stopwatch.StartNew();TextDetect.Lines(frame);after.Add(c.Elapsed.TotalMilliseconds);}
    after.Sort();
    report["model"]=new Dictionary<string,object>{{"device",TextDetect.Device},{"warmMs",Math.Round(warm)},{"firstMs",first["ms"]},{"afterMs",Math.Round(after[1])}};
   }
   timed.Cover(false,0,0,0,0,false,false);
  }
  Console.WriteLine("PREWARM "+Json.Serialize(report));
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
 // A page of text (NVL) as cover mode reads it, line by line: the bridge's locate (GameTextMask.CoverFind) on each picture, with the
 // line the reader shows. Where the reader's line goes is the first row (the first column, vertical) of the last box the bridge
 // sent: the reader keeps what it has when nothing is sent.
 static Dictionary<string,object> Page(List<Bitmap> frames,List<string> sources,List<Rectangle> truth,bool vertical){
  var mask=new GameTextMask(o=>{});var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);
  mask.Cover(true,51,504,1178,194,false,true);
  var seen=new List<object>();bool ok=true;List<Rectangle> rows=null;bool page=false;
  for(int i=0;i<frames.Count;i++){
   mask.SetSource(sources[i]);int chars=0;foreach(char c in sources[i])if(!char.IsWhiteSpace(c))chars++;
   var o=Find(find,mask,frames[i],chars,sources[i]);
   if(o!=null){var m=Read(o);var at=m.ContainsKey("located")?m["located"] as Dictionary<string,object>:null;
    if(at!=null){rows=new List<Rectangle>();foreach(Dictionary<string,object> r in (System.Collections.ArrayList)at["lines"])rows.Add(new Rectangle(Convert.ToInt32(r["x"]),Convert.ToInt32(r["y"]),Convert.ToInt32(r["width"]),Convert.ToInt32(r["height"])));
     page=at.ContainsKey("page")&&(bool)at["page"];}}
   Rectangle first=Rectangle.Empty;
   if(rows!=null&&rows.Count>0){first=rows[0];foreach(var r in rows)if(vertical?r.Right>first.Right:r.Top<first.Top)first=r;}
   double fit=Overlap(first,truth[i]);if(fit<.7)ok=false;
   seen.Add(new{line=i+1,truth=new[]{truth[i].Left,truth[i].Top,truth[i].Right,truth[i].Bottom},reader=first.IsEmpty?null:new[]{first.Left,first.Top,first.Right,first.Bottom},iou=Math.Round(fit,2),page});
  }
  return new Dictionary<string,object>{{"ok",ok},{"lines",seen}};
 }
 // a page of text drawn line by line over a scene, on the game's translucent panel: three lines (the third after a blank row, over
 // two rows), the wait mark after the newest, then the next page's first line at the top; lace on the scene at the lower right
 // that a detector takes for a line of text. Vertical: the same in columns from the right, the lace a row at the top left.
 static int Nvl(){
  var report=new Dictionary<string,object>();bool ok=true;
  foreach(var vertical in new[]{false,true}){
   var texts=new[]{new[]{"去っていく馬車を見送りながら、"},new[]{"懐のロザリオを握り締める。"},new[]{"そろそろ朝日が昇る時間だろうか。窓の外では","小鳥が鳴き始めている。"},new[]{"遠くで鐘の音が響いた。"}};
   /* each sentence's rows (columns): where they start; the third sentence after a blank one */
   int[][] at=vertical?new[]{new[]{1150},new[]{1090},new[]{970,910},new[]{1150}}:new[]{new[]{90},new[]{140},new[]{240,290},new[]{90}};
   var frames=new List<Bitmap>();var sources=new List<string>();var truth=new List<Rectangle>();var given=new Dictionary<Bitmap,List<Rectangle>>();
   for(int n=0;n<texts.Length;n++){
    var image=new Bitmap(1280,720,PixelFormat.Format32bppArgb);var lines=new List<Rectangle>();
    using(var g=Graphics.FromImage(image)){
     using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),Color.FromArgb(150,180,215),Color.FromArgb(70,90,60),90f))g.FillRectangle(sky,0,0,1280,720);
     using(var panel=new SolidBrush(Color.FromArgb(170,14,16,30)))g.FillRectangle(panel,40,40,1200,640);
     g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
     using(var font=new Font("Yu Gothic UI",30f,GraphicsUnit.Pixel))using(var down=new StringFormat(StringFormatFlags.DirectionVertical)){
      /* the lace: the same on every picture */
      Rectangle lace=vertical?new Rectangle(60,50,420,44):new Rectangle(760,600,400,44);
      g.DrawString("SAVE  LOAD  CONFIG  LOG",new Font("Segoe UI",26f,FontStyle.Bold,GraphicsUnit.Pixel),Brushes.White,lace.X,lace.Y);
      lines.Add(Rectangle.Inflate(Ink(image,lace),3,3));
      /* this page's sentences so far: the first page holds sentences 1-3, the next page starts with the fourth */
      int from=n<3?0:3;
      for(int s=from;s<=n;s++)for(int k=0;k<texts[s].Length;k++){
       string text=texts[s][k]+(s==n&&k==texts[s].Length-1?" ▶":"");
       Rectangle area=vertical?new Rectangle(at[s][k],70,60,620):new Rectangle(70,at[s][k],1140,46);
       if(vertical)g.DrawString(text,font,Brushes.White,at[s][k],80,down);else g.DrawString(text,font,Brushes.White,80,at[s][k]);
       var ink=Rectangle.Inflate(Ink(image,area),3,3);lines.Add(ink);if(s==n&&k==0)truth.Add(ink);}
     }
    }
    frames.Add(image);given[image]=lines;sources.Add(String.Join("",texts[n]));
   }
   int reads=0;GameTextMask.Locator=delegate(Bitmap b){reads++;return given.ContainsKey(b)?new List<Rectangle>(given[b]):new List<Rectangle>();};
   var result=Page(frames,sources,truth,vertical);result["reads"]=reads;report[vertical?"vertical":"horizontal"]=result;if(!(bool)result["ok"])ok=false;
   foreach(var f in frames)f.Dispose();
  }
  report["adv"]=AdvReads();
  report["ok"]=ok;Console.WriteLine("NVL "+Json.Serialize(report));
  return ok?0:1;
 }
 // A game in a dialogue box at the bottom (ADV): four lines on one scene, each replacing the one before, then another scene; how many
 // times the bridge reads the whole picture for the box (2026-12-18: once per scene, as before the NVL change, not once per line)
 static Dictionary<string,object> AdvReads(){
  var texts=new[]{new[]{"去っていく馬車を見送りながら、","懐のロザリオを握り締める。"},new[]{"そろそろ朝日が昇る時間だろうか。"},new[]{"遠くで鐘の音が響いた。","誰かが呼んでいる。"},new[]{"――行かなくちゃ。"},new[]{"扉を開けると、冷たい風が吹き込んだ。"}};
  var frames=new List<Bitmap>();var given=new Dictionary<Bitmap,List<Rectangle>>();
  for(int n=0;n<texts.Length;n++){
   var image=new Bitmap(1280,720,PixelFormat.Format32bppArgb);var lines=new List<Rectangle>();
   using(var g=Graphics.FromImage(image)){
    /* the last line is on another scene: another picture above the box */
    var top=n<4?Color.FromArgb(150,180,215):Color.FromArgb(60,30,40);
    using(var sky=new LinearGradientBrush(new Rectangle(0,0,1280,720),top,Color.FromArgb(70,90,60),90f))g.FillRectangle(sky,0,0,1280,720);
    using(var box=new SolidBrush(Color.FromArgb(28,30,48)))g.FillRectangle(box,80,500,1120,200);
    g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
    using(var font=new Font("Yu Gothic UI",30f,FontStyle.Bold,GraphicsUnit.Pixel))
     for(int k=0;k<texts[n].Length;k++){g.DrawString(texts[n][k],font,Brushes.White,150,540+k*50);lines.Add(Rectangle.Inflate(Ink(image,new Rectangle(140,535+k*50,1000,46)),3,3));}
   }
   frames.Add(image);given[image]=lines;
  }
  int reads=0,read4=0;GameTextMask.Locator=delegate(Bitmap b){reads++;return given.ContainsKey(b)?new List<Rectangle>(given[b]):new List<Rectangle>();};
  var mask=new GameTextMask(o=>{});var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);mask.Cover(true,51,504,1178,194,false,true);
  for(int i=0;i<frames.Count;i++){var text=String.Join("",texts[i]);mask.SetSource(text);Find(find,mask,frames[i],text.Length,text);if(i==3)read4=reads;}
  foreach(var f in frames)f.Dispose();
  return new Dictionary<string,object>{{"sameScene",read4},{"withAnotherScene",reads}};
 }
 // nvl.json in <dir> (pictures of NVL games, kept off GitHub): sequences of {file, source, first:[l,t,r,b] the game's first row of
 // that line}, each read from the start with the model
 static int NvlSamples(string model,string dir){
  TextDetect.Open(model,false);if(!TextDetect.Available){Console.WriteLine("NVLSAMPLES "+Json.Serialize(new{device=TextDetect.Device}));return 0;}
  GameTextMask.Locator=TextDetect.Lines;
  var list=Json.Deserialize<List<Dictionary<string,object>>>(File.ReadAllText(Path.Combine(dir,"nvl.json")));var results=new List<object>();
  foreach(var sequence in list){
   var frames=new List<Bitmap>();var sources=new List<string>();var truth=new List<Rectangle>();
   foreach(Dictionary<string,object> f in (System.Collections.ArrayList)sequence["frames"]){
    using(var image=new Bitmap(Path.Combine(dir,(string)f["file"])))frames.Add(image.Clone(new Rectangle(0,0,image.Width,image.Height),PixelFormat.Format32bppArgb));
    sources.Add((string)f["source"]);var r=(System.Collections.ArrayList)f["first"];
    truth.Add(Rectangle.FromLTRB(Convert.ToInt32(r[0]),Convert.ToInt32(r[1]),Convert.ToInt32(r[2]),Convert.ToInt32(r[3])));}
   var result=Page(frames,sources,truth,sequence.ContainsKey("vertical")&&(bool)sequence["vertical"]);result["name"]=sequence["name"];results.Add(result);
   foreach(var f in frames)f.Dispose();
  }
  Console.WriteLine("NVLSAMPLES "+Json.Serialize(new{device=TextDetect.Device,results}));
  return 0;
 }
 static int Main(string[] args){
  TextDetect.LogPath=null; // no log file next to a test build
  if(args.Length==1&&args[0]=="--nvl")return Nvl();
  if(args.Length==3&&args[0]=="--nvl-samples")return NvlSamples(args[1],args[2]);
  if(args.Length==2&&args[0]=="--fallback")return Fallback(args[1]);
  if(args.Length==3&&args[0]=="--samples")return Samples(args[1],args[2]);
  if(args.Length==1&&args[0]=="--relocate")return Relocate();
  if(args.Length==2&&args[0]=="--release-busy")return ReleaseBusy(args[1]);
  if(args.Length>=1&&args[0]=="--vertical")return Vertical(args.Length>1?args[1]:null);
  if(args.Length>=2&&args[0]=="--prewarm")return Prewarm(args[1],args.Length>2?args[2]:null);
  Console.Error.WriteLine("usage: --fallback <dir> | --samples <model> <dir> | --relocate | --vertical [model] | --prewarm <dir> [model]");return 2;
 }
}
