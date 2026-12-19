// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 live test (owner, 素晴らしき日々～不連続存在～ (美好的每一天～不连续的存在～)): the readings' outline was faint while the
   line was coming in and turned much heavier the moment it had. A thin reading outline (under one screen pixel) is drawn as a one-pixel
   ring made fainter; when the game's own edge colour for the line arrived (the drawn line measured: megulit-line-edge), it replaced the
   outline's colour and its fading with it. What a player sees: the readings keep one outline from the first frame of a line to its
   last, before and after the line is measured. The whole reader page in headless Edge; skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
/* rgb()/rgba() and color(srgb ...) as [r,g,b,alpha] in 0-255 and 0-1 */
const rgba=c=>{const n=String(c).match(/[\d.]+/g).map(Number),srgb=/^color\(srgb/.test(c),rgb=n.slice(0,3).map(v=>Math.round(srgb?v*255:v));return [...rgb,Math.round((n[3]??1)*100)/100];};

test('a reading keeps the same outline before and after the game\'s edge colour of its line arrives',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const web=await startWeb({call(){}});
 t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:{width:1280,height:720}});
 t.after(()=>browser.close());
 const {page}=browser;
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 const jp='月曜の空。';
 await page.evaluate(jp=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
  b.localTokenize=async text=>[...text].map(c=>c==='月'?{surface:c,reading:'げつ',pos:'名詞',source:'SudachiDict Full'}:c==='空'?{surface:c,reading:'そら',pos:'名詞',source:'SudachiDict Full'}:{surface:c,reading:c,pos:'助詞',source:'SudachiDict Full'});
  b.galLayout({readerX:51,readerY:504,readerWidth:1178,readerHeight:194,clientX:0,clientY:0,clientWidth:1280,clientHeight:720});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});
  /* the owner's settings for this game: white text, black outlines, the readings' outline 0.45 px (thinner than a screen pixel) */
  b.applyGalPreferences({japaneseSize:30,translationSize:22,autoScale:false,furigana:true,typewriter:false,display:'bilingual',textColor:'#ffffff',
   japaneseOutline:true,japaneseOutlineColor:'#000000',japaneseOutlineWidth:1,rubyOutline:true,rubyOutlineColor:'#000000',rubyOutlineWidth:.45},{persist:false});
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:3,hookSourceOrigin:'live',hookSource:jp});},jp);
 await page.waitForFunction(jp=>window.__megulitChinese.current===jp&&document.querySelector('.megulit-hook-reader .char-token'),jp);
 const outline=()=>page.evaluate(async()=>{for(const s of document.querySelectorAll('.megulit-hook-reader .sentence-text'))await window.__megulitChinese.prepareRuby(s);
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const node=document.querySelector('.megulit-hook-reader [data-megulit-reading]');if(!node)return null;const cs=getComputedStyle(node,'::before');
  return {reading:node.dataset.megulitReading,width:cs.webkitTextStrokeWidth,color:cs.webkitTextStrokeColor,edgeClass:document.body.classList.contains('megulit-line-edge')};});
 const before=await outline();
 assert.ok(before&&before.reading==='げつ','the reading is drawn '+JSON.stringify(before));
 assert.equal(before.edgeClass,false);
 /* the game's line measured (core/game-style-sync.cjs lineStyle): white fill, black edge */
 await page.evaluate(jp=>window.__megulitChinese.lineStyleSample({type:'lineStyleSample',text:jp,style:{fill:'#ffffff',edge:'#000000'},origin:'pixel'}),jp);
 const after=await outline();
 assert.equal(after.edgeClass,true,'the game\'s edge colour is in use '+JSON.stringify(after));
 assert.deepEqual({width:after.width,color:rgba(after.color)},{width:before.width,color:rgba(before.color)},'the same outline before and after '+JSON.stringify([before,after]));
});
