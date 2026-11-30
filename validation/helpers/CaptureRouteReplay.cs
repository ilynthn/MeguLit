// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
using System.Collections.Generic;
using System.IO;

partial class CaptureRouteReplay {
 static bool goodBlt,goodPrint;
 static int blts,prints;
 static void Paint(IntPtr dc,bool good){
  using(var g=Graphics.FromHdc(dc)){
   g.Clear(Color.Black);
   if(good)g.FillRectangle(Brushes.Gold,8,8,30,30);
  }
 }
 public static bool BitBlt(IntPtr dc,int x,int y,int w,int h,IntPtr src,int sx,int sy,int rop){
  blts++;Paint(dc,goodBlt);return true;
 }
 public static bool PrintWindow(IntPtr window,IntPtr dc,uint flags){
  if(flags!=3)return false;
  prints++;Paint(dc,goodPrint);return true;
 }
 [STAThread] static int Main(string[] args){
  if(args.Length!=0){
   if(Array.IndexOf(args,"wgc")<0)return 2;
   using(var image=new Bitmap(64,64)){using(var g=Graphics.FromImage(image))g.Clear(Color.Cyan);image.Save(args[Array.IndexOf(args,"--out")+1],ImageFormat.Png);}
   Console.WriteLine("{\"ok\":true,\"method\":\"wgc\",\"blank\":false}");return 0;
  }
  var messages=new List<string>();CaptureSchedule.Diagnostic=messages.Add;
  bool passed=true;
  for(int route=0;route<3;route++){
   goodBlt=route==0;goodPrint=route==1;blts=prints=0;messages.Clear();
   using(var form=new Form())using(var image=new Bitmap(64,64)){
    form.ClientSize=new Size(64,64);form.Show();form.Update();
    bool ok=Read(form.Handle,image);int color=image.GetPixel(12,12).ToArgb();
    Console.WriteLine("route="+route+" blt="+blts+" print="+prints+" frame="+ok+" diagnostics="+messages.Count);
    passed&=ok&&blts==1&&prints==(goodBlt?0:1)&&color==(route==2?Color.Cyan:Color.Gold).ToArgb()&&messages.Count==route;
   }
  }
  return passed?0:1;
 }
}
