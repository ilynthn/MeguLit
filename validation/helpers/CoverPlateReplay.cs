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
//  --resize   the game switched to another size on the same line: the box is read again before the next line, with the new client's size
//  --shown    the page's box under Magpie on the game's own client; exclusive full screen told on two answers alike, once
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
 static int Resize(){
  GameTextMask.TextDetector=delegate(Bitmap b){return new List<Rectangle>();};
  using(var form=new Form{ClientSize=new Size(640,360),BackColor=Color.DarkSlateBlue,FormBorderStyle=FormBorderStyle.None}){
   form.Paint+=delegate(object x,PaintEventArgs e){e.Graphics.FillRectangle(Brushes.Black,40,form.ClientSize.Height*2/3,form.ClientSize.Width-80,form.ClientSize.Height/4);};form.Resize+=delegate{form.Invalidate();};
   form.Show();form.Update();Application.DoEvents();
   for(int i=0;i<20;i++){Application.DoEvents();Thread.Sleep(20);}
   CaptureSchedule.For(form.Handle).Bind();
   var said=new List<object>();var mask=new GameTextMask(o=>{lock(said)said.Add(o);});
   mask.SetSource("去っていく馬車を見送りながら");mask.Cover(true,40,240,560,100,true,false,false,new Size(640,360));
   Func<int,Dictionary<string,object>> plate=wait=>{var end=DateTime.UtcNow.AddMilliseconds(wait);
    while(DateTime.UtcNow<end){mask.Tick(form.Handle,0,0,form.ClientSize.Width,form.ClientSize.Height,true,0,0);Application.DoEvents();Thread.Sleep(16);
     lock(said){foreach(var o in said){var d=Read(o);if("coverPlate".Equals(d["type"])&&d.ContainsKey("plate")){said.Clear();return d;}}said.Clear();}}
    return null;};
   var first=plate(8000);
   /* in place, the frames the still picture was waited for on the old size are not the new size's */
   var settle=typeof(GameTextMask).GetField("settleFrames",Flags);settle.SetValue(mask,new CaptureSchedule.FrameGroup(CaptureSchedule.For(form.Handle).Epoch,1));
   form.ClientSize=new Size(960,540);form.Update();Application.DoEvents();
   /* nothing is read at the place the box had on the old size; the reader sends the one for the new */
   bool early=plate(1500)!=null,anew=settle.GetValue(mask)==null;mask.Cover(true,60,360,840,150,true,false,false,new Size(960,540));
   var again=plate(8000);
   bool ok=!early&&anew&&first!=null&&again!=null&&(int)again["x"]==60&&(int)again["y"]==360&&again.ContainsKey("cw")&&(int)again["cw"]==960&&(int)again["ch"]==540&&again["jpeg"]!=null;
   Console.WriteLine("RESIZE "+Json.Serialize(new{ok,early,anew,first=first!=null,again=again!=null,sent=again!=null&&again["jpeg"]!=null}));
   return ok?0:1;
  }
 }
 static int Shown(){
  var type=typeof(GalWindowBridge);var box=type.GetMethod("CoverBoxOnClient",Flags);var change=type.GetMethod("ExclusiveChange",Flags);
  if(box==null||change==null){Console.WriteLine("SHOWN {\"ok\":false}");return 1;}
  /* a 1280 x 720 game shown 1920 x 1080 */
  var on=(Rectangle)box.Invoke(null,new object[]{342.0,810.0,1194.0,195.0,1280/1920.0,720/1080.0});
  bool told=false;int seen=0;var said=new List<string>();
  foreach(bool now in new[]{true,false,true,true,true,false,true,false,false}){var a=new object[]{now,told,seen};if((bool)change.Invoke(null,a)){told=now;said.Add(now?"on":"off");}seen=(int)a[2];}
  /* black at the sides: a 4:3 picture in a wide window, one that fills it, a scene all black */
  var bars=typeof(GameTextMask).GetMethod("CoverBars",Flags);
  Func<Rectangle,string> dark=lit=>{var p=new byte[160*90*4];for(int y=lit.Top;y<lit.Bottom;y++)for(int x=lit.Left;x<lit.Right;x++)p[(y*160+x)*4]=200;
   var o=bars.Invoke(null,new object[]{p,160,90});if(o==null)return "none";var d=Read(o);return d["x"]+","+d["y"];};
  string edges=String.Join(" ",new[]{dark(new Rectangle(20,0,120,90)),dark(new Rectangle(0,0,160,90)),dark(new Rectangle(0,10,160,70)),dark(Rectangle.Empty)});
  bool ok=edges=="20,0 0,0 0,10 none"&&on==new Rectangle(228,540,796,130)&&String.Join(" ",said)=="on off";
  Console.WriteLine("SHOWN "+Json.Serialize(new{ok,box=on.ToString(),said,edges}));
  return ok?0:1;
 }
 [STAThread] static int Main(string[] args){
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  try{return args.Length>0&&args[0]=="--capture"?CaptureTurns():args.Length>0&&args[0]=="--resize"?Resize():args.Length>0&&args[0]=="--shown"?Shown():args.Length>0&&args[0]=="--relook"?Relook():Plates();}
  catch(Exception e){Console.WriteLine("ERROR "+e);return 2;}
 }
}
