'use strict';
/* #483: only a generic-hook game in its first seconds waits (graphics module + answering window, at most StartupSettleMs);
   remembered streams, engine addresses, engine files on first play and MeguLit's suspended start keep the early injection */
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
test('bridge waits only on the generic-hook path, and logs why',()=>{
 assert.match(cs,/if\(GenericHookStart\(\)\)WaitStartupSettled\(Pid\);\r?\n\s*QuickVanishCheck\(\);Luna_Settings\(180,Codepage,4000,4000,false\);Luna_Start\(|if\(GenericHookStart\(\)\)WaitStartupSettled\(Pid\);\r?\n\s*Luna_Settings\(180,Codepage,4000,4000,false\);Luna_Start\(/);
 assert.match(cs,/const int StartupSettleMs=10000;/);assert.match(cs,/if\(age>=StartupSettleMs\)return;/,'a running game is not delayed');
 assert.match(cs,/static bool GenericHookStart\(\)\{string why=Resume!=null\?"remembered stream"/);
 assert.match(cs,/if\(why==""\)why=KnownByFiles\(HookTarget\.ExePath\);/,'first play of a known engine keeps early injection');
 assert.match(cs,/StartedSuspended\(Pid\)\)why="started suspended"/);
 assert.match(cs,/!IsHungAppWindow\(w\)|IsHungAppWindow\(w\)\?"window hung"/);assert.match(cs,/SendMessageTimeoutW\(w,0,IntPtr\.Zero,IntPtr\.Zero,2/);
 assert.match(cs,/still "\+missing\+"; injecting as before/,'the log says what was missing');
 const ef=/EngineFile=new System\.Text\.RegularExpressions\.Regex\(@"([^"]+)"/.exec(cs);assert.ok(ef);const e=new RegExp(ef[1],'i');
 for(const n of ['data.xp3','Rance6.ain','sysgrp.arc','script.mpk','UnityPlayer.dll','Scene.pck','GameAssembly.dll','config.int'])assert.ok(e.test(n),n);
 for(const n of ['fsn2-win64vc14-release.exe','steam_api64.dll','d3dcompiler_47.dll','data.obb'])assert.ok(!e.test(n),n);
});

/* When the wait ends, with the real rule (native/HookTarget.cs) on a simulated start: the window answers at windowAt, each module
   arrives at its own time, and the game is 3 s old when the bridge starts (a cold PC). */
const os=require('node:os'),{execFileSync}=require('node:child_process');
const csc='C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';
const HOST=`using System;using System.Collections.Generic;using System.Globalization;static class T{static void Main(string[] a){
 double now=0,age=3000,windowAt=Double.Parse(a[1]);var mods=new List<KeyValuePair<string,double>>();for(int i=2;i<a.Length;i+=2)mods.Add(new KeyValuePair<string,double>(a[i],Double.Parse(a[i+1])));
 var draws=StartupSettle.DrawsWith(a[0]);
 string missing=StartupSettle.Wait(draws,age,10000,()=>now,()=>false,()=>now>=windowAt?"":"no main window",()=>{var l=new List<string>{"kernel32.dll","gdi32.dll"};foreach(var m in mods)if(now>=m.Value)l.Add(m.Key);return l;},ms=>now+=ms);
 Console.Write(draws+"|"+now+"|"+missing);}}`;
test('a starting game is injected as soon as its start is over, not at the limit',{skip:!fs.existsSync(csc)&&'no C# compiler'},t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-settle-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'host.cs'),HOST);const host=path.join(dir,'host.exe');
 execFileSync(csc,['/nologo','/codepage:65001','/reference:System.Core.dll','/out:'+host,path.join(dir,'host.cs'),path.join(__dirname,'..','native','HookTarget.cs')],{windowsHide:true});
 const game=(name,exe,dlls={})=>{const d=path.join(dir,name);fs.mkdirSync(path.join(d,'plugin'),{recursive:true});fs.writeFileSync(path.join(d,'game.exe'),Buffer.from(exe,'latin1'));for(const [n,c] of Object.entries(dlls))fs.writeFileSync(path.join(d,n),Buffer.from(c,'latin1'));return path.join(d,'game.exe');};
 const start=(exe,windowAt,mods={})=>{const [draws,at,missing]=execFileSync(host,[exe,String(windowAt),...Object.entries(mods).flatMap(([n,ms])=>[n,String(ms)])],{windowsHide:true,encoding:'utf8'}).split('|');return {draws,at:+at,missing};};
 const gdi='MZ KERNEL32.dll LoadLibraryA GDI32.dll TextOutA BitBlt StretchDIBits',wide=s=>[...s].join('\0')+'\0';
 // NScripter: GDI only, the sentence is on the screen with the window; it used to wait until 7000
 let r=start(game('gdi',gdi),0);assert.equal(r.draws,'Gdi');assert.equal(r.at,0,'read from its first sentences on');
 r=start(game('gdi-late',gdi),900);assert.ok(r.at>=900&&r.at<=1050&&r.missing==='','right after its window answers, at '+r.at);
 r=start(game('gdi-plugin',gdi,{'effect.dll':'MZ DDRAW.dll DirectDrawCreate'}),0);assert.equal(r.at,0,'an effect plugin linked with DirectDraw changes nothing');
 // a program that draws with Direct3D or OpenGL still waits for the module, wherever it is named
 for(const [name,exe,dlls,mod] of [['d3d9',gdi+' d3d9.dll',{},'d3d9.dll'],['wide',gdi+wide('d3d11.dll'),{},'d3d11.dll'],['engine-dll',gdi,{'plugin/engine.dll':'MZ OPENGL32.dll wglCreateContext'},'opengl32.dll'],['ddraw',gdi+' DDRAW.dll DirectDrawCreateEx',{},'ddraw.dll']]){
  r=start(game(name,exe,dlls),0,{[mod]:2000});assert.ok(r.at>=2000&&r.at<=2150&&r.missing==='',name+' injected right after its module, at '+r.at);
  assert.equal(start(path.join(dir,name,'game.exe'),0).missing,'no graphics module',name+' keeps the limit while the module is missing');}
 // DirectDraw beside Direct3D is not the module that counts
 r=start(game('both',gdi+' ddraw.dll d3d9.dll'),0,{'ddraw.dll':0,'d3d9.dll':1200});assert.ok(r.at>=1200,'both: at '+r.at);
 // a packed program names one import of each DLL and hides the rest: unknown, so the full wait stays
 r=start(game('packed','MZ UPX0 KERNEL32.dll LoadLibraryA GDI32.dll BitBlt'),0);assert.equal(r.draws,'Unknown');assert.equal(r.at,7050);
 r=start(path.join(dir,'packed','game.exe'),0,{'dxgi.dll':450});assert.equal(r.at,450);
});
