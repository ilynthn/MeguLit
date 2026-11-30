// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');

test('automatic page capture keeps the first usable backend frame',{skip:process.platform!=='win32'},t=>{
 const root=path.join(__dirname,'..'),work=fs.mkdtempSync(path.join(os.tmpdir(),'capture-route-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const rev=process.env.MEGULIT_CAPTURE_TEST_REV;
 const read=file=>rev?execFileSync('git',['show',rev+':native/'+file],{cwd:root,encoding:'utf8'}):fs.readFileSync(path.join(root,'native',file),'utf8');
 const manifest=JSON.parse(read('native-builds.json')).find(x=>x.name==='galwindowbridge');
 const backend=read('PageLocator.cs').match(/if\s*\(\s*!([\w.]+)\(target,\s*image\)\)\s*return false/)[1];
 const exe=path.join(work,'MeguLitWgcShot.exe');
 const files=[path.join(__dirname,'helpers','CaptureRouteReplay.cs')];
 for(const name of ['GameCapture.cs','CaptureSchedule.cs','EvidenceCapture.cs']){
  if(!manifest.sources.includes('native/'+name))continue;
  let code=read(name);
  if(name==='GameCapture.cs')for(const api of ['BitBlt','PrintWindow']){
   code=code.replace(new RegExp('\\[DllImport\\([^\\n]*?\\)\\]static extern bool '+api+'\\(([^;]+)\\);'),(_all,args)=>
    'static bool '+api+'('+args+'){return CaptureRouteReplay.'+api+'('+args.split(',').map(a=>a.trim().split(' ').at(-1)).join(',')+');}');
  }
  const file=path.join(work,name);fs.writeFileSync(file,code);files.push(file);
 }
 const entry=path.join(work,'Entry.cs');
 fs.writeFileSync(entry,'partial class CaptureRouteReplay {static bool Read(System.IntPtr h,System.Drawing.Bitmap image){return '+backend+'(h,image);}}');
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),['/nologo','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll','/out:'+exe,...files,entry],{cwd:work,windowsHide:true});
 const r=spawnSync(process.execPath,[path.join(root,'tools/run-isolated.cjs'),exe],{cwd:work,encoding:'utf8',timeout:25000});
 t.diagnostic(r.stdout.trim());
 assert.equal(r.status,0,r.stdout+r.stderr);
});

test('a failed choice surface waits for a changed group before requesting another picture',{skip:process.platform!=='win32'},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'choice-schedule-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'choice.exe');
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
  ['/nologo','/out:'+exe,path.join(__dirname,'../native/CaptureSchedule.cs'),path.join(__dirname,'helpers/ChoiceFailureReplay.cs')],{windowsHide:true});
 const result=spawnSync(exe,[],{encoding:'utf8',timeout:10000,windowsHide:true});
 assert.equal(result.status,0,result.stdout+result.stderr);
});
