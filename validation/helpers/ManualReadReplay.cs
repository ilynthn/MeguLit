// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Windows.Forms;

/* 2026-12-03 魔法少女ノ魔女裁判 (measured on the game): BitBlt from the window DC kept giving the picture of its first read (the title
   screen) while the game was two dialogue lines on; Windows.Graphics.Capture gave the current frame. Here the window DC always gives
   the old picture (a gold square) and the helper the current one (a cyan square). This program is also the stand-in helper: started with arguments it
   answers like MeguLitWgcShot.exe. */
partial class ManualReadReplay {
 public static bool BitBlt(IntPtr dc,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop){
  using(var g=Graphics.FromHdc(dc)){g.Clear(Color.Black);g.FillRectangle(Brushes.Gold,8,8,30,30);}return true;
 }
 public static bool PrintWindow(IntPtr window,IntPtr dc,uint flags){return false;}
 static string Marker{get{return Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"helper-runs.txt");}}
 static int HelperRuns(){return File.Exists(Marker)?File.ReadAllLines(Marker).Length:0;}
 static bool Case(string name,IntPtr window,bool userRead,Color expected,int helperRuns,string usedStart){
  using(var image=new Bitmap(64,64,PixelFormat.Format32bppRgb)){
   int before=HelperRuns();string used=Read(window,image,userRead);
   Color got=image.GetPixel(12,12);bool ok=used!=null&&used.StartsWith(usedStart)&&got.ToArgb()==expected.ToArgb()&&HelperRuns()-before==helperRuns;
   Console.WriteLine((ok?"ok   ":"FAIL ")+name+": used="+(used??"null")+" picture="+got.Name+" helperRuns="+(HelperRuns()-before));
   return ok;
  }
 }
 [STAThread] static int Main(string[] args){
  if(args.Length!=0){
   File.AppendAllText(Marker,"run\n");
   if(Array.IndexOf(args,"wgc")<0)return 2;
   string mode=Environment.GetEnvironmentVariable("REPLAY_HELPER")??"";
   if(mode=="fail"){Console.WriteLine("{\"ok\":false,\"error\":\"wgc-unsupported\"}");return 1;}
   using(var image=new Bitmap(64,64)){using(var g=Graphics.FromImage(image)){g.Clear(Color.Black);if(mode!="blank")g.FillRectangle(Brushes.Cyan,8,8,30,30);}image.Save(args[Array.IndexOf(args,"--out")+1],ImageFormat.Png);}
   Console.WriteLine("{\"ok\":true,\"method\":\"wgc\"}");return 0;
  }
  using(var a=new Form())using(var b=new Form())using(var c=new Form())using(var d=new Form()){
   foreach(var window in new[]{a,b,c,d}){window.ClientSize=new Size(64,64);window.Show();window.Update();}
   bool passed=Case("a read the user starts shows the current picture, not the window DC's old one",a.Handle,true,Color.Cyan,1,"wgc");
   passed&=Case("the next read of the same window is current again",a.Handle,true,Color.Cyan,1,"wgc");
   passed&=Case("an automatic read stays on the window DC and starts no helper",b.Handle,false,Color.Gold,0,"window-dc");
   Environment.SetEnvironmentVariable("REPLAY_HELPER","fail");
   passed&=Case("without Windows.Graphics.Capture the user's read is the window DC, and says why",c.Handle,true,Color.Gold,1,"window-dc (wgc: exit=1");
   Environment.SetEnvironmentVariable("REPLAY_HELPER","blank");
   passed&=Case("a blank helper picture is not taken for the game's",d.Handle,true,Color.Gold,1,"window-dc (wgc: blank)");
   return passed?0:1;
  }
 }
}
