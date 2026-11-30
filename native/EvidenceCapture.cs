// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using Backend=GameCapture.EvidenceBackend;
using System.Runtime.InteropServices;

// Called inside a scheduled page or verification request. The WGC helper
// crops to the client area, matching the coordinate space of the GDI paths.
internal static class EvidenceCapture {
 [StructLayout(LayoutKind.Sequential)]struct PointPx{internal int X,Y;}
 [DllImport("user32.dll")]static extern bool ClientToScreen(IntPtr hwnd,ref PointPx pt);
 [DllImport("user32.dll")]static extern IntPtr WindowFromPoint(PointPx pt);
 [DllImport("user32.dll")]static extern IntPtr GetAncestor(IntPtr hwnd,uint kind);
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr hwnd);

 static bool Black(Bitmap frame){
  var bounds=new Rectangle(0,0,frame.Width,frame.Height);
  var bits=frame.LockBits(bounds,ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{
   var row=new byte[frame.Width*4];
   for(int y=0;y<frame.Height;y+=Math.Max(1,frame.Height/48)){
    Marshal.Copy(IntPtr.Add(bits.Scan0,bits.Stride*y),row,0,row.Length);
    for(int x=0;x<frame.Width;x+=Math.Max(1,frame.Width/64)){
     int i=4*x;if(row[i]>8||row[i+1]>8||row[i+2]>8)return false;
    }
   }
   return true;
  }finally{frame.UnlockBits(bits);}
 }
 static void Report(Backend backend,Stopwatch timer,bool ok,string detail,IntPtr window,Bitmap frame){
  var log=CaptureSchedule.Diagnostic;if(log==null)return;
  string elapsed=timer.Elapsed.TotalMilliseconds.ToString("0.###",System.Globalization.CultureInfo.InvariantCulture);
  string status="capture "+backend+" hwnd="+window.ToInt64()+" elapsedMs="+elapsed+" ok="+ok+" "+detail;
  if(!ok){
   var center=new PointPx{X=frame.Width/2,Y=frame.Height/2};
   string covered="unknown";
   if(ClientToScreen(window,ref center)){
    IntPtr hit=WindowFromPoint(center);
    if(hit!=IntPtr.Zero)covered=(GetAncestor(hit,2)!=GetAncestor(window,2)).ToString();
   }
   status+=" minimized="+IsIconic(window)+" centerCovered="+covered;
  }
  log(status);
 }
 static bool ReadAlternate(Backend backend,IntPtr window,Bitmap frame){
  var timer=Stopwatch.StartNew();
  bool returned;string detail;
  if(backend==Backend.PrintWindow){
   int win32;bool? printed=GameCapture.PrintEvidence(window,frame,out win32);
   if(!printed.HasValue){
    Report(backend,timer,false,"cooldown",window,frame);
    throw new OperationCanceledException();
   }
   returned=printed.Value;detail="returned="+returned+" win32="+win32;
  }else{
   string error=ReadWgc(window,frame);returned=error==null;detail=error??"returned=True";
  }
  bool black=returned&&Black(frame),ok=returned&&!black;
  Report(backend,timer,ok,detail+" black="+black,window,frame);
  return ok;
 }
 internal static bool Read(IntPtr window,Bitmap frame){
  Backend preferred=GameCapture.PreferredEvidence(window);
  if(preferred!=Backend.BitBlt){
   if(GameCapture.Busy(window))throw new OperationCanceledException();
   if(ReadAlternate(preferred,window,frame))return true;
   // Re-test BitBlt on the next scheduled turn if the remembered backend stops working.
   GameCapture.RememberEvidence(window,Backend.BitBlt);
   return false;
  }
  var timer=Stopwatch.StartNew();
  bool accepted=GameCapture.BltOnly(window,frame);
  if(GameCapture.Skipped){
   Report(Backend.BitBlt,timer,false,"cancelled",window,frame);throw new OperationCanceledException();
  }
  bool black=GameCapture.BltReturned&&Black(frame);
  bool ok=(accepted||GameCapture.PlainBlt)&&!black;
  Report(Backend.BitBlt,timer,ok,"returned="+GameCapture.BltReturned+" win32="+GameCapture.BltError+" black="+black,window,frame);
  if(!black)return ok;
  Backend selected=Backend.PrintWindow;
  if(!ReadAlternate(selected,window,frame)){
   selected=Backend.WGC;
   if(!ReadAlternate(selected,window,frame))return false;
  }
  GameCapture.RememberEvidence(window,selected);
  return true;
 }
 static string ReadWgc(IntPtr window,Bitmap frame){
  string exe=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"MeguLitWgcShot.exe");
  if(!File.Exists(exe))return "helper missing";
  string file=Path.Combine(Path.GetTempPath(),"megulit-wgc-"+Guid.NewGuid().ToString("N")+".png");
  try{
   var start=new ProcessStartInfo(exe,"--hwnd "+window.ToInt64()+" --method wgc --timeout-ms 2000 --out \""+file+"\""){
    UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true};
   using(var process=Process.Start(start)){
    if(!process.WaitForExit(6000)){process.Kill();process.WaitForExit();return "helper timeout";}
    string report=process.StandardOutput.ReadToEnd().Trim();
    if(process.ExitCode!=0)return "exit="+process.ExitCode+" "+report;
   }
   using(var image=new Bitmap(file)){
    if(image.Size!=frame.Size)return "client changed "+image.Width+"x"+image.Height;
    using(var g=Graphics.FromImage(frame))g.DrawImageUnscaled(image,0,0);
   }
   return null;
  }catch(System.ComponentModel.Win32Exception e){return "win32="+e.NativeErrorCode;}
  finally{File.Delete(file);}
 }
}
