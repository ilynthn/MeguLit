// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {GalNative}=require('../core/gal-native.cjs');

function captures(active,client){
 const sent=[],gal={hooks:{},send:m=>sent.push(m)};
 const gameProfile={engine:'unknown',source:{ocrScenePages:true},page:{probeDialogRecovery:active},
  placement:{dialogueArea:{client,x:20,y:650,w:900,h:250}}};
 gal.hooks.profile=gameProfile;
 const send=m=>GalNative.prototype.visualEvent.call(gal,m);
 send({gameProfile});
 send({type:'dialogScene',visible:false,box:false});
 send({type:'readerInput',skipHeld:true});
 return sent.filter(m=>m.type==='captureProfile');
}

test('the scene reference survives recovery changes only with a configured viewport and opt-in',()=>{
 const active=captures(true,[1280,960]);
 assert.deepEqual(active.map(m=>m.recovery),[false,true,false]);
 assert.deepEqual(active.map(m=>m.sceneAspect),[4/3,4/3,4/3]);
 for(const commands of [captures(false,[1280,960]),captures(true),captures(true,[0,960])]){
  for(const m of commands)assert.equal(m.sceneAspect,undefined);
 }
});

const csc=path.join(process.env.SystemRoot||'', 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
test('the same scene returns across pillarbox and letterbox changes, never on the settings page',
 {skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler'},t=>{
  const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'scene-viewport-'));
  t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
  const exe=path.join(work,'replay.exe');
  execFileSync(csc,['/nologo','/target:exe','/platform:x64','/reference:System.Drawing.dll','/out:'+exe,
   ...['../native/GameCapture.cs','../native/GameSceneProbe.cs','helpers/SceneViewportReplay.cs'].map(f=>path.join(__dirname,f))],
   {windowsHide:true});
  const run=enabled=>execFileSync(exe,[String(captures(enabled,[1280,960])[0].sceneAspect||0)],
   {windowsHide:true,encoding:'utf8',timeout:15000}).trim();
  assert.equal(run(false),'hidden hidden hidden hidden hidden');
  assert.equal(run(true),'restored restored restored hidden restored');
 });
