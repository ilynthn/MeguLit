// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-30 (#2901) Windows 10 1607: a few lines into a game the reading window was gone. The bridge had ended with a
   TypeLoadException in TextDetect.Warm: Windows.AI.MachineLearning came with Windows 10 1809, and a method that names a type which is
   not there throws when it is called, before any try inside it, on a thread nobody catches for.
   native/TextDetect.cs, TextRead.cs and TextErase.cs are compiled against a stand-in for that namespace (helpers/OldWindowsMl.cs),
   which is then swapped for the same assembly without the types: the same exception as on the old Windows. Everything the other
   sources call there is called in a process of its own (helpers/OldWindowsReplay.cs) and has to answer as it does where the types
   are there and the model file is not: no model, and the bridge goes on with Windows OCR. Windows only. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const ROOT=path.join(__dirname,'..'),helper=f=>path.join(__dirname,'helpers',f);
const csc=path.join(process.env.SystemRoot||'','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
/* what each says without a model */
const NO_MODEL={
 'TextDetect.Available':'False missing','TextDetect.Warm':'returned missing','TextDetect.Release':'returned','TextDetect.Lines':'null missing','TextDetect.Lines(side)':'null missing','TextDetect.Open':'returned',
 'TextRead.Available':'False','TextRead.Line':'null','TextRead.Line(weakest)':'null','TextRead.Open':'returned',
 'TextErase.Available':'False missing','TextErase.Warm':'returned missing','TextErase.Release':'returned','TextErase.Refine':'False missing','TextErase.Open':'returned'};

test('a Windows without Windows ML (before Windows 10 1809): the bridge goes on without the text models, it does not end',
 {skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler',timeout:300000},async t=>{
  const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'old-windows-ml-'));
  t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
  const compile=args=>execFileSync(csc,['/nologo','/optimize+','/langversion:5','/codepage:65001',...args],{windowsHide:true,timeout:120000});
  const dll=path.join(work,'Windows.AI.MachineLearning.dll'),exe=path.join(work,'replay.exe');
  compile(['/target:library','/out:'+dll,helper('OldWindowsMl.cs')]);
  compile(['/platform:x64','/out:'+exe,'/reference:System.dll','/reference:System.Core.dll','/reference:System.Drawing.dll','/reference:'+dll,
   ...['TextDetect.cs','TextRead.cs','TextErase.cs'].map(f=>path.join(ROOT,'native',f)),helper('OldWindowsReplay.cs')]);
  const call=name=>{const run=spawnSync(exe,[name],{encoding:'utf8',windowsHide:true,timeout:60000});
   return {status:run.status,said:(/^SAID (.*?)\s*$/m.exec(run.stdout)||[])[1],error:(/System\.\w+Exception/.exec(run.stderr)||[''])[0]};};
  for(const [name,said] of Object.entries(NO_MODEL))await t.test('Windows ML there, no model file: '+name,()=>assert.deepEqual(call(name),{status:0,said,error:''}));
  compile(['/target:library','/define:OLD_WINDOWS','/out:'+dll,helper('OldWindowsMl.cs')]);
  for(const [name,said] of Object.entries(NO_MODEL))await t.test('no Windows ML: '+name,()=>assert.deepEqual(call(name),{status:0,said,error:''}));
 });
