// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E215.4 (user): Anki has to be open for mining. MeguLit can find it, start it together with MeguLit, keep its window
// out of the taskbar, and close it again on exit. Only an Anki that MeguLit started is ever closed, and only through
// a normal WM_CLOSE to Anki's main window, so Anki saves its collection the normal way. Nothing is killed.
/* tests never start the Anki of the PC they run on (tools/no-real-anki.cjs); loaded before spawn is taken from child_process */
if(process.env.NODE_TEST_CONTEXT)require('../tools/no-real-anki.cjs');
const fs=require('node:fs'),path=require('node:path'),{spawn,execFile}=require('node:child_process');
const {Anki}=require('./anki.cjs'),explorer=require('./explorer.cjs'),desktopUser=require('./desktop-user.cjs');

const ankiFolder=root=>path.join(root,'Anki');
function candidates(configured,env=process.env){
 const roots=[env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs'),env.ProgramFiles,env['ProgramFiles(x86)'],env.ProgramW6432].filter(Boolean);
 // Anki 25.x installs the program itself under %LOCALAPPDATA%\AnkiProgramFiles\.venv (ankiw.exe has no console).
 const venv=env.LOCALAPPDATA?['ankiw.exe','anki.exe'].map(name=>path.join(env.LOCALAPPDATA,'AnkiProgramFiles','.venv','Scripts',name)):[];
 return [configured,...roots.map(folder=>path.join(folder,'Anki','anki.exe')),...venv].filter(Boolean);
}
/* a child process's output, asked without holding the thread: '' when it fails or times out */
const output=(file,args,{timeout,maxBuffer,env}={})=>new Promise(resolve=>execFile(file,args,{encoding:'utf8',windowsHide:true,timeout,...(maxBuffer?{maxBuffer}:{}),...(env?{env}:{})},(error,stdout)=>resolve(error?'':String(stdout||''))));
const isFile=file=>{try{return fs.statSync(file).isFile();}catch{return false;}};
const LINK_TARGET=['-NoProfile','-NonInteractive','-Command','[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;(New-Object -ComObject WScript.Shell).CreateShortcut($env:MEGULIT_LNK).TargetPath'];
const shellTarget=file=>require('node:child_process').execFileSync('powershell.exe',LINK_TARGET,{encoding:'utf8',windowsHide:true,timeout:10000,env:{...process.env,MEGULIT_LNK:file}}).replace(/^﻿/,'').trim();
// Target of a Windows shortcut (.lnk, MS-SHLLINK): the local base path stored in its LinkInfo. '' when unreadable.
// That path is often stored only in the ANSI code page; a non-ASCII one is read back through the Shell as UTF-8 (shell).
function shortcutTarget(file,shell=shellTarget){
 try{
  const b=fs.readFileSync(file);if(b.length<0x4c||b.readUInt32LE(0)!==0x4c)return '';
  const flags=b.readUInt32LE(0x14);let at=0x4c;if(flags&1)at+=2+b.readUInt16LE(at);if(!(flags&2))return '';
  const info=at,header=b.readUInt32LE(info+4),infoFlags=b.readUInt32LE(info+8);if(!(infoFlags&1))return '';
  const wide=offset=>{const start=info+offset;let end=start;while(end+1<b.length&&b.readUInt16LE(end))end+=2;return b.toString('utf16le',start,end);};
  if(header>=0x24)return wide(b.readUInt32LE(info+28))+wide(b.readUInt32LE(info+32));
  const narrow=offset=>{const start=info+offset;const end=b.indexOf(0,start);return b.subarray(start,end<0?b.length:end);},ansi=Buffer.concat([narrow(b.readUInt32LE(info+16)),narrow(b.readUInt32LE(info+24))]);
  /* a name outside the ANSI code page is stored as ? (en-US CI runner, Japanese folder): ask Windows for the Unicode target */
  if(!ansi.some(byte=>byte>0x7e||byte===0x3f))return ansi.toString('latin1');
  return shell(file);
 }catch{return '';}
}
async function shortcutTargetAsync(file){
 let ask='';const target=shortcutTarget(file,link=>{ask=link;return '';});
 return ask?(await output('powershell.exe',LINK_TARGET,{timeout:10000,env:{...process.env,MEGULIT_LNK:ask}})).replace(/^﻿/,'').trim():target;
}
// Cold detection (user: Anki installed outside C: was never found): when no default location has Anki, read where
// Windows says it was installed (uninstall entries and App Paths, per user and per machine), then the Start menu
// shortcut the installer made, then other drives' usual folders. Finally look in the current MeguLit folder.
// Anki's MSI may leave InstallLocation empty, and a copied Anki will have neither a registry entry nor a shortcut.
let coldHit;
/* what the cold look asks Windows: the registry keys (through reg.exe) and the Start menu shortcuts */
function coldQuestions(env){
 const B=String.fromCharCode(92),reg=path.join(env.WINDIR||['C:','Windows'].join(B),'System32','reg.exe'),keys=[],links=[];
 for(const key of [['HKCU','SOFTWARE'].join(B),['HKLM','SOFTWARE'].join(B),['HKLM','SOFTWARE','WOW6432Node'].join(B)])
  keys.push(key+['','Microsoft','Windows','CurrentVersion','Uninstall'].join(B),key+['','Microsoft','Windows','CurrentVersion','App Paths','anki.exe'].join(B));
 for(const menu of [env.APPDATA&&path.join(env.APPDATA,'Microsoft','Windows','Start Menu','Programs'),env.ProgramData&&path.join(env.ProgramData,'Microsoft','Windows','Start Menu','Programs')].filter(Boolean))
  links.push(path.join(menu,'Anki','Anki.lnk'),path.join(menu,'Anki.lnk'));
 return {reg,keys,links};
}
/* answers: the registry and shortcut answers already asked (coldCandidatesAsync); without them they are asked here, holding the thread */
function coldCandidates(env=process.env,root='',answers=null){
 const B=String.fromCharCode(92),{reg,keys,links}=coldQuestions(env),out=[];
 const query=answers?key=>answers.reg.get(key)||'':key=>{try{return require('node:child_process').execFileSync(reg,['query',key,'/s'],{encoding:'utf8',windowsHide:true,timeout:4000,maxBuffer:8<<20,stdio:['ignore','pipe','ignore']});}catch{return '';}};
 for(let i=0;i<keys.length;i+=2){
  for(const block of query(keys[i]).split(/\r?\n\r?\n/)){
   if(!/DisplayName\s+REG_SZ\s+Anki\b/i.test(block))continue;
   // The official MSI leaves InstallLocation empty and its UninstallString is "MsiExec.exe /X{...}": an empty value
   // must not take the next line, and only absolute folders are used.
   for(const m of block.matchAll(/(InstallLocation|DisplayIcon|UninstallString)[ \t]+REG_(?:EXPAND_)?SZ[ \t]+(\S[^\r\n]*)/gi)){let v=m[2].trim().replace(/,\d+$/,'').replace(/"/g,'');if(/^msiexec/i.test(path.basename(v.split(/\s+\//)[0])))continue;if(/\.exe$/i.test(v))v=path.dirname(v);if(path.isAbsolute(v))out.push(path.join(v,'anki.exe'),path.join(v,'ankiw.exe'));}
  }
  const app=query(keys[i+1]).match(/\(Default\)\s+REG_SZ\s+(.+)/i);if(app)out.push(app[1].trim().replace(/"/g,''));
 }
 for(const link of links){const target=answers?answers.links.get(link)||'':shortcutTarget(link);if(/\.exe$/i.test(target))out.push(target);}
 for(const drive of 'CDEFGH')out.push(drive+[':','Anki','anki.exe'].join(B),drive+[':','Program Files','Anki','anki.exe'].join(B),drive+[':','Apps','Anki','anki.exe'].join(B));
 if(env.USERPROFILE)out.push(path.join(env.USERPROFILE,'scoop','apps','anki','current','anki.exe'));
 if(root){
  const folder=ankiFolder(root);
  out.push(path.join(folder,'anki.exe'),path.join(folder,'ankiw.exe'));
 }
 return out;
}
/* 2026-12-13 (CI: a ui_state waited 10 s while the service started) the same cold look, its reg.exe and PowerShell questions asked
   without holding the thread: about 4 s on a desk PC, and Anki auto start and 重新连接 ask it on the service thread */
async function coldCandidatesAsync(env=process.env,root=''){
 const {reg,keys,links}=coldQuestions(env);
 const [regs,targets]=await Promise.all([Promise.all(keys.map(key=>output(reg,['query',key,'/s'],{timeout:4000,maxBuffer:8<<20}))),Promise.all(links.map(shortcutTargetAsync))]);
 return coldCandidates(env,root,{reg:new Map(keys.map((key,i)=>[key,regs[i]])),links:new Map(links.map((link,i)=>[link,targets[i]]))});
}
// Anki where it usually is: the configured path, the default folders, or where the last cold look found it.
function knownPlace(configured,env=process.env,exists=isFile){
 for(const file of candidates(configured,env))if(exists(file))return file;
 return coldHit&&exists(coldHit)?coldHit:'';
}
function pick(files,exists,root){
 const local=root?ankiFolder(root).toLowerCase():'';
 for(const file of files)if(exists(file)){
  // A manually placed copy belongs to this root and should not be cached across relocations.
  if(path.dirname(file).toLowerCase()!==local)coldHit=file;
  return file;
 }
 return '';
}
function find(configured,env=process.env,exists=isFile,root=''){
 if(process.platform==='darwin')return require('./macos/anki.cjs').findApp(configured,env);
 return knownPlace(configured,env,exists)||pick(coldCandidates(env,root),exists,root);
}
/* find, without holding the thread while the cold look asks Windows (AnkiProcess.find: auto start, 重新连接, 自动查找) */
async function locate(configured,env=process.env,root=''){
 if(process.platform==='darwin')return find(configured,env,undefined,root);
 return knownPlace(configured,env)||pick(await coldCandidatesAsync(env,root),isFile,root);
}
// AnkiConnect is an Anki add-on (code 2055492159). Without it MeguLit cannot add cards even when Anki is open.
function addonEntryExists(dir){try{return fs.statSync(path.join(dir,'__init__.py')).isFile();}catch{return false;}}
function ankiConnectInstalled(env=process.env){const config=process.platform==='darwin'?(env.HOME&&path.join(env.HOME,'Library','Application Support')):env.APPDATA;const base=config&&path.join(config,'Anki2','addons21');if(!base)return null;try{return fs.readdirSync(base).some(name=>(name==='2055492159'||/anki-?connect/i.test(name))&&addonEntryExists(path.join(base,name)));}catch{return null;}}
// Anki's main window is a Qt window titled "Anki" or "<profile> - Anki"; the 25.x launcher runs Anki in a child
// process, so windows are matched by title and class rather than by the spawned PID.
const WINDOWS=`
$mode=[string]($args[0])
if($mode -like 'owned:*'){
 $parts=$mode.Split(':')
 $rootId=[int]$parts[1]
 $hostProcess=Get-Process -Id ([int]$parts[2]) -ErrorAction SilentlyContinue
 $born=[DateTimeOffset]::FromUnixTimeMilliseconds([long]$parts[3]).UtcDateTime
 $spawned=[DateTimeOffset]::FromUnixTimeMilliseconds([long]$parts[4]).UtcDateTime
 $launcher=Get-Process -Id $rootId -ErrorAction SilentlyContinue
 if($launcher){
  if($launcher.StartTime.ToUniversalTime() -gt $spawned){return}
  try{[void]$launcher.Handle}catch{}
 }
}
Add-Type @'
using System;using System.Text;using System.Runtime.InteropServices;
public static class MeguLitAnkiWindows{
 delegate bool Proc(IntPtr h,IntPtr l);
 [DllImport("user32.dll")]static extern bool EnumWindows(Proc p,IntPtr l);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr h,int c);
 [DllImport("user32.dll")]static extern IntPtr GetWindow(IntPtr h,uint c);
 [DllImport("user32.dll")]static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
 // E215.10: this helper is started hidden, and Windows turns a process's first ShowWindow into its STARTUPINFO
 // SW_HIDE, so "show" used to hide Anki. SetWindowPos(SWP_SHOWWINDOW) is not subject to that rule.
 [DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int ht,uint flags);
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
 [DllImport("kernel32.dll")]static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]static extern bool AttachThreadInput(uint a,uint b,bool attach);
 [DllImport("user32.dll")]static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")]static extern void SwitchToThisWindow(IntPtr h,bool alt);
 [DllImport("user32.dll")]static extern void keybd_event(byte k,byte s,uint f,UIntPtr e);
 // Bring Anki's main window to the front (the Alt tap lets a background process take the foreground).
 public static bool Focus(){IntPtr found=IntPtr.Zero;EnumWindows((h,l)=>{if(GetWindow(h,4)!=IntPtr.Zero||!IsWindowVisible(h))return true;var t=new StringBuilder(256);GetWindowText(h,t,256);var c=new StringBuilder(128);GetClassName(h,c,128);string title=t.ToString();if(c.ToString().StartsWith("Qt")&&(title=="Anki"||title.EndsWith(" - Anki"))){found=h;return false;}return true;},IntPtr.Zero);return found!=IntPtr.Zero&&Front(found);}
 static bool Front(IntPtr found){SetWindowPos(found,IntPtr.Zero,0,0,0,0,0x0001|0x0002|0x0004|0x0040);keybd_event(0x12,0,0,UIntPtr.Zero);keybd_event(0x12,0,2,UIntPtr.Zero);if(!SetForegroundWindow(found)){uint pid;uint fg=GetWindowThreadProcessId(GetForegroundWindow(),out pid),me=GetCurrentThreadId();AttachThreadInput(me,fg,true);BringWindowToTop(found);SetForegroundWindow(found);AttachThreadInput(me,fg,false);if(GetForegroundWindow()!=found)SwitchToThisWindow(found,true);System.Threading.Thread.Sleep(150);}return GetForegroundWindow()==found;}
 // E451 (user, 2026-11-12: after closing MeguLit an Anki window came back that could not be clicked): every window
 // hidden here is recorded, because a modal dialog (sync progress, a prompt) hidden with Anki kept the main window
 // disabled once only the main window was shown again. Show restores the recorded dialog when Anki is blocked.
 [DllImport("user32.dll")]static extern bool IsWindowEnabled(IntPtr h);
 [DllImport("user32.dll")]static extern bool IsWindow(IntPtr h);
 static string Rec(){return System.IO.Path.Combine(System.IO.Path.GetTempPath(),"megulit-anki-hidden.txt");}
 static void Save(System.Collections.Generic.List<IntPtr> hs){if(hs.Count==0)return;try{var lines=new System.Collections.Generic.List<string>();foreach(var x in hs)lines.Add(x.ToInt64().ToString());System.IO.File.AppendAllLines(Rec(),lines);}catch{}}
 public static int RestoreBlocked(){var rec=new System.Collections.Generic.List<IntPtr>();try{foreach(var s in System.IO.File.ReadAllLines(Rec())){long v;if(long.TryParse(s,out v)&&!rec.Contains(new IntPtr(v)))rec.Add(new IntPtr(v));}System.IO.File.Delete(Rec());}catch{}
  int n=0;var mains=new System.Collections.Generic.List<IntPtr>();EnumWindows((h,l)=>{if(GetWindow(h,4)!=IntPtr.Zero||!IsWindowVisible(h))return true;var t=new StringBuilder(256);GetWindowText(h,t,256);var c=new StringBuilder(128);GetClassName(h,c,128);string title=t.ToString();if(c.ToString().StartsWith("Qt")&&(title=="Anki"||title.EndsWith(" - Anki")))mains.Add(h);return true;},IntPtr.Zero);
  foreach(var m in mains){if(IsWindowEnabled(m))continue;uint mp;GetWindowThreadProcessId(m,out mp);int before=n;
   for(int i=rec.Count-1;i>=0;i--){var h=rec[i];uint p;if(!IsWindow(h)||IsWindowVisible(h)||!IsWindowEnabled(h))continue;GetWindowThreadProcessId(h,out p);if(p!=mp)continue;SetWindowPos(h,IntPtr.Zero,0,0,0,0,0x0001|0x0002|0x0040);n++;}
   if(n==before&&!IsWindowEnabled(m))EnumWindows((h,l)=>{if(GetWindow(h,4)!=m||IsWindowVisible(h)||!IsWindowEnabled(h))return true;SetWindowPos(h,IntPtr.Zero,0,0,0,0,0x0001|0x0002|0x0040);n++;return true;},IntPtr.Zero);}
  return n;}
 // Snapshot parent PIDs once per second; the Anki launcher may delegate its Qt window to pythonw.
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
 struct ProcessEntry {
  public uint size,usage,pid; public UIntPtr heap; public uint module,threads,parent;
  public int priority; public uint flags;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string name;
 }
 [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint pid);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32First(IntPtr snap,ref ProcessEntry entry);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32Next(IntPtr snap,ref ProcessEntry entry);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 public static int[] Descendants(int[] roots){
  var known=new System.Collections.Generic.HashSet<int>(roots);
  var parents=new System.Collections.Generic.Dictionary<int,int>();
  var snap=CreateToolhelp32Snapshot(2,0);
  if(snap!=new IntPtr(-1)){
   try {
    var entry=new ProcessEntry();entry.size=(uint)Marshal.SizeOf(typeof(ProcessEntry));
    if(Process32First(snap,ref entry))do{parents[(int)entry.pid]=(int)entry.parent;}while(Process32Next(snap,ref entry));
   } finally {CloseHandle(snap);}
   int before;do{before=known.Count;foreach(var pair in parents)if(known.Contains(pair.Value))known.Add(pair.Key);}while(before!=known.Count);
  }
  var ids=new int[known.Count];known.CopyTo(ids);return ids;
 }
 // An Anki the user opens while MeguLit's is running: Anki is single-instance, so the new process only asks the first one
 // to come forward and exits. EnumProcesses (PIDs alone) is cheap to ask again and again; the process list and paths are
 // read only when a PID appeared. "ours" keeps the PIDs of exited launchers, so what they started is never the user's.
 [DllImport("psapi.dll")] static extern bool EnumProcesses([Out] int[] ids,int bytes,out int needed);
 [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,int pid);
 [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr p,out long created,out long exited,out long kernel,out long user);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p,uint flags,StringBuilder path,ref int size);
 [DllImport("kernel32.dll")] static extern bool ProcessIdToSessionId(int pid,out int session);
 static System.Collections.Generic.HashSet<int> last=new System.Collections.Generic.HashSet<int>(),ours=new System.Collections.Generic.HashSet<int>();
 static int[] pidBuffer=new int[4096];static long bornAt;static int session;
 public static void Ours(int[] pids,long born){ours.UnionWith(pids);bornAt=born;ProcessIdToSessionId(System.Diagnostics.Process.GetCurrentProcess().Id,out session);}
 static long Created(int pid,out string path){path="";var p=OpenProcess(0x1000,false,pid);if(p==IntPtr.Zero)return 0;try{long c,e,k,u;if(!GetProcessTimes(p,out c,out e,out k,out u))return 0;var s=new StringBuilder(1024);int n=s.Capacity;if(QueryFullProcessImageName(p,0,s,ref n))path=s.ToString();return c;}finally{CloseHandle(p);}}
 public static bool UserOpened(){
  int bytes;if(!EnumProcesses(pidBuffer,pidBuffer.Length*4,out bytes))return false;
  if(bytes==pidBuffer.Length*4){pidBuffer=new int[pidBuffer.Length*2];return UserOpened();}
  var now=new System.Collections.Generic.HashSet<int>();var fresh=new System.Collections.Generic.HashSet<int>();
  for(int i=0;i<bytes/4;i++){now.Add(pidBuffer[i]);if(!last.Contains(pidBuffer[i]))fresh.Add(pidBuffer[i]);}
  bool first=last.Count==0;last=now;if(fresh.Count==0)return false;
  if(!first)ours.ExceptWith(fresh); // a PID used again is another program
  var parents=new System.Collections.Generic.Dictionary<int,int>();var names=new System.Collections.Generic.Dictionary<int,string>();
  var snap=CreateToolhelp32Snapshot(2,0);if(snap==new IntPtr(-1))return false;
  try{var entry=new ProcessEntry();entry.size=(uint)Marshal.SizeOf(typeof(ProcessEntry));if(Process32First(snap,ref entry))do{parents[(int)entry.pid]=(int)entry.parent;names[(int)entry.pid]=entry.name;}while(Process32Next(snap,ref entry));}finally{CloseHandle(snap);}
  int before;do{before=ours.Count;foreach(var pid in fresh){int up;if(parents.TryGetValue(pid,out up)&&ours.Contains(up))ours.Add(pid);}}while(before!=ours.Count);
  foreach(var pid in fresh){
   int up,where;string name,path,none;if(ours.Contains(pid)||!names.TryGetValue(pid,out name)||!parents.TryGetValue(pid,out up))continue;
   bool anki=name.Equals("anki.exe",StringComparison.OrdinalIgnoreCase)||name.Equals("ankiw.exe",StringComparison.OrdinalIgnoreCase),python=name.StartsWith("python",StringComparison.OrdinalIgnoreCase);
   if(!anki&&!python||!ProcessIdToSessionId(pid,out where)||where!=session)continue;
   long created=Created(pid,out path);if(created<bornAt||!anki&&path.IndexOf("\\\\AnkiProgramFiles\\\\",StringComparison.OrdinalIgnoreCase)<0)continue;
   // Started by something already gone: it may be a step of MeguLit's own Anki that lived between two looks, not the user.
   if(!parents.ContainsKey(up)||Created(up,out none)>created)continue;
   return true;
  }
  return false;
 }
 // Give the user the Anki that was hidden: its main window, or, before a profile is open, the window Anki was showing.
 // False while Anki has no window yet; Anki then shows its own, as nothing hides it any more.
 public static bool Reveal(int[] ids,bool front){
  var set=new System.Collections.Generic.HashSet<uint>();foreach(var i in ids)set.Add((uint)i);
  var rec=new System.Collections.Generic.HashSet<long>();try{foreach(var s in System.IO.File.ReadAllLines(Rec())){long v;if(long.TryParse(s,out v))rec.Add(v);}}catch{}
  IntPtr shown=IntPtr.Zero,main=IntPtr.Zero,other=IntPtr.Zero;
  EnumWindows((h,l)=>{
   if(GetWindow(h,4)!=IntPtr.Zero)return true;uint p;GetWindowThreadProcessId(h,out p);if(!set.Contains(p))return true;
   var t=new StringBuilder(256);GetWindowText(h,t,256);var c=new StringBuilder(128);GetClassName(h,c,128);string title=t.ToString();if(!c.ToString().StartsWith("Qt")||title=="")return true;
   bool was=rec.Contains(h.ToInt64());
   if(title=="Anki"||title.EndsWith(" - Anki")){if(IsWindowVisible(h))shown=h;else if(was||title!="Anki")main=h;}
   else if(was&&!IsWindowVisible(h)&&IsWindowEnabled(h))other=h;
   return true;},IntPtr.Zero);
  var found=shown!=IntPtr.Zero?shown:main!=IntPtr.Zero?main:other;if(found==IntPtr.Zero)return false;Mend(found);
  if(IsIconic(found)){ShowWindow(found,9);if(IsIconic(found))ShowWindow(found,9);}
  SetWindowPos(found,IntPtr.Zero,0,0,0,0,0x0001|0x0002|0x0004|0x0010|0x0040);RestoreBlocked();if(front)Front(found);return true;
 }
 // Hide a window the moment it is shown. Looking every 50 ms left it on screen until the next look, and a window of a child
 // process (Anki 25.x draws in pythonw) for up to a second. Windows itself says when a window appears: these are its
 // accessibility events, sent to a thread of this helper; nothing is put into Anki, and no key or mouse input is seen.
 delegate void WinEvent(IntPtr hook,uint what,IntPtr h,int obj,int child,uint thread,uint time);
 [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint from,uint to,IntPtr module,WinEvent call,uint pid,uint thread,uint flags);
 [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr h; public uint what; public IntPtr w,l; public uint time; public int x,y; }
 [DllImport("user32.dll")] static extern int GetMessage(out Message m,IntPtr h,uint from,uint to);
 [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint which);
 static WinEvent onWindow;static bool hiding=true;static readonly object gate=new object();static long rootBorn;
 static System.Collections.Generic.Dictionary<int,long> tree=new System.Collections.Generic.Dictionary<int,long>(),others=new System.Collections.Generic.Dictionary<int,long>();
 // After this returns no window is hidden any more (false), or every new one is (true).
 public static void Hiding(bool on){lock(gate)hiding=on;if(on)return;IntPtr[] all;lock(veiled){all=new IntPtr[veiled.Count];veiled.CopyTo(all);}foreach(var h in all)Unveil(h);}
 // Hiding has to wait for Anki's thread, and that one is busy for 100 ms and more right after it shows the main window. But it makes
 // the window about half a second earlier, and answers in between: until the window is hidden it is fully transparent and has no
 // taskbar button. Both are taken back as soon as it is hidden, so what the user opens later is an ordinary window.
 [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h,int i);
 [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h,int i,int v);
 [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h,uint key,byte alpha,uint flags);
 [DllImport("user32.dll")] static extern bool GetLayeredWindowAttributes(IntPtr h,out uint key,out byte alpha,out uint flags);
 const int VEIL=0x80000|0x80; // WS_EX_LAYERED, WS_EX_TOOLWINDOW
 static System.Collections.Generic.HashSet<IntPtr> veiled=new System.Collections.Generic.HashSet<IntPtr>();
 static readonly object veil=new object();
 static void Veil(IntPtr h){lock(veil){lock(veiled)if(!veiled.Contains(h))return;SetWindowLong(h,-20,GetWindowLong(h,-20)|VEIL);SetLayeredWindowAttributes(h,0,0,2);}}
 static void Unveil(IntPtr h){lock(veiled)if(!veiled.Remove(h))return;lock(veil)Clear(h);}
 static void Clear(IntPtr h){int ex=GetWindowLong(h,-20);if((ex&VEIL)!=VEIL)return;SetLayeredWindowAttributes(h,0,255,2);SetWindowLong(h,-20,ex&~VEIL);}
 // A watch that was ended by force in that half second left the window transparent.
 static void Mend(IntPtr h){uint key,flags;byte alpha;if((GetWindowLong(h,-20)&VEIL)==VEIL&&GetLayeredWindowAttributes(h,out key,out alpha,out flags)&&(flags&2)!=0&&alpha==0)Clear(h);}
 static bool Framed(IntPtr h){var c=new StringBuilder(128);GetClassName(h,c,128);string name=c.ToString();int style=GetWindowLong(h,-16);return name.StartsWith("Qt")&&name.Contains("QWindow")&&(style&0x00C00000)==0x00C00000&&(style&0x50000000)==0&&(GetWindowLong(h,-20)&VEIL)==0;}
 // Processes the slower look found: a launcher that is gone by now may be the only link to them.
 public static void Known(int[] ids){string path;lock(gate)foreach(var id in ids){long created=Created(id,out path);if(created!=0)tree[id]=created;}}
 static bool Belongs(int pid){
  string path;long created=Created(pid,out path),was;if(created==0||created<rootBorn)return false;
  if(tree.TryGetValue(pid,out was)&&was==created)return true;if(others.TryGetValue(pid,out was)&&was==created)return false;
  var parents=new System.Collections.Generic.Dictionary<int,int>();var snap=CreateToolhelp32Snapshot(2,0);if(snap==new IntPtr(-1))return false;
  try{var entry=new ProcessEntry();entry.size=(uint)Marshal.SizeOf(typeof(ProcessEntry));if(Process32First(snap,ref entry))do{parents[(int)entry.pid]=(int)entry.parent;}while(Process32Next(snap,ref entry));}finally{CloseHandle(snap);}
  bool yes=false;int at=pid,up;long child=created;
  for(int i=0;i<64&&parents.TryGetValue(at,out up)&&up>4;i++){
   long born=Created(up,out path);
   // a parent that is gone is known by its PID alone; one that is younger than its child only has that PID again
   if(tree.TryGetValue(up,out was)&&was<=child&&(born==0||born==was||born>child)){yes=true;break;}
   if(born==0||born>child)break;
   at=up;child=born;
  }
  (yes?tree:others)[pid]=created;return yes;
 }
 static void OnWindow(IntPtr hook,uint what,IntPtr h,int obj,int child,uint thread,uint time){
  if(obj!=0||child!=0||what==0x8001||h==IntPtr.Zero)return;
  try{lock(gate){
   if(!hiding)return;uint pid;if(GetWindowThreadProcessId(h,out pid)==0||!Belongs((int)pid)||GetAncestor(h,2)!=h)return;
   if(what==0x8000){if(Framed(h)){lock(veiled)veiled.Add(h);System.Threading.ThreadPool.QueueUserWorkItem(_=>Veil(h));}return;}
   ShowWindow(h,0);System.Threading.ThreadPool.QueueUserWorkItem(_=>Unveil(h));
   Save(new System.Collections.Generic.List<IntPtr>{h});
  }}catch{}
 }
 public static bool Watch(int root,long born){
  string path;rootBorn=born;tree[root]=Math.Max(born,Created(root,out path));bool on=false;var ready=new System.Threading.ManualResetEvent(false);
  var thread=new System.Threading.Thread(()=>{
   onWindow=OnWindow;OnWindow(IntPtr.Zero,0x8002,GetForegroundWindow(),0,0,0,0); // compiled before the first window comes
   on=SetWinEventHook(0x8000,0x8002,IntPtr.Zero,onWindow,0,0,2)!=IntPtr.Zero;ready.Set();Message m;while(on&&GetMessage(out m,IntPtr.Zero,0,0)>0){}
  });
  thread.IsBackground=true;thread.Priority=System.Threading.ThreadPriority.Highest;thread.Start();ready.WaitOne();return on;
 }
 public static int HidePids(int[] ids){var set=new System.Collections.Generic.HashSet<uint>();foreach(var i in ids)set.Add((uint)i);int k=0;var hid=new System.Collections.Generic.List<IntPtr>();EnumWindows((h,l)=>{if(!IsWindowVisible(h))return true;uint p;GetWindowThreadProcessId(h,out p);if(set.Contains(p)){ShowWindow(h,0);hid.Add(h);k++;}return true;},IntPtr.Zero);Save(hid);return k;}
 public static int Apply(string mode){if(mode=="hideall"){var pids=new System.Collections.Generic.HashSet<uint>();EnumWindows((h,l)=>{var t=new StringBuilder(256);GetWindowText(h,t,256);var c=new StringBuilder(128);GetClassName(h,c,128);string title=t.ToString();if(c.ToString().StartsWith("Qt")&&(title=="Anki"||title.EndsWith(" - Anki"))){uint p;GetWindowThreadProcessId(h,out p);pids.Add(p);}return true;},IntPtr.Zero);int k=0;var hid=new System.Collections.Generic.List<IntPtr>();EnumWindows((h,l)=>{if(!IsWindowVisible(h))return true;uint p;GetWindowThreadProcessId(h,out p);if(pids.Contains(p)){ShowWindow(h,0);hid.Add(h);k++;}return true;},IntPtr.Zero);Save(hid);return k;}bool mini=mode=="mini",show=mode=="show"||mini,close=mode=="close";if(!show&&!close&&mode!="hide")return 0;int n=0;EnumWindows((h,l)=>{if(GetWindow(h,4)!=IntPtr.Zero)return true;if(!close&&IsWindowVisible(h)==show)return true;var t=new StringBuilder(256);GetWindowText(h,t,256);var c=new StringBuilder(128);GetClassName(h,c,128);string title=t.ToString();if(!c.ToString().StartsWith("Qt"))return true;if(title!="Anki"&&!title.EndsWith(" - Anki"))return true;if(show)Mend(h);if(close)PostMessage(h,0x0010,IntPtr.Zero,IntPtr.Zero);else if(mini){ShowWindow(h,7);if(!IsIconic(h))ShowWindow(h,7);}else if(show)SetWindowPos(h,IntPtr.Zero,0,0,0,0,0x0001|0x0002|0x0004|0x0010|0x0040);else ShowWindow(h,0);n++;return true;},IntPtr.Zero);if(show)RestoreBlocked();return n;}
}
'@
if($mode -like 'owned:*'){
 # Add-Type compiles the class above on every start; on a loaded machine that alone took 30-50 s (CI 12-04/12-05).
 # "ready": windows are watched from now on. Anki, created suspended, runs only after it (AnkiProcess.start).
 if(![MeguLitAnkiWindows]::Watch($rootId,$born.ToFileTimeUtc())){[Console]::Out.WriteLine('unhooked')}
 [Console]::Out.WriteLine('ready')
 $tracked=@{}
 if($launcher){$tracked[$rootId]=$launcher}
 $tick=0
 # MeguLit says show / hide on stdin; the watch itself goes on, so an Anki the user opens later is still noticed.
 $orders=New-Object IO.StreamReader([Console]::OpenStandardInput())
 $order=$orders.ReadLineAsync()
 $shown=$false;$taken=$false
 [MeguLitAnkiWindows]::Ours([int[]]@($rootId,[int]$parts[2]),$born.ToFileTimeUtc())
 do{
  if(!$taken -and (!$hostProcess -or $hostProcess.HasExited)){break}
  $reveal=$false
  while($order -and $order.IsCompleted){
   $line=$null;try{$line=$order.Result}catch{}
   if($null -eq $line){$order=$null;break}
   $shown=$line -eq 'show';$reveal=$shown
   [MeguLitAnkiWindows]::Hiding(!$shown -and !$taken)
   $order=$orders.ReadLineAsync()
  }
  # Python and Qt take a second Anki far longer to start than the 150 ms between these looks.
  if(!$taken -and $tick % 3 -eq 0 -and [MeguLitAnkiWindows]::UserOpened()){$taken=$true;[MeguLitAnkiWindows]::Hiding($false);[Console]::Out.WriteLine('taken')}
  if($tick % 20 -eq 0 -or !@($tracked.Values | Where-Object {!$_.HasExited}).Count){
   # A short-lived launcher may have exited before Add-Type finished. Its surviving
   # child still records that parent PID. Retained process handles prevent PID reuse.
   $roots=if($tick -eq 0){@($rootId)}else{@($tracked.Keys)}
   if(!$roots){break}
   $ids=[MeguLitAnkiWindows]::Descendants([int[]]$roots)
   foreach($id in $ids){
    if($tracked.ContainsKey($id) -or ($id -eq $rootId -and !$launcher)){continue}
    $candidate=Get-Process -Id $id -ErrorAction SilentlyContinue
    if($candidate){
     try{
      [void]$candidate.Handle
      if($candidate.StartTime.ToUniversalTime() -ge $born){$tracked[$id]=$candidate}
     }catch{}
    }
   }
   foreach($id in @($tracked.Keys)){if($tracked[$id].HasExited){$tracked.Remove($id)}}
   [MeguLitAnkiWindows]::Known([int[]]@($tracked.Keys))
  }
  if($tracked.Count){
   if($taken){if([MeguLitAnkiWindows]::Reveal([int[]]@($tracked.Keys),$true)){break}}
   elseif($reveal){[void][MeguLitAnkiWindows]::Reveal([int[]]@($tracked.Keys),$false)}
   elseif(!$shown){[void][MeguLitAnkiWindows]::HidePids([int[]]@($tracked.Keys))}
  }
  Start-Sleep -Milliseconds 50
  $tick++
 }while($tracked.Count)
 [MeguLitAnkiWindows]::Hiding($false)
}elseif($mode -like 'keys:*'){[void][MeguLitAnkiWindows]::Apply('show');if([MeguLitAnkiWindows]::Focus()){Start-Sleep -Milliseconds 350;Add-Type -AssemblyName System.Windows.Forms;$k=$mode.Substring(5);if($k){[System.Windows.Forms.SendKeys]::SendWait($k)};1}else{0}}else{[MeguLitAnkiWindows]::Apply($mode)}`;
// Who listens on AnkiConnect's port (user, 2026-11-09: another program on 8765 answered instead of AnkiConnect and
// "reconnect" could never succeed). Returns [{pid,name,path}] from the OS; read-only.
const LISTENERS=`$p=[int]$args[0];$ids=@(Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue|ForEach-Object{$_.OwningProcess}|Sort-Object -Unique);foreach($i in $ids){$x=Get-Process -Id $i -ErrorAction SilentlyContinue;if($x){[string]$i+[char]9+$x.ProcessName+[char]9+$x.Path}}`;
function listeners(port){
 return new Promise(resolve=>{execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','& {'+LISTENERS+'} '+Number(port)],{windowsHide:true,timeout:20000},(error,stdout)=>{
  if(error)return resolve([]);resolve(String(stdout).split(/\r?\n/).filter(Boolean).map(line=>{const [pid,name,file]=line.split('\t');return {pid:Number(pid),name:name||'',path:file||''};}).filter(x=>x.pid>4));});});
}
// Anki itself: anki.exe / ankiw.exe, or the Python of Anki 25.x's own venv (%LOCALAPPDATA%\AnkiProgramFiles).
function isAnki(proc){return /^ankiw?$/i.test(proc.name)||/[\\/]AnkiProgramFiles[\\/]|[\\/]Anki[\\/]/i.test(proc.path||'');}
function portOf(url){try{const u=new URL(url||'http://127.0.0.1:8765');return Number(u.port)||(u.protocol==='https:'?443:80);}catch{return 8765;}}
function kill(pid){try{process.kill(pid);return true;}catch{return false;}}
function windows(mode){
 return new Promise(resolve=>{execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command','& {'+WINDOWS+'} '+"'"+String(mode).replace(/'/g,"''")+"'"],{windowsHide:true,timeout:20000},(error,stdout)=>resolve(error?0:Number(String(stdout).trim())||0));});
}
/* the watch compiles its class on every start: about a second, and 30-50 s on a loaded PC (CI 12-04/12-05) */
const WATCH_TIMEOUT=60000;
class AnkiProcess{
 constructor({root='',config,log=()=>{},anki=new Anki(),windowControl=windows,portOwners=listeners,killer=kill,running=ankiRunning,ankiPids=ankiProcesses,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),spawner=spawn,/* whoever hands in a spawner decides how Anki starts */desktopStart=spawner===spawn?desktopUser.create:null,elevated=explorer.elevated,watcher=null,now=Date.now,onHandedOver=()=>{}}={}){this.portOwners=portOwners;this.killer=killer;this.running=running;this.ankiPids=ankiPids;this.wait=wait;this.windows=windowControl;this.spawner=spawner;this.desktopStart=desktopStart;this.elevated=elevated;this.watcherFactory=watcher;this.now=now;this.root=root;this.config=config;this.log=log;this.anki=anki;this.started=false;this.hidden=false;this.starting=null;this.startGen=0;
  /* handedOver: the user opened Anki themselves and it is theirs now. review: the Anki review going on in MeguLit ({deck}), or null */
  this.handedOver=false;this.review=null;this.onHandedOver=onHandedOver;}
 /* MeguLit usually runs as administrator. Anki must not: the user's own Anki could not reach it (core/desktop-user.cjs).
    null: MeguLit has ordinary rights itself, or this desktop has no user to start it as; then it is started the plain way. */
 async asDesktopUser(exe){
  if(!this.desktopStart||!await this.elevated())return null;
  try{return await this.desktopStart(exe);}
  catch(error){this.log('[MeguLit] could not start Anki as the desktop user ('+error.message+'); starting it as administrator');return null;}
 }
 async online(){try{await this.anki.call(this.config(),'version');return true;}catch{return false;}}
 find(){return locate(this.config().ankiPath,process.env,this.root);}
 stopWatch(){this.watcher?.kill?.();this.watcher=null;}
 tellWatch(order){try{this.watcher?.stdin?.write?.(order+'\n');}catch{}}
 /* The user opened Anki while MeguLit's was running in the background. The window watch shows it; from here on it is an Anki the
    user opened: never hidden again, never closed when MeguLit ends. hidden stays set until the watch has shown the window, so a
    MeguLit that ends in between still shows it. */
 handOver(){
  if(this.handedOver)return;
  this.started=false;this.handedOver=true;
  this.log('[MeguLit] the user opened Anki; it is no longer hidden or closed by MeguLit');
  try{this.onHandedOver();}catch{}
 }
 async start({source='launch'}={}){
  // A service start is always hidden, including callers with pre-existing preferences.
  const pending=this.starting;
  if(pending)return pending;
  const gen=++this.startGen;
  let hideStarted=false;
  const task=(async()=>{
   const isOnline=await this.online();
   if(gen!==this.startGen)throw Error('ANKI_OFFLINE');
   if(isOnline){
    if(this.started&&this.hidden)await this.hideOwned();
    return {running:true,started:false};
   }
   const alreadyRunning=!!await this.running();
   const exe=alreadyRunning?'':await this.find();
   /* both asks above take seconds: a stop() or repair() made meanwhile has taken over, and this start must not start Anki too */
   if(gen!==this.startGen)throw Error('ANKI_OFFLINE');
   if(!alreadyRunning&&!exe)throw Error('ANKI_EXECUTABLE_MISSING');
   if(!alreadyRunning){
    hideStarted=true;this.hidden=true;this.handedOver=false;this.review=null;
    const created=Date.now()-1,desktop=await this.asDesktopUser(exe);
    if(gen!==this.startGen){desktop?.drop();throw Error('ANKI_OFFLINE');}
    await new Promise((resolve,reject)=>{
     let child;
     const born=Date.now()-1;
     if(desktop){
      /* Anki has not run yet: it does once its windows are watched, so none of them is ever seen */
      this.watchOwned(desktop.pid,created).then(()=>{
       if(gen!==this.startGen){desktop.drop();throw Error('ANKI_OFFLINE');}
       this.hidden=true;return desktop.begin();
      }).then(resolve,reject);return;
     }
     try{child=this.spawner(exe,[],{cwd:path.dirname(exe),detached:true,stdio:'ignore',windowsHide:true});}catch(err){reject(err);return;}
     this.watchOwned(child.pid,born);
     let settled=false;
     const done=fn=>v=>{if(settled)return;settled=true;fn(v);};
     if(typeof child?.once==='function'){
      child.once('error',done(reject));
      child.once('spawn',done(()=>{child.unref?.();resolve();}));
     }else{child?.unref?.();done(resolve)();}
    }).catch(err=>{if(gen===this.startGen){this.stopWatch();this.hidden=false;}throw err;});
    this.started=true;this.log('[MeguLit] started Anki hidden ('+source+(desktop?', as the desktop user':'')+')');
   }else this.log('[MeguLit] Anki already running; waiting for AnkiConnect (its window is left alone)');
   /* v1.1.5: a cold Anki syncs and loads add-ons before AnkiConnect answers; 45 s was often too short, so wait up to 90 s */
   for(let i=0;i<120;i++){
    await this.wait(750);
    const up=await this.online();
    if(gen!==this.startGen)throw Error('ANKI_OFFLINE');
    if(up){
     if(hideStarted)await this.hideOwned();
     return {running:true,started:!alreadyRunning};
    }
    if(hideStarted&&this.hidden&&i%2===0)await this.hideOwned();
   }
   if(gen===this.startGen&&hideStarted&&this.hidden)await this.hideOwned();
   throw Error('ANKI_OFFLINE');
  })().finally(()=>{if(this.starting===task)this.starting=null;});
  this.starting=task;
  return task;
 }
 // "Reconnect" that actually reconnects (user, 2026-11-09): close whatever else holds AnkiConnect's port, and when
 // AnkiConnect still does not answer, close Anki normally and start it cold so the add-on binds the port again.
 // Only programs listening on that port are touched; MeguLit itself never is.
 async repair(){
  if(await this.online())return {running:true,repaired:false};
  const port=portOf(this.config().ankiUrl),owners=(await this.portOwners(port)).filter(p=>p.pid!==process.pid);
  const others=owners.filter(p=>!isAnki(p)),killed=[];
  for(const p of others)if(this.killer(p.pid)){killed.push(p.name||String(p.pid));this.log('[MeguLit] closed '+(p.name||p.pid)+' (pid '+p.pid+') holding AnkiConnect port '+port);}
  if(killed.length){for(let i=0;i<8;i++){await this.wait(500);if(await this.online())return {running:true,repaired:true,killed};}}
  // Cold start: a running Anki whose AnkiConnect failed to bind (or hangs) is closed the normal way first.
  const anki=(await this.portOwners(port)).some(isAnki)||await this.running();
  if(anki&&!this.started)throw Error('ANKI_CLOSE_REQUIRED');
  this.startGen++;this.starting=null;
  if(anki){
   await this.windows('close');
   for(let i=0;i<30&&await this.running();i++)await this.wait(500);
   if(await this.running()){
    await this.show();
    this.log('[MeguLit] Anki did not close for a cold restart; shown for user');
    throw Error('ANKI_CLOSE_REQUIRED');
   }
  }
  const result=await this.start({source:'repair'});return {...result,repaired:true,killed,restarted:anki};
 }
 async hideOwned(){
  if(this.watcher&&this.windows===windows)return;
  if(this.started&&this.hidden)return this.hide();
 }
 async hide(){const n=await this.windows('hideall');if(n){this.hidden=true;if(this.started)this.tellWatch('hide');}return n;}
 /* AnkiConnect's review actions can bring a hidden Anki's main window back; MeguLit's own hidden Anki is hidden again */
 rehide(){if(!this.started||!this.hidden)return Promise.resolve(0);return this.hideOwned().catch(()=>0);}
 /* 重新连接 (owner, 2026-11-28): start Anki in the background when it is not running, wait about 10 s for AnkiConnect and
    say exactly why when it does not come: no Anki, no AnkiConnect, its port held by another program, or a timeout */
 async reconnect({timeout=10000,installed=ankiConnectInstalled}={}){
  if(await this.online())return {connected:true,started:false};
  const deadline=this.now()+timeout,running=!!await this.running();
  if(!running&&!await this.find())throw Error('ANKI_EXECUTABLE_MISSING');
  if(installed()===false)throw Error('ANKI_CONNECT_MISSING');
  const port=portOf(this.config().ankiUrl),owners=await Promise.resolve(this.portOwners(port)).catch(()=>[]);
  if((owners||[]).some(p=>p.pid!==process.pid&&!isAnki(p)))throw Error('ANKI_PORT_TAKEN');
  if(!running)this.start({source:'reconnect'}).catch(error=>this.log('[MeguLit] Anki reconnect start failed '+error.message));
  while(this.now()<deadline){await this.wait(500);if(await this.online())return {connected:true,started:!running};}
  throw Error('ANKI_RECONNECT_TIMEOUT');
 }
 // Track the Qt process tree until it exits or the user opens Anki themselves.
 // Resolves once windows are watched, or once it is certain they will not be (logged): Anki starts either way.
 watchOwned(pid,born=Date.now()-1){
  this.stopWatch();
  if(this.watcherFactory){this.watcher=this.watcherFactory(null,pid,()=>this.handOver());return Promise.resolve(this.watcher?.ready);}
  if(!Number.isInteger(pid)||pid<=0)return Promise.resolve();
  let watching,timer;const ready=new Promise(resolve=>{watching=why=>{if(!watching)return;watching=null;clearTimeout(timer);if(why)this.log('[MeguLit] Anki windows are not watched yet ('+why+')');resolve();};});
  timer=setTimeout(()=>watching?.('TIMEOUT'),WATCH_TIMEOUT);timer.unref?.();
  const watcher=execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',
   '& {'+WINDOWS+'} '+ "'owned:"+pid+":"+process.pid+":"+born+":"+(Date.now()+1)+"'"],{windowsHide:true},error=>{
   watching?.(this.watcher===watcher?'EXIT':'');
   if(this.watcher!==watcher)return;
   this.watcher=null;
   if(error){this.log('[MeguLit] Anki window watcher failed');return;}
   this.started=false;this.hidden=false;
  });
  this.watcher=watcher;
  watcher.stdin?.on('error',()=>{});
  let text='';watcher.stdout?.on('data',chunk=>{
   const lines=(text+chunk).split(/\r?\n/);text=lines.pop();
   if(lines.includes('unhooked'))this.log('[MeguLit] Anki window events are not available; its windows are looked for instead');
   if(lines.includes('ready'))watching?.('');
   if(this.watcher===watcher&&lines.includes('taken'))this.handOver();
  });
  return ready;
 }
 async show(){this.tellWatch('show');this.hidden=false;return this.windows('show');}
 // E215.7 (user): open Anki's own add-on manager / deck options / custom study in its native window. AnkiConnect has
 // no action for those dialogs, so Anki is shown, focused and sent its own shortcut (Ctrl+Shift+A add-ons; on a deck's
 // overview O options, C custom study). If focusing fails, Anki is still shown on that deck for a click.
 async open(target,deck=''){
  if(!await this.online()){
   // The user explicitly asked for Anki; allow them to dismiss a blocking profile dialog.
   if(!this.started||!this.hidden)throw Error('ANKI_OFFLINE');
   await this.show();return {opened:true,focused:false,shortcut:'overview'};
  }
  const c=this.config();const main=target==='addons'||target==='sync';if(!deck&&!main)deck=c.ankiDeck;if(deck&&!main)await this.anki.call(c,'guiDeckOverview',{name:deck});else if(main)await this.anki.call(c,'guiDeckBrowser').catch(()=>{});
  const keys={addons:'^+a',options:'o',custom:'c',sync:'y',overview:''}[target];if(keys===undefined)throw Error('ANKI_INVALID_TARGET');
  // E215.9: a background helper may not take the foreground, so MeguLit's own window process (in front after the
  // click) focuses Anki and presses the shortcut; this only makes sure Anki's window is shown.
  await this.show();return {opened:true,focused:false,shortcut:target};
 }
 async auto(){const c=this.config();if(!c.ankiAutoStart)return {skipped:true};try{return await this.start({source:'auto'});}catch(error){this.log('[MeguLit] Anki auto start failed '+error.message);return {error:error.message};}}
 // E215.6: AnkiConnect's guiExitAnki answered but Anki kept running hidden (its timer is not kept alive), and the
 // user could not open Anki afterwards. Closing now posts WM_CLOSE to Anki's main window, the same as its close
 // button, so Anki saves and exits normally; an Anki that stays open is always shown again.
 async stop(){
  this.startGen++;this.starting=null;
  const owned=this.started,close=owned&&this.config().ankiAutoClose;this.started=false;

  try{
   if(!close){if(this.hidden||owned&&this.config().ankiHidden)await this.show();else this.stopWatch();return {closed:false};}
   const quiet=this.hidden||this.config().ankiHidden;const sent=await this.windows('close');
   const deadline=this.now()+4500;
   for(let i=0;i<40&&this.now()<deadline&&(await this.online()||await this.running());i++){if(quiet&&this.hidden&&!this.watcher)await this.windows('hideall');await this.wait(400);}
   this.hidden=false;
   if(await this.online()||await this.running()){await this.show();this.log('[MeguLit] Anki did not close; shown again');return {closed:false};}
   this.log('[MeguLit] closed Anki started by MeguLit (windows='+sent+')');return {closed:true};
  }catch(error){this.log('[MeguLit] Anki close failed '+error.message);try{await this.show();}catch{this.stopWatch();}return {closed:false};}
  finally{this.stopWatch();}
 }
}
// One-click AnkiConnect (user, 2026-11-08: most "Anki will not connect" reports were a missing add-on). Downloads the
// add-on from AnkiWeb (its official channel), checks it really is the AnkiConnect package, and unpacks it into
// Anki's add-on folder under its AnkiWeb code. Anki must be closed so it does not overwrite the folder; an existing
// install is never replaced.
const ANKICONNECT_CODE='2055492159';
/* 2026-12-13 (CI: a ui_state waited 10 s while the library scanned) asked without holding the thread: Anki auto start runs this
   on the service thread 1.5 s after the service starts, and the PowerShell and tasklist it runs took 10 s and more on a busy PC,
   while every page request (a settings save, the 游戏内面板 preview) waited behind it. */
async function ankiRunning(){if((await ankiProcesses()).length)return true;return /^"?(anki|ankiw)\.exe"?,/im.test(await output('tasklist',['/fo','csv','/nh'],{timeout:5000}));}
// Anki 25.x runs as pythonw.exe from its own venv, which tasklist names only "pythonw.exe"; find those by path.
async function ankiProcesses(){const out=await output('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Get-Process -ErrorAction SilentlyContinue|Where-Object{$_.Path -and ($_.ProcessName -match '^ankiw?$' -or $_.Path -match 'AnkiProgramFiles')}|ForEach-Object{$_.Id}"],{timeout:15000});return out.split(/\r?\n/).map(Number).filter(n=>n>4);}
// locate: the Anki program MeguLit can find (the configured path first). Without Anki2 that tells "never started"
// from "not installed", which needs a different hint.
/* fresh: Anki was just installed and has not started yet (one-click install): the add-on goes in before its first start,
   which loads it, instead of failing with ANKI_NEVER_STARTED */
async function installAnkiConnect(env=process.env,{locate=()=>find('',env),fresh=false,running=ankiRunning,fetcher=fetch,extract=(zip,out)=>require('node:child_process').execFileSync(path.join(env.WINDIR||'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command','Expand-Archive -LiteralPath $env:MEGULIT_ZIP -DestinationPath $env:MEGULIT_OUT -Force'],{windowsHide:true,timeout:60000,env:{...env,MEGULIT_ZIP:zip,MEGULIT_OUT:out}})}={}){
 if(process.platform==='darwin'){if(ankiConnectInstalled(env))return {installed:true,already:true};throw Error('ANKI_CONNECT_MISSING');}
 if(!env.APPDATA)throw Error('ANKI_ADDON_FOLDER_MISSING');
 const base=path.join(env.APPDATA,'Anki2','addons21'),target=path.join(base,ANKICONNECT_CODE);
 if(ankiConnectInstalled(env))return {installed:true,already:true};
 if(!fs.existsSync(path.join(env.APPDATA,'Anki2'))){if(!await locate())throw Error('ANKI_NOT_INSTALLED');if(!fresh)throw Error('ANKI_NEVER_STARTED');}
 if(await running())throw Error('ANKI_RUNNING');
 let response,bytes;
 try{
  response=await fetcher('https://ankiweb.net/shared/download/'+ANKICONNECT_CODE+'?v=2.1&p=250900',{redirect:'follow',signal:AbortSignal.timeout(60000),headers:{'User-Agent':'MeguLit'}});
  if(!response.ok)throw Error('HTTP '+response.status);
  bytes=Buffer.from(await response.arrayBuffer());
 }catch(error){throw Error('ANKICONNECT_DOWNLOAD_FAILED: '+(error?.message||error));}
 if(bytes.length<4096||bytes.length>5<<20||bytes.readUInt32LE(0)!==0x04034b50)throw Error('ANKICONNECT_DOWNLOAD_FAILED: not an add-on package');
 const work=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'megulit-ankiconnect-')),zip=path.join(work,'addon.zip'),out=path.join(work,'addon');
 let staging='';
 try{
  fs.writeFileSync(zip,bytes);
  try{extract(zip,out);}catch(error){throw Error('ANKICONNECT_INSTALL_FAILED: '+(error?.message||error));}
  const init=path.join(out,'__init__.py'),cfg=path.join(out,'config.json');if(!fs.existsSync(init)||!fs.existsSync(cfg)||!/AnkiConnect|anki_connect|web\.WebServer|webBindAddress/i.test(fs.readFileSync(init,'utf8')+fs.readFileSync(cfg,'utf8')))throw Error('ANKICONNECT_DOWNLOAD_FAILED: unexpected package');
  fs.mkdirSync(base,{recursive:true});
  staging=fs.mkdtempSync(path.join(base,'.megulit-addon-'));
  fs.cpSync(out,staging,{recursive:true,force:true});
  if(ankiConnectInstalled(env))return {installed:true,already:true};
  if(await running())throw Error('ANKI_RUNNING');
  const existing=fs.lstatSync(target,{throwIfNoEntry:false});
  if(existing){
   if(addonEntryExists(target))return {installed:true,already:true};
   if(existing.isDirectory()&&!existing.isSymbolicLink())fs.rmSync(target,{recursive:true,force:true});
   else throw Error('ANKICONNECT_INSTALL_FAILED: target exists');
  }
  try{
   fs.renameSync(staging,target);
   staging='';
  }catch(error){
   if(ankiConnectInstalled(env))return {installed:true,already:true};
   throw error;
  }
  return {installed:true,path:target};
 }finally{fs.rmSync(work,{recursive:true,force:true});if(staging)fs.rmSync(staging,{recursive:true,force:true});}
}
module.exports={AnkiProcess,find,locate,candidates,ankiFolder,coldCandidates,shortcutTarget,ankiConnectInstalled,installAnkiConnect,ankiRunning,windows,listeners,isAnki,portOf};
