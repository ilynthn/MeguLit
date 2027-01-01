// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Starts a program with the rights of the user at the desktop, from a MeguLit that runs as administrator.
   Anki needs this: it is single-instance through a named pipe, and an ordinary program may not connect to an administrator's.
   With an Anki started as administrator, the one the user opens from its icon cannot reach it, starts for real and stops at
   「无法打开集合文件」 (the collection is in use).

   core/explorer.cjs asks the desktop's Explorer to open things, but gets no process ID back and cannot start a program hidden or
   with variables of its own. Here the token of the desktop's shell is used instead, so the program is what a double click gives:
   its rights, its user, its variables. Variables only MeguLit has (the installer's download mirror) are added to them.

   The program is created suspended and runs only once `begin()` is called, so its owner can watch it from the first moment. When
   nobody says begin (MeguLit ended, or gave up waiting), the helper ends it: it has not run a single instruction by then. */
const path=require('node:path'),{spawn}=require('node:child_process');
const SCRIPT=`
$ErrorActionPreference='Stop'
Add-Type @'
using System;using System.Collections;using System.Collections.Generic;using System.ComponentModel;using System.Runtime.InteropServices;using System.Text;
public static class MeguLitDesktopUser{
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]struct Startup{public int cb;public string reserved,desktop,title;public int x,y,w,h,cw,ch,fill,flags;public short show,cb2;public IntPtr r2,input,output,error;}
 [StructLayout(LayoutKind.Sequential)]struct Created{public IntPtr process,thread;public int pid,tid;}
 [DllImport("user32.dll")]static extern IntPtr GetShellWindow();
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
 [DllImport("kernel32.dll",SetLastError=true)]static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
 [DllImport("kernel32.dll",SetLastError=true)]static extern uint ResumeThread(IntPtr thread);
 [DllImport("kernel32.dll")]static extern bool TerminateProcess(IntPtr process,uint code);
 [DllImport("advapi32.dll",SetLastError=true)]static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
 [DllImport("advapi32.dll",SetLastError=true)]static extern bool DuplicateTokenEx(IntPtr token,uint access,IntPtr security,int level,int type,out IntPtr copy);
 [DllImport("userenv.dll",SetLastError=true)]static extern bool CreateEnvironmentBlock(out IntPtr block,IntPtr token,bool inherit);
 [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode)]static extern bool CreateProcessWithTokenW(IntPtr token,uint logon,string file,StringBuilder command,uint flags,IntPtr env,string folder,ref Startup startup,out Created created);
 static Created made;
 static void Check(bool ok){if(!ok)throw new Win32Exception(Marshal.GetLastWin32Error());}
 static IntPtr Variables(IntPtr token){
  IntPtr block;Check(CreateEnvironmentBlock(out block,token,false));
  var all=new SortedDictionary<string,string>(StringComparer.OrdinalIgnoreCase);
  for(IntPtr at=block;;){string line=Marshal.PtrToStringUni(at);if(line.Length==0)break;int eq=line.IndexOf('=',1);if(eq>0)all[line.Substring(0,eq)]=line.Substring(eq+1);at=new IntPtr(at.ToInt64()+(line.Length+1)*2);}
  foreach(DictionaryEntry own in Environment.GetEnvironmentVariables()){string name=(string)own.Key;if(!all.ContainsKey(name)&&!name.StartsWith("MEGULIT_START_",StringComparison.OrdinalIgnoreCase))all[name]=(string)own.Value;}
  var text=new StringBuilder();foreach(var pair in all)text.Append(pair.Key).Append('=').Append(pair.Value).Append('\\0');text.Append('\\0');
  return Marshal.StringToHGlobalUni(text.ToString());
 }
 // 0: this desktop has no shell to take the rights from
 public static int Create(string file,string folder){
  int shell;var window=GetShellWindow();if(window==IntPtr.Zero)return 0;GetWindowThreadProcessId(window,out shell);
  IntPtr process=OpenProcess(0x1000,false,shell),token,primary;Check(process!=IntPtr.Zero);
  Check(OpenProcessToken(process,0x000A,out token));
  Check(DuplicateTokenEx(token,0x018B,IntPtr.Zero,2,1,out primary));
  var startup=new Startup();startup.cb=Marshal.SizeOf(typeof(Startup));startup.flags=1;startup.show=0; // hidden, as windowsHide does
  // suspended, new process group, Unicode variables, no console window, and outside MeguLit's job: that ends whatever is still in it
  // when MeguLit exits (desktop/src/broker.rs), and an Anki the user has opened meanwhile has to go on
  Check(CreateProcessWithTokenW(primary,1,file,new StringBuilder("\\""+file+"\\""),0x4|0x200|0x400|0x08000000|0x01000000,Variables(primary),folder,ref startup,out made));
  return made.pid;
 }
 public static void Run(){if(ResumeThread(made.thread)==0xFFFFFFFF){int code=Marshal.GetLastWin32Error();TerminateProcess(made.process,1);throw new Win32Exception(code);}}
 public static void Drop(){TerminateProcess(made.process,1);}
}
'@
try{
 $id=[MeguLitDesktopUser]::Create($env:MEGULIT_START_FILE,$env:MEGULIT_START_FOLDER)
 if(!$id){[Console]::Out.WriteLine('failed NO_SHELL');exit 3}
 [Console]::Out.WriteLine('created '+$id)
 if([Console]::In.ReadLine() -ne 'begin'){[MeguLitDesktopUser]::Drop();exit 4}
 [MeguLitDesktopUser]::Run()
 [Console]::Out.WriteLine('running')
}catch{
 $e=$_.Exception;while($e.InnerException){$e=$e.InnerException}
 [Console]::Out.WriteLine('failed '+$(if($e -is [ComponentModel.Win32Exception]){'WIN32_'+$e.NativeErrorCode}else{$e.GetType().Name}));exit 1
}`;
/* Add-Type compiles the class on every start: about a second, and 30 s and more on a loaded PC */
const TIMEOUT=60000;
/* {pid, begin()}: the program waits, suspended, for begin(). Throws when it could not be created; nothing runs then. */
function create(file,{cwd=path.dirname(file),env=process.env,timeout=TIMEOUT,start=spawn}={}){
 /* a test never starts this PC's own Anki, whichever way it is started */
 if(process.env.NODE_TEST_CONTEXT)require('../tools/no-real-anki.cjs').check('desktop-user',[file]);
 return new Promise((resolve,reject)=>{
  const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const helper=start(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',SCRIPT],
   {windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...env,MEGULIT_START_FILE:file,MEGULIT_START_FOLDER:cwd}});
  let text='',step=null;
  const next=()=>new Promise((yes,no)=>{step={yes,no};}),settle=(way,value)=>{const now=step;step=null;now?.[way](value);};
  const lost=reason=>settle('no',Error(reason));
  helper.stdin.on('error',()=>{});
  helper.once('error',error=>lost(error.code||'SPAWN'));
  helper.once('close',code=>lost('EXIT_'+code));
  helper.stdout.on('data',data=>{const lines=(text+data).split(/\r?\n/);text=lines.pop();for(const line of lines){if(line.startsWith('failed '))lost(line.slice(7));else if(/^(created \d+|running)$/.test(line))settle('yes',line);}});
  /* closing its input is the way to give up: the helper then ends what it created. Killing it would leave that suspended for good. */
  const wait=()=>{const timer=setTimeout(()=>{helper.stdin.end();lost('TIMEOUT');},timeout);return next().finally(()=>clearTimeout(timer));};
  wait().then(line=>resolve({pid:Number(line.slice(8)),
   begin(){const running=wait();helper.stdin.end('begin\n');return running.then(()=>{});},
   drop(){helper.stdin.end();}}),reject);
 });
}
module.exports={create};
