// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The bridge's key watch as it is (native/ReaderPointerGate.cs, compiled here), with Windows' part played: which key is down, which window is in front.
   No key is pressed, no hook installed, no window shown. keyboard({card}, {key, ms, front}…): each key held for ms, one after the other, with the game
   in front or the overlay; what reached the reader page. MEGULIT_BRIDGE_SOURCES: another version's native folder. */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {Reader}=require('../../services/reader.cjs');
const native=process.env.MEGULIT_BRIDGE_SOURCES||path.join(__dirname,'..','..','native');
const csc=['Framework64','Framework'].map(d=>path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET',d,'v4.0.30319','csc.exe')).find(f=>fs.existsSync(f));
const WINDOWS={GetForegroundWindow:'return Desk.Front;',GetAncestor:'return window;',GetAsyncKeyState:'return key==Desk.Key?unchecked((short)0x8000):(short)0;',GetTickCount:'return (uint)Environment.TickCount;'};
const PROBE=`using System;using System.Runtime.InteropServices;using System.Threading;
static class GalWindowBridge{[StructLayout(LayoutKind.Sequential)] public struct Rect{public int Left,Top,Right,Bottom;public Rect(int l,int t,int r,int b){Left=l;Top=t;Right=r;Bottom=b;}}
 internal static int MenuScrollPending;internal static bool PointerGateOn(bool translation,bool menuOpen,bool overlay,bool shown){return translation&&overlay&&shown;}}
static class Desk{internal static readonly IntPtr Overlay=new IntPtr(5),Game=new IntPtr(7);internal static volatile int Key;static long front=7;internal static IntPtr Front{get{return new IntPtr(Interlocked.Read(ref front));}set{Interlocked.Exchange(ref front,value.ToInt64());}}}
static class Probe{static int Main(string[] args){
 var json=new System.Web.Script.Serialization.JavaScriptSerializer();
 var gate=new ReaderPointerGate(o=>{lock(json){Console.WriteLine(json.Serialize(o));}});var client=new GalWindowBridge.Rect(0,0,1280,720);
 gate.Current=new ReaderPointerGate.Context(Desk.Overlay,Desk.Game,client,args[0]=="card",new GalWindowBridge.Rect[0]);Thread.Sleep(80);
 for(int i=1;i<args.Length;i++){var k=args[i].Split(',');Desk.Front=k[2]=="overlay"?Desk.Overlay:Desk.Game;Thread.Sleep(40);Desk.Key=int.Parse(k[0]);Thread.Sleep(int.Parse(k[1]));Desk.Key=0;Thread.Sleep(80);}
 return 0;}}`;
let exe=null;
function build(){
 if(exe)return exe;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-keyboard-'));process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
 const gate=fs.readFileSync(path.join(native,'ReaderPointerGate.cs'),'utf8').replace(/\[DllImport\([^\]]*\)\]\s*static extern ([\w.]+) (\w+)\(([^)]*)\);/g,(all,type,name,params)=>{
  const out=[...params.matchAll(/\bout (\S+) (\w+)/g)].map(m=>m[2]+'=new '+m[1]+'();').join('');
  return 'static '+type+' '+name+'('+params+'){'+(WINDOWS[name]||out+'return default('+type+');')+'}';});
 fs.writeFileSync(path.join(dir,'gate.cs'),gate);fs.writeFileSync(path.join(dir,'probe.cs'),PROBE);
 const made=spawnSync(csc,['/nologo','/codepage:65001','/reference:System.Web.Extensions.dll','/out:'+path.join(dir,'probe.exe'),path.join(dir,'gate.cs'),path.join(dir,'probe.cs')],{encoding:'utf8',windowsHide:true});
 assert.equal(made.status,0,'the key watch compiles: '+made.stdout);return exe=path.join(dir,'probe.exe');
}
function keyboard({card=false}={},...keys){
 const ran=spawnSync(build(),[card?'card':'none',...keys.map(k=>[k.key,k.ms,k.front||'game'].join(','))],{encoding:'utf8',windowsHide:true,timeout:20000});assert.equal(ran.status,0,ran.stderr);
 const sent=[],logs=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-keyboard-log-'));fs.mkdirSync(path.join(logs,'logs'));
 const reader=Object.assign(Object.create(Reader.prototype),{root:logs,active:()=>true,gal:{hooks:{}},emit:(name,e)=>{if(name==='reader-event')sent.push(e);}});
 try{for(const line of ran.stdout.trim().split(/\r?\n/).filter(Boolean))reader.event(JSON.parse(line));}finally{fs.rmSync(logs,{recursive:true,force:true});}
 return sent;
}
module.exports={keyboard,skip:!csc&&'no .NET Framework C# compiler'};
