// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, a TyranoScript game nobody calibrated: a sentence broken with [r] stands on two rows near the lower edge, and the
   translation under it showed one row of two. The kernel's real placement with the engine's own profile into the real reader page
   (headless Edge, off screen). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

const ROWS=['「先輩が行くところはちょっと遠いから、','電車に乗った方がいいと思う」'],ZH='“学长要去的地方有点远，\n我觉得还是坐电车去比较好。”';
const Paths=require('../core/text-paths.cjs'),{PAGE_SCRIPT,WebTextPath}=require('../core/text-paths-web.cjs');
/* the game's page: its message window reaches down to `foot`, its first row stands at `top`; a button of the engine's fixed layer at `button` */
const GAME=(top,foot,button)=>`<!doctype html><style>body{margin:0;background:#123}.tyrano_base{position:relative;width:1280px;height:720px}
.message_inner{position:absolute;left:255px;top:${top}px;width:950px;height:${foot-top}px;font:27px/39px "MS Gothic",monospace;color:#fff}.fixlayer{position:absolute;left:600px;width:90px;height:20px;top:${button}px;background:#fff}</style>
<div class="tyrano_base"><div class="message_inner"><p>${ROWS.map(r=>[...r].map(c=>'<span>'+c+'</span>').join('')).join('<br>')}</p></div>${button?'<div class="fixlayer"></div>':''}</div><style>p{margin:0}</style>`;
async function told(browser,...scene){
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 try{
  await page.setContent(GAME(...scene));await page.evaluate(()=>{window.reports=[];window.__megulitReport=s=>reports.push(JSON.parse(s));});
  await page.addScriptTag({content:PAGE_SCRIPT});await page.evaluate(()=>{__megulitText.config({line:true});__megulitText.hide(true);__megulitText.scan();});
  await page.waitForFunction(()=>reports.some(r=>r.hidden&&r.text));
  const report=await page.evaluate(()=>reports.findLast(r=>r.hidden&&r.text)),record=Paths.parseChars(new WebTextPath({port:0}).wire(report));
  assert.ok(record,'the reader side reads the record');
  const profile=Profiles.profileFor({engine:'tyrano'}),sent=[],placement=new OverlayPlacement({send:m=>sent.push(m)});
  placement.profile=profile;placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});placement.hook(record);
  return {profile,sent:sent.filter(m=>/^textPlace/.test(m.type))};
 }finally{await page.close();}
}
async function show(browser,...scene){
 const said=await told(browser,...scene);
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 try{
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(zh=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,zh,null]}]:[]};default:return {};}}};},ZH);
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  const out=await page.evaluate(async({text,zh,profile,sent})=>{
   const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:{電:'デン',車:'シャ',遠:'トオ',思:'オモ'}[c]||c,pos:'名詞',source:'SudachiDict Full'}));
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:141,readerY:536,readerWidth:998,readerHeight:184});
   b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:34,rubyScale:.55,typewriter:false,typewriterSpeed:0},{persist:false});
   b.textPlaceMode({on:true,game:'1'});
   send({hookActive:true,hookSource:text,hookSequence:2,hookSourceOrigin:'web',hookSourceEngine:'web',hookSourceLine:7});
   await wait(300);for(const m of sent)send(m);
   for(let i=0;i<200&&document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent!==zh;i++)await wait(20);
   await document.fonts.ready;await wait(900);
   const row=document.querySelector('.megulit-hook-reader .megulit-cn-row'),cn=row.querySelector('.megulit-cn-output'),r=row.getBoundingClientRect(),range=document.createRange();
   const jp=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.width);
   range.selectNodeContents(cn);const tops=[...new Set([...range.getClientRects()].map(q=>Math.round(q.top)))].sort((p,q)=>p-q);
   const line=parseFloat(getComputedStyle(cn).lineHeight),size=parseFloat(getComputedStyle(cn).fontSize);
   /* the characters of the row that shows, whole ones only */
   const seen=[...range.getClientRects()].filter(q=>q.width>1).map(q=>({left:q.left,right:q.right,top:(q.top+q.bottom)/2-size/2,bottom:(q.top+q.bottom)/2+size/2})).filter(q=>q.top>=r.top-1&&q.bottom<=r.bottom+1);
   return {ink:{top:Math.min(...seen.map(q=>q.top)),bottom:Math.max(...seen.map(q=>q.bottom)),left:Math.min(...seen.map(q=>q.left)),rows:new Set(seen.map(q=>Math.round(q.top))).size},half:size/2,jpLeft:Math.min(...jp.map(q=>q.left)),shown:cn.textContent===zh,top:r.top,bottom:r.bottom,rows:Math.round(row.clientHeight/line),all:tops.length,scrolls:row.hasAttribute('data-scroll'),more:row.hasAttribute('data-more'),jpTop:Math.min(...jp.map(q=>q.top)),jpBottom:Math.max(...jp.map(q=>q.bottom))};
  },{text:ROWS.join('\n'),zh:ZH,...said});
  return out;
 }finally{await page.close();}
}
test('a two-row translation under a sentence of two rows',{skip:!chromium&&'playwright-core unavailable',timeout:180000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 const scene=(name,where,check)=>t.test(name,async t=>{const m=await show(browser,...where),at=JSON.stringify(m);t.diagnostic(at);
  assert.ok(m.shown&&m.all===2&&m.top>=0&&m.ink.bottom<=720,'inside the game '+at);check(m,at);});
 try{
  await scene('the box has room for both rows: both are shown under the Japanese',[550,705],(m,at)=>{
   assert.ok(m.top>=m.jpBottom-12&&m.rows===2&&!m.scrolls,at);});
  /* under the line first, with the whole rows that fit there; the wheel brings the rest (text-place.js clipAt) */
  const oneRow=(m,foot,at)=>{
   assert.equal(m.ink.rows,1,'one whole row '+at);assert.ok(m.scrolls&&m.more,'the arrow says that there is more, the wheel brings it '+at);
   assert.ok(m.ink.top>=m.jpBottom-2,'under the line, so off the line and the name over it '+at);assert.ok(m.ink.left<=m.jpLeft+4,'from the left edge of the line, not right of its last row '+at);
   assert.ok(m.ink.bottom<=foot+1,'off what stands under it '+at);};
  await scene('room for one row under it: it starts there, the wheel brings the other',[584,705],(m,at)=>oneRow(m,720-8,at));
  await scene('not quite a row under it: still there, down to the edge of the game, never over the line',[625,715],(m,at)=>{
   assert.ok(m.ink.top>=m.jpBottom-m.half&&m.ink.bottom<=720&&m.scrolls&&m.more,at);});
  await scene('a button the engine keeps under the message stays free',[550,705,684],(m,at)=>oneRow(m,684,at));
 }finally{await browser.close();}
});
