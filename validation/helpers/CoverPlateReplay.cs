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
//  --relook   on a box found by the bridge (locate), 像游戏原框 left and taken again: the picture is sent again, though the box stays
//             and the bridge's read goes on (#2573 review: the reader had dropped it and stayed frosted)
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
 static int Relook(){
  GameTextMask.TextDetector=delegate(Bitmap shot){return text?new List<Rectangle>{new Rectangle(20,20,200,30)}:new List<Rectangle>();};
  var mask=new GameTextMask(o=>{});var check=typeof(GameTextMask).GetMethod("CoverCheck",Flags);var box=new Rectangle(0,40,400,80);
  Func<bool,Dictionary<string,object>> read=lines=>{text=lines;using(var f=Frame(Color.FromArgb(200,60,60),Color.FromArgb(40,40,70)))return Read(check.Invoke(mask,new object[]{f,box,40}));};
  /* the box the bridge found stays (CoverFound): another look does not move it */
  mask.Cover(true,0,40,400,80,true,true);typeof(GameTextMask).GetField("CoverFound",Flags).SetValue(mask,box);
  var first=read(false);
  mask.Cover(true,0,40,400,80,false,true); /* 模糊背景: the reader drops its picture */
  mask.Cover(true,0,40,400,80,true,true);  /* 像游戏原框 again */
  var back=read(true);
  bool ok=first["jpeg"]!=null&&back["plate"].Equals(true)&&back["jpeg"]!=null;
  Console.WriteLine("RELOOK "+Json.Serialize(new{ok,first=first["jpeg"]!=null,backPlate=back["plate"],backSent=back["jpeg"]!=null}));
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
   // In-place replacement needs two pictures of the same still line, even
   // when the plate above already used the normal capture for this page.
   // A single-row window found during a transition is too short for the next line.
   int scans=0;
   GameTextMask.Locator=delegate(Bitmap b){scans++;return new List<Rectangle>();};
   var find=typeof(GameTextMask).GetMethod("CoverFind",Flags);
   mask.Cover(true,40,240,560,100,false,true,true);
   typeof(GameTextMask).GetField("CoverFound",Flags).SetValue(mask,new Rectangle(40,240,560,36));
   typeof(GameTextMask).GetField("CoverFoundSize",Flags).SetValue(mask,new Size(640,360));
   typeof(GameTextMask).GetField("CoverFoundKey",Flags).SetValue(mask,new byte[64*32*3]);
   typeof(GameTextMask).GetField("CoverShownLines",Flags).SetValue(mask,new List<Rectangle>{new Rectangle(40,242,120,24)});
   using(var same=new Bitmap(640,360)){
    find.Invoke(mask,new object[]{same,3,"一行目"});
    find.Invoke(mask,new object[]{same,9,"一行目\n二行目\n三行目"});
   }
   if(scans!=1)throw new Exception("Expected a fresh measurement for the taller line only: "+scans);
   // The game types the second row of the same source after the first capture.
   int phase=0;
   GameTextMask.Locator=delegate(Bitmap b){
    var lines=new List<Rectangle>{new Rectangle(80,240,210,22)};
    if(++phase>1)lines.Add(new Rectangle(80,275,220,22));
    return lines;
   };
   using(var frame=new Bitmap(640,360)){
    var args=new object[]{frame,20,"一行目の台詞です\n二行目の台詞です"};
    find.Invoke(mask,args);find.Invoke(mask,args);
    if(phase!=2||(bool)typeof(GameTextMask).GetField("CoverPage",Flags).GetValue(mask))
     throw new Exception("Typewriter rows were treated as a new page: "+phase);
    var block=(List<Rectangle>)typeof(GameTextMask).GetField("CoverCurrentRows",Flags).GetValue(mask);
    if(block==null||block.Count!=2)throw new Exception("Missing rows on the settled picture");
   }
   GameTextMask.Locator=delegate(Bitmap b){return new List<Rectangle>();};
   mask.SetSource("テストの台詞");
   mask.Cover(true,40,240,560,100,false,false,true);
   once();bool waiting=(bool)pending.GetValue(mask);
   Thread.Sleep(TextErase.Settle.StepMs);
   once();object result;
   bool replied=queue.TryDequeue(out result)&&Read(result).ContainsKey("inplace");
   ok=ok&&waiting&&replied&&!(bool)pending.GetValue(mask);
   Console.WriteLine("CAPTURE "+Json.Serialize(new{ok,read=got,plate=plate==null?null:plate["plate"],tries,waiting,replied,pending=pending.GetValue(mask)}));
   return ok?0:1;
  }
 }
 [STAThread] static int Main(string[] args){
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  try{return args.Length>0&&args[0]=="--capture"?CaptureTurns():args.Length>0&&args[0]=="--relook"?Relook():Plates();}
  catch(Exception e){Console.WriteLine("ERROR "+e);return 2;}
 }
}
