// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {formatChars}=require('../core/text-paths.cjs');

async function penView(t){
 const browser=await launch({viewport:{width:800,height:600}});
 const {page}=browser;t.after(()=>browser.close());
 await page.evaluate(()=>{
  document.body.innerHTML='<div class="sentence-window megulit-hook-reader"><div class="sentence-text"><span class="char-token">前</span></div></div>';
  window.__megulitChinese={};
 });
 await page.evaluate(fs.readFileSync(path.resolve(__dirname,'../web/reader/modules/text-place.js'),'utf8'));
 await page.evaluate(()=>{const b=window.__megulitChinese;b.textPlaceMode({on:true});b.textPlaceAnchor(false);});
 const sent=[],claimed=[];
 const placement=new OverlayPlacement({send:m=>sent.push(m),hidden:m=>claimed.push(m.text)});
 placement.configure({hookHide:true,hookProfile:'embed'},{bound:true,clientWidth:800,clientHeight:600});
 const show=async msg=>page.evaluate(async msg=>{
  const b=window.__megulitChinese,box=document.querySelector('.sentence-text');
  if(msg.tokens)box.replaceChildren(...[...msg.tokens].map(c=>{const a=document.createElement('span');a.className='char-token';a.textContent=c;return a;}));
  else if(msg.type==='textPlaceExtra')b.textPlaceExtra(msg);
  else b.textPlace(msg);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const row=document.querySelector('.megulit-place-line');
  return [getComputedStyle(box.firstChild).visibility,row?.textContent||'',
    [...(row||box).children].map(el=>Math.round(el.getBoundingClientRect().x))];
 },msg);
 return {sent,claimed,placement,show};
}

test('Only the current game line stays during a skip even when the reader is a sentence behind',async t=>{
 const {sent,placement,show}=await penView(t);
 let n=0;
 const frame=async (text,x)=>{
  placement.hook({type:'hookCharRects',engine:'yuzu',currentOnly:true,line:++n,hidden:true,sw:800,sh:600,
   text,rects:[...text].map((_,i)=>[x+25*i,484,25,25])});
  return show(sent.at(-1));
 };
 assert.deepEqual(await frame('朝日',64),['hidden','朝日',[64,89]]);
 assert.deepEqual(await frame('夕方',146),['hidden','夕方',[146,171]]);
 assert.deepEqual(await show({tokens:'朝日'}),['hidden','夕方',[146,171]]);
 assert.deepEqual(await show({tokens:'夕方'}),['visible','',[146,171]]);
 assert.deepEqual(await frame('夜',73),['hidden','夜',[73]]);
 placement.hook({type:'hookCharRects',engine:'yuzu',line:n,retire:true,hidden:false,text:'',rects:[]});
 assert.deepEqual((await show(sent.at(-1))).slice(0,2),['hidden','']);
 assert.deepEqual((await show({tokens:'夜'})).slice(0,2),['hidden','']);
 assert.deepEqual((await show({tokens:'別の画面'})).slice(0,2),['visible','']);
 assert.deepEqual(await frame('夜',90),['hidden','夜',[90]]);
 assert.deepEqual(await show({tokens:'夜'}),['visible','',[90]]);
});

test('Typewriter pens paint until the full sentence arrives without claiming a partial source',async t=>{
 const {sent,claimed,placement,show}=await penView(t);
 const line={type:'hookCharRects',line:2,engine:'reallive',hidden:true,sw:800,sh:600,viewport:[0,0,0,0],text:'朝日',rects:[[64,484,25,25],[89,484,25,25]]};
 placement.hook({...line,typing:true,text:'朝',rects:line.rects.slice(0,1)});
 assert.deepEqual(await show(sent.at(-1)),['hidden','朝',[64]]);
 placement.hook({...line,typing:true});
 assert.deepEqual(await show(sent.at(-1)),['hidden','朝日',[64,89]]);
 assert.deepEqual(claimed,[]);
 placement.hook(line);
 assert.deepEqual(claimed,['朝日']);
 assert.deepEqual(await show(sent.at(-1)),['hidden','朝日',[64,89]]);
 assert.deepEqual(await show({tokens:'朝日'}),['visible','',[64,89]]);
 placement.hook({...line,line:3,typing:true,text:'夜',rects:line.rects.slice(0,1)});
 assert.equal((await show(sent.at(-1)))[1],'夜');
 assert.equal((await show({type:'textPlaceExtra',items:[{kind:'b',text:'朝',rects:[[64,484,25,25]]}],client:[800,600]}))[1],'');
 assert.deepEqual(claimed,['朝日']);
});

test('backlog, speaker and option glyphs keep the gaps the game measured, including after a scroll',async t=>{
 const browser=await launch({viewport:{width:1280,height:720}}),{page}=browser;
 t.after(()=>browser.close());
 await page.evaluate(()=>{
  document.body.style.cssText='background:#222;color:white';
  document.body.innerHTML='<div class="sentence-window"><span class="char-token">朝</span></div>';
  window.__megulitChinese={lookupAt:a=>{window.lookup=[a.text,a.position,a.rects(1,2)[0]?.x];}};
 });
 await page.evaluate(fs.readFileSync(path.resolve(__dirname,'../web/reader/modules/text-place.js'),'utf8'));
 await page.evaluate(()=>window.__megulitChinese.textPlaceMode({on:true}));
 const sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:__dirname},e=>{
  if(e.type==='hookGlyphExtra')placement.extras(hook.state.hookGlyphExtras);
 },()=>{},()=>1000);
 clearInterval(hook.timer);hook.trace=()=>{};hook.send=()=>{};
 t.after(()=>clearTimeout(hook.engineLog?.timer));
 const row=(role,text,top,line=1)=>hook.charRects(formatChars({
  engine:'web',role,id:role+':0',line,hidden:!!text,sw:640,sh:360,text,
  rects:[...text].map((_,i)=>[20+i*14,top,14,15])
 }));
 const render=()=>page.evaluate(async m=>{
  window.__megulitChinese.textPlaceExtra(m);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return [...document.querySelectorAll('#megulit-place-extras span')].map(s=>{
   const r=s.getBoundingClientRect();
   return [s.textContent,r.x,r.y,getComputedStyle(s).pointerEvents];
  });
 },sent.filter(m=>m.type==='textPlaceExtra').at(-1));
 row('log','　春　空',40);
 row('name','青 空',80);
 row('choice','東　西',120);
 assert.deepEqual(await render(),[
  ['春',68,80,'auto'],['空',124,80,'auto'],
  ['青',40,160,'auto'],['空',96,160,'auto'],
  ['東',40,240,'none'],['西',96,240,'none']
 ]);
 assert.deepEqual(await page.evaluate(()=>{document.elementFromPoint(131,90).click();return window.lookup;}),['春空',1,124]);
 assert.equal(await page.evaluate(()=>!!document.elementFromPoint(100,246)?.closest('.megulit-place-choice')),false);
 assert.deepEqual(sent.filter(m=>m.type==='placeChoiceBoxes').at(-1).items,[{text:'東　西',x0:40,y0:240,x1:124,y1:270}]);
 row('log','星 空',22,2);
 assert.deepEqual((await render()).slice(0,2),[['星',40,44,'auto'],['空',96,44,'auto']]);
 row('log','',0,3);
 assert.equal((await render()).length,4);
});

/* 2026-12-21 retest (沙耶の唄): a paged engine draws its dialogue in island-page.js, so the in-place placement is off there. The
   game's own backlog page was still hidden by its engine rule, and the reader dropped every row while placement was off: the
   history page was blank. Backlog rows are drawn either way; name plates and choices stay with the placement. */
test('with the placement off the hidden backlog page still shows its rows, and nothing else',async t=>{
 const browser=await launch({viewport:{width:800,height:600}}),{page}=browser;
 t.after(()=>browser.close());
 await page.evaluate(()=>{
  document.body.innerHTML='<div class="sentence-window"><span class="char-token">前</span></div>';
  window.__megulitChinese={};
 });
 await page.evaluate(fs.readFileSync(path.resolve(__dirname,'../web/reader/modules/text-place.js'),'utf8'));
 await page.evaluate(()=>window.__megulitChinese.textPlaceMode({on:false}));
 const render=m=>page.evaluate(async m=>{
  window.__megulitChinese.textPlaceExtra(m);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  return [...document.querySelectorAll('#megulit-place-extras span')].map(s=>s.textContent).join('');
 },m);
 const rects=n=>Array.from({length:n},(_,i)=>[37+24*i,56,24,24]);
 assert.equal(await render({items:[{kind:'b',text:'文字',rects:rects(2)},{kind:'n',text:'名前',rects:rects(2)}],client:[800,600]}),'文字');
 assert.equal(await render({items:[],client:[800,600]}),'');
});
