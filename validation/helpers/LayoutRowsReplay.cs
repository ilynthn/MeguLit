// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Compiled with the reader bridge (validation/layout-rows-native.test.cjs). The calibration read of GameTextMask (Calibrate) on
// pictures of a game drawn here: no window, no model (the text detector is replaced by the rows the text was drawn at, a few
// pixels off and larger, as a detector's boxes are). One line per check, "<CASE> {json}":
//  LINE  a line of two rows in a dialogue box: what the host is sent once the picture stands still, with the cells it was drawn at
//  PAGE  a page: the next line arrives under the first, which stays on screen; only the new line's rows are sent
//  NONE  a picture without text
//  PLATE  the speaker's name above the line and a wait mark after it, both found by the detector as rows like the line's own
//  SPEAKER  the same speaker goes on: the name stands where it stood with the line before, only what they say is new
//  WALL  a picture of the text's own colour begins right of the text, and dots of it stand left of it
//  CUT  the detector cut a row in two at a full-width space and found its second half only
// With --capture (on a desktop of its own, tools/run-isolated.cjs) the pictures come from a window through the capture schedule, read
// the way the bridge reads a game: picture after picture of one page until the line stands still.
//  WINDOW  two lines after each other on a game that stands still, asked for as the host asks (CalibrateLine), read on the bridge's tick
//  SHOT  one line of a window that does not change; TYPED  the game stops in the middle of the line for a while; TYPING  it types
//  character after character; MOVING, MOVINGTYPED  the first two over a picture that moves behind the text. searched: how often the
//  text detector ran
static class LayoutRowsReplay {
 const BindingFlags Flags=BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public;
 const int W=1280,H=720,Em=28;
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
 static List<Rectangle> boxes=new List<Rectangle>();
 class Drawn{public string Text="";public List<double> Pens=new List<double>(),Cross=new List<double>(),Advances=new List<double>();public List<int> Breaks=new List<int>();}
 static Bitmap Scene(bool page){
  var picture=new Bitmap(W,H,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(picture)){
   using(var scene=new LinearGradientBrush(new Rectangle(0,0,W,H),Color.FromArgb(70,110,160),Color.FromArgb(150,120,140),60f))g.FillRectangle(scene,0,0,W,H);
   using(var b=new SolidBrush(Color.FromArgb(22,24,40)))g.FillRectangle(b,page?new Rectangle(60,40,1160,640):new Rectangle(90,500,1100,200));}
  return picture;
 }
 static Drawn Draw(Bitmap picture,string[] lines,int x0,int y0,int pitch){
  var d=new Drawn();
  using(var g=Graphics.FromImage(picture))using(var font=new Font("MS Gothic",Em,FontStyle.Regular,GraphicsUnit.Pixel))using(var format=(StringFormat)StringFormat.GenericTypographic.Clone())
  using(var ink=new SolidBrush(Color.FromArgb(250,250,246))){
   g.TextRenderingHint=TextRenderingHint.AntiAlias;
   for(int k=0;k<lines.Length;k++){int n=lines[k].Length;
    for(int i=0;i<n;i++){int x=x0+i*Em,y=y0+k*pitch;g.DrawString(lines[k].Substring(i,1),font,ink,x,y,format);d.Pens.Add(x);d.Cross.Add(y+Em/2.0);d.Advances.Add(Em);}
    d.Text+=lines[k];d.Breaks.Add(d.Text.Length);
    boxes.Add(Rectangle.FromLTRB(x0-5,y0+k*pitch-3,x0+n*Em+6,y0+k*pitch+Em+4));}
  }
  return d;
 }
 static Dictionary<string,object> Read(GameTextMask mask,Bitmap picture,string source){
  var rows=typeof(GameTextMask).GetMethod("LayoutRows",Flags);int chars=0;foreach(char c in source)if(!Char.IsWhiteSpace(c))chars++;
  /* the read comes again until the picture has stood still (TextErase.Settle) */
  for(int i=0;i<20;i++){var answer=rows.Invoke(mask,new object[]{picture,source,chars,0});if(answer!=null)return Json.Deserialize<Dictionary<string,object>>(Json.Serialize(answer));}
  return null;
 }
 static void Print(string name,Dictionary<string,object> sent,Drawn d){
  Console.WriteLine(name+" "+Json.Serialize(new{sent=sent,text=d==null?"":d.Text,advances=d==null?null:d.Advances,truth=d==null?null:new{pens=d.Pens,cross=d.Cross,breaks=d.Breaks}}));
 }
 class Quiet:Form{public Quiet(){DoubleBuffered=true;}protected override bool ShowWithoutActivation{get{return true;}}}
 /* the picture behind the text moves from frame to frame, as the sea does behind a box one can see through */
 static void Sea(Bitmap picture,int step){using(var g=Graphics.FromImage(picture)){using(var b=new SolidBrush(Color.FromArgb(22,70,120)))g.FillRectangle(b,90,500,1100,200);using(var b=new SolidBrush(Color.FromArgb(45,95,147)))for(int i=0;i<40;i++)g.FillEllipse(b,90+(i*137+step*29)%1060,500+(i*61+step*17)%185,44,12);}}
 static void Shot(string name,string[] line,string[] start,bool moving=false,bool steady=false){
  using(var picture=Scene(false))using(var form=new Quiet{ClientSize=new Size(W,H),FormBorderStyle=FormBorderStyle.None,ShowInTaskbar=false}){
   int searched=0,step=0,count=1,all=String.Concat(line).Length;var turn=DateTime.MinValue;var shown=new List<Rectangle>();GameTextMask.Locator=delegate(Bitmap shot){searched++;return shown;};
   boxes.Clear();var d=Draw(picture,steady?new[]{line[0].Substring(0,1)}:start??line,170,545,44);shown=new List<Rectangle>(boxes);form.Paint+=delegate(object s,PaintEventArgs e){e.Graphics.DrawImageUnscaled(picture,0,0);};
   form.Show();form.Update();for(int i=0;i<10;i++){Application.DoEvents();Thread.Sleep(20);}
   CaptureSchedule.For(form.Handle).Bind();
   Dictionary<string,object> sent=null;var mask=new GameTextMask(o=>{var m=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(o));if("layoutRows".Equals(m["type"]))sent=m;});
   mask.Calibrate(true);mask.CalibrateLine(String.Concat(line));var typed=DateTime.UtcNow.AddMilliseconds(start==null?1e6:300);
   for(var end=DateTime.UtcNow.AddSeconds(15);sent==null&&DateTime.UtcNow<end;Thread.Sleep(16)){if(DateTime.UtcNow>=typed){typed=DateTime.MaxValue;boxes.Clear();d=Draw(picture,line,170,545,44);shown=new List<Rectangle>(boxes);form.Refresh();}
    if(steady&&count<all){count=Math.Min(all,count+4);boxes.Clear();using(var clean=Scene(false))using(var g=Graphics.FromImage(picture))g.DrawImageUnscaled(clean,0,0);d=Draw(picture,count<=line[0].Length?new[]{line[0].Substring(0,count)}:new[]{line[0],line[1].Substring(0,count-line[0].Length)},170,545,44);shown=new List<Rectangle>(boxes);form.Refresh();Thread.Sleep(20);}
    if(moving&&DateTime.UtcNow>=turn){turn=DateTime.UtcNow.AddMilliseconds(60);var now=typed==DateTime.MaxValue||start==null?line:start;Sea(picture,++step);boxes.Clear();d=Draw(picture,now,170,545,44);shown=new List<Rectangle>(boxes);form.Refresh();}
    mask.Tick(form.Handle,0,0,W,H,true,0,0);Application.DoEvents();}
   if(sent!=null)sent["searched"]=searched;Print(name,sent,d);}
 }
 /* a window the size of the game that shows the picture */
 static void Window(){
  using(var form=new Form{ClientSize=new Size(W,H),FormBorderStyle=FormBorderStyle.None,StartPosition=FormStartPosition.Manual,Location=new Point(0,0)}){
   var size=new Size(W,H);Bitmap picture=Scene(false);form.Paint+=delegate(object s,PaintEventArgs e){e.Graphics.DrawImageUnscaled(picture,0,0);};
   form.Show();form.Update();Application.DoEvents();CaptureSchedule.For(form.Handle).Bind();
   var got=new List<object>();var mask=new GameTextMask(o=>{lock(got)got.Add(o);});mask.Calibrate(true);
   var answers=new List<object>();
   foreach(var line in new[]{new[]{"「昨日の夜、駅前の本屋で偶然先生に会ったんだけ","ど、なんだか様子がおかしくて声をかけたんだ」"},new[]{"窓の外では雨が降り続いていて、遠くの街灯だけが","ぼんやりと光っていた。"}}){
    boxes=new List<Rectangle>();var next=Scene(false);var d=Draw(next,line,170,545,44);picture=next;form.Invalidate();form.Update();Application.DoEvents();
    CaptureSchedule.For(form.Handle).Next();mask.CalibrateLine(d.Text);Dictionary<string,object> sent=null;
    for(var clock=DateTime.UtcNow;sent==null&&(DateTime.UtcNow-clock).TotalSeconds<15;){Application.DoEvents();mask.Tick(form.Handle,0,0,size.Width,size.Height,true,0,0);
     lock(got)foreach(var o in got){var m=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(o));if(m.ContainsKey("type")&&(string)m["type"]=="layoutRows"&&(string)m["source"]==d.Text)sent=m;}Thread.Sleep(15);}
    answers.Add(new{sent,text=d.Text,advances=d.Advances,truth=new{pens=d.Pens,cross=d.Cross,breaks=d.Breaks}});}
   Console.WriteLine("WINDOW "+Json.Serialize(new{lines=answers}));}
 }
 /* FLIP: a window whose DC and print are black, as a flip-model game's are; its picture comes from the WGC helper alone, which takes 600 ms to start.
    This program, copied beside itself under the helper's name, stands in for it. */
 static string Beside(string name){return System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory,name);}
 static void Note(string what){System.IO.File.AppendAllText(Beside("helper.log"),what+"\n");}
 static int Helper(string[] args){Note("start");bool none=Array.IndexOf(args,"--borderless")>=0&&System.IO.File.Exists(Beside("border"));
  if(Array.IndexOf(args,"--session")>=0){Thread.Sleep(600);
   using(var input=new System.IO.BinaryReader(Console.OpenStandardInput()))using(var output=new System.IO.BinaryWriter(Console.OpenStandardOutput())){
    try{for(;;){input.ReadInt64();int w=input.ReadInt32(),h=input.ReadInt32();
     if(none){output.Write(-1L);output.Write(0);output.Write(0);output.Flush();continue;}
     using(var shot=new Bitmap(Beside("flip.png"))){var data=shot.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppRgb);var px=new byte[w*h*4];
      System.Runtime.InteropServices.Marshal.Copy(data.Scan0,px,0,px.Length);shot.UnlockBits(data);output.Write(1L);output.Write(w);output.Write(h);output.Write(px);output.Flush();}}}
    catch(System.IO.EndOfStreamException){}}
   Note("end");return 0;}
  Thread.Sleep(600);System.IO.File.Copy(Beside("flip.png"),args[Array.IndexOf(args,"--out")+1],true);return 0;}
 static void Flip(string[] line){
  System.IO.File.Copy(System.Reflection.Assembly.GetExecutingAssembly().Location,Beside("MeguLitWgcShot.exe"),true);
  using(var picture=Scene(false))using(var form=new Quiet{ClientSize=new Size(W,H),FormBorderStyle=FormBorderStyle.None,ShowInTaskbar=false,BackColor=Color.Black}){
   boxes.Clear();var d=Draw(picture,line,170,545,44);picture.Save(Beside("flip.png"),ImageFormat.Png);
   form.Show();form.Update();CaptureSchedule.For(form.Handle).Bind();
   Dictionary<string,object> sent=null;var mask=new GameTextMask(o=>{var m=Json.Deserialize<Dictionary<string,object>>(Json.Serialize(o));if("layoutRows".Equals(m["type"]))sent=m;});
   mask.Calibrate(true);mask.CalibrateLine(d.Text);
   for(var end=DateTime.UtcNow.AddSeconds(15);sent==null&&DateTime.UtcNow<end;Thread.Sleep(16)){mask.Tick(form.Handle,0,0,W,H,true,0,0);Application.DoEvents();}
   Print("FLIP",sent,d);
   /* GONE: the next line was hidden: the box is empty, and that is said soon */
   boxes.Clear();using(var empty=Scene(false))empty.Save(Beside("flip.png"),ImageFormat.Png);sent=null;var asked=DateTime.UtcNow;
   CaptureSchedule.For(form.Handle).Next();mask.CalibrateLine("「次の台詞は隠されていて画面には何も出てこない」",true);
   for(var end=asked.AddSeconds(20);sent==null&&DateTime.UtcNow<end;Thread.Sleep(16)){mask.Tick(form.Handle,0,0,W,H,true,0,0);Application.DoEvents();}
   if(sent!=null)sent["waited"]=(DateTime.UtcNow-asked).TotalMilliseconds;Print("GONE",sent,null);
   string log=System.IO.File.ReadAllText(Beside("helper.log"));mask.Calibrate(false);
   for(var end=DateTime.UtcNow.AddSeconds(5);DateTime.UtcNow<end&&!System.IO.File.ReadAllText(Beside("helper.log")).Contains("end");)Thread.Sleep(50);
   Console.WriteLine("HELPER "+Json.Serialize(new{during=log.Trim().Split('\n'),after=System.IO.File.ReadAllText(Beside("helper.log")).Trim().Split('\n')}));}
 }
 /* ASKED: a window of the same kind, a line of a game that names no pages of its own, and the game's question over it after Escape; then gone again.
    Through the bridge's own look at the window (ObserveWindow), as each of its rounds takes it. */
 static object Bridge(string name,object value=null,bool set=false){var f=typeof(GalWindowBridge).GetField(name,BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Static);if(set)f.SetValue(null,value);return f.GetValue(null);}
 static void Asked(string[] line){
  using(var picture=Scene(false))using(var form=new Quiet{ClientSize=new Size(W,H),FormBorderStyle=FormBorderStyle.None,ShowInTaskbar=false,BackColor=Color.Black}){
   boxes.Clear();Draw(picture,line,170,545,44);picture.Save(Beside("flip.png"),ImageFormat.Png);
   form.Show();form.Update();Application.DoEvents();
   using(var none=new Bitmap(W,H,PixelFormat.Format32bppArgb))GameCapture.BltOnly(form.Handle,none);
   var windows=(System.Collections.IDictionary)typeof(GameCapture).GetField("Choices",BindingFlags.NonPublic|BindingFlags.Static).GetValue(null);
   var known=windows[form.Handle];known.GetType().GetField("Blind").SetValue(known,true); /* no foreground on this desktop to see it by */
   var schedule=CaptureSchedule.For(form.Handle);schedule.Bind();schedule.Activity(false);
   Bridge("OutWriter",new Thread(delegate(){}),true);Bridge("Schedule",schedule,true);Bridge("ScenePages",true,true);
   var scene=(GameSceneProbe)Bridge("Scene");var said=(System.Collections.Concurrent.ConcurrentQueue<string>)Bridge("OutQueue");
   var look=typeof(GalWindowBridge).GetMethod("ObserveWindow",BindingFlags.NonPublic|BindingFlags.Static);
   var input=typeof(GalWindowBridge).GetMethod("SceneInput",BindingFlags.NonPublic|BindingFlags.Static,null,new[]{typeof(DateTime),typeof(bool)},null);
   Func<double,string,double> until=(seconds,word)=>{var from=DateTime.UtcNow;for(;(DateTime.UtcNow-from).TotalSeconds<seconds;Thread.Sleep(30)){look.Invoke(null,new object[]{form.Handle,W,H});Application.DoEvents();string m;
     while(said.TryDequeue(out m))if(word!=null&&m.Contains("\"dialogScene\"")&&m.Contains(word))return (DateTime.UtcNow-from).TotalMilliseconds;}return -1;};
   lock(scene){scene.ClickPages=true;scene.Line();}
   until(4,null);
   using(var asked=new Bitmap(picture)){using(var g=Graphics.FromImage(asked))using(var blue=new SolidBrush(Color.FromArgb(0,80,240)))using(var dim=new SolidBrush(Color.FromArgb(150,0,0,0))){g.FillRectangle(dim,0,0,W,H);g.FillRectangle(blue,W/4,H/5,W/2,H*7/10);}asked.Save(Beside("flip.png"),ImageFormat.Png);}
   input.Invoke(null,new object[]{DateTime.UtcNow,true});double hidden=until(6,"\"visible\":false");
   /* the page's own text, told of as a line before the host had heard of the page */
   typeof(GalWindowBridge).GetMethod("Command",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{new Dictionary<string,object>{{"type","dialogSceneLine"}}});
   schedule.Activity(true,false,true);picture.Save(Beside("flip.png"),ImageFormat.Png);
   input.Invoke(null,new object[]{DateTime.UtcNow,true});double back=until(6,"\"visible\":true");
   Console.WriteLine("ASKED "+Json.Serialize(new{hidden=hidden,back=back,why=scene.Reason}));
   /* BORDER: Windows would draw its border round the game: the helper says so, and is asked once */
   GameCapture.EndPages();System.IO.File.WriteAllText(Beside("border"),"");System.IO.File.WriteAllText(Beside("helper.log"),"");int pictures=0;
   using(var shot=new Bitmap(W,H,PixelFormat.Format32bppArgb))for(int i=0;i<3;i++)try{if(GameCapture.PageFrame(form.Handle,shot)&&shot.GetPixel(W/2,H/2).ToArgb()!=Color.Black.ToArgb())pictures++;}catch(OperationCanceledException){}
   GameCapture.EndPages();Console.WriteLine("BORDER "+Json.Serialize(new{starts=System.IO.File.ReadAllText(Beside("helper.log")).Split('\n').Count(l=>l=="start"),pictures=pictures}));}
 }
 [STAThread] static int Main(string[] args){
  if(Array.IndexOf(args,"--hwnd")>=0)return Helper(args);
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  try{
   GameTextMask.Locator=delegate(Bitmap shot){return new List<Rectangle>(boxes);};
   string[] one={"「昨日の夜、駅前の本屋で偶然先生に会ったんだけ","ど、なんだか様子がおかしくて声をかけたんだ」"};
  if(args.Length>0&&args[0]=="--capture"){Window();Shot("SHOT",one,null);Shot("TYPED",one,new[]{one[0]});Shot("MOVING",one,null,true);Shot("MOVINGTYPED",one,new[]{one[0]},true);Shot("TYPING",one,null,false,true);Flip(one);Asked(one);return 0;}
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false)){var d=Draw(picture,one,170,545,44);Print("LINE",Read(mask,picture,d.Text),d);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();
    using(var picture=Scene(true)){
     var first=Draw(picture,new[]{"　その日は朝から雨が降っていて、窓の外はずっと灰色","だった。傘を持たずに家を出たことを少し後悔した。"},120,90,44);Read(mask,picture,first.Text);
     var next=Draw(picture,new[]{"　駅までの道を歩きながら、昨日のことを思い出していた"},120,90+3*44,44);Print("PAGE",Read(mask,picture,next.Text),next);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false)){Draw(picture,new[]{"先生"},120,505,44);var d=Draw(picture,one,170,545,44);
     using(var g=Graphics.FromImage(picture))g.FillPolygon(Brushes.White,new[]{new Point(170+22*Em+14,602),new Point(170+22*Em+30,602),new Point(170+22*Em+22,614)});
     Print("PLATE",Read(mask,picture,d.Text),d);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();string[] name={"先生","「駅前の本屋で会ったんだ」"};
    using(var before=Scene(false)){var d=Draw(before,name,170,545,44);Read(mask,before,d.Text);}
    boxes.Clear();using(var picture=Scene(false)){var d=Draw(picture,new[]{name[0],"「それで、それからどうした」"},170,545,44);Print("SPEAKER",Read(mask,picture,d.Text),d);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false)){Sea(picture,3);using(var g=Graphics.FromImage(picture))using(var b=new LinearGradientBrush(new Rectangle(0,480,17,13),Color.FromArgb(40,44,60),Color.FromArgb(205,205,200),50f))g.FillRectangle(b,90,500,1100,200);var d=Draw(picture,one,170,545,44);
     using(var g=Graphics.FromImage(picture))using(var b=new SolidBrush(Color.FromArgb(250,250,246))){g.FillRectangle(b,850,500,430,200);g.FillRectangle(b,120,552,3,3);g.FillRectangle(b,132,604,3,3);}
     Print("WALL",Read(mask,picture,d.Text),d);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false)){var d=Draw(picture,new[]{"「どうして　そんな所に一人で立っているんだろう」"},170,545,44);
     boxes.Clear();boxes.Add(Rectangle.FromLTRB(170+6*Em-5,542,170+24*Em+6,577));Print("CUT",Read(mask,picture,d.Text),d);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false))Print("NONE",Read(mask,picture,"「昨日の夜、駅前の本屋で偶然先生に会った」"),null);}
   return 0;
  }catch(Exception e){Console.WriteLine("ERROR "+e);return 2;}
 }
}
