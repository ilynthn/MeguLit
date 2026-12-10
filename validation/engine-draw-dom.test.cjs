// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The page keeps its original nodes and reports their positions even with old embed settings. */
const assert=require('node:assert'),path=require('node:path');
let chromium;
try{({chromium}=require('./helpers/playwright.cjs'));}catch{console.log('SKIP engine-draw dom (no playwright-core)');process.exit(0);}
const {PAGE_SCRIPT}=require(path.join(__dirname,'..','core','text-paths-web.cjs'));
const chars=[...'今日は晴れ'].map(c=>`<span class="char" style="color:rgb(250,250,250)">${c}</span>`).join('');
const html=`<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#000}.tyrano_base{position:relative;width:1280px;height:720px}
.message_outer{position:absolute;left:100px;top:520px;width:1000px;height:170px;overflow:hidden}
.message_inner{font:32px/1.4 "MS Gothic",monospace;color:#fff}
.chara_name_area{position:absolute;left:100px;top:470px;font:26px sans-serif;color:#fff}
.glink_button{position:absolute;left:400px;width:480px;height:50px;font:28px sans-serif;color:#fff;background:#333}</style></head><body>
<div class="tyrano_base"><div class="chara_name_area">ハルカ</div>
<div class="glink_button" style="top:200px" onclick="window.__clicked='a'">はい</div><div class="glink_button" style="top:280px">いいえ</div>
<div class="message_outer"><div class="message_inner">${chars}</div></div></div>
<script>window.__reports=[];window.__megulitReport=function(s){window.__reports.push(JSON.parse(s));};</script></body></html>`;
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.setContent(html);await page.addScriptTag({content:PAGE_SCRIPT});
  const reports=()=>page.evaluate(()=>window.__reports);
  const wait=ms=>page.waitForTimeout(ms);
  await page.evaluate(()=>{window.__megulitText.config({roles:true,embed:true,zh:true});window.__megulitText.hide(true);});
  await wait(700);
  let r=await reports();
  assert.deepEqual(r.filter(o=>o.ask),[]);
  const last=r.filter(o=>Array.isArray(o.rects)&&!o.ui).at(-1);assert.deepEqual([last.hidden,last.text,last.rects.length],[true,'今日は晴れ',5]);
  const ui=r.filter(o=>o.ui);
  assert.deepEqual(ui.map(o=>[o.role,o.id,o.text]),[['name','Dname:0','ハルカ'],['choice','Dchoice:0','はい'],['choice','Dchoice:1','いいえ']]);
  assert.deepEqual(ui[1].box.map(Math.round),[400,200,480,50]);
  await page.evaluate(()=>window.__megulitText.embed?.('今日は晴れ',{ruby:[[0,2,'きょう']],zh:'今天晴朗'}));
  await wait(400);assert.equal(await page.locator('.megulit-ruby,.megulit-zh').count(),0);
  await page.click('.glink_button >> nth=0');assert.equal(await page.evaluate(()=>window.__clicked),'a','the choice still takes the click');
  console.log('ok engine-draw dom (Tyrano stand-in)');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
