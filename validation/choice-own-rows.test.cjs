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
function choices(RECORDS,engine,client,draw={}){
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)}),profile={...Profiles.profileFor({engine})};let shown=null;
 profile.draw={...profile.draw,...draw};placement.on=true;placement.client=client;placement.profile=profile;
 const hook=Object.assign(Object.create(HookNative.prototype),{state:{},profile,gameProfile:profile,textPathActive:true,drawLog(){},engineDrawLine(){},nativeLineRuby(){},trace(){},now:()=>1,
  notify:o=>{if(o&&'hookChoices' in o){shown=o.hookChoices;hook.state={...hook.state,hookChoices:o.hookChoices};}},
  emit:m=>{if(m.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);else if(m.type!=='hookDrawUi')placement.hook(m);}});
 placement.send=m=>{sent.push(m);if(m.type==='placeChoiceBoxes'&&m.items.length)HookNative.prototype.choiceBoxes.call(hook,m);};
 for(const l of RECORDS)HookNative.prototype.charRects.call(hook,l);
 return shown;
}

test('an option the page reports with its own box reaches the choice overlay with that box',()=>{
 assert.deepEqual(choices(RECORDS,'rpgmaker',[1280,720]).items.map(i=>[i.text,i.row]),[['渋谷コロニーへ戻る',ROWS[0]],['今はいい',ROWS[1]]]);
});

test('every option\'s translation stays on its own row, at the player\'s size, inside the game',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const boxes=choices(RECORDS,'rpgmaker',[1280,720]),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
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

/* 2026-12-25 (cloud run, a game nobody calibrated) options read off the picture: 30 px letters on plates 61 px high, the plates found on the
   picture as well (native/PageLocator.cs). Each translation lay across the lower edge of its plate; it is laid out inside the plate now. */
test('options read off the picture keep their translations off the edges of their plates',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const at=[[480,204,793,234],[478,286,791,313]],plates=[[377,187,902,248],[377,267,902,328]];let shown=null;
 const h=Object.assign(Object.create(HookNative.prototype),{state:{},profile:Profiles.profileFor({engine:'bgi',exe:'game.exe'}),choiceOptions:['このまま話を続ける','いいから話を飛ばす'],choice:{},trace(){},now:()=>1,notify:o=>{shown=o.hookChoices;}});
 h.choiceBoxes({sw:1280,sh:720,plates,drawn:true,missed:[],items:h.choiceOptions.map((text,i)=>({text,x0:at[i][0],y0:at[i][1],x1:at[i][2],y1:at[i][3]}))});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720}),galPreferences:()=>({})};</script></body>');
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  const out=await page.evaluate(async boxes=>{const b=window.__megulitChinese;b.choiceOverlay.accept(boxes);
   const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(ask.request,{rows:[{text:'就这样继续说下去'},{text:'别管了，跳过这段话'}]});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return [...document.querySelectorAll('.megulit-choice-cn')].map(cn=>{const r=cn.getBoundingClientRect();return {size:parseFloat(getComputedStyle(cn).fontSize),box:[r.left,r.top,r.right,r.bottom].map(Math.round)};});},shown);
  const seen=JSON.stringify(out);assert.equal(out.length,2,seen);
  out.forEach((t,i)=>{const [x0,y0,x1,y1]=t.box;assert.ok(plates.every(p=>x1<=p[0]||x0>=p[2]||y1<=p[1]||y0>=p[3]||x0>=p[0]-1&&x1<=p[2]+1&&y0>=p[1]-1&&y1<=p[3]+1),'over no plate edge '+seen);
   assert.ok((y0+y1)/2>plates[i][1]&&(y0+y1)/2<plates[i][3],'on its own option '+seen);assert.ok(t.size>=12,seen);
   for(const o of at)assert.ok(x1<=o[0]||x0>=o[2]||y1<=o[1]||y0>=o[3],'over no option '+seen);});
 }finally{await browser.close();}
});

/* 2026-12-25 (cloud run) a confirmation with two buttons side by side: the first translation stood between them, the second on the line below */
test('two buttons side by side: every translation belongs to its button and lies on nothing else',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const at=[[439,324,571,388],[681,324,870,385]],plates=[[398,316,608,396],[673,316,883,396]],texts=[[361,275,743,306],[654,414,899,437]];let shown=null;
 const h=Object.assign(Object.create(HookNative.prototype),{state:{},profile:Profiles.profileFor({engine:'bgi',exe:'game.exe'}),choiceOptions:['はい','いいえ'],choice:{},trace(){},now:()=>1,notify:o=>{shown=o.hookChoices;}});
 h.choiceBoxes({sw:1280,sh:720,plates,texts,drawn:true,missed:[],items:h.choiceOptions.map((text,i)=>({text,x0:at[i][0],y0:at[i][1],x1:at[i][2],y1:at[i][3]}))});
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720}),galPreferences:()=>({})};</script></body>');
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  const out=await page.evaluate(async boxes=>{const b=window.__megulitChinese;b.choiceOverlay.accept(boxes);
   const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(ask.request,{rows:[{text:'是的'},{text:'不'}]});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return [...document.querySelectorAll('.megulit-choice-cn')].map(cn=>{const r=cn.getBoundingClientRect();return {size:parseFloat(getComputedStyle(cn).fontSize),box:[r.left,r.top,r.right,r.bottom].map(Math.round)};});},shown);
  const seen=JSON.stringify(out);assert.equal(out.length,2,seen);
  out.forEach((t,i)=>{const [x0,y0,x1,y1]=t.box;assert.ok(plates.every(p=>x1<=p[0]||x0>=p[2]||y1<=p[1]||y0>=p[3]||x0>=p[0]-1&&x1<=p[2]+1&&y0>=p[1]-1&&y1<=p[3]+1),'over no plate edge '+seen);
   assert.ok((x0+x1)/2>plates[i][0]&&(x0+x1)/2<plates[i][2],'at its own button '+seen);assert.ok(t.size>=12,seen);
   for(const o of [...at,...texts])assert.ok(x1<=o[0]||x0>=o[2]||y1<=o[1]||y0>=o[3],'over no option '+seen);});
 }finally{await browser.close();}
});

/* 2026-12-25 (cloud run) two hexagons side by side, no box found for either: the second option was read two pixels lower, counted as the one
   under the first, and the first translation went after its option, across the second one */
test('two options side by side without a box: no translation lies on the other option, long ones neither',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const at=[[333,253,580,303],[692,255,938,303]],browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{for(const rows of [['这是你的生日','欢迎回来'],['今天是你的生日对不对呀真的吗','欢迎回来我们一直都在等你回家']]){
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720}),galPreferences:()=>({})};</script></body>');
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  const out=await page.evaluate(async([at,rows])=>{const b=window.__megulitChinese;b.choiceOverlay.accept({sw:1280,sh:720,items:['お誕生っす','お戻りっす'].map((text,i)=>({text,x0:at[i][0],y0:at[i][1],x1:at[i][2],y1:at[i][3]}))});
   const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(ask.request,{rows:rows.map(text=>({text}))});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   return [...document.querySelectorAll('.megulit-choice-cn')].map(cn=>{const r=cn.getBoundingClientRect();return {size:parseFloat(getComputedStyle(cn).fontSize),box:[r.left,r.top,r.right,r.bottom].map(Math.round)};});},[at,rows]);
  const seen=JSON.stringify(out),clear=(a,c)=>a[2]<=c[0]||a[0]>=c[2]||a[3]<=c[1]||a[1]>=c[3];assert.equal(out.length,2,seen);
  assert.ok(clear(out[0].box,out[1].box),'not over each other '+seen);
  out.forEach((t,i)=>{const x=(t.box[0]+t.box[2])/2;assert.ok(x>at[i][0]&&x<at[i][2],'at its own option '+seen);assert.ok(t.size>=12,seen);
   assert.ok(clear(t.box,at[1-i]),'not over the other option '+seen);});await page.close();}
 }finally{await browser.close();}
});

/* #2203: boxes OCR read, their upper edge the ink's: the readings lay on the upper half of the kanji */
test('options OCR found: a reading ends above the glyphs, as for options the engine places',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const at=[[388,86,871,113],[386,197,1020,224]],words=['何かが、女の子たちを肉の塊に変えている。','流れてきた血に身体を半分浸したまま、じっと息を殺す。'],browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__megulitTranslateRequest=()=>{};window.MeguLitProfile={get:(k,d)=>k==="draw.placedRubyFit"?true:d};window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720}),galPreferences:()=>({}),rubyAnnotations:t=>[{start:0,end:1,reading:t[0]==="何"?"なに":"なが"}]};</script></body>');
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  const out=await page.evaluate(async([at,words])=>{window.__megulitChinese.choiceOverlay.accept({sw:1280,sh:720,items:words.map((text,i)=>({text,x0:at[i][0],y0:at[i][1],x1:at[i][2],y1:at[i][3]}))});
   for(let i=0;i<6;i++)await new Promise(r=>requestAnimationFrame(r));
   return [...document.querySelectorAll('.megulit-choice-jp rt')].map(rt=>{const r=rt.getBoundingClientRect(),size=parseFloat(getComputedStyle(rt).fontSize);return {size,bottom:(r.top+r.bottom+size)/2};});},[at,words]);
  const seen=JSON.stringify(out);assert.equal(out.length,2,seen);
  out.forEach((r,i)=>{assert.ok(r.size>=8,seen);assert.ok(r.bottom<=at[i][1]+3,'above the ink '+seen);assert.ok(r.bottom>=at[i][1]-12,'and next to it '+seen);});
 }finally{await browser.close();}
});

/* 2026-12-25 (cloud run) pale yellow translations on a cream wall could hardly be read. How bright the picture is under a translation picks its
   ink; an option read with a doubtful letter shows no reading, its translation stays */
test('a translation on a light ground is dark with a light rim, on a dark ground as before; a colour the user picked stays; no reading for a doubtful option',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const shades=Buffer.alloc(3600);for(let y=0;y<45;y++)for(let x=0;x<80;x++)shades[y*80+x]=y<24?225:40;/* light above, dark below */
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__sent=[];window.__prefs={};window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:1280,clientHeight:720}),galPreferences:()=>__prefs,rubyAnnotations:t=>[{start:0,end:1,reading:'+"'よみ'"+'}]};</script></body>');
  for(const f of ['game-style','choice-overlay'])await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules',f+'.js'),'utf8')});
  const show=(prefs,fresh=false)=>page.evaluate(async([shades,prefs,fresh])=>{const b=window.__megulitChinese;window.__prefs=prefs;window.MeguLitProfile={get:(k,d)=>fresh&&k==='page.rowsAsTyped'?true:d};b.choiceOverlay.accept(null);
   b.choiceOverlay.accept({sw:1280,sh:720,shades,items:[{text:'鏡の事',x0:400,y0:200,x1:640,y1:240,doubt:true},{text:'司の事',x0:400,y0:500,x1:640,y1:540}]});
   const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(ask.request,{rows:[{text:'想着镜'},{text:'想着司'}]});await new Promise(r=>setTimeout(r,100));
   return [...document.querySelectorAll('.megulit-choice')].map(n=>{const cn=n.querySelector('.megulit-choice-cn'),c=getComputedStyle(cn);return {text:cn.textContent,stroke:parseFloat(c.webkitTextStrokeWidth),strokeInk:c.webkitTextStrokeColor.match(/[\d.]+/g).map(Number),ink:c.color.match(/[\d.]+/g).map(Number),rim:c.textShadow.match(/[\d.]+/g).map(Number).slice(0,3),readings:n.querySelectorAll('rt').length};});},[shades.toString('base64'),prefs,fresh]);
  const light=v=>v[0]*.2126+v[1]*.7152+v[2]*.0722,[a,b]=await show({}),seen=JSON.stringify([a,b]);
  assert.ok(light(a.ink)<90&&light(a.rim)>200,'dark ink, light rim '+seen);assert.ok(light(b.ink)>200&&light(b.rim)<40,'pale ink, dark rim '+seen);
  assert.deepEqual([a.readings,b.readings,a.text],[0,1,'想着镜'],seen);
  /* 2026-12-25 (cloud run) one pixel strokes with a light rim still looked pale: heavier in a game nobody calibrated, as before in the others */
  assert.deepEqual([a.stroke,b.stroke],[0,0],seen);
  const [c,d]=await show({},true);assert.ok(c.stroke>0&&light(c.strokeInk)<90,JSON.stringify(c));assert.equal(d.stroke,0,JSON.stringify(d));
  const [own]=await show({choiceCnColor:'#ffffff'});assert.deepEqual(own.ink.slice(0,3),[255,255,255]);
 }finally{await browser.close();}
});

/* 2026-12-23 レイジングループ（人狼村之谜）, KEMCO's Unity component: five buttons, their text boxes and glyph cells as measured in a
   1600x900 window. The plugin only told the text's own box, so no translation had room and the readings stood on the characters.
   With the button told, every translation stands right under its option inside the button, and no reading touches the option. */
const KEMCO=[['１．このゲームは？',582.75,91.5],['２．独特な機能は？',582.75,251.5],['３．その他の機能は？',558.75,411.5],['４．動画やシェアについて',510.75,571.5],['５．もう大丈夫（本編へＧＯ！）',438.75,731.5]];
const kemcoRecords=k=>KEMCO.map(([text,x,y],i)=>'ToMe_CHARS engine=unity line=1000001 hidden=1 sw='+1600*k+' sh='+900*k+' vx=0 vy=0 vw='+1600*k+' vh='+900*k+' n='+[...text].length+' rects='+[...text].map((_,j)=>[x+j*48,y,48,67].map(v=>+(v*k).toFixed(1)).join(',')).join(';')+' role=choice id=Kchoice:'+i+' box='+[254,y-40.5,1092,148].map(v=>+(v*k).toFixed(1)).join(',')+' text='+text);
const READINGS={'独特':'どくとく','機能':'きのう','他':'た','動画':'どうが','大丈夫':'だいじょうぶ','本編':'ほんぺん'};
/* ランスX（兰斯10）, 1920×1080, the engine's own records: 25 px glyphs in 36 px text parts, on buttons 70 px high whose bottom edges are at
   572 and 662 (measured on the screen). The readings lay on the glyphs' upper strokes and the translations across the buttons' edges. */
async function aliceOptions(view,options,readings,translations){
 const {AliceLive}=require('../core/alice-draw.cjs');let menu=null;
 const live=new AliceLive({view,captions:()=>options.map(o=>o[0]),emit(){},choices:m=>menu=m});
 options.forEach(([text,...at],i)=>live.feed('ToMe_DRAWRUN engine=alicesoft ev=opt i='+i+' n='+options.length+' at='+at.join(':')+' text='+text));
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:view[0],height:view[1]}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"></body>');
  await page.evaluate(([[w,h],readings])=>{window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.MeguLitProfile={get:(k,d)=>k==='draw.placedRubyFit'?true:d};
   window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:w,clientHeight:h}),galPreferences:()=>({}),rubyAnnotations:t=>readings[t]||[]};},[view,readings]);
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  return await page.evaluate(async([menu,rows])=>{const b=window.__megulitChinese;b.choiceOverlay.accept(menu);const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);
   b.deliverChoiceTranslations(ask.request,{rows:rows.map(text=>({text}))});await new Promise(r=>setTimeout(r,200));
   return [...document.querySelectorAll('.megulit-choice')].map(n=>{const c=n.querySelector('.megulit-choice-cn'),cn=c.getBoundingClientRect(),rt=n.querySelector('rt'),r=rt.getBoundingClientRect(),size=parseFloat(getComputedStyle(rt).fontSize);
    return {cn:[cn.top,cn.bottom,parseFloat(getComputedStyle(c).fontSize)],left:cn.left,right:cn.right,ruby:(r.top+r.bottom+size)/2,rubyTop:(r.top+r.bottom-size)/2,x:r.left,shown:getComputedStyle(rt).visibility};});},[menu,translations]);
 }finally{await browser.close();}
}
test('options AliceSoft draws: readings clear of the glyphs, translations inside the buttons',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const koe=[{start:0,end:1,reading:'こえ'}];
 const out=await aliceOptions([1920,1080],[['声をかける',896,518,126,36],['声をかけない',884,608,151,36]],{'声をかける':koe,'声をかけない':koe},['与之交谈','不与他说话']),seen=JSON.stringify(out);
 [[526,572],[616,662]].forEach(([glyphs,edge],i)=>{const o=out[i];
  assert.ok(o.ruby<=glyphs+1,'the reading ends where the glyphs begin '+seen);
  assert.ok(o.cn[1]<=edge&&o.cn[0]>=glyphs+22,'the translation is under the option, on its button '+seen);assert.ok(o.cn[2]>=14,seen);});
 assert.ok(Math.abs(out[0].x-896)<2&&Math.abs(out[1].x-884)<2,seen);
});
/* 戦国ランス（战国兰斯）, 800×600: the engine's own records. 14 px between two options: a translation there lay under the next one's reading */
test('options AliceSoft draws close together: the translations follow them on their rows, off every reading and option',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const opts=[['一揆が発生しています',230,268,200,20],['武力で鎮圧する',337,305,126,18],['放置する',364,337,72,18]];
 const out=await aliceOptions([800,600],opts,{'一揆が発生しています':[{start:0,end:2,reading:'いっき'}],'武力で鎮圧する':[{start:0,end:2,reading:'ぶりょく'}],'放置する':[{start:0,end:2,reading:'ほうち'}]},['发生了起义','以武力镇压','放着不管']),seen=JSON.stringify(out);
 out.forEach((o,i)=>{const [,x,y,w,h]=opts[i];
  assert.ok(o.left>=x+w&&o.right<=800,'after the option '+seen);assert.ok(o.cn[0]>=y-3&&o.cn[1]<=y+h+3,'on its row '+seen);
  assert.equal(o.shown,'visible');assert.ok(o.ruby<=y+3,'the reading is over its option '+seen);
  if(i)assert.ok(o.rubyTop>=opts[i-1][2]+opts[i-1][4]-3,'and under the one above '+seen);});
});
for(const k of [1,1.2])test('every translation stands under its option inside the button and no reading touches the option, '+1600*k+' px wide',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const client=[1600*k,900*k],boxes=choices(kemcoRecords(k),'unity',client,{kemcoSprites:true}),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 assert.equal(boxes.items.length,5);
 try{
  const page=await browser.newPage({viewport:{width:client[0],height:client[1]}});
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"></body>');
  await page.evaluate(([[w,h],readings])=>{window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.MeguLitProfile={get:(k,d)=>k==='draw.placedRubyFit'?true:d};
   window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:w,clientHeight:h}),galPreferences:()=>({}),
    rubyAnnotations:t=>Object.entries(readings).filter(([s])=>t.includes(s)).map(([s,reading])=>({start:t.indexOf(s),end:t.indexOf(s)+s.length,reading}))};},[client,READINGS]);
  await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..','web','reader','modules','choice-overlay.js'),'utf8')});
  const out=await page.evaluate(async boxes=>{const b=window.__megulitChinese,box=n=>{const r=n.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(v=>+v.toFixed(1));};b.choiceOverlay.accept(boxes);
   const ask=__sent.filter(m=>m.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(ask.request,{rows:['1. 这个游戏是？','2. 有什么独特功能？','3. 其他功能呢？','4. 关于视频和分享','5. 已经没问题了（进入正篇GO！）'].map(text=>({text}))});
   await new Promise(r=>setTimeout(r,200));
   return {cn:[...document.querySelectorAll('.megulit-choice-cn')].map(n=>({size:parseFloat(getComputedStyle(n).fontSize),hidden:n.hidden,box:box(n)})),
    rt:[...document.querySelectorAll('.megulit-choice-layer>*')].map(n=>[...n.querySelectorAll('rt')].map(rt=>{const [x0,y0,x1,y1]=box(rt),size=parseFloat(getComputedStyle(rt).fontSize);return [x0,(y0+y1-size)/2,x1,(y0+y1+size)/2];}))};},boxes);
  const seen=JSON.stringify(out);
  out.cn.forEach((t,i)=>{const item=boxes.items[i],[x0,y0,x1,y1]=t.box,[rx0,ry0,rx1,ry1]=item.row;
   assert.equal(t.hidden,false,seen);assert.equal(t.size,out.cn[0].size,'one size '+seen);assert.ok(t.size>=16,'readable '+seen);
   assert.ok(/* the characters' ink ends 8 px above the bottom of their box, the button's inner line stands 16 px above its own */
    y0>=item.y1-8*k&&y1<=ry1-16*k&&x0>rx0&&x1<rx1,'option '+(i+1)+' under the text, inside its button '+seen);
   assert.ok(Math.abs((x0+x1)/2-(item.x0+item.x1)/2)<=2,'in the middle of the option '+seen);
   /* the characters' ink starts about a seventh of the box below its top */
   for(const r of out.rt[i])assert.ok(r[3]<=item.y0+(item.y1-item.y0)*.1&&r[1]>=ry0,'option '+(i+1)+' reading clear of its characters, inside the button '+seen);});
  assert.equal(out.rt.flat().length,7,seen);
 }finally{await browser.close();}
});
