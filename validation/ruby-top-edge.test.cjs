// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 cloud sample S54 (640x480, 26 px text on y 16): the readings of the first row stood half outside the game's picture and were
   cut off there. They stay inside it now; the readings of the rows below are where they were. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const TEXT='どちらへ行こうか、誰もまだ知らない。',WORDS={行:'い',誰:'だれ',知:'し'};
async function readerPage(browser){
 const root=path.join(__dirname,'..'),page=await browser.newPage({viewport:{width:640,height:480}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 return page;
}
/* 2027-01-02: the last one is a player who set the readings as small as they go: they are 6 px already and are not set flatter */
for(const [y,least,scale] of [[16,9],[9,6],[2,6],[2,6,.2]])test('the readings of a row on y '+y+(scale?' set to their smallest':'')+' stay inside the picture',{timeout:90000},async t=>{
 let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const profile=Profiles.profileFor({engine:'nscripter',exe:'D:/g/Unknown.exe'});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 t.after(()=>browser.close());
 const look=async top=>{
  const sent=[],placement=new OverlayPlacement({send:m=>{if(/^textPlace/.test(m.type))sent.push(m);}});
  placement.profile=profile;placement.configure({},{bound:true,clientWidth:640,clientHeight:480});placement.on=placement.hiding=true;
  placement.hook({type:'hookCharRects',engine:'nscripter',line:1,hidden:true,sw:640,sh:480,viewport:[0,0,0,0],text:TEXT,rects:[...TEXT].map((c,i)=>i<9?[21+i*26,top,26,26]:[21+(i-9)*26,top+40,26,26])});
  const page=await readerPage(browser);
  const seen=await page.evaluate(async({profile,sent,TEXT,WORDS,scale})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   const cut=new RegExp(Object.keys(WORDS).join('|')+'|.','gsu');
   b.localTokenize=async text=>text.match(cut).map(c=>({surface:c,reading:WORDS[c]||'',pos:'名詞',source:'SudachiDict Full'}));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:640,clientHeight:480,readerX:20,readerY:300,readerWidth:600,readerHeight:160});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:26,typewriterSpeed:0,...(scale&&{rubyScale:scale})},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:TEXT,hookSequence:1,hookSourceOrigin:'web',hookSourceEngine:'nscripter',hookSourceLine:1});
   for(const m of sent)send(m);await wait(1800);
   return Object.fromEntries([...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .megulit-ruby-base[data-megulit-reading]')].map(n=>{
    /* what is painted: the reading's ink, set flatter about the middle of its box where its row has little room */
    const s=getComputedStyle(n,'::before'),em=parseFloat(s.fontSize),flat=new DOMMatrix(s.transform).d,middle=n.getBoundingClientRect().top+parseFloat(s.top)-em/2;
    const c=document.createElement('canvas').getContext('2d');c.font=em+'px '+s.fontFamily;const m=c.measureText(WORDS[n.textContent]),base=(m.fontBoundingBoxAscent-m.fontBoundingBoxDescent)/2;
    return [n.textContent,{size:em*flat,top:middle-(m.actualBoundingBoxAscent-base)*flat,bottom:middle+(m.actualBoundingBoxDescent+base)*flat,glyph:n.firstElementChild.getBoundingClientRect().top}];}));
  },{profile,sent,TEXT,WORDS,scale});
  await page.close();return seen;
 };
 const seen=await look(y),told=JSON.stringify(seen);t.diagnostic(told);
 assert.deepEqual(Object.keys(seen),['行','誰','知'],told);
 assert.ok(seen.行.top>=-.1,'inside the picture '+told);assert.ok(seen.行.size>=least,'no smaller than it has to be '+told);
 if(y>=9)assert.ok(seen.行.bottom<=seen.行.glyph+2,'over its own character '+told);
 /* the same two rows in the middle of the picture: the second row is no different for the edge over the first one */
 const middle=await look(200);
 for(const w of ['誰','知']){assert.equal(seen[w].size,middle[w].size,told+JSON.stringify(middle));assert.ok(Math.abs(seen[w].glyph-seen[w].bottom-(middle[w].glyph-middle[w].bottom))<.1,told+JSON.stringify(middle));}
});
