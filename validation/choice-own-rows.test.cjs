// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 Tokyo Pandora Gate (东京潘多拉之门), RPG Maker MV, a game nobody calibrated: its two options stand on 36 px rows of 32 px
   glyphs in a choice window at the right edge. The choice overlay only knew the glyphs: the first option's translation went after it,
   ran past the game's right edge, was shrunk to 11 px and dropped between the rows over the second option; the second option's
   translation fell under the choice window. The page knows each option's own box (RPG Maker's item rect) and now says it; the overlay
   keeps every translation on its own option's row, at the player's size, inside the game.
   The engine's records as the game sent them, through the kernel (HookNative -> OverlayPlacement) into the real choice overlay
   (headless Edge, off screen). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),Profiles=require('../core/profiles/index.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

const RECORDS=['ToMe_CHARS engine=rpgm line=2 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=9 rects=1047.91,454,32,32;1079.91,454,32,32;1111.91,454,18.13,32;1130.03,454,20,32;1150.03,454,19.34,32;1169.38,454,14.69,32;1184.06,454,20.94,32;1205,454,32,32;1237,454,19,32 role=choice id=W1:0 box=1041.91,450,220,36 sel=0 text=渋谷コロニーへ戻る',
 'ToMe_CHARS engine=rpgm line=2 hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n=4 rects=1047.91,490,32,32;1079.91,490,21.56,32;1101.47,490,20.34,32;1121.81,490,20.34,32 role=choice id=W1:1 box=1041.91,486,220,36 sel=1 text=今はいい'];
const ROWS=[[1042,450,1262,486],[1042,486,1262,522]];

/* the kernel's way: the page's records -> web-ui-text (the options and their boxes) -> OverlayPlacement.extras -> placeChoiceBoxes ->
   HookNative.choiceBoxes -> the reader's hookChoices */
function choices(){
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)}),profile=Profiles.profileFor({engine:'rpgmaker'});let shown=null;
 placement.on=true;placement.client=[1280,720];placement.profile=profile;
 const hook=Object.assign(Object.create(HookNative.prototype),{state:{},profile,gameProfile:profile,textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},trace(){},now:()=>1,
  notify:o=>{if(o&&'hookChoices' in o){shown=o.hookChoices;hook.state={...hook.state,hookChoices:o.hookChoices};}},
  emit:m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);else if(m.type!=='hookDrawUi')placement.hook(m);}});
 placement.send=m=>{sent.push(m);if(m.type==='placeChoiceBoxes'&&m.items.length)HookNative.prototype.choiceBoxes.call(hook,m);};
 for(const l of RECORDS)HookNative.prototype.charRects.call(hook,l);
 return shown;
}

test('an option the page reports with its own box reaches the choice overlay with that box',()=>{
 assert.deepEqual(choices().items.map(i=>[i.text,i.row]),[['渋谷コロニーへ戻る',ROWS[0]],['今はいい',ROWS[1]]]);
});

test('every option\'s translation stays on its own row, at the player\'s size, inside the game',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const boxes=choices(),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720}),galPreferences:()=>({}),rubyAnnotations:()=>[]};</script></body>');
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  const out=await page.evaluate(async boxes=>{const b=window.__megulitChinese;b.choiceOverlay.accept(boxes);
   const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(ask.request,{rows:[{text:'重返涩谷殖民地'},{text:'现在没事了'}]});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return [...document.querySelectorAll('.megulit-choice-cn')].map(cn=>{const r=cn.getBoundingClientRect();return {text:cn.textContent,size:parseFloat(getComputedStyle(cn).fontSize),box:[r.left,r.top,r.right,r.bottom].map(Math.round)};});},boxes);
  const seen=JSON.stringify(out);
  assert.equal(out.length,2,seen);
  assert.equal(out[0].size,out[1].size,'one size for both '+seen);assert.ok(out[0].size>=20,'the player\'s size, not shrunk '+seen);
  out.forEach((t,i)=>{const [x0,y0,x1,y1]=t.box,mid=(y0+y1)/2,row=ROWS[i];
   assert.ok(mid>=row[1]&&mid<=row[3],t.text+' stands on its own option\'s row '+seen);
   assert.ok(x0>=0&&x1<=1280&&y0>=0&&y1<=720,t.text+' inside the game '+seen);
   for(const o of boxes.items)assert.ok(x1<=o.x0||x0>=o.x1||y1<=o.y0||y0>=o.y1,t.text+' over no option\'s text '+seen);});
 }finally{await browser.close();}
});
