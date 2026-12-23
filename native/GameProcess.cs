// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
class GameProcess {
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool ShowWindowAsync(IntPtr hwnd,int command);
 [DllImport("user32.dll")]static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr hwnd);
 delegate bool WindowVisitor(IntPtr hwnd,IntPtr context);
 [DllImport("user32.dll")]static extern bool EnumWindows(WindowVisitor visitor,IntPtr context);
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
 [DllImport("user32.dll")]static extern int GetWindowTextLength(IntPtr hwnd);
 static IntPtr FindGameWindow(int pid){IntPtr result=IntPtr.Zero;EnumWindows(delegate(IntPtr hwnd,IntPtr context){uint owner;GetWindowThreadProcessId(hwnd,out owner);if(owner==(uint)pid&&GetWindowTextLength(hwnd)>0){result=hwnd;return false;}return true;},IntPtr.Zero);return result;}
 // GetFullPath is lexical. A game launched through a junction can report a
 // different spelling of the very image whose scripts are about to be changed.
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern uint GetFinalPathNameByHandle(SafeFileHandle file,StringBuilder path,uint capacity,uint flags);
 static string FinalImage(string file){
  using(var input=File.Open(file,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
   var path=new StringBuilder(32768);
   uint length=GetFinalPathNameByHandle(input.SafeFileHandle,path,(uint)path.Capacity,0);
   if(length==0||length>=path.Capacity)throw new IOException("Image path unavailable");
   return path.ToString();
  }
 }
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
 struct ProcessEntry{public uint Size,Usage,Pid;public IntPtr Heap;public uint Module,Threads,Parent;public int Priority;public uint Flags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)]public string File;}
 [DllImport("kernel32.dll",SetLastError=true)]static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern bool Process32FirstW(IntPtr snapshot,ref ProcessEntry entry);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern bool Process32NextW(IntPtr snapshot,ref ProcessEntry entry);
 [DllImport("kernel32.dll")]static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll")]static extern bool CloseHandle(IntPtr handle);
 [DllImport("kernel32.dll")]static extern bool GetProcessTimes(IntPtr process,out long created,out long exited,out long kernel,out long user);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]static extern bool QueryFullProcessImageName(IntPtr process,int flags,StringBuilder image,ref int length);
 // One line per process: pid, parent pid, start (Unix milliseconds), program.
 static int List(){
  IntPtr snapshot=CreateToolhelp32Snapshot(2,0);if(snapshot==new IntPtr(-1))return 1;
  var text=new StringBuilder();
  try{
   var entry=new ProcessEntry();entry.Size=(uint)Marshal.SizeOf(typeof(ProcessEntry));
   for(bool more=Process32FirstW(snapshot,ref entry);more;more=Process32NextW(snapshot,ref entry)){
    long created=0,exited=0,kernel,user;string image="";
    IntPtr process=OpenProcess(0x1000,false,entry.Pid);
    if(process!=IntPtr.Zero)try{
     GetProcessTimes(process,out created,out exited,out kernel,out user);
     int length=32768;var name=new StringBuilder(length);if(QueryFullProcessImageName(process,0,name,ref length))image=name.ToString();
    }finally{CloseHandle(process);}
    text.Append(entry.Pid).Append('\t').Append(entry.Parent).Append('\t').Append(created==0?0:created/10000-11644473600000L).Append('\t').Append(image).Append('\n');
   }
  }finally{CloseHandle(snapshot);}
  byte[] bytes=new UTF8Encoding(false).GetBytes(text.ToString());
  using(var output=Console.OpenStandardOutput())output.Write(bytes,0,bytes.Length);
  return 0;
 }
 static int Main(string[] args){
  try{
   if(args.Length==1 && args[0]=="--list")return List();
   if(args.Length==2 && args[0]=="--image-running"){
    var matches=Process.GetProcessesByName(Path.GetFileNameWithoutExtension(args[1]));
    foreach(var match in matches)match.Dispose();
    Console.WriteLine(matches.Length>0?"running":"absent");
    return 0;
   }
   if(args.Length!=2||(args[0]!="--query"&&args[0]!="--focus"&&args[0]!="--shell-open"&&args[0]!="--patch-check"))return 2;
   string expected=Path.GetFullPath(args[1]);
   if(args[0]=="--shell-open"){
    try{
     using(var child=Process.Start(new ProcessStartInfo(expected){UseShellExecute=true,WorkingDirectory=Path.GetDirectoryName(expected)})){}
     Console.WriteLine("started");return 0;
    }catch(System.ComponentModel.Win32Exception error){
     Console.WriteLine(error.NativeErrorCode==1223?"cancelled":"failed");return 0;
    }
   }
   foreach(var process in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(expected)))using(process){
    try{
     string image=Path.GetFullPath(process.MainModule.FileName);
     if(!String.Equals(image,expected,StringComparison.OrdinalIgnoreCase)){
      if(args[0]!="--patch-check")continue;
      try{if(!String.Equals(FinalImage(image),FinalImage(expected),StringComparison.OrdinalIgnoreCase))continue;}
      catch(IOException){Console.WriteLine("unknown");return 0;}
      catch(UnauthorizedAccessException){Console.WriteLine("unknown");return 0;}
     }
     if(args[0]=="--patch-check"){Console.WriteLine("running");return 0;}
     IntPtr hwnd=process.MainWindowHandle;if(hwnd==IntPtr.Zero&&args[0]=="--focus")hwnd=FindGameWindow(process.Id);
     if(args[0]=="--focus"&&hwnd!=IntPtr.Zero){if(IsIconic(hwnd))ShowWindowAsync(hwnd,9);else if(!IsWindowVisible(hwnd))ShowWindowAsync(hwnd,5);if(SetForegroundWindow(hwnd)){Console.WriteLine("focused");return 0;}}
     Console.WriteLine("running");return 0;
    }catch(System.ComponentModel.Win32Exception){
     if(args[0]=="--patch-check"){Console.WriteLine("unknown");return 0;}
    }catch(InvalidOperationException){}
   }
   Console.WriteLine("absent");return 0;
  }catch{return 1;}
 }
}
