// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 云端录屏 S14（CatSystem2）：换句后文字几毫秒就到了页面，第一个字却要 37 到 56 毫秒才出来。打字效果的第一个字也要先等一格，
   12-25 只给「整页都有位置」的引擎免了这一格；没有逐字位置的引擎、一行一行摆的引擎照旧每句多空一格。
   这里用真页面脚本：句子一到，第一个字当场就看得见，后面的字仍按用户设的速度一个个出来。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const Profiles=require('../core/profiles/index.cjs');
const code=['typewriter.js','line-once.js','hook-reader.js','interaction.js','text-place.js'].map(n=>fs.readFileSync(path.join(__dirname,'..','web/reader/modules',n),'utf8'));
const html=`<!doctype html><html><head><meta charset="utf-8"><style>.sentence-window{position:fixed;left:40px;bottom:30px;width:900px}</style></head><body class="megulit-gal-bound"><div class="sentence-window"><div class="sentence-text"></div><div class="megulit-cn-row"><div class="megulit-cn-output"></div></div></div></body></html>`;
const LINE='改札の前で足を止めて',STEP=200;
for(const [engine,placed]of [['catsystem2',false],['bgi',true]])test(`${engine}：换句后第一个字不等一格`,{skip:!chromium&&'playwright-core unavailable',timeout:60000},async()=>{
 const profile=Profiles.profileFor({engine,exe:'game.exe'}),browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:960,height:540}});await page.setContent(html);
  await page.evaluate(p=>{window.__megulitChinese={galStatus(){}};window.__megulitTranslateRequest=()=>{};window.MeguLitProfile={get:(k,d)=>k.split('.').reduce((o,x)=>o?.[x],p)??d};},profile);
  for(const content of code)await page.addScriptTag({content});
  const seen=await page.evaluate(async({LINE,STEP,placed})=>{
   const b=window.__megulitChinese,count=()=>[...document.querySelectorAll('.megulit-hook-reader .char-token')].filter(n=>n.getBoundingClientRect().width>0&&getComputedStyle(n).opacity==='1').length;
   window.MeguLitTypewriter.configure({enabled:true,speed:1000/STEP});
   if(placed)b.textPlaceMode({on:true,game:'1'});
   const t=performance.now();b.galStatus({hookActive:true,hookSource:LINE,hookSequence:1});
   if(placed)b.textPlace({text:LINE,client:[960,540],rects:[...LINE].map((_,i)=>[60+i*30,300,30,34])});
   const at=[];while(performance.now()-t<STEP*4.5){const n=count();while(at.length<n)at.push(performance.now()-t);await new Promise(requestAnimationFrame);}
   return at;
  },{LINE,STEP,placed});
  assert.ok(seen.length>=3&&seen.length<=7,'typed at the speed of the setting: '+seen.map(Math.round));
  assert.ok(seen[0]<STEP*.75,`the first character is there ${Math.round(seen[0])} ms after the line, a step is ${STEP}`);
 }finally{await browser.close();}
});
