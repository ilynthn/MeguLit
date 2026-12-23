// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 Tokyo Pandora Gate (东京潘多拉之门), RPG Maker MV, a game nobody calibrated: a two-row line of the message window, with
   readings on, came out with the reader's own row pitch (56.78 px against the game's 40) and its first row was pushed up out of the
   message window. The RPG Maker path reports the whole window as one line with a box for every character of both rows, but the
   engine's uncalibrated layer did not say so (page.engineRows), so the line went through the generic anchored layout: the reader's
   own rows, moved up when their bottom passed the client. With the engine's rows (as the KiriKiri and NScripter layers already do)
   every glyph stays on the game's box and the readings take the room between the rows.
   The kernel's real placement with the engine's real profile, its messages into the real reader page (headless Edge, off screen). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

/* the game's rows: 「こ、これは・・・。」 at y 562, the rest at y 602 (28 px glyphs, a 40 px pitch; the window's inside starts at 550) */
const LINE='こ、これは・・・。まさか、本当に存在したとは・・・。',TOP=562,PITCH=40,GLYPH=28,WINDOW=550;
const rects=[...LINE].map((c,i)=>i<9?[266+i*GLYPH,TOP,GLYPH,GLYPH]:[266+(i-9)*GLYPH,TOP+PITCH,GLYPH,GLYPH]);

function placed(){
 const profile=Profiles.profileFor({engine:'rpgmaker'}),sent=[];
 const placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.profile=profile;placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 placement.hook({type:'hookCharRects',engine:'rpgm',line:7,hidden:true,sw:1280,sh:720,viewport:[0,0,0,0],rects,text:LINE});
 return {profile,sent:sent.filter(m=>/^textPlace/.test(m.type))};
}

test('an RPG Maker game nobody calibrated takes the window\'s two rows as the engine\'s rows',()=>{
 const {profile,sent}=placed();
 assert.equal(Profiles.get(profile,'page.engineRows',false),true);
 const page=sent.filter(m=>m.type==='textPlacePage'&&Array.isArray(m.lines)).at(-1);
 assert.ok(page&&page.engineRows===true&&page.lines.length===1,'the line goes to the reader as a page of the engine\'s rows: '+JSON.stringify(sent.map(m=>m.type)));
});

test('a two-row RPG Maker line with readings stays on the game\'s rows, inside the message window',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const {profile,sent}=placed();
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const out=await page.evaluate(async({LINE,profile,sent})=>{const b=window.__megulitChinese,send=window.readerEvent;
   const ruby=[['本当','ほんとう'],['存在','そんざい']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
   b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=ruby.find(([w])=>text.startsWith(w,i));if(hit){out.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];out.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return out;};
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:141,readerY:536,readerWidth:998,readerHeight:184});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:28,rubyScale:0.5,typewriterSpeed:0},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:LINE,hookSequence:2,hookSourceOrigin:'live',hookSourceEngine:'rpgm',hookSourceLine:7});
   await new Promise(r=>setTimeout(r,300));
   for(const m of sent)send(m);
   await new Promise(r=>setTimeout(r,1500));
   const s=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)');
   const tops=[...s.querySelectorAll('.char-token')].map(t=>Math.round(t.getBoundingClientRect().top));
   return {rows:[...new Set(tops)].sort((a,c)=>a-c),bases:[...s.querySelectorAll('.megulit-ruby-base')].map(n=>({w:n.textContent,top:n.getBoundingClientRect().top+parseFloat(getComputedStyle(n,'::before').top)}))};},{LINE,profile,sent});
  const seen=JSON.stringify(out);
  assert.equal(out.rows.length,2,'two rows '+seen);
  assert.ok(Math.abs(out.rows[0]-TOP)<=3&&Math.abs(out.rows[1]-out.rows[0]-PITCH)<=3,'the rows stand where the game\'s do, 40 px apart '+seen);
  assert.equal(out.bases.length,2,seen);
  for(const r of out.bases)assert.ok(r.top>=WINDOW,'no reading leaves the message window '+seen);
 }finally{await browser.close();}
});
