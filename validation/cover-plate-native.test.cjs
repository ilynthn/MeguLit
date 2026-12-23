// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 cover mode, 像游戏原框 (#2545 review): the bridge's empty-box picture (native/GameTextMask.cs Cover).
    - a scene without a matching picture sends plate:false and the reader drops its picture; when the first scene comes back its
      picture is sent again, or the frame stayed frosted until the box was read empty once more;
    - the picture read has its own capture frame per page (CaptureSchedule.Use.Cover): with partial masking on, the mask took the
      page's one Mask frame first and the picture was never read (retried every 160 ms until the page changed); a page whose frame
      is spent is tried three times, then the next line reads;
    - on a box the bridge found (a game without its area), 像游戏原框 left for another look and taken again gets its picture again
      (#2573 review: the box stayed, so the bridge thought the reader still had it, and the frame stayed frosted).
   The bridge sources are compiled with a small driver (helpers/CoverPlateReplay.cs); the capture check runs on the isolated test
   desktop (tools/run-isolated.cjs). Windows only. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');

function build(t){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'cover-plate-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const fw=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319'),meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const files=JSON.parse(fs.readFileSync(path.join(root,'native','native-builds.json'),'utf8')).find(x=>x.name==='galwindowbridge').sources.filter(f=>f.endsWith('.cs'));
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const exe=path.join(work,'CoverPlateReplay.exe');
 const compiled=spawnSync(path.join(fw,'csc.exe'),['/nologo','/optimize+','/langversion:5','/codepage:65001','/platform:x64','/main:CoverPlateReplay','/out:'+exe,
  ...refs.map(f=>'/reference:'+f),...files.map(f=>path.join(root,f)),path.join(__dirname,'helpers','CoverPlateReplay.cs')],{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:4*1024*1024});
 assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
 return {exe,env:{...process.env,MEGULIT_WORK:work,MEGULIT_ROOT:work,MEGULIT_NO_HOTKEYS:'1'}};
}

test('cover mode: the empty box\'s picture comes back with its scene, and partial masking does not starve its read',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe,env}=build(t);
 const plates=spawnSync(exe,['--plates'],{encoding:'utf8',windowsHide:true,timeout:120000,env});
 const line=(out,tag)=>out.split(/\r?\n/).find(l=>l.startsWith(tag+' '))||out;
 t.diagnostic(line(plates.stdout,'PLATES'));
 assert.equal(plates.status,0,'the first scene\'s picture is sent again after a scene without one: '+line(plates.stdout,'PLATES')+plates.stderr);
 const relook=spawnSync(exe,['--relook'],{encoding:'utf8',windowsHide:true,timeout:120000,env});
 t.diagnostic(line(relook.stdout,'RELOOK'));
 assert.equal(relook.status,0,'像游戏原框 taken again on a found box gets its picture again: '+line(relook.stdout,'RELOOK')+relook.stderr);
 const capture=spawnSync(process.execPath,[path.join(root,'tools','run-isolated.cjs'),exe,'--capture'],{encoding:'utf8',windowsHide:true,timeout:120000,env});
 t.diagnostic(line(capture.stdout,'CAPTURE'));
 assert.equal(capture.status,0,'its own frame on a page the mask already read, and a spent page is not retried for ever: '+line(capture.stdout,'CAPTURE')+capture.stderr);
});

/* 2026-12-23: full screen, another resolution or Magpie. The box, its picture and the erased rows were those of the old size until the
   next line; under Magpie the bridge took the frame's place on the screen for a place on the game's own window */
test('cover mode: another size of the game is read again on the same line; the frame\'s place is taken on the game\'s own window; exclusive full screen is told once',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe,env}=build(t);
 const shown=spawnSync(exe,['--shown'],{encoding:'utf8',windowsHide:true,timeout:60000,env});
 t.diagnostic(shown.stdout.trim());
 const resize=spawnSync(process.execPath,[path.join(root,'tools','run-isolated.cjs'),exe,'--resize'],{encoding:'utf8',windowsHide:true,timeout:120000,env});
 t.diagnostic(resize.stdout.trim());
 assert.equal(resize.status,0,'read again on the new size, before the next line: '+resize.stdout+resize.stderr);
 assert.equal(shown.status,0,shown.stdout+shown.stderr);
});
