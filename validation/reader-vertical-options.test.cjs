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
/* 2026-12-25 KAG on a game nobody calibrated: 24 px options on rows 30 px apart, still drawn by the game, had translations and no reading */
test('options the game draws itself: each has its reading over its own words, clear of the option above',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),OPTIONS=['海を見に行く','山を見に行く'];
 const show=pitch=>page.evaluate(([texts,pitch])=>{const b=window.__megulitChinese;b.artText({clear:true});b.rubyAnnotations=async t=>[{start:0,end:1,reading:t[0]==='海'?'うみ':'やま'},{start:2,end:3,reading:'み'}];
  texts.forEach((text,i)=>b.artText({id:'ui:choice:L0:'+i,visible:true,source:'engine',role:'choice',text,translation:'去看',sw:1024,sh:576,rows:[{text,x:24,y:60+i*pitch,w:127,h:24}]}));},[OPTIONS,pitch]);
 const readings=async()=>{await new Promise(r=>setTimeout(r,300));return page.evaluate(()=>[...document.querySelectorAll('.megulit-art-reading')].filter(e=>getComputedStyle(e).visibility==='visible').map(e=>{const r=e.getBoundingClientRect();return {t:e.textContent,x:(r.left+r.right)/2,top:r.top,bottom:r.bottom};}));};
 await show(30);const v=await readings(),seen=JSON.stringify(v);
 assert.deepEqual(v.map(r=>r.t),['うみ','み','やま','み'],seen);
 v.forEach((r,i)=>{const y=60+(i>>1)*30;assert.ok(r.bottom<=y+3&&r.bottom>=y-1,'right over its option '+seen);assert.ok(r.bottom-r.top>=6,seen);if(i>1)assert.ok(r.top>=84-3,'under the option above '+seen);});
 assert.ok(v[0].x>24&&v[0].x<49&&v[1].x>60&&v[1].x<95,'over its word '+seen);
 await show(25);assert.deepEqual(await readings(),[],'no room between the rows: none');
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
test('MS Gothic: the characters after a dash are drawn like the ones before it',{skip:!findBrowser()&&'Edge not installed',timeout:120000},async t=>{
 const page=await reader(t),text='このまま――僕を、見るな。';
 await page.evaluate(text=>{const b=window.__megulitChinese,z=document.createElement('style');z.textContent='.sentence-text .char-token{-webkit-text-stroke:0!important;text-shadow:none!important}body.no-dash .megulit-dash::after{display:none!important}';document.head.append(z);
  b.localTokenize=async text=>[{surface:text,reading:text,pos:'助詞',source:'SudachiDict Full'}];b.applyGalPreferences({japaneseFont:'originalGothic',typewriter:false},{persist:false});
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:3,hookSourceOrigin:'live',hookSource:text});b.textPlaceMode({on:true,game:'x'});
  b.textPlacePage({awake:true,armed:true,engineRows:true,client:[1024,576],lines:[{id:'n2system:1',text,rects:[...text].map((_,i)=>[100+i*20,258,20,20])}]});},text);
 await page.waitForFunction(()=>document.body.classList.contains('megulit-placed')&&document.querySelectorAll('.sentence-text .megulit-dash').length===2);
 /* the same characters with the stroke of the dash taken off the page: nothing may change in them */
 const after=async()=>{await new Promise(r=>setTimeout(r,600));return (await page.c.send('Page.captureScreenshot',{format:'png',clip:{x:224,y:254,width:140,height:28,scale:1}})).data;};
 const withDash=await after();await page.evaluate(()=>document.body.classList.add('no-dash'));const without=await after();
 await page.evaluate(()=>document.querySelector('.sentence-text').style.setProperty('visibility','hidden','important'));
 assert.notEqual(await after(),without,'the characters are in the picture');
 assert.ok(withDash===without,'the characters after the dash changed when its stroke was drawn');
});
