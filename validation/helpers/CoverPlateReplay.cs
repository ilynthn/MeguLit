// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Reflection;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Compiled with the reader bridge (validation/cover-plate-native.test.cjs). Cover mode's empty-box picture (GameTextMask.Cover):
//  --plates   a plate matched again after a scene without one is sent again (the reader dropped its picture on plate:false)
//  --capture  the plate read has its own frame per page: the partial mask's frame on the same page does not starve it, and a
//             page whose frame is spent is tried a few times, not for ever
// Prints one JSON line per check; exit 0 when all hold.
static class CoverPlateReplay {
 const BindingFlags Flags=BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.Static|BindingFlags.Public;
 static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
 static Dictionary<string,object> Read(object o){return Json.Deserialize<Dictionary<string,object>>(Json.Serialize(o));}
 static bool text;
 static Bitmap Frame(Color strip,Color box){
  var image=new Bitmap(400,120,PixelFormat.Format32bppArgb);
  using(var g=Graphics.FromImage(image)){g.Clear(box);using(var b=new SolidBrush(strip))g.FillRectangle(b,0,0,400,40);}
  return image;
 }
 static int Plates(){
  GameTextMask.TextDetector=delegate(Bitmap shot){return text?new List<Rectangle>{new Rectangle(20,20,200,30)}:new List<Rectangle>();};
  var mask=new GameTextMask(o=>{});var check=typeof(GameTextMask).GetMethod("CoverCheck",Flags);var box=new Rectangle(0,40,400,80);
  Func<Color,bool,Dictionary<string,object>> read=(strip,lines)=>{text=lines;using(var f=Frame(strip,Color.FromArgb(40,40,70)))return Read(check.Invoke(mask,new object[]{f,box,40}));};
  var a=read(Color.FromArgb(200,60,60),false);
  var other=read(Color.FromArgb(20,200,40),true);
  var again=read(Color.FromArgb(200,60,60),true);
  bool ok=a["plate"].Equals(true)&&a["jpeg"]!=null&&other["plate"].Equals(false)&&again["plate"].Equals(true)&&again["jpeg"]!=null;
  Console.WriteLine("PLATES "+Json.Serialize(new{ok,first=a["jpeg"]!=null,other=other["plate"],againPlate=again["plate"],againSent=again["jpeg"]!=null}));
  return ok?0:1;
 }
 static int CaptureTurns(){
  GameTextMask.TextDetector=delegate(Bitmap b){return new List<Rectangle>();};
  using(var form=new Form{ClientSize=new Size(640,360),BackColor=Color.DarkSlateBlue,FormBorderStyle=FormBorderStyle.None}){
   form.Paint+=delegate(object s,PaintEventArgs e){e.Graphics.FillRectangle(Brushes.Black,40,240,560,100);};
   form.Show();form.Update();Application.DoEvents();
   var schedule=CaptureSchedule.For(form.Handle);schedule.Bind();
   /* the partial mask takes this page's frame first, as it does when a line arrives */
   using(var masked=GameTextMask.Capture(form.Handle,640,360,new Rectangle(0,0,640,360))){}
   var mask=new GameTextMask(o=>{});mask.Cover(true,40,240,560,100,true,false);
   var read=typeof(GameTextMask).GetMethod("CoverRead",Flags);var busy=typeof(GameTextMask).GetField("CoverBusy",Flags);var pending=typeof(GameTextMask).GetField("CoverPending",Flags);
   var queue=(ConcurrentQueue<object>)typeof(GameTextMask).GetField("CoverOut",Flags).GetValue(mask);
   Action once=delegate{read.Invoke(mask,new object[]{form.Handle,640,360});var clock=DateTime.UtcNow;while((bool)busy.GetValue(mask)&&(DateTime.UtcNow-clock).TotalSeconds<20){Application.DoEvents();Thread.Sleep(20);}};
   once();object first;bool got=queue.TryDequeue(out first);var plate=got?Read(first):null;
   /* the same page again: its plate frame is spent; tried at most three times, then it waits for the next line */
   int tries=0;while((bool)pending.GetValue(mask)||tries==0){once();if(++tries>6)break;}
   bool ok=got&&plate["plate"].Equals(true)&&plate["jpeg"]!=null&&tries<=3&&!(bool)pending.GetValue(mask);
   Console.WriteLine("CAPTURE "+Json.Serialize(new{ok,read=got,plate=plate==null?null:plate["plate"],tries,pending=pending.GetValue(mask)}));
   return ok?0:1;
  }
 }
 [STAThread] static int Main(string[] args){
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  try{return args.Length>0&&args[0]=="--capture"?CaptureTurns():Plates();}
  catch(Exception e){Console.WriteLine("ERROR "+e);return 2;}
 }
}
