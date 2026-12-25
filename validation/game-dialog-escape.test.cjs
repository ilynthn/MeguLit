// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 blind run of a KiriKiri game: Esc pressed to close a word card reached the game as well, which asked whether to end; its question is
   a captionless modal window of its own, and MeguLit's page stayed on top of the buttons. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),csc=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const skip=process.platform!=='win32'?'Windows only':!fs.existsSync(csc)?'no .NET Framework compiler':false;
let work='',exe='';
test.before(()=>{if(skip)return;
 work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-own-dialog-'));exe=path.join(work,'GameOwnDialog.exe');
 const sources=require('../native/native-builds.json').find(e=>e.name==='galwindowbridge').sources.filter(f=>f.endsWith('.cs')).map(f=>path.join(root,f));
 const at=sources.indexOf(path.join(root,'native','GalWindowBridge.cs')),bridge=path.join(work,'GalWindowBridge.cs');
 // on a private desktop there is no foreground window: the queue's active window stands for it
 fs.writeFileSync(bridge,fs.readFileSync(sources[at],'utf8').replace('public class GalWindowBridge','public partial class GalWindowBridge')
  .replace(/\[DllImport\("user32.dll"\)\] static extern \w+ GetForegroundWindow\([^;]*;/g,''));
 sources[at]=bridge;
 const winmd=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const refs=['System.Drawing.dll','System.Web.Extensions.dll','System.Windows.Forms.dll','System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll',
  ...fs.readdirSync(winmd).filter(f=>f.endsWith('.winmd')).map(f=>path.join(winmd,f))];
 const build=spawnSync(csc,['/nologo','/platform:x64','/codepage:65001','/main:GameOwnDialog','/out:'+exe,...refs.map(f=>'/r:'+f),...sources,path.join(__dirname,'helpers','GameOwnDialog.cs')],{encoding:'utf8',windowsHide:true});
 assert.equal(build.status,0,build.stdout||String(build.error));
});
test.after(()=>{if(work)fs.rmSync(work,{recursive:true,force:true});});
const run=part=>{const r=spawnSync(process.execPath,[path.join(root,'tools','run-isolated.cjs'),exe,part],{cwd:work,windowsHide:true,env:{...process.env,MEGULIT_WORK:work,MEGULIT_ROOT:work},encoding:'utf8',timeout:30000});
 assert.equal(r.status,0,r.stdout+r.stderr);};
test('Esc with a word card open closes the card and never reaches the game',{skip},()=>run('escape'));
test('the game\'s own modal question, captionless or not, lies over the reading layer',{skip},()=>run('dialog'));
