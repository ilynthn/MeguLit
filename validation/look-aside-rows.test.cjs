// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 云端录屏 S48：没校准过的游戏第一句还没走完文本流，阅读层先按引擎报的位置画出这一行，画在页面自己的句子窗口里。「让开」只认
   钩子的那个窗口，原文放出来的半秒里两份字叠着。这里在真页面脚本上看每个字的不透明度：让开时一个不剩，读音留着，回来时全在。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const place=fs.readFileSync(path.join(__dirname,'..','web/reader/modules/text-place.js'),'utf8');
const ROW='朝の駅にはまだ誰も',CUR='改札の前で足を止めた',cells=(t,y)=>[...t].map((_,i)=>[60+i*30,y,30,34]);
const html=hook=>`<!doctype html><html><head><meta charset="utf-8"><style>.sentence-window{position:fixed;left:40px;bottom:30px;width:900px}</style></head><body class="megulit-gal-bound">
<main><div class="sentence-window${hook?' megulit-hook-reader':''}"><div class="sentence-text">${[...CUR].map(c=>`<span class="char-token">${c}</span>`).join('')}</div></div></main><script>window.__megulitChinese={};window.__megulitTranslateRequest=()=>{};</script></body></html>`;
for(const hook of [false,true])test(hook?'游戏的字放着时，钩子句子的字全都让开':'游戏的字放着时，句子还没来就先画好的行也让开',{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:960,height:540}});await page.setContent(html(hook));await page.addScriptTag({content:place});
  const seen=()=>page.evaluate(()=>[...document.querySelectorAll('.sentence-window .char-token,.megulit-place-extra>span')].filter(n=>n.getBoundingClientRect().width>0&&n.checkVisibility({visibilityProperty:true})&&getComputedStyle(n).opacity!=='0').length);
  await page.evaluate(lines=>{const b=window.__megulitChinese;b.textPlaceMode({on:true,game:'1'});b.textPlacePage({awake:true,armed:true,engineRows:true,client:[960,540],lines});},[{id:1,text:ROW,rects:cells(ROW,60)},{id:2,text:CUR,rects:cells(CUR,120)}]);
  await page.waitForFunction(()=>document.querySelectorAll('.megulit-old-line .char-token').length>0,null,{timeout:10000});
  assert.ok(await seen()>=[...ROW].length,'the rows are painted');
  await page.evaluate(()=>window.__megulitChinese.textPlace({aside:true}));assert.equal(await seen(),0,'one text on the screen: the game\'s');
  await page.evaluate(()=>window.__megulitChinese.textPlace({aside:false}));assert.ok(await seen()>=[...ROW].length,'and the reader\'s are back at once');
 }finally{await browser.close();}
});
