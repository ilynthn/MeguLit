// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23, on the desktop, 塩味の夢の中（在咸味的梦中）(TyranoScript) and 旧夜今宵譚 -Trace tag-（旧夜今宵谭）(RPG Maker MZ), nobody calibrated
   either: MeguLit drew each sentence in place while the game typed it, and when the sentence itself arrived the finished line went
   blank for 0.1 to 0.5 s and was typed a second time. The kernel's real placement with the engine's real profile, its messages into
   the real reader page (headless Edge, off screen); every frame notes the characters on the screen. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const TYPED='もたもたしてたら取り逃がしちまうだろ',LINE='もたもたしてたら\n取り逃がしちまうだろ',G=26;
const rects=[...TYPED].map((c,i)=>i<8?[180+i*G,492,G,G]:[180+(i-8)*G,528,G,G]);

test('a sentence drawn while the game typed it stays on the screen when the sentence arrives',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const profile=Profiles.profileFor({engine:'rpgmaker'}),steps=[];let sent=[];
 const placement=new OverlayPlacement({send:m=>sent.push(m)});placement.profile=profile;placement.configure({},{bound:true,clientWidth:816,clientHeight:655});
 for(let n=1;n<=rects.length;n++){sent=[];placement.hook({type:'hookCharRects',engine:'rpgm',line:7,hidden:true,sw:816,sh:655,viewport:[0,0,0,0],rects:rects.slice(0,n),text:[...TYPED].slice(0,n).join('')});steps.push(sent.filter(m=>/^textPlace/.test(m.type)));}
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:816,height:655}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const out=await page.evaluate(async({LINE,profile,steps})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:816,clientHeight:655,readerX:0,readerY:470,readerWidth:816,readerHeight:184});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:false,japaneseSize:26,typewriter:true,typewriterSpeed:35},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   const frames=[];let run=true;
   const count=()=>[...document.querySelectorAll('.sentence-window .char-token')].filter(n=>n.textContent.trim()&&!n.classList.contains('megulit-typewriter-pending')&&n.getBoundingClientRect().width>0&&n.checkVisibility({visibilityProperty:true})).length;
   const watch=()=>{frames.push(count());if(run)requestAnimationFrame(watch);};requestAnimationFrame(watch);
   for(const s of steps){for(const m of s)send(m);await wait(20);}
   await wait(150);const typed=count(),from=frames.length;
   send({hookActive:true,hookSource:LINE,hookSequence:2,hookSourceOrigin:'live',hookSourceEngine:'rpgm',hookSourceLine:7});
   await wait(1200);run=false;
   return {typed,after:frames.slice(from),reader:document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)')?.textContent};},{LINE,profile,steps});
  const seen=JSON.stringify(out);
  assert.equal(out.typed,rects.length,'the whole line is drawn while the game types it '+seen);
  assert.equal(out.reader,LINE,'the reader has the sentence '+seen);
  assert.equal(Math.min(...out.after),rects.length,'no frame loses a character '+seen);
  assert.equal(Math.max(...out.after),rects.length,'no character is drawn twice '+seen);
 }finally{await browser.close();}
});
