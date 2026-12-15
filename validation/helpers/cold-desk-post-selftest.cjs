// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (あやかしびと 体験版, ShiinaRio: the hidden cold run stood on the title; not one of 55 posted clicks reached the game's queue)
   native/ColdDesk.cs compiled unchanged with a fixture: the 'game' is a second process with a window on a desktop of its own (a
   window of this process on another desktop takes posts anyway: no test), and it lists every message it takes; ColdDesk's own
   Click / Key / Activate (by reflection, the run's code path) must reach it */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const compiler=process.argv[2];assert.ok(compiler&&fs.existsSync(compiler),'pass an installed .NET Framework csc.exe');
let source=fs.readFileSync(path.join(__dirname,'../../native/ColdDesk.cs'),'utf8');
source+=`
static class ColdDeskPostTest{
 [DllImport("user32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr CreateDesktop(string n,IntPtr d,IntPtr m,int f,uint a,IntPtr s);
 [DllImport("user32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr OpenDesktop(string n,int f,bool i,uint a);
 [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr d);
 [DllImport("user32.dll",SetLastError=true)] static extern bool SetThreadDesktop(IntPtr d);
 [DllImport("user32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern IntPtr CreateWindowEx(int ex,string cls,string name,int style,int x,int y,int w,int h,IntPtr parent,IntPtr menu,IntPtr inst,IntPtr param);
 [DllImport("user32.dll")] static extern bool DestroyWindow(IntPtr h);
 [StructLayout(LayoutKind.Sequential)] struct MSG{public IntPtr hwnd;public uint message;public IntPtr w,l;public uint time;public int x,y;}
 [DllImport("user32.dll")] static extern bool PeekMessage(out MSG m,IntPtr h,uint min,uint max,uint remove);
 static void Set(string field,object value){typeof(ColdDesk).GetField(field,System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.NonPublic).SetValue(null,value);}
 static void Call(string method,params object[] args){typeof(ColdDesk).GetMethod(method,System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.NonPublic).Invoke(null,args);}
 /* "window <desktop>": the game. A window on that desktop, its handle on stdout, then for 3 s every message it takes, one per line */
 static int Window(string name){var desk=OpenDesktop(name,0,false,0x10000000);if(desk==IntPtr.Zero){Console.WriteLine("open "+Marshal.GetLastWin32Error());return 2;}int code=0;
  var t=new Thread(()=>{if(!SetThreadDesktop(desk)){Console.WriteLine("set "+Marshal.GetLastWin32Error());code=2;return;}
   var win=CreateWindowEx(0,"STATIC","game",0,0,0,320,200,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);Console.WriteLine("hwnd "+win.ToInt64());Console.Out.Flush();
   var end=DateTime.UtcNow.AddSeconds(3);MSG m;while(DateTime.UtcNow<end){while(PeekMessage(out m,IntPtr.Zero,0,0,1))Console.WriteLine("msg "+m.message);Thread.Sleep(10);}
   DestroyWindow(win);});t.Start();t.Join();CloseDesktop(desk);return code;}
 static int Main(string[] args){
  if(args.Length==2&&args[0]=="window")return Window(args[1]);
  string name="MeguLitColdDeskTest"+Guid.NewGuid().ToString("N");
  var desk=CreateDesktop(name,IntPtr.Zero,IntPtr.Zero,0,0x10000000,IntPtr.Zero);
  if(desk==IntPtr.Zero){Console.WriteLine("no test desktop: "+Marshal.GetLastWin32Error());return 2;}
  var psi=new ProcessStartInfo(System.Reflection.Assembly.GetExecutingAssembly().Location,"window "+name){UseShellExecute=false,RedirectStandardOutput=true,CreateNoWindow=true};
  var game=Process.Start(psi);var first=game.StandardOutput.ReadLine()??"";
  if(!first.StartsWith("hwnd ")){Console.WriteLine("no test window: "+first);return 2;}
  Set("Desk",desk);Set("GameWin",new IntPtr(long.Parse(first.Substring(5))));
  Call("Click",20,20);Call("Key",(uint)0x0d,true,true);Call("Activate");
  var got=new HashSet<uint>();string l;while((l=game.StandardOutput.ReadLine())!=null)if(l.StartsWith("msg "))got.Add(uint.Parse(l.Substring(4)));
  game.WaitForExit();CloseDesktop(desk);
  var want=new Dictionary<uint,string>{{0x201,"WM_LBUTTONDOWN"},{0x202,"WM_LBUTTONUP"},{0x100,"WM_KEYDOWN"},{0x101,"WM_KEYUP"},{0x1C,"WM_ACTIVATEAPP"},{0x06,"WM_ACTIVATE"}};
  var missing=new List<string>();foreach(var k in want)if(!got.Contains(k.Key))missing.Add(k.Value);
  if(missing.Count>0){Console.WriteLine("not taken by the game window on the other desktop: "+String.Join(", ",missing));return 1;}
  Console.WriteLine("click, key and activation reach a game window on another desktop: pass");return 0;}
}`;
const base=path.resolve(os.tmpdir()),dir=fs.mkdtempSync(path.join(base,'cold-desk-post-'));
try{const input=path.join(dir,'ColdDeskPost.cs'),output=path.join(dir,'ColdDeskPost.exe');fs.writeFileSync(input,source);
 const built=spawnSync(compiler,['/nologo','/target:exe','/optimize+','/platform:x64','/reference:System.Drawing.dll','/main:ColdDeskPostTest','/out:'+output,input],{windowsHide:true,encoding:'utf8',timeout:120000});
 assert.equal(built.status,0,built.stdout+built.stderr);
 const run=spawnSync(output,[],{windowsHide:true,encoding:'utf8',timeout:30000});
 assert.equal(run.status,0,[run.error?.message,run.signal,run.stdout,run.stderr].filter(Boolean).join('\n'));process.stdout.write(run.stdout);
}finally{assert.ok(path.resolve(dir).startsWith(base+path.sep));fs.rmSync(dir,{recursive:true,force:true});}
