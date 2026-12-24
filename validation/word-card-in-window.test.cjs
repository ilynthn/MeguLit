// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24, an 800x600 game on a 1920x1080 monitor: the reader window covers the monitor, and the word card of a short line at the
   left of the game was kept inside the monitor only, so half of it lay over the desktop.
   The real reader page in headless Edge with the reader window larger than the game. A real click opens the card; its four edges have to
   lie inside the game and the word that was clicked has to stay clear. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),Profiles=require('../core/profiles/index.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const SHORT=['「にゃー。」'],PAGE=Array.from({length:13},()=>'「にゃーにゃーにゃー。」');
/* client: the game in the reader window; at: the first character, from the corner of the game */
const CASES=[
 {name:'800x600, a short line at the left',client:[560,261,800,600],at:[96,238],rows:SHORT},
 {name:'800x600, a short line at the right, near the top',client:[560,261,800,600],at:[620,20],rows:SHORT},
 {name:'800x600, a short line in the bottom corner',client:[560,261,800,600],at:[8,556],rows:SHORT},
 {name:'800x600, a page full of text',client:[560,261,800,600],at:[96,20],rows:PAGE,click:6},
 {name:'1280x720, a short line at the left',client:[320,180,1280,720],at:[20,560],rows:SHORT},
 {name:'1280x720, a short line at the right, near the top',client:[320,180,1280,720],at:[1090,20],rows:SHORT},
 {name:'a game narrower than the card',client:[700,300,320,480],at:[40,200],rows:SHORT,narrow:true},
];
const SIZE=28,PITCH=42;

test('the word card stays whole inside the game window',{skip:!chromium&&'playwright-core unavailable',timeout:240000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  for(const one of CASES)await t.test(one.name,async t=>{
   const page=await browser.newPage({viewport:{width:1920,height:1079},screen:{width:1920,height:1080}});
   try{
    await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
    await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
     switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,'“喵。”',null]}]:[]};default:return {};}}};});
    await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
    const word=await page.evaluate(async({client,at,rows,click,profile,SIZE,PITCH})=>{
     const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),[X,Y,W,H]=client;
     window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
     b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
     b.localLookup=async()=>({entries:[{spellings:['かける'],readings:['かける'],pos:['動詞'],definitions:Array.from({length:14},(_,i)=>'挂；悬挂；花费；耗费 '+i)}]});
     b.galLayout({clientX:X,clientY:Y,clientWidth:W,clientHeight:H,readerX:X,readerY:Y,readerWidth:W,readerHeight:H});
     b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
     b.applyGalPreferences({furigana:false,japaneseSize:SIZE,translationSize:20,typewriter:false},{persist:false});
     const rects=rows.flatMap((row,r)=>[...row].map((c,k)=>[at[0]+k*SIZE,at[1]+r*PITCH,SIZE,SIZE]));
     b.textPlaceMode({on:true,game:'1'});b.textPlaceAnchor(false);b.textPlacePage({awake:true,armed:true,engineRows:true,client:[W,H],lines:[{id:1,text:rows.join(''),rects}]});
     send({hookActive:true,hookSource:rows.join('\n'),hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:1});
     const want=rows[0].length*(click||0)+1,tokens=()=>[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].filter(n=>n.textContent.trim());
     for(let i=0;i<300&&tokens().length<rows.join('').length;i++)await wait(20);
     await document.fonts.ready;await wait(600);
     const r=tokens()[want].getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};
    },{...one,profile:structuredClone(Profiles.profileFor({engine:'unity'})),SIZE,PITCH});
    const [X,Y,W,H]=one.client;
    assert.ok(word.left>=X&&word.right<=X+W&&word.top>=Y&&word.bottom<=Y+H,'the word is in the game '+JSON.stringify(word));
    await page.mouse.click((word.left+word.right)/2,(word.top+word.bottom)/2);
    await page.waitForSelector('.megulit-selection-card .megulit-sense',{timeout:8000});await page.waitForTimeout(500);
    const card=await page.evaluate(()=>{const r=document.querySelector('.megulit-selection-card').getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};});
    const say=JSON.stringify({game:[X,Y,X+W,Y+H],word,card});t.diagnostic(say);
    assert.ok(card.left>=X,'left edge '+say);assert.ok(card.right<=X+W,'right edge '+say);
    assert.ok(card.top>=Y,'top edge '+say);assert.ok(card.bottom<=Y+H,'bottom edge '+say);
    assert.ok(card.bottom<=word.top||card.top>=word.bottom,'the word that was clicked is clear '+say);
    assert.ok(card.bottom-card.top>=100,'the card is still readable '+say);
    if(one.narrow)assert.ok(card.right-card.left>=W-32,'a narrower card uses the width there is '+say);
    else assert.ok(card.right-card.left>=360,'a card that fits keeps its width '+say);
   }finally{await page.close();}
  });
 }finally{await browser.close();}
});
