// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
using System.Collections.Generic;
using System.IO;

partial class CaptureRouteReplay {
 static bool goodBlt,goodPrint,bltFails;
 static int blts,prints;
 static void Paint(IntPtr dc,bool good){
  using(var g=Graphics.FromHdc(dc)){
   g.Clear(Color.Black);
   if(good)g.FillRectangle(Brushes.Gold,8,8,30,30);
  }
 }
 public static bool BitBlt(IntPtr dc,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop){
  blts++;if(bltFails)return false;Paint(dc,goodBlt);return true;
 }
 public static bool PrintWindow(IntPtr window,IntPtr dc,uint flags){
  if(flags!=3)return false;
  prints++;Paint(dc,goodPrint);return true;
 }
 static readonly List<string> messages=new List<string>();
 static bool Check(Form window,Bitmap image,bool success,Color color,int expectedBlts,int expectedPrints,params string[] backends){
  blts=prints=0;messages.Clear();
  bool ok=Read(window.Handle,image);
  bool logged=messages.Count==backends.Length;
  for(int i=0;logged&&i<backends.Length;i++)
   logged=messages[i].StartsWith("capture "+backends[i]+" ")&&System.Text.RegularExpressions.Regex.IsMatch(messages[i],@"\belapsedMs=\d+(\.\d+)?\b");
  Console.WriteLine("expected="+String.Join(",",backends)+" blts="+blts+" prints="+prints+" ok="+ok+" logs="+String.Join(" | ",messages.ToArray()));
  return ok==success&&(!ok||image.GetPixel(12,12).ToArgb()==color.ToArgb())&&blts==expectedBlts&&prints==expectedPrints&&logged;
 }
 [STAThread] static int Main(string[] args){
  if(args.Length!=0){
   if(Array.IndexOf(args,"wgc")<0)return 2;
   string why=Environment.GetEnvironmentVariable("REPLAY_WGC_ERROR");
   if(!String.IsNullOrEmpty(why)){Console.WriteLine("{\"ok\":false,\"error\":\""+why+"\"}");return 1;}
   using(var image=new Bitmap(64,64)){using(var g=Graphics.FromImage(image))g.Clear(Color.Cyan);image.Save(args[Array.IndexOf(args,"--out")+1],ImageFormat.Png);}
   Console.WriteLine("{\"ok\":true,\"method\":\"wgc\",\"blank\":false}");return 0;
  }
  CaptureSchedule.Diagnostic=messages.Add;
  using(var a=new Form())using(var b=new Form())using(var c=new Form())using(var d=new Form())using(var image=new Bitmap(64,64)){
   foreach(var window in new[]{a,b,c,d}){window.ClientSize=image.Size;window.Show();window.Update();}
   bltFails=true;
   bool passed=Check(a,image,false,Color.Empty,1,0,"BitBlt");
   bltFails=false;goodBlt=true;
   passed&=Check(a,image,true,Color.Gold,1,0,"BitBlt");
   goodBlt=false;goodPrint=true;
   // The game is never made to paint while WGC can read its window, nor because WGC had no picture this time.
   passed&=Check(c,image,true,Color.Cyan,1,0,"BitBlt","WGC");
   passed&=Check(c,image,true,Color.Cyan,0,0,"WGC");
   Environment.SetEnvironmentVariable("REPLAY_WGC_ERROR","wgc-failed: no current frame within the timeout");
   passed&=Check(d,image,false,Color.Empty,1,0,"BitBlt","WGC");
   // Where WGC can never read, PrintWindow is what is left.
   Environment.SetEnvironmentVariable("REPLAY_WGC_ERROR","hidden-desktop");
   passed&=Check(b,image,true,Color.Gold,1,1,"BitBlt","WGC","PrintWindow");
   // PrintWindow has a per-window two-second cooldown shared with other readers.
   System.Threading.Thread.Sleep(2050);
   passed&=Check(b,image,true,Color.Gold,0,1,"PrintWindow");
   return passed?0:1;
  }
 }
}
