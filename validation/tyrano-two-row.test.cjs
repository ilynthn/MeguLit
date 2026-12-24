// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 塩味の夢の中（在咸味的梦中）, TyranoScript on NW.js, a game nobody calibrated: a two-row message came out in the reader's
   own size (34 px against the game's 27 px glyphs), so its first row ran past the window's right side and the end of it was cut off.
   With the engine's rows (page.engineRows, as the RPG Maker layer does) every glyph stays on the game's box; the readings then take
   the room between the rows, measured by the glyphs' ink: the boxes are 34 px tall around 27 px text, and measured by the boxes the
   readings were squeezed to 6 px.
   The kernel's real placement with the engine's real profile, its messages into the real reader page (headless Edge, off screen). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

/* the game's rows, as the page reported them live: 27 px text on 27×34 boxes, row 1 from x 255 at y 587 to the window's right
   side, row 2 at y 626 (a 39 px pitch, 5 px between the boxes) */
const LINE='「えっと……次に先輩が行くところはちょっと遠い場所だから、電車に乗った方がいいんじゃないかなと思って連れてきたんだけど……」';
const FIRST=36,TOP=587,PITCH=39,W=27,H=34,EM=27;
/* the message window as [position] in the script gives it (engine/src/tyrano.rs), with a top the game's own style then changes */
const WINDOW={x:255,y:626,w:980,h:90,client:[1280,720],size:27,step:39};
const rects=[...LINE].map((c,i)=>i<FIRST?[255+i*W,TOP,W,H]:[255+(i-FIRST)*W,TOP+PITCH,W,H]);

function placed(){
 const profile=Profiles.profileFor({engine:'tyrano'}),sent=[];
 const placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.profile=profile;placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 placement.hook({type:'hookCharRects',engine:'web',line:7,hidden:true,sw:1280,sh:720,viewport:[0,0,0,0],rects,text:LINE,em:EM});
 return {profile,sent:sent.filter(m=>/^textPlace/.test(m.type))};
}

test('a TyranoScript game nobody calibrated takes the message\'s two rows as the engine\'s rows',()=>{
 const {profile,sent}=placed();
 assert.equal(Profiles.get(profile,'page.engineRows',false),true);
 const page=sent.filter(m=>m.type==='textPlacePage'&&Array.isArray(m.lines)).at(-1);
 assert.ok(page&&page.engineRows===true&&page.lines.length===1,'the line goes to the reader as a page of the engine\'s rows: '+JSON.stringify(sent.map(m=>m.type)));
});

test('a two-row TyranoScript line with readings stays on the game\'s rows inside the window, its readings at a size one can read',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const {profile,sent}=placed();
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const out=await page.evaluate(async({LINE,profile,sent,WINDOW})=>{const b=window.__megulitChinese,send=window.readerEvent;
   const ruby=[['先輩','せんぱい'],['場所','ばしょ'],['思','おも']],kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
   b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const hit=ruby.find(([w])=>text.startsWith(w,i));if(hit){out.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];out.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return out;};
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:141,readerY:536,readerWidth:998,readerHeight:184});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:34,rubyScale:0.55,typewriterSpeed:0},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:LINE,hookSequence:2,hookSourceOrigin:'web',hookSourceEngine:'web',hookSourceLine:7,
    /* as core/hook-native.cjs hands it on */hookSourceLayout:profile.placement.scriptLayout?WINDOW:null});
   await new Promise(r=>setTimeout(r,300));
   for(const m of sent)send(m);
   await new Promise(r=>setTimeout(r,1500));
   const s=document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)');
   const tops=[...s.querySelectorAll('.char-token')].map(t=>Math.round(t.getBoundingClientRect().top));
   return {rows:[...new Set(tops)].sort((a,c)=>a-c),right:Math.max(...[...s.querySelectorAll('.char-token')].map(t=>t.getBoundingClientRect().right)),bases:[...s.querySelectorAll('.megulit-ruby-base')].map(n=>({w:n.textContent,font:parseFloat(getComputedStyle(n,'::before').fontSize),top:n.getBoundingClientRect().top+parseFloat(getComputedStyle(n,'::before').top)}))};},{LINE,profile,sent,WINDOW});
  const seen=JSON.stringify(out);
  assert.equal(out.rows.length,2,'two rows '+seen);
  assert.ok(Math.abs(out.rows[0]-TOP)<=3&&Math.abs(out.rows[1]-out.rows[0]-PITCH)<=3,'the rows stand where the game\'s do, 39 px apart '+seen);
  assert.ok(out.right<=1280,'no character runs past the window\'s right side '+seen);
  assert.equal(out.bases.length,3,seen);
  /* the room between the rows' ink is about 12 px: a reading keeps at least 10 px there */
  for(const r of out.bases)assert.ok(r.font>=10,'the readings are not squeezed into the boxes\' 5 px gap '+seen);
 }finally{await browser.close();}
});
