// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (user report: Anki cannot be opened while MeguLit runs) MeguLit starts Anki in the background and hides its windows. Anki
   is single-instance, so opening it from its icon only brings the hidden one forward, and MeguLit hid it again at once.
   Now an Anki the user opens is theirs: shown, never hidden again, not closed when MeguLit ends. The review in MeguLit
   steps aside too: anki-give-back-review.test.cjs. No real Anki is started: a small single-instance program runs on a private desktop. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const windows=process.platform==='win32';

function play(t,scene){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-give-back-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true,maxRetries:20,retryDelay:250}));
 const csc=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),exe=path.join(folder,'app','anki.exe'),desk=path.join(folder,'desk.exe');
 fs.mkdirSync(path.dirname(exe));
 execFileSync(csc,['/nologo','/target:winexe','/out:'+exe,path.join(__dirname,'helpers','FakeAnki.cs')],{windowsHide:true});
 execFileSync(csc,['/nologo','/out:'+desk,path.join(__dirname,'..','tools','RunOnTestDesktop.cs')],{windowsHide:true});
 const run=spawnSync(desk,[String(process.pid),process.execPath,path.join(__dirname,'helpers','anki-give-back-scene.cjs'),'explorer',exe,scene],
  {windowsHide:true,encoding:'utf8',timeout:150000,env:{...process.env,TEMP:folder,TMP:folder,MEGULIT_TEST_FAKE_ANKI:exe}});
 assert.equal(run.status,0,'the scene ran: '+run.stderr);
 return JSON.parse(fs.readFileSync(path.join(path.dirname(exe),'result.json'),'utf8'));
}
test('opening Anki while MeguLit hides it gives the window back for good, and MeguLit leaves it open when it ends',{skip:!windows&&'Windows windows',timeout:180000},t=>{
 const r=play(t,'hidden');
 assert.equal(r.started,'hidden','the Anki MeguLit starts stays in the background');
 assert.equal(r.afterOwnPopup,'hidden','a window Anki shows by itself is not the user opening Anki');
 assert.equal(r.afterMeguLitStart,'hidden','nor is an Anki process MeguLit started');
 assert.equal(r.handedOverByItself,0);
 assert.equal(r.userOpened,'shown','the Anki the user opens stays on screen');
 assert.equal(r.later,'shown','and is not hidden later either');
 assert.equal(r.handedOver,1);
 assert.deepEqual([r.stop,r.stillOpen,r.end],[{closed:false},true,'shown'],'MeguLit ends and the Anki stays');
});
test('after 在 Anki 中打开 and 隐藏 Anki, an Anki the user opens is still theirs',{skip:!windows&&'Windows windows',timeout:180000},t=>{
 const r=play(t,'opened');
 assert.equal(r.opened,'shown');
 assert.equal(r.hiddenAgain,'hidden','隐藏 Anki keeps it hidden again');
 assert.equal(r.openedAgain,'shown');
 assert.equal(r.handedOverByOpen,0,'opening it from MeguLit does not end the review');
 assert.equal(r.userOpened,'shown');assert.equal(r.later,'shown');assert.equal(r.handedOver,1);
 assert.deepEqual([r.stop,r.stillOpen],[{closed:false},true]);
});
