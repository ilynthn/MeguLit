// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The furigana of a line keep one size while the line is typed (cloud sample S03: 640x480, 21x20 boxes on 33 px rows; a line runs on
   where the one before it ended). The size came from the characters of the row above that were on the screen at that moment, so it
   changed when that row was typed. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const LINES=[['　友人は今にも少し泣きそうな顔をした。',i=>i<14?[300+i*21,63]:[300+(i-14)*21,96]],['彼も、うちの娘をとてもよく可愛がってくれた。',i=>i<13?[342+i*21,96]:[300+(i-13)*21,129]],
 /* a new page, typed character by character: nothing stands over the first row, the last word goes on the second one */
 ['「友人は、娘をとてもよく可愛がってくれた、いい顔だ。」',i=>i<14?[300+i*21,30]:[300+(i-14)*21,63]],['友人は泣きそうだ。',i=>[300+i*21,96]]];
const WORDS={友人:'ゆうじん',少:'すこ',泣:'な',顔:'かお',彼:'かれ',娘:'むすめ',可愛:'かわい'};
async function readerPage(browser){
 const root=path.join(__dirname,'..'),page=await browser.newPage({viewport:{width:640,height:480}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 return page;
}
test('furigana keep the size they began with until the line is whole',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const profile=Profiles.profileFor({engine:'nscripter',exe:'D:/g/Unknown.exe'});
 let out=[];const placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))out.push(m);}});
 placement.profile=profile;placement.configure({},{bound:true,clientWidth:640,clientHeight:480});placement.on=placement.hiding=true;
 const steps=LINES.map(([text,at],k)=>{out=[];if(k===2)placement.hook({type:'hookCharRects',engine:'nscripter',line:k,hidden:false,sw:640,sh:480,viewport:[0,0,0,0],rects:[],text:''});for(const [part,typing] of [...(k<2?[]:[...text].map((c,i)=>[text.slice(0,i+1),true])),[text,false]])placement.hook({type:'hookCharRects',engine:'nscripter',line:k+1,hidden:true,em:22,...(typing&&{typing}),sw:640,sh:480,viewport:[0,0,0,0],rects:[...part].map((c,i)=>[...at(i),21,20]),text:part});return {text:text.trim(),sent:out};});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const page=await readerPage(browser);
 const seen=await page.evaluate(async({profile,steps,WORDS})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
  const cut=new RegExp(Object.keys(WORDS).join('|')+'|.','gsu');
  b.localTokenize=async text=>text.match(cut).map(c=>({surface:c,reading:WORDS[c]||'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.galLayout({clientX:0,clientY:0,clientWidth:640,clientHeight:480,readerX:20,readerY:300,readerWidth:600,readerHeight:160});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:true,japaneseSize:21,typewriter:true,typewriterSpeed:35},{persist:false});
  b.textPlaceMode({on:true,game:'1'});
  const all=[];
  for(const [i,{text,sent}] of steps.entries()){
   const sizes={};let run=true;
   const look=()=>{for(const n of document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')){
     if(!n.firstElementChild.checkVisibility({opacityProperty:true,visibilityProperty:true})||getComputedStyle(n,'::before').visibility!=='visible'||!n.closest('.sentence-text').textContent.includes(text.slice(0,4)))continue;
     const s=getComputedStyle(n,'::before'),v=(sizes[n.textContent]??=[]),f=Math.round(parseFloat(s.fontSize)*100)/100;if(v.at(-1)!==f)v.push(f);}
    if(run)requestAnimationFrame(look);};
   requestAnimationFrame(look);
   send({hookActive:true,hookSource:text,hookSequence:i+1,hookSourceOrigin:'web',hookSourceEngine:'nscripter',hookSourceLine:i+1});
   for(const m of sent){send(m);if(i>1)await wait(30);}
   await wait(1800);run=false;all.push(sizes);
  }
  return all;
 },{profile,steps,WORDS});
 t.diagnostic(JSON.stringify(seen));
 assert.deepEqual(seen.map(s=>Object.keys(s).length),[4,3,4,2],'every word shows its reading: '+JSON.stringify(seen));
 for(const sizes of seen){const every=new Set(Object.values(sizes).flat());assert.equal(every.size,1,'one size from the first character on: '+JSON.stringify(sizes));}
});
