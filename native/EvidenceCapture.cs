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
 // 2026-12-25 (two QLIE games stood still for good on the first start of a machine; every dump the same): PrintWindow makes the game's own
 // thread paint at once, wherever it is. It was waiting for its drawing threads to end, looked at its messages meanwhile, painted, and the
 // painting waited for those same threads. WGC takes the picture from DWM and asks the game for nothing, so it is read first; the game is
 // made to paint only where WGC can never read (an old Windows, a hidden desktop, no helper), not because it had no picture this time.
 // Windows 10 draws a yellow border round the window for every WGC session and has no way to leave it out: WGC is not used there either.
 // And the game is made to paint only once it has given a line: until then it opens and closes its windows, threads and devices, its black
 // screen is nothing to read, and this is where both games stopped.
 static uint lineGame;
 internal static void Line(IntPtr window){lineGame=CaptureSchedule.Owner(window);}
 static bool GaveLine(IntPtr window){uint game=CaptureSchedule.Owner(window);return game!=0&&game==lineGame;}
 [ThreadStatic]static bool OnlyPrint;
 static bool WgcNever(string error){
  return error=="helper missing"||error.StartsWith("win32=")||error.Contains("wgc-unsupported")||error.Contains("wgc-border")||error.Contains("hidden-desktop");
 }
 static bool ReadAlternate(Backend backend,IntPtr window,Bitmap frame){
  var timer=Stopwatch.StartNew();
  bool returned;string detail;OnlyPrint=false;
  if(backend==Backend.PrintWindow){
   int win32;bool? printed=GameCapture.PrintEvidence(window,frame,out win32);
   if(!printed.HasValue){
    Report(backend,timer,false,"cooldown",window,frame);
    throw new OperationCanceledException();
   }
   returned=printed.Value;detail="returned="+returned+" win32="+win32;
  }else{
   string error=ReadWgc(window,frame);returned=error==null;OnlyPrint=!returned&&WgcNever(error);detail=error??"returned=True";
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
  Backend selected=Backend.WGC;
  if(!ReadAlternate(selected,window,frame)){
   if(!OnlyPrint)return false;
   selected=Backend.PrintWindow;
   if(!GaveLine(window)){Report(selected,Stopwatch.StartNew(),false,"skipped=no line yet",window,frame);return false;}
   if(!ReadAlternate(selected,window,frame))return false;
  }
  GameCapture.RememberEvidence(window,selected);
  return true;
 }
 static string ReadWgc(IntPtr window,Bitmap frame){return GameCapture.WgcInto(window,frame,true);}
}
