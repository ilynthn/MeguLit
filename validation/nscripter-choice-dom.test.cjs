// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 官方 3.07 引擎实测：问句的译文画在问句正下方，正好压在第一个选项上，选项看不清，点它也点不动（点到的是译文）。
   在隐藏的浏览器里走真实的阅读层：选项紧跟问句时，译文放到选项下面。 */
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
test('问句下面就是选项：译文让开所有选项，仍在游戏画面里',{skip:!chromium,timeout:60000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:640,height:461}});
  await page.setContent('<body class="megulit-gal-bound megulit-ui-translation"><div class="sentence-window"></div></body>');
  await page.evaluate(()=>{const on=['page.engineRows','page.engineRowsFit'];window.MeguLitProfile={get:(k,d)=>on.includes(k)?true:d};window.__megulitChinese={galStatus(){}};});
  for(const f of ['island-page.js','hook-reader.js','text-place.js'])await page.addScriptTag({path:path.join(__dirname,'..','web','reader','modules',f)});
  const r=await page.evaluate(()=>{const b=window.__megulitChinese,text='どちらへ行こうか。',cells=(t,y)=>[...t].map((_,i)=>[21+i*26,y,26,26]);
   b.textPlaceMode({on:true,game:'1'});b.galStatus({hookActive:true,hookSource:text,hookSourceEngine:'nscripter',hookSourceLine:8,hookSequence:5});
   const row=document.createElement('div');row.className='megulit-cn-row';row.textContent='去哪边好呢。';document.querySelector('.megulit-hook-reader').append(row);
   b.textPlacePage({awake:true,armed:true,engineRows:true,client:[640,461],lines:[{id:'nscripter:8',text,rects:cells(text,16)}]});
   b.textPlaceExtra({client:[640,461],items:[{id:'s1.0',kind:'o',text:'海を見に行く',rects:cells('海を見に行く',44)},{id:'s1.1',kind:'o',text:'山を見に行く',rects:cells('山を見に行く',72)}]});
   return new Promise(done=>setTimeout(()=>{const c=row.getBoundingClientRect();done([c.top,c.bottom]);},800));});
  assert.ok(r[0]>=98&&r[1]<=461,'译文在最后一个选项（到 98）下面：'+r);
 }finally{await browser.close();}
});
