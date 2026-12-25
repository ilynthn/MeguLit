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

/* 2026-12-25 云端实测同一处：两个选项的译文一个在右边、一个在下面，下面那个正好叠在问句译文上。选项译文和问句译文谁先到都不许叠。 */
for(const [first,fresh] of [['问句',false],['选项',false],['问句',true]])test('问句下面紧跟选项：选项译文不和问句译文叠在一起，'+first+'译文先到'+(fresh?'；没校准过的游戏注音不缩成小字':''),{skip:!chromium,timeout:60000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:640,height:480}});
  await page.setContent('<body class="megulit-gal-bound megulit-ui-translation"><div class="sentence-window"></div></body>');
  await page.evaluate(fresh=>{const on=['page.engineRows','page.engineRowsFit','draw.placedRubyFit',...(fresh?['page.rowsAsTyped']:[])];window.MeguLitProfile={get:(k,d)=>on.includes(k)?true:d};
   window.__megulitChinese={galStatus(){},galPreferences:()=>({}),rubyAnnotations:async t=>[{start:0,end:1,reading:t[0]==='海'?'うみ':'やま'},{start:2,end:3,reading:'み'},{start:4,end:5,reading:'い'}],galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:640,clientHeight:480})};},fresh);
  for(const f of ['island-page.js','hook-reader.js','text-place.js','choice-overlay.js'])await page.addScriptTag({path:path.join(__dirname,'..','web','reader','modules',f)});
  const r=await page.evaluate(async first=>{const b=window.__megulitChinese,text='どちらへ行こうか。',names=['海を見に行く','山を見に行く'],cells=(t,y)=>[...t].map((_,i)=>[21+i*26,y,26,26]),wait=ms=>new Promise(d=>setTimeout(d,ms));
   b.textPlaceMode({on:true,game:'1'});b.galStatus({hookActive:true,hookSource:text,hookSourceEngine:'nscripter',hookSourceLine:8,hookSequence:5});
   const row=document.createElement('div');row.className='megulit-cn-row';row.innerHTML='<div class="megulit-cn-output"></div>';document.querySelector('.megulit-hook-reader').append(row);
   const question=async()=>{row.firstChild.textContent='我应该走哪条路？';await wait(500);};
   if(first==='问句')await question();
   b.textPlacePage({awake:true,armed:true,engineRows:true,client:[640,480],lines:[{id:'nscripter:8',text,rects:cells(text,16)}]});
   b.textPlaceExtra({client:[640,480],items:names.map((t,i)=>({id:'s1.'+i,kind:'o',text:t,rects:cells(t,44+i*28)}))});
   await wait(300);
   b.choiceOverlay.accept({sw:640,sh:480,items:names.map((t,i)=>({text:t,x0:21,y0:44+i*28,x1:177,y1:70+i*28}))});
   for(let id=0;id<9;id++)b.deliverChoiceTranslations(id,{rows:[{text:'去看海'},{text:'去看山'}]});
   await wait(200);if(first!=='问句')await question();await wait(500);
   const box=n=>{const c=n.getBoundingClientRect();return [c.left,c.top,c.right,c.bottom].map(Math.round);};
   const ink=rt=>{const n=rt.firstElementChild||rt,c=n.getBoundingClientRect(),size=parseFloat(getComputedStyle(n).fontSize),f=size*c.height/n.offsetHeight;return {top:(c.top+c.bottom-f)/2,bottom:(c.top+c.bottom+f)/2,size,shown:getComputedStyle(n).visibility==='visible'};};
   return {readings:[...document.querySelectorAll('.megulit-choice')].map(n=>[...n.querySelectorAll('rt')].map(ink)),question:box(row),options:[...document.querySelectorAll('.megulit-choice-cn')].map(box)};},first);
  const seen=JSON.stringify(r),apart=(a,c)=>a[2]<=c[0]||a[0]>=c[2]||a[3]<=c[1]||a[1]>=c[3];
  assert.equal(r.options.length,2,seen);
  /* 云端实测：注音只剩 6 px，看不清。没校准过的游戏注音保持宽度、压扁，不小于 8 px；校准过的照旧。
     上一行原字的墨迹到 41.. / 68..，本行从 45.. / 73.. 开始（字格上下各留 6%）：注音夹在中间，压字不超过 1 px */
  r.readings.forEach((list,i)=>{assert.equal(list.length,3,seen);for(const q of list)assert.ok(q.shown&&q.size>=(fresh?8:6)&&(fresh||q.size<7)&&q.top>=42+i*28-1.56-1&&q.bottom<=44+i*28+1.56+1,'注音不压选项和问句的字 '+seen);});
  for(const o of r.options){assert.ok(o[2]>o[0]&&apart(o,r.question),'选项译文和问句译文分开 '+seen);assert.ok(o[0]>=177&&o[2]<=640,'都在自己那行的右边 '+seen);}
 }finally{await browser.close();}
});
