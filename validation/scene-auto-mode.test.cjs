// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// 2026-12-31 (廃村少女（废村少女）, user feedback: 「突然间以前的文本赖在这不走了」). The scene probe compared pictures only after a click or a key. In the
// game's auto mode there is none: its text window went away for a CG, and the last translation stood on it until the next line.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const csc=path.join(process.env.SystemRoot||'','Microsoft.NET/Framework64/v4.0.30319/csc.exe');

test('a line the game leaves by itself goes with its text window, and one that waits for the player costs no picture',
 {skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler'},t=>{
  const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'scene-auto-'));
  t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
  const exe=path.join(work,'replay.exe');
  execFileSync(csc,['/nologo','/target:exe','/platform:x64','/reference:System.Drawing.dll','/out:'+exe,
   ...['../native/GameCapture.cs','../native/GameSceneProbe.cs','helpers/SceneAutoReplay.cs'].map(f=>path.join(__dirname,f))],{windowsHide:true});
  const lines=execFileSync(exe,[],{windowsHide:true,encoding:'utf8',timeout:15000}).trim().split(/\r?\n/);
  assert.deepEqual(lines,Array(2).fill('clicked shown, waiting 0, scene hidden, window hidden, background shown, still shown'));
 });
