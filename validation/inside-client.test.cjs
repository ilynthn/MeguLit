// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* placement.insideClient (on for a game nobody calibrated, core/profiles/uncalibrated.cjs; web/reader/modules/game-fit.js).
   2026-12-23 モノクローム・エンパイア on its title page: the reader's own box stood at 76 % of a 1024x576 client and the text it was
   handed had fourteen rows; they ran out of the game window, down over the desktop and the taskbar.
   The real reader page in headless Edge (kept off the screen), the window and the box where that run had them. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const launch=()=>chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
const TEXT='ysr003\n==\nysr001\nysr007\nysr008\nysr031\nプレートラント王国\n白炎\n死霊使い\n炎の女神\n闇の神\nヴァラディス帝国\n「アナタの名字を入力してください」\n朽ちた木';
const CLIENT={x:451,y:254,w:1024,h:576};

async function show(browser,inside,text=TEXT){
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 const out=await page.evaluate(async({inside,text,C})=>{const b=window.__megulitChinese,send=window.readerEvent;
  b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:'',pos:'名詞',source:'SudachiDict Full'}));
  window.__megulitMode.set('translation');send({bound:true});
  send({gameProfile:{engine:'yuris',gameKey:'x',placement:{insideClient:inside}}});
  b.galLayout({clientX:C.x,clientY:C.y,clientWidth:C.w,clientHeight:C.h,readerX:C.x+205,readerY:C.y+438,readerWidth:614,readerHeight:120});
  b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:false,japaneseSize:27,typewriterSpeed:0},{persist:false});
  send({hookActive:true,hookSource:text,hookSequence:1,hookSourceOrigin:'live'});
  await new Promise(r=>setTimeout(r,1200));
  const win=document.querySelector('.sentence-window.megulit-hook-reader'),cn=win.querySelector('.megulit-cn-output');
  if(cn){cn.dataset.state='ready';cn.hidden=false;cn.textContent='译文'.repeat(60);}
  await new Promise(r=>setTimeout(r,600));
  const box=win.getBoundingClientRect(),cs=getComputedStyle(win),tokens=[...win.querySelectorAll('.sentence-text .char-token')].filter(t=>t.textContent.trim()).map(t=>t.getBoundingClientRect());
  /* what the player can see of the text: each character's box cut by the box that clips it */
  const clips=cs.overflowY!=='visible',seen=tokens.map(r=>clips?{top:Math.max(r.top,box.top),bottom:Math.min(r.bottom,box.bottom),left:r.left,right:r.right}:r).filter(r=>r.bottom>r.top);
  const ext=l=>({top:Math.min(...l.map(r=>r.top)),bottom:Math.max(...l.map(r=>r.bottom)),left:Math.min(...l.map(r=>r.left)),right:Math.max(...l.map(r=>r.right))});
  const cnBox=cn&&cn.getClientRects().length?cn.getBoundingClientRect():null;
  const before={first:tokens[0].top,scroll:win.scrollTop};
  win.dispatchEvent(new WheelEvent('wheel',{deltaY:120,bubbles:true,cancelable:true}));
  await new Promise(r=>setTimeout(r,300));
  return {tokens:tokens.length,seen:ext(seen),all:ext(tokens),first:before.first,overflow:cs.overflowY,scrollable:win.scrollHeight>win.clientHeight+1,more:win.hasAttribute('data-more'),
   cn:cnBox&&{top:Math.max(cnBox.top,clips?box.top:-1e9),bottom:Math.min(cnBox.bottom,clips?box.bottom:1e9)},wheel:win.scrollTop-before.scroll,
   placed:document.body.classList.contains('megulit-placed')||document.body.classList.contains('megulit-anchored')};
 },{inside,text,C:CLIENT});
 await page.close();return out;
}

test('a text of fourteen rows in the reader\'s own box: off it runs out of the game window (the kernel); on it stays inside, in place, and scrolls',{skip:!chromium,timeout:120000},async()=>{
 const browser=await launch();
 try{
  const bottom=CLIENT.y+CLIENT.h,right=CLIENT.x+CLIENT.w;
  const off=await show(browser,false),on=await show(browser,true),seen=JSON.stringify({off,on});
  assert.ok(!off.placed&&!on.placed,'the reader\'s own box, no place from the game '+seen);
  assert.ok(off.tokens>60&&on.tokens===off.tokens,seen);
  assert.ok(off.seen.bottom>bottom+100,'off: as on main, the text goes on below the game window '+seen);
  assert.ok(on.seen.bottom<=bottom+.5,'on: nothing of the Japanese is drawn below the game client '+seen);
  assert.ok(on.seen.top>=CLIENT.y-.5&&on.seen.left>=CLIENT.x-.5&&on.seen.right<=right+.5,'on: nor past any other edge '+seen);
  assert.ok(!on.cn||on.cn.bottom<=bottom+.5,'on: nor the translation '+seen);
  assert.ok(Math.abs(on.first-off.first)<=1,'on: the first row stays where the box is, it is not moved elsewhere '+seen);
  assert.ok(on.seen.bottom-on.seen.top>=27*1.2,'on: at least a row of it shows '+seen);
  assert.ok(on.scrollable&&on.overflow==='auto','on: the rest is on the wheel '+seen);
  assert.equal(on.more,true,'on: the lower edge fades, more below '+seen);
  assert.ok(on.wheel>0,'on: the wheel over the block scrolls it '+seen);
 }finally{await browser.close();}
});

test('a line that fits is left as it is',{skip:!chromium,timeout:120000},async()=>{
 const browser=await launch();
 try{
  const short='「……ここは、どこだろう」',off=await show(browser,false,short),on=await show(browser,true,short),seen=JSON.stringify({off,on});
  assert.deepEqual(on.all,off.all,seen);assert.equal(on.scrollable,false,seen);assert.equal(on.more,false,seen);
 }finally{await browser.close();}
});
