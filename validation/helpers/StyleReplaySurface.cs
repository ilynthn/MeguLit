// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

// An off-screen layered window still has a DWM surface. A private job counts all processes the probe
// actually starts, including ones that have already exited by the time the test asks for the count.
class StyleReplaySurface {
 [StructLayout(LayoutKind.Sequential)] struct Blend { public byte op,flags,alpha,format; }
 [StructLayout(LayoutKind.Sequential)] struct Accounting {
  public long user,kernel,userPeriod,kernelPeriod;
  public uint faults,total,active,terminated;
 }
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateWindowEx(uint ex,string cls,string name,uint style,int x,int y,int w,int h,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr param);
 [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr w);
 [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w,int cmd);
 [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr w,IntPtr dest,ref Point position,ref Size size,IntPtr dc,ref Point origin,uint key,ref Blend blend,uint flags);
 [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr h);
 [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc,IntPtr item);
 [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr h);
 [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attributes,string name);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int kind,out Accounting info,int bytes,IntPtr returned);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool QueryInformationJobObject(IntPtr job,int kind,IntPtr buffer,int bytes,IntPtr returned);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 static void Check(bool ok){if(!ok)throw new Win32Exception();}
 static string Count(IntPtr job){
  Accounting info;Check(QueryInformationJobObject(job,1,out info,Marshal.SizeOf(typeof(Accounting)),IntPtr.Zero));
  // Windows can charge a console host to the job too. Identify the capture executable by name, and keep
  // the cumulative total to detect a short-lived replacement between reads.
  const int bytes=4096;IntPtr buffer=Marshal.AllocHGlobal(bytes);
  try{
   Check(QueryInformationJobObject(job,3,buffer,bytes,IntPtr.Zero));
   var helpers=new System.Collections.Generic.List<int>();
   int count=Marshal.ReadInt32(buffer,4);
   for(int i=0;i<count;i++){
    int pid=Marshal.ReadIntPtr(buffer,8+i*IntPtr.Size).ToInt32();
    try{using(var member=Process.GetProcessById(pid))if(member.ProcessName=="MeguLitWgcShot")helpers.Add(pid);}
    catch(ArgumentException){} // exited between kernel query and name lookup
    catch(InvalidOperationException){}
   }
   return info.total+"|"+String.Join(",",helpers);
  }finally{Marshal.FreeHGlobal(buffer);}
 }

 static void Draw(IntPtr window,Point at,string value) {
  bool synthetic=value=="1"||value=="2";
  using(var image=synthetic?new Bitmap(value=="1"?900:780,300,PixelFormat.Format32bppArgb):new Bitmap(value)){
   if(synthetic)using(var g=Graphics.FromImage(image))using(var font=new Font("Yu Gothic",value=="1"?28:40,GraphicsUnit.Pixel)){
    g.Clear(Color.FromArgb(50,50,50));
    g.DrawString(value=="1"?"空は青く澄んでいた。":"新しい教科書を開きましょう。",font,Brushes.White,40,140);
   }
   var size=image.Size;var zero=Point.Empty;var blend=new Blend{alpha=255};
   IntPtr dc=CreateCompatibleDC(IntPtr.Zero),bmp=image.GetHbitmap(),old=SelectObject(dc,bmp);
   try{Check(UpdateLayeredWindow(window,IntPtr.Zero,ref at,ref size,dc,ref zero,0,ref blend,2));}
   finally{SelectObject(dc,old);DeleteObject(bmp);DeleteDC(dc);}
   ShowWindow(window,4); // SW_SHOWNOACTIVATE
  }
 }
 [STAThread] static int Main(){
  Console.InputEncoding=new System.Text.UTF8Encoding(false);
  Console.OutputEncoding=new System.Text.UTF8Encoding(false);
  SetProcessDPIAware();
  var at=new Point(GetSystemMetrics(76)+GetSystemMetrics(78)+500,100);
  IntPtr window=CreateWindowEx(0x08080080,"STATIC","MeguLit capture replay",0x80000000,at.X,at.Y,900,300,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);
  IntPtr job=CreateJobObject(IntPtr.Zero,null);
  var schedule=CaptureSchedule.For(window);
  try{
   Check(window!=IntPtr.Zero&&job!=IntPtr.Zero);schedule.Bind();Console.WriteLine(window.ToInt64());
   while(true){
    var input=Task.Factory.StartNew<string>(Console.ReadLine);
    while(!input.IsCompleted){Application.DoEvents();Thread.Sleep(5);}
    string line=input.Result;if(line==null)break;
    if(line.StartsWith("draw ")){Draw(window,at,line.Substring(5));schedule.Next();Console.WriteLine("drawn");}
    else if(line=="pause"||line=="resume"){schedule.Activity(line=="pause");Console.WriteLine(line);}
    else if(line.StartsWith("own ")){
     using(var probe=Process.GetProcessById(int.Parse(line.Substring(4))))Check(AssignProcessToJobObject(job,probe.Handle));
     Console.WriteLine("owned");
    }else if(line=="count")Console.WriteLine(Count(job));
   }
   return 0;
  }finally{schedule.CloseBinding();schedule.Dispose();DestroyWindow(window);CloseHandle(job);}
 }
}
