// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 live test (装甲悪鬼村正 (装甲恶鬼村正), CHAOS;HEAD (混沌之脑)): options set in columns had a translation but no readings, and in
   MS Gothic every character came in as a thin bitmap and turned bold when its fade ended. The whole reader page in headless Edge;
   skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
async function reader(t){
 const web=await startWeb({call(){}});t.after(()=>new Promise(resolve=>web.close(resolve)));
 const browser=await launch({viewport:{width:1024,height:576}});t.after(()=>browser.close());
 const {page}=browser;
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};(window.__sent??=[]).push(...[r,r.message].filter(Boolean));
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.waitForFunction(()=>!!window.__megulitChinese?.artText);
 await page.evaluate(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');
  b.rubyAnnotations=async text=>text.includes('信用')?[{start:0,end:2,reading:'しんよう'}]:[];
  b.galLayout({readerX:0,readerY:0,readerWidth:1024,readerHeight:576,clientX:0,clientY:0,clientWidth:1024,clientHeight:576});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});b.applyGalPreferences({furigana:true},{persist:false});});
 return page;
}
test('options set in columns: the reading stands on the right of its word, the translation on the left; readings off, none is left',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 await page.evaluate(()=>window.__megulitChinese.artText({id:'choice:1',visible:true,sw:1024,sh:576,rows:[{text:'信用できる',x:550,y:220,w:20,h:100,vertical:true},{text:'わからない',x:450,y:220,w:20,h:100,vertical:true}],rowTranslations:['可以信任','不知道']}));
 const boxes=()=>page.evaluate(()=>Object.fromEntries(['megulit-art-column-reading','megulit-art-cn-column'].map(c=>[c,[...document.querySelectorAll('.'+c)].map(e=>{const r=e.getBoundingClientRect();return {text:e.textContent,left:r.left,right:r.right,mid:(r.top+r.bottom)/2};})])));
 await page.waitForFunction(()=>document.querySelectorAll('.megulit-art-cn-column').length===2);await new Promise(r=>setTimeout(r,300));
 const v=await boxes(),reading=v['megulit-art-column-reading'],cn=v['megulit-art-cn-column'];
 assert.deepEqual(reading.map(r=>r.text),['しんよう'],JSON.stringify(v));
 assert.ok(reading[0].left>=569&&reading[0].right<=585,'beside the column '+JSON.stringify(reading));
 assert.ok(Math.abs(reading[0].mid-240)<=2,'at the middle of its two characters '+JSON.stringify(reading));
 assert.ok(cn[0].right<=551,'the translation keeps the left');
 /* the window shows only what is in its region */
 const regions=await page.evaluate(()=>JSON.parse(JSON.stringify(window.__sent.filter(m=>m.type==='galHitRegions').at(-1)?.regions||[])));
 assert.ok(regions.some(r=>r.x<=reading[0].left+1&&r.x+r.width>=reading[0].right-1&&r.y<=reading[0].mid&&r.y+r.height>=reading[0].mid),'the reading is shown '+JSON.stringify(regions));
 await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({furigana:false},{persist:false}));
 assert.equal((await boxes())['megulit-art-column-reading'].length,0);
});
test('MS Gothic: a character is there at once and never as its thin bitmap; another font still fades in',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t);
 /* a line typed once: the typewriter's own style is on the page */
 await page.evaluate(()=>{const b=window.__megulitChinese;b.localTokenize=async text=>[{surface:text,reading:text,pos:'助詞',source:'SudachiDict Full'}];b.applyGalPreferences({typewriter:true},{persist:false});b.galStatus({hookActive:true,dialogVisible:true,hookSequence:3,hookSourceOrigin:'live',hookSource:'あいうえお。'});});
 await page.waitForFunction(()=>[...document.styleSheets].some(s=>{try{return [...s.cssRules].some(r=>/megulit-typewriter-pending/.test(r.selectorText||''));}catch{return false;}}));
 const fade=font=>page.evaluate(font=>{const b=window.__megulitChinese;b.applyGalPreferences({japaneseFont:font,typewriter:true},{persist:false});
  const s=document.createElement('div');s.className='sentence-text';s.dataset.megulitTyping='true';s.innerHTML='<span class="char-token">僕</span>';document.body.append(s);
  const v={fade:getComputedStyle(s.firstChild).transitionDuration,skew:getComputedStyle(document.documentElement).getPropertyValue('--megulit-gal-jp-outlines')||getComputedStyle(document.body).getPropertyValue('--megulit-gal-jp-outlines')};s.remove();return v;},font);
 const gothic=await fade('originalGothic');assert.match(gothic.skew,/matrix/);assert.equal(gothic.fade,'0s');
 assert.equal((await fade('yuMincho')).fade,'0.07s');
});
