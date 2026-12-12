// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {formatChars}=require('../core/text-paths.cjs');

test('backlog, speaker and option glyphs keep the gaps the game measured, including after a scroll',async t=>{
 const browser=await launch({viewport:{width:1280,height:720}}),{page}=browser;
 t.after(()=>browser.close());
 await page.evaluate(()=>{
  document.body.style.cssText='background:#222;color:white';
  document.body.innerHTML='<div class="sentence-window"><span class="char-token">朝</span></div>';
  window.__megulitChinese={lookupAt:a=>{window.lookup=[a.text,a.position,a.rects(1,2)[0]?.x];}};
 });
 await page.evaluate(fs.readFileSync(path.resolve(__dirname,'../web/reader/modules/text-place.js'),'utf8'));
 await page.evaluate(()=>window.__megulitChinese.textPlaceMode({on:true}));
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:__dirname},e=>{
  if(e.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);
 },()=>{},()=>1000);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};
 t.after(()=>clearTimeout(hook.engineLog?.timer));
 const row=(role,text,top,line=1)=>hook.charRects(formatChars({
  engine:'web',role,id:role+':0',line,hidden:!!text,sw:640,sh:360,text,
  rects:[...text].map((_,i)=>[20+i*14,top,14,15])
 }));
 const render=()=>page.evaluate(async m=>{
  window.__megulitChinese.textPlaceExtra(m);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return [...document.querySelectorAll('#megulit-place-extras span')].map(s=>{
   const r=s.getBoundingClientRect();
   return [s.textContent,r.x,r.y,getComputedStyle(s).pointerEvents];
  });
 },sent.filter(m=>m.type==='textPlaceExtra').at(-1));
 row('log','　春　空',40);
 row('name','青 空',80);
 row('choice','東　西',120);
 assert.deepEqual(await render(),[
  ['春',68,80,'auto'],['空',124,80,'auto'],
  ['青',40,160,'auto'],['空',96,160,'auto'],
  ['東',40,240,'none'],['西',96,240,'none']
 ]);
 assert.deepEqual(await page.evaluate(()=>{document.elementFromPoint(131,90).click();return window.lookup;}),['春空',1,124]);
 assert.equal(await page.evaluate(()=>!!document.elementFromPoint(100,246)?.closest('.megulit-place-choice')),false);
 assert.deepEqual(sent.filter(m=>m.type==='placeChoiceBoxes').at(-1).items,[{text:'東　西',x0:40,y0:240,x1:124,y1:270}]);
 row('log','星 空',22,2);
 assert.deepEqual((await render()).slice(0,2),[['星',40,44,'auto'],['空',96,44,'auto']]);
 row('log','',0,3);
 assert.equal((await render()).length,4);
});
