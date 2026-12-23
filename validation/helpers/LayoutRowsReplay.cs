// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Threading;
using System.Windows.Forms;
using System.Reflection;
using System.Web.Script.Serialization;

// Compiled with the reader bridge (validation/layout-rows-native.test.cjs). The calibration read of GameTextMask (Calibrate) on
// pictures of a game drawn here: no window, no model (the text detector is replaced by the rows the text was drawn at, a few
// pixels off and larger, as a detector's boxes are). One line per check, "<CASE> {json}":
//  LINE  a line of two rows in a dialogue box: what the host is sent once the picture stands still, with the cells it was drawn at
//  PAGE  a page: the next line arrives under the first, which stays on screen; only the new line's rows are sent
//  NONE  a picture without text
// With --capture (on a desktop of its own, tools/run-isolated.cjs) the pictures come from a window through the capture schedule:
//  WINDOW  two lines after each other on a game that stands still, asked for as the host asks (CalibrateLine), read on the bridge's tick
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
  for(int i=0;i<4;i++){var answer=rows.Invoke(mask,new object[]{picture,source,chars,0});if(answer!=null)return Json.Deserialize<Dictionary<string,object>>(Json.Serialize(answer));}
  return null;
 }
 static void Print(string name,Dictionary<string,object> sent,Drawn d){
  Console.WriteLine(name+" "+Json.Serialize(new{sent=sent,text=d==null?"":d.Text,advances=d==null?null:d.Advances,truth=d==null?null:new{pens=d.Pens,cross=d.Cross,breaks=d.Breaks}}));
 }
 /* a window the size of the game that shows the picture */
 static int Window(){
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
   Console.WriteLine("WINDOW "+Json.Serialize(new{lines=answers}));return 0;}
 }
 [STAThread] static int Main(string[] args){
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  try{
   if(args.Length>0&&args[0]=="--capture"){GameTextMask.Locator=delegate(Bitmap shot){return new List<Rectangle>(boxes);};return Window();}
   GameTextMask.Locator=delegate(Bitmap shot){return new List<Rectangle>(boxes);};
   string[] one={"「昨日の夜、駅前の本屋で偶然先生に会ったんだけ","ど、なんだか様子がおかしくて声をかけたんだ」"};
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false)){var d=Draw(picture,one,170,545,44);Print("LINE",Read(mask,picture,d.Text),d);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();
    using(var picture=Scene(true)){
     var first=Draw(picture,new[]{"　その日は朝から雨が降っていて、窓の外はずっと灰色","だった。傘を持たずに家を出たことを少し後悔した。"},120,90,44);Read(mask,picture,first.Text);
     var next=Draw(picture,new[]{"　駅までの道を歩きながら、昨日のことを思い出していた"},120,90+3*44,44);Print("PAGE",Read(mask,picture,next.Text),next);}}
   {var mask=new GameTextMask(o=>{});boxes.Clear();using(var picture=Scene(false))Print("NONE",Read(mask,picture,"「昨日の夜、駅前の本屋で偶然先生に会った」"),null);}
   return 0;
  }catch(Exception e){Console.WriteLine("ERROR "+e);return 2;}
 }
}
