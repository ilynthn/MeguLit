// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 (games nobody calibrated whose text MeguLit draws high on the screen): a click in the middle of the picture did nothing.
   The page keeps room for the translation before it arrives (#megulit-page-ahead, three lines under the text) as regions of the reader
   window. Nothing is painted there, but Windows delivered the press to the reader's window and the pointer gate kept it. Now the page
   says that room is empty and the game's, and the bridge leaves the window's region open under a pointer resting on it.
   1. The real reader page in headless Edge: the room is reported empty and the game's; the text itself is not.
   2. The opening itself, on the gate's own code: around the pointer, only on empty room, not moving with every pixel. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),modules=path.join(root,'web','reader','modules');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const csc=['Framework64','Framework'].map(d=>path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET',d,'v4.0.30319','csc.exe')).find(f=>fs.existsSync(f));

test('the room kept for a translation that has not arrived is reported empty and the game\'s; the line itself stays MeguLit\'s',{skip:!chromium&&'no playwright-core',timeout:120000},async()=>{
 const text='電話をかけるとオートで繋がる。',tokens=[...text].map(c=>'<span class="char-token">'+c+'</span>').join('');
 const html=`<!doctype html><meta charset="utf-8"><style>.sentence-window{position:fixed;left:40px;bottom:30px;width:1100px}.sentence-text{font-size:30px}#megulit-page-ahead>i{position:fixed}</style><body class="megulit-gal-bound">
<main id="reader-host"><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row">…</div></div><div class="sentence-window" id="reader-base" style="display:none"></div></main>
<script>window.__megulitChinese={};window.__regions=[];window.__megulitTranslateRequest=s=>{const m=JSON.parse(s);if(m.type==='galHitRegions')window.__regions=m.regions;};</script></body>`;
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});await page.setContent(html);
  for(const f of ['text-place.js','interaction.js'])await page.addScriptTag({content:fs.readFileSync(path.join(modules,f),'utf8')});
  await page.evaluate(([t,h])=>{const b=window.__megulitChinese;b.textPlaceAnchor(false);b.textPlaceMode({on:true});b.textPlaceAnchor(true);
   const s=document.querySelector('.sentence-text');s.dataset.sequence='1';s.innerHTML=h;
   b.textPlacePage({engineRows:true,awake:true,armed:true,client:[1280,720],lines:[{id:1,text:t,rects:Array.from({length:t.length},(_,i)=>[60+i*30,300,30,34])}]});},[text,tokens]);
  await page.waitForFunction(()=>document.querySelector('#megulit-page-ahead>i')&&window.__regions.some(r=>r.pass)&&window.__regions.some(r=>!r.pass),null,{timeout:10000});
  const seen=await page.evaluate(()=>{const at=(x,y)=>window.__regions.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
   const r=[...document.querySelectorAll('#megulit-page-ahead>i')].at(-1).getBoundingClientRect(),c=document.querySelector('.char-token').getBoundingClientRect();
   return {room:at(r.right-10,r.bottom-10),line:at(c.left+c.width/2,c.top+c.height/2)};});
  assert.ok(seen.room.length,'the room is a region (it is painted the moment the text arrives)');
  assert.ok(seen.room.every(r=>r.pass&&r.empty&&r.toGame),'nothing of MeguLit\'s is there: a press is the game\'s '+JSON.stringify(seen.room));
  assert.ok(seen.line.some(r=>!r.pass&&!r.empty&&!r.toGame),'the word itself is MeguLit\'s '+JSON.stringify(seen.line));
  /* 2026-12-25: between two lines the window stays up for the next one, and the line that has gone is not painted any more */
  const word=()=>page.evaluate(()=>{const c=document.querySelector('.char-token').getBoundingClientRect(),x=c.left+c.width/2,y=c.top+c.height/2;return window.__regions.some(r=>!r.pass&&x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);});
  const reported=async want=>{for(let i=0;i<60&&await word()!==want;i++)await page.waitForTimeout(50);return word();};
  await page.evaluate(()=>document.body.classList.add('megulit-dialog-hidden'));assert.equal(await reported(false),false,'no line on show: a press where it stood is the game\'s');
  await page.evaluate(()=>document.body.classList.remove('megulit-dialog-hidden'));assert.equal(await reported(true),true,'the line back is MeguLit\'s again');
 }finally{await browser.close();}
});

test('the reader window is open under a pointer resting on empty room, and only there',{skip:!csc&&'no .NET Framework C# compiler'},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-room-'));
 try{
  const probe=path.join(dir,'probe.cs'),exe=path.join(dir,'probe.exe');
  fs.writeFileSync(probe,`using System;using System.Collections.Generic;using System.Runtime.InteropServices;
static class GalWindowBridge{[StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; public Rect(int l,int t,int r,int b){Left=l;Top=t;Right=r;Bottom=b;} }
 internal static int MenuScrollPending;internal static bool PointerGateOn(bool a,bool b,bool c,bool d){return a&&c&&d;}}
static class Probe{static string S(GalWindowBridge.Rect r){return r.Left+","+r.Top+","+r.Right+","+r.Bottom;}
 static void Main(){var room=new List<GalWindowBridge.Rect>{new GalWindowBridge.Rect(557,301,1435,465)};var none=new GalWindowBridge.Rect(0,0,0,0);
  var a=ReaderPointerGate.Opening(room,960,453,none);Console.WriteLine(S(a));
  Console.WriteLine(S(ReaderPointerGate.Opening(room,970,445,a)));Console.WriteLine(S(ReaderPointerGate.Opening(room,1000,445,a)));Console.WriteLine(S(ReaderPointerGate.Opening(room,960,600,a)));}}`);
  const built=spawnSync(csc,['/nologo','/target:exe','/codepage:65001','/out:'+exe,path.join(root,'native','ReaderPointerGate.cs'),probe],{encoding:'utf8',windowsHide:true});
  assert.equal(built.status,0,built.stdout);
  const [first,near,moved,off]=spawnSync(exe,[],{encoding:'utf8',windowsHide:true}).stdout.trim().split(/\r?\n/);
  assert.equal(first,'928,421,992,485','open around the pointer');assert.equal(near,first,'a small move changes nothing');
  assert.equal(moved,'968,413,1032,477','it follows the pointer');assert.equal(off,'0,0,0,0','no opening off the room');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
