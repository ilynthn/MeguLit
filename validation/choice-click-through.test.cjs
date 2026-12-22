// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (Tokyo Pandora Gate (RPG Maker MV), 塩味の夢の中（在咸味的梦中） (TyranoScript), games nobody calibrated): the options were
   drawn in place of the game's hidden ones, with furigana and translation, and a click on one did nothing. MeguLit paints them
   through pass regions (E533: painted, never MeguLit's pointer); the window region holds them so they can be painted, Windows
   delivers the press to the overlay, and the pointer gate took every press the overlay gets as MeguLit's (#133) and relayed it to a
   page with nothing there. Live, on the hidden test desktop, WindowFromPoint at the option's centre was the reader's WebView2 and the
   option's regions were all pass:true.
   The gate (native/ReaderPointerGate.cs) is the one owner of who a press belongs to: a press only on pass regions is the game's,
   and the gate hands it and its release to the game's window under that point. Checked on the gate's own code, compiled here. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),gate=fs.readFileSync(path.join(root,'native','ReaderPointerGate.cs'),'utf8'),bridge=fs.readFileSync(path.join(root,'native','GalWindowBridge.cs'),'utf8');
const csc=['Framework64','Framework'].map(d=>path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET',d,'v4.0.30319','csc.exe')).find(f=>fs.existsSync(f));

/* the bridge's own types the gate uses, as GalWindowBridge.cs declares them */
const STUB=`using System;using System.Runtime.InteropServices;
static class GalWindowBridge{[StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; public Rect(int l,int t,int r,int b){Left=l;Top=t;Right=r;Bottom=b;} }
 internal static int MenuScrollPending;internal static bool PointerGateOn(bool translation,bool menuOpen,bool overlay,bool shown){return translation&&overlay&&shown;}}
static class Probe{static GalWindowBridge.Rect R(int l,int t,int r,int b){return new GalWindowBridge.Rect(l,t,r,b);}
 static int Main(){
  /* 1280x720 client: the line MeguLit reads (a hit region), the Alt+T panel (a menu), and the two options it drew over the game's
     hidden ones with their furigana and translations (pass regions); one pass region lies under the panel */
  var c=new ReaderPointerGate.Context(IntPtr.Zero,new IntPtr(7),R(0,0,1280,720),false,new[]{R(250,580,1150,640)},new[]{R(900,0,1280,300)},null,null,null,false,
   new[]{R(544,338,744,393),R(561,393,726,427),R(544,458,744,513),R(950,100,1100,160)});
  Console.WriteLine(string.Join(",",new[]{c.PassedOn(640,368),c.PassedOn(640,410),c.PassedOn(640,480),c.PassedOn(600,610),c.PassedOn(1000,130),c.PassedOn(100,100),c.PassedOn(1300,368)}));
  return 0;}}`;

test('a press on an option MeguLit drew over the game\'s hidden one is the game\'s; MeguLit\'s own text and panels keep theirs',{skip:!csc&&'no .NET Framework C# compiler'},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-gate-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'stub.cs'),STUB);
 const exe=path.join(dir,'probe.exe');
 const built=spawnSync(csc,['/nologo','/target:exe','/codepage:65001','/out:'+exe,path.join(root,'native','ReaderPointerGate.cs'),path.join(dir,'stub.cs')],{encoding:'utf8',windowsHide:true});
 assert.equal(built.status,0,'the gate compiles with the pass regions it is given: '+String(built.stdout).split('\n').filter(l=>/error/.test(l)).slice(0,3).join(' | '));
 const out=spawnSync(exe,[],{encoding:'utf8',windowsHide:true}).stdout.trim();
 assert.deepEqual(out.split(','),['True','True','True','False','False','False','False'],
  'option 1 (its text, its translation) and option 2 are the game\'s; the line MeguLit reads, the Alt+T panel over a pass region, a place MeguLit does not paint, and outside the client are not handed on');
});

test('the bridge gives the gate its pass regions, and the gate hands such a press and its release to the game\'s window under the point',()=>{
 assert.match(bridge,/new ReaderPointerGate\.Context\([\s\S]*?HitRegions\.FindAll\(h=>h\.Pass\)\.ConvertAll\(h=>h\.Bounds\)\.ToArray\(\)\);/);
 const route=gate.slice(gate.indexOf('bool Route(int message,Mouse mouse){'),gate.indexOf('internal static bool SelfTest()'));
 const hand=route.indexOf('context.PassedOn(point.X,point.Y)'),overlayRule=route.indexOf('a click Windows delivers to the overlay is');
 assert.ok(hand>0&&overlayRule>hand,'decided before the rule that makes a press on the overlay MeguLit\'s');
 assert.match(route,/var window=GameWindowAt\(context\.Game,mouse\.Position\);[\s\S]*?PostButton\(window,message,mouse\.Position,ButtonFlags\[index\]\);[\s\S]*?return true;/,'the press goes to the game window, not to the reader');
 assert.match(route,/if\(handed!=null&&up==handed\.Button\)\{var window=handed\.Window;handed=null;PostButton\(window,message,mouse\.Position,0\);/,'its release goes to the same window');
});
