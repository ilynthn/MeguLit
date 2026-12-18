// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 (#2593 阅读层按需创建 regression): a remembered game started outside MeguLit, with no Alt+T pressed, was never bound:
   the window bridge in standby (no reader window yet) left its tick before the auto-bind scan. The real bridge, on a test desktop:
   it finds the game, asks for the reader window (overlayWanted), and binds the game once the window is there, within seconds. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const ROOT=path.join(__dirname,'..');
const fw=path.join(process.env.SystemRoot||'','Microsoft.NET','Framework64','v4.0.30319'),csc=path.join(fw,'csc.exe');

function build(work){
 const entry=JSON.parse(fs.readFileSync(path.join(ROOT,'native','native-builds.json'),'utf8')).find(b=>b.name==='galwindowbridge');
 const sources=entry.sources.filter(f=>f.endsWith('.cs')).map(f=>path.join(ROOT,f));
 const meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Web.Extensions.dll','System.Windows.Forms.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const bridge=path.join(work,'GalWindowBridge.exe');
 execFileSync(csc,['/nologo','/langversion:5','/optimize+','/target:exe','/platform:x64','/codepage:65001','/out:'+bridge,...refs.map(f=>'/reference:'+f),...sources],{windowsHide:true,timeout:240000});
 const fixture=path.join(ROOT,'validation','helpers','StandbyAutoBind.cs'),out=[];
 for(const name of ['StandbyAutoBind.exe','MeguLitStandbyGame.exe']){const exe=path.join(work,name);out.push(exe);
  execFileSync(csc,['/nologo','/target:winexe','/platform:x64','/codepage:65001','/out:'+exe,'/reference:System.Web.Extensions.dll','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',fixture],{windowsHide:true,timeout:120000});}
 return {bridge,driver:out[0],game:out[1]};
}

test('standby: a remembered game started outside MeguLit asks for the reader window, then is bound within seconds',
 {skip:(process.platform!=='win32'||!fs.existsSync(csc))&&'requires Windows and the .NET Framework compiler',timeout:300000},t=>{
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-standby-autobind-'));
  t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
  const {bridge,driver,game}=build(work);
  const r=spawnSync(process.execPath,[path.join(ROOT,'tools','run-isolated.cjs'),driver,bridge,game],{cwd:work,windowsHide:true,encoding:'utf8',timeout:90000});
  const out=Object.fromEntries(String(r.stdout).trim().split(/\r?\n/).map(l=>{const i=l.indexOf(' ');return i<0?[l,'']:[l.slice(0,i),l.slice(i+1)];}));
  const detail=JSON.stringify({status:r.status,stdout:r.stdout,stderr:r.stderr});
  assert.equal(r.status,0,detail);
  assert.ok('ready' in out,'the bridge started in standby: '+detail);
  assert.equal(out['bound-before-window'],'no','no bind without the reader window');
  assert.notEqual(out.overlayWanted,'none','the game was found and the reader window asked for: '+detail);
  assert.ok(Number(out.overlayWanted)<6000,'asked for within seconds of the game window: '+detail);
  const [name,ms]=String(out.bound).split(' ');
  assert.equal(name,'MeguLitStandbyGame','the remembered game is bound once the reader window is there: '+detail);
  assert.ok(Number(ms)<6000,'bound within seconds of the game window: '+detail);
  assert.equal(out['overlayWanted-count'],'1','the window is asked for once');
 });
