// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, a full cloud machine: Alt+H was pressed twice within two seconds and nothing on the screen changed; the bridge handled both
   presses 3 ms apart, about two seconds after the first. A worker below normal priority held the output lock while it wrote a
   picture, and with every core busy Windows gives such a worker a turn only every few seconds: the window loop waited that long.
   validation/helpers/BridgeBusyCores.cs is compiled with the bridge's own sources and does the same on one core. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const windows=process.env.SystemRoot||'C:\\Windows';
const csc=path.join(windows,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
const skip=process.platform!=='win32'?'Windows only':!fs.existsSync(csc)?'no .NET Framework compiler':false;

test('the window loop does not wait for a worker below normal priority while every core is busy',{skip},async t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-busy-cores-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'BridgeBusyCores.exe'),winmd=path.join(windows,'System32','WinMetadata');
 // MEGULIT_BRIDGE_SOURCES: another version's tree, e.g. main's
 const sources=require('../native/native-builds.json').find(e=>e.name==='galwindowbridge').sources
  .filter(f=>f.endsWith('.cs')).map(f=>path.join(process.env.MEGULIT_BRIDGE_SOURCES||root,f));
 const refs=['System.Drawing.dll','System.Web.Extensions.dll','System.Windows.Forms.dll','System.Runtime.dll',
  'System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll',
  ...fs.readdirSync(winmd).filter(f=>f.endsWith('.winmd')).map(f=>path.join(winmd,f))];
 const locks=fs.readFileSync(sources.find(f=>f.endsWith('CaptureSchedule.cs')),'utf8').includes('class LoopLock');
 const helper=path.join(work,'BridgeBusyCores.cs');
 fs.writeFileSync(helper,fs.readFileSync(path.join(__dirname,'helpers','BridgeBusyCores.cs'),'utf8').replace(/typeof\(LoopLock\)/,m=>locks?m:'typeof(object)'));
 const build=spawnSync(csc,['/nologo','/platform:x64','/codepage:65001','/main:BridgeBusyCores','/out:'+exe,...refs.map(f=>'/r:'+f),...sources,helper],{encoding:'utf8',windowsHide:true});
 assert.equal(build.status,0,build.stdout||String(build.error));
 const run=mode=>{
  const r=spawnSync(exe,[mode],{cwd:work,encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:16e6});
  assert.equal(r.status,0,r.stderr||String(r.error));
  return r.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
 };
 await t.test('a worker writes a picture: Alt+H is still told at once, and every message comes out whole',()=>{
  // three runs: whether the worker is already writing when the core gets busy is up to the scheduler
  for(let i=0;i<3;i++){
   const lines=run('output'),ms=lines.find(l=>l.type==='waited').ms;
   t.diagnostic('told after '+ms+' ms');
   assert.ok(ms<700,'Alt+H waited '+ms+' ms for the picture');
   assert.equal(lines.find(l=>l.type==='picture').data.length,3500000);
   assert.deepEqual(lines.map(l=>l.type).sort(),['cover','picture','waited','warm']);
  }
 });
 await t.test('a worker compares a picture under a lock of the loop: the loop waits for the comparison only',{skip:!locks&&'no LoopLock in this version'},()=>{
  const ms=run('lock').find(l=>l.type==='waited').ms;
  t.diagnostic('lock taken after '+ms+' ms, an ordinary one after '+run('plain').find(l=>l.type==='waited').ms+' ms');
  assert.ok(ms>=30,'the worker did not hold the lock');
  assert.ok(ms<900,'the loop waited '+ms+' ms for the lock');
 });
 /* The same day, the same machines: the reader stayed away for the first lines after a start or a loaded save, up to 18 s. Every stop of the
    loop was in Thread.Start, which returns only once the new thread has had a turn. */
 await t.test('the loop hands work to a worker: it goes on at once, and the worker still runs below it',()=>{
  const lines=run('start'),ms=lines.find(l=>l.type==='waited').ms;
  t.diagnostic('handed over after '+ms+' ms');
  assert.ok(ms<900,'the loop waited '+ms+' ms for the new worker to get a turn');
  assert.equal(lines.find(l=>l.type==='worker').priority,'BelowNormal');
 });
});
