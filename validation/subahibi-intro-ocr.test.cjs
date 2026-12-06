// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-07 (owner, 1.4.36, 素晴らしき日々 ～不連続存在～: 「游戏intro又没单独的点读层和翻译了」, screenshot of the opening quote
   「6.41 / 世界の意義は世界の外になければならない、…」 on black, no reading layer). The quotes are pictures (sp0003a…, no hook stream carries
   them); since 2026-11-19 the art scan reads them and each becomes a read-only line of the reader (validation/ocr-read-lines.test.cjs).
   The capture budget (#1562, 2026-11-30) takes one snapshot per settled page and stops every capture while a scene hides the dialogue
   box. Owner's logs 17:55:03-17:55:16Z: the only scan near the quote got a black transition frame ("art scan 0/0"); at 17:55:04 the
   scene probe said "scene changed 100%, box 100%" (no box band: a scene hide), the host paused captures as a skip, and the quote stayed
   on screen for 12 s with no scan, no line, no layer.
   Replay of that order through the host's real scheduling (core/gal-native.cjs visualEvent / artScan), the real capture gate
   (native/CaptureSchedule.cs, compiled) and the real reader line path (core/hook-native.cjs ocrLine, core/immersion.cjs). The reading
   is the art scan's own reading of the owner's screenshot (helpers/ocr-read/subahibi-intro-3.json, the same page). */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const {GalNative}=require('../core/gal-native.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {Immersion}=require('../core/immersion.cjs');
const Profiles=require('../core/profiles/index.cjs');

const SUBAHIBI={engine:'bgi',exe:'BGI.exe',exeSha256:'f52f44c9a30cf061c286b6a16f4560802e307309c9610e08169f29ce9da94bf1'};
const PAGE=JSON.parse(fs.readFileSync(path.join(__dirname,'helpers','ocr-read','subahibi-intro-3.json'),'utf8'));
const QUOTE=PAGE.groups[0].text;

/* the host (GalNative), the reader's hook side (HookNative) and the layer's visibility (Immersion) on one clock, wired the way
   services/reader.cjs and core/gal-native.cjs pass messages between them */
function rig(t,edition){
 t.mock.timers.enable({apis:['setTimeout']});
 let now=1000000;const sent=[];
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-subahibi-intro-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const im=new Immersion(()=>{},()=>now);im.configure({immersion:true,dialogDetection:'hook'});
 const host=Object.create(GalNative.prototype);
 const hook=new HookNative({native:dir,hook:dir,logs:dir},e=>{
  if(e?.type!=='hook')return;
  host.visualEvent(e);
  if(typeof e.hookSource==='string')im.source(e.hookSource,e.hookSourceEngine,e.hookSourceOrigin);
 },()=>{},()=>now);
 clearInterval(hook.timer);t.after(()=>clearInterval(hook.timer));
 host.hooks=hook;host.state={bound:true,gameProcessId:4321};host.preferences={ocrReadLines:true};host.send=m=>sent.push(m);
 hook.send=()=>{};hook.trace=()=>{};hook.setProfile(Profiles.profileFor(edition));
 const step=ms=>{for(let left=ms;left>0;left-=50){const d=Math.min(50,left);now+=d;t.mock.timers.tick(d);im.tick();}};
 /* what the window bridge reports: the scene probe (also to the reader's visibility), a click or the skip key in the game */
 const bridge=m=>{host.visualEvent(m);if(m.type==='dialogScene')im.scene(m.visible,'scene '+(m.reason||''));if(m.type==='readerInput'&&m.complete)im.input();};
 /* the art scan's reading of the picture, as PageLocator emits it after a scan the host asked for */
 let id=1000000;
 const scanned=()=>hook.ocrLine({type:'artText',source:'ocr',id:++id,visible:true,text:QUOTE,rows:PAGE.groups[0].rows,sw:PAGE.sw,sh:PAGE.sh,dialogSeen:false,others:PAGE.others});
 const scans=()=>sent.filter(m=>m.type==='artScan'&&m.on===true);
 const activity=()=>sent.filter(m=>m.type==='visualActivity').at(-1);
 bridge({type:'bound',bound:true});step(1000);
 return {host,hook,im,sent,step,bridge,scanned,scans,activity};
}

/* native/CaptureSchedule.cs under the host's visualActivity message: which captures run on the page */
let gate;
test.after(()=>{if(gate)fs.rmSync(gate.dir,{recursive:true,force:true});});
function captureGate(message){
 gate??=(()=>{
  const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-scene-gate-')),exe=path.join(dir,'SceneArtSchedule.exe');
  execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
   ['/nologo','/out:'+exe,path.join(__dirname,'../native/CaptureSchedule.cs'),path.join(__dirname,'helpers','SceneArtSchedule.cs')],{windowsHide:true});
  return {dir,exe};})();
 const flags=['paused','skip','hiddenBox','pictureScene','readScene'].filter(k=>message[k]===true);
 const r=spawnSync(gate.exe,flags,{encoding:'utf8',timeout:10000,windowsHide:true});
 assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
 return JSON.parse(r.stdout.trim());
}
const win={skip:process.platform!=='win32'&&'csc.exe is Windows only'};

test('素晴らしき日々 opening quote: the scene that hides the dialogue box still gets the art scan, and the quote becomes the reader line',win,t=>{
 const r=rig(t,SUBAHIBI);
 /* 17:55:03.4 the scan before the quote got a black transition frame: nothing read */
 r.bridge({type:'readerInput',complete:true});r.step(800);
 const before=r.scans().length;assert.ok(before>=1,'a click on a picture page with no line is a page boundary');
 /* 17:55:04.002 the scene probe: no box band, the whole picture changed */
 r.bridge({type:'dialogScene',visible:false,reason:'scene changed 100%, box 100%'});
 assert.equal(r.im.visible,false,'the layer hides with the scene, as in the live run');
 r.step(800);
 const message=r.activity();
 assert.equal(message.skip,false,'the scene is not a skip: '+JSON.stringify(message));
 assert.equal(message.readScene,true,'the gate is told the scene is a page of picture text');
 assert.equal(r.scans().length,before+1,'one art scan for the quote page 0.7 s after the scene settled');
 assert.equal(r.scans().at(-1).artPages,undefined,'a full OCR scan, no named picture templates');
 const page=captureGate(message);
 assert.equal(page.Art,true,'the capture gate lets that scan take its frame: '+JSON.stringify(page));
 assert.equal(page.ArtAgain,false,'one scan per page');
 assert.deepEqual([page.Scene,page.Dialog,page.Verify,page.Marker,page.Card],[false,false,false,false,false],'every other capture stays paused');
 /* the scan reads the quote; the reader takes it as its line and the layer comes back for it */
 r.scanned();r.step(1500);
 assert.equal(r.hook.state.hookSource,QUOTE,'the quote is the reader line');
 assert.equal(r.hook.state.hookSourceOrigin,'ocr');
 assert.equal(r.im.visible,true,'the reading layer shows it over the picture');
 assert.equal(r.im.currentText,QUOTE);
 /* a click on the quote page (the next quote, 17:55:16 the first dialogue line) is the next page: one more scan */
 r.bridge({type:'readerInput',complete:true});r.step(800);
 assert.equal(r.scans().length,before+2,'the next settled page gets its own scan');
 assert.equal(captureGate(r.activity()).ArtNextPage,true);
 /* the skip key held over the scene: no capture at all */
 r.bridge({type:'readerInput',skipHeld:true,complete:true});r.step(800);
 assert.equal(r.scans().length,before+2,'no scan while skipping');
 assert.equal(r.activity().skip,true);
 assert.deepEqual(Object.values(captureGate(r.activity())),Array(9).fill(false),'the gate takes no frame while skipping');
});

test('other games keep the capture budget: a scene hide stops the art scan',win,t=>{
 /* the same BGI exe without this seed (a different build): no key, #1562 as before */
 const plain={engine:'bgi',exe:'BGI.exe'};
 assert.notEqual(Profiles.profileFor(plain).source.ocrScenePages,true);
 const r=rig(t,plain);
 r.bridge({type:'dialogScene',visible:false,reason:'scene changed 100%, box 100%'});r.step(800);
 const before=r.scans().length;
 r.bridge({type:'readerInput',complete:true});r.step(800);
 assert.equal(r.scans().length,before,'no scan while the scene hides the dialogue box');
 assert.equal(r.activity().skip,true);assert.equal(r.activity().readScene,undefined);
 const page=captureGate(r.activity());
 assert.equal(page.Art,false,'the gate takes no frame');
});

test('a named picture game keeps its template scan over the scene, not the full OCR scan',win,t=>{
 /* ひぐらしのなく頃に奉 綿流し編 (draw.artPages): its scene still gets the named template scan only */
 const higu=rig(t,{exe:'HigurashiEp02.exe'});higu.sent.length=0;
 higu.bridge({type:'dialogScene',visible:false});higu.step(800);
 const named=higu.sent.filter(m=>m.type==='artScan');
 assert.equal(named.length,1);assert.equal(named[0].namedOnly,true);assert.equal(named[0].artPages.length,4);
 assert.equal(higu.activity().readScene,undefined,'no full OCR scene for a named picture game');
 const g=captureGate(higu.activity());
 assert.equal(g.NamedArt,true);assert.equal(g.Art,false,'its scene still blocks the full OCR scan');
});
