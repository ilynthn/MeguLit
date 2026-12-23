// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 Tokyo Pandora Gate (东京潘多拉之门), RPG Maker MV, a game nobody calibrated: its teleport asks 「どの場所にワープしますか？」 in
   the message window (y 562) and opens a choice window above it (y 378-522). The game keeps the question on screen while the player
   picks; the reader hid it: "the options cover the line" was judged against the reader's whole sentence window, which on a placed line
   is far larger than the line drawn in it, so the question was gone and the message window stood empty. The judgement is the two
   things' real places now: the options' boxes against the line as drawn. A line in the reader's own box is judged against that box, as
   before.
   The page's records as the game sent them, through the kernel into the real reader page (headless Edge, off screen). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),Profiles=require('../core/profiles/index.cjs');
const root=path.join(__dirname,'..');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

const QUESTION='どの場所にワープしますか？';
const LINE='ToMe_CHARS engine=rpgm line=1 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=13 rects=98,562,17.63,32;115.63,562,20.31,32;135.94,562,32,32;167.94,562,32,32;199.94,562,20.94,32;220.88,562,19.69,32;240.56,562,14.69,32;255.25,562,18.75,32;274,562,19.38,32;293.38,562,18.75,32;312.13,562,19.97,32;332.09,562,21.56,32;353.66,562,21,32 text='+QUESTION;
const OPTIONS=['ToMe_CHARS engine=rpgm line=1 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=6 rects=526.2,382,32,32;558.2,382,32,32;590.2,382,18.13,32;608.33,382,20,32;628.33,382,19.34,32;647.67,382,14.69,32 role=choice id=W1:0 box=520.2,378,239,36 sel=1 text=横浜コロニー',
 'ToMe_CHARS engine=rpgm line=1 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=5 rects=526.2,418,32,32;558.2,418,32,32;590.2,418,32,32;622.2,418,32,32;654.2,418,32,32 role=choice id=W1:1 box=520.2,414,239,36 sel=0 text=第二監獄島',
 'ToMe_CHARS engine=rpgm line=1 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=9 rects=526.2,454,18.75,32;544.95,454,16.56,32;561.52,454,19.69,32;581.2,454,20.63,32;601.83,454,14.69,32;616.52,454,32,32;657.8,454,32,32;689.8,454,32,32;721.8,454,32,32 role=choice id=W1:2 box=520.2,450,239,36 sel=0 text=フォスター社下層街',
 'ToMe_CHARS engine=rpgm line=1 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=5 rects=526.2,490,19.69,32;545.89,490,20.31,32;566.2,490,18.44,32;584.64,490,20.34,32;604.98,490,16.25,32 role=choice id=W1:3 box=520.2,486,239,36 sel=0 text=やめておく'];
/* the kernel's way (validation/choice-own-rows.test.cjs): the page's records -> the options and their boxes -> the reader's hookChoices */
function choices(records,dy=0){
 const placement=new OverlayPlacement({send(){}}),profile=Profiles.profileFor({engine:'rpgmaker',exe:'D:/g/Game.exe'});let shown=null;
 placement.on=true;placement.client=[1280,720];placement.profile=profile;
 const hook=Object.assign(Object.create(HookNative.prototype),{state:{},profile,gameProfile:profile,textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},trace(){},now:()=>1,
  notify:o=>{if(o&&'hookChoices' in o){shown=o.hookChoices;hook.state={...hook.state,hookChoices:o.hookChoices};}},
  emit:m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);else if(m.type!=='hookDrawUi')placement.hook(m);}});
 placement.send=m=>{if(m.type==='placeChoiceBoxes'&&m.items.length)HookNative.prototype.choiceBoxes.call(hook,m);};
 for(const l of records)HookNative.prototype.charRects.call(hook,l);
 if(dy)for(const i of shown.items){i.y0+=dy;i.y1+=dy;if(i.row){i.row[1]+=dy;i.row[3]+=dy;}}
 return shown;
}
async function reader(browser,run){
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 try{return await run(page);}finally{await page.close();}
}
/* the question on screen, then the options; placed: the line is drawn on the game's own place (in-place display) */
const scene=(page,{placed,options})=>page.evaluate(async({placed,options,QUESTION})=>{const b=window.__megulitChinese,send=window.readerEvent;
 b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:'',pos:'助詞',source:'SudachiDict Full'}));
 window.__megulitMode.set('translation');send({bound:true});
 send({gameProfile:{engine:'rpgmaker',gameKey:'x'}});
 b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:80,readerY:540,readerWidth:1120,readerHeight:180});
 b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
 b.applyGalPreferences({furigana:true,typewriterSpeed:0},{persist:false});
 if(placed){b.textPlaceMode({on:true,game:'1'});b.textPlaceAnchor(true);}
 send({hookActive:true,hookSource:QUESTION,hookSequence:1,hookSourceOrigin:'live',hookSourceEngine:'rpgm',hookSourceLine:1});
 await new Promise(r=>setTimeout(r,300));
 if(placed)b.textPlace({text:QUESTION,client:[1280,720],rects:[[98,562,17.63,32],[115.63,562,20.31,32],[135.94,562,32,32],[167.94,562,32,32],[199.94,562,20.94,32],[220.88,562,19.69,32],[240.56,562,14.69,32],[255.25,562,18.75,32],[274,562,19.38,32],[293.38,562,18.75,32],[312.13,562,19.97,32],[332.09,562,21.56,32],[353.66,562,21,32]]});
 await new Promise(r=>setTimeout(r,900));
 send({hookChoices:options});
 await new Promise(r=>setTimeout(r,500));
 const win=document.querySelector('.sentence-window:not(.megulit-island-page)'),s=win?.querySelector('.sentence-text'),cs=win&&getComputedStyle(win),box=n=>{const r=n?.getBoundingClientRect();return r?[r.left,r.top,r.right,r.bottom].map(Math.round):null;},ink=()=>{const rs=[...(s?.querySelectorAll('.char-token')||[])].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);return rs.length?[Math.min(...rs.map(r=>r.left)),Math.min(...rs.map(r=>r.top)),Math.max(...rs.map(r=>r.right)),Math.max(...rs.map(r=>r.bottom))].map(Math.round):null;};
 return {placed:document.body.classList.contains('megulit-placed')||document.body.classList.contains('megulit-anchored'),covers:document.body.classList.contains('megulit-choice-covers-line'),up:document.body.classList.contains('megulit-choices-up'),
  shown:!!cs&&cs.visibility!=='hidden'&&Number(cs.opacity)>0,text:s?.textContent||'',line:ink(),window:box(win),options:[...document.querySelectorAll('.megulit-choice')].map(box)};},{placed,options,QUESTION});

test('the question stays on screen while the options are up, when no option lies over it',{skip:!chromium&&'playwright-core unavailable',timeout:120000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const out=await reader(browser,page=>scene(page,{placed:true,options:choices(OPTIONS)})),seen=JSON.stringify(out);
  assert.ok(out.placed&&out.up&&out.options.length===4,seen);
  assert.ok(out.text.includes('ワープ'),seen);
  for(const o of out.options)assert.ok(o[3]<=out.line[1]||o[1]>=out.line[3]||o[2]<=out.line[0]||o[0]>=out.line[2],'no option lies over the question '+seen);
  assert.equal(out.covers,false,'the options do not cover the line '+seen);
  assert.equal(out.shown,true,'the question is still drawn '+seen);
 }finally{await browser.close();}
});

test('options that do lie over the line still take its place, on a placed line and in the reader\'s own box',{skip:!chromium&&'playwright-core unavailable',timeout:120000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  /* the same options 110 px lower: the fourth row lies on the question (y 562-594) */
  const over=await reader(browser,page=>scene(page,{placed:true,options:choices(OPTIONS,110)})),seen=JSON.stringify(over);
  assert.ok(over.placed&&over.up,seen);assert.equal(over.covers,true,seen);assert.equal(over.shown,false,seen);
  /* not placed: the reader's own box, judged whole, as before */
  const own=await reader(browser,page=>scene(page,{placed:false,options:choices(OPTIONS,110)})),oseen=JSON.stringify(own);
  assert.equal(own.placed,false,oseen);
  assert.ok(own.options.some(o=>o[0]<own.window[2]&&o[2]>own.window[0]&&o[1]<own.window[3]&&o[3]>own.window[1]),'an option lies over the reader\'s box '+oseen);
  assert.equal(own.covers,true,oseen);assert.equal(own.shown,false,oseen);
 }finally{await browser.close();}
});
