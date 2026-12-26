// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, TyranoScript (no calibration, the engine's rows of the page): two faults of text-place.js, in the real reader page
   (headless Edge, off screen) with the profile of a game nobody calibrated.
   1. A line on two rows, room for one row of its translation under it: that whole row stands there, the wheel brings the rest; the
      place right of the last row is not used, also where it would hold all of it.
   2. A line the game sends again as a new row of its page ([l]: the second half comes as a new line that repeats the first): the
      first half, already on the screen, went blank and was typed a second time; also when the game clears the row in between. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const SW=1272,SH=720,P=27.82,X=218.63;
const row=(text,y,from=0)=>[...text].map((c,k)=>[X+(from+k)*P,y,P,39.75]);
const TWO=['一行目はここまで書いて','二行目はここから始まります。'],ZH='第一行写到这里，\n第二行从这里开始。'/* the translator keeps the line's break */;
const HALF='クリック待ちの前半です。',REST='後半もここに続きます。';

async function open(browser){
 const page=await browser.newPage({viewport:{width:SW,height:SH}});
 await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
 await page.addInitScript(zh=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
  switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,zh,null]}]:[]};default:return {};}}};},ZH);
 await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
 await page.evaluate(({profile,client})=>{
  const b=window.__megulitChinese,send=window.readerEvent;profile.page.engineRows=true;
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:c,pos:'名詞',source:'SudachiDict Full'}));
  b.galLayout({clientX:0,clientY:0,clientWidth:client[0],clientHeight:client[1],readerX:64,readerY:520,readerWidth:1144,readerHeight:190});
  b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:false,japaneseSize:28,translationSize:28,typewriter:false,translationAutoShrink:true,translationAutoPlace:true},{persist:false});
  b.textPlaceMode({on:true,game:'1'});b.textPlaceAnchor(false);
 },{profile:structuredClone(Profiles.profileFor({engine:'unity'})),client:[SW,SH]});
 return page;
}
/* the reader's characters on the screen, from the first on */
const SHOWN='()=>{let n=0;for(const t of document.querySelectorAll(".megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token")){if(!t.textContent.trim())continue;if(t.classList.contains("megulit-unplaced")||t.classList.contains("megulit-typewriter-pending")||t.checkVisibility?.({visibilityProperty:true,opacityProperty:true})===false)break;n++;}return n;}';

test('the translation of a line on two rows, and a line sent again with its second half',{skip:!chromium&&'playwright-core unavailable',timeout:180000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  await t.test('room for one row under it: one whole row there and the wheel, nothing right of the last row',async t=>{
   const page=await open(browser);try{
    const m=await page.evaluate(async({rows,zh,client,rects})=>{
     const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),text=rows.join('');
     b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[{id:1,text,rects}]});
     send({hookActive:true,hookSource:rows.join('\n'),hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:1});
     for(let i=0;i<200&&document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent.replace(/\s/g,'')!==zh.replace(/\s/g,'');i++)await wait(20);
     await document.fonts.ready;await wait(700);
     const row=document.querySelector('.megulit-hook-reader .megulit-cn-row'),r=row.getBoundingClientRect();
     const jp=[...document.querySelectorAll('.megulit-hook-reader .sentence-text:not(.megulit-old-line) .char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.width);
     const chars=[...row.querySelectorAll('.megulit-translation-char')].map(n=>n.getBoundingClientRect());
     const cn=row.querySelector('.megulit-cn-output'),size=parseFloat(getComputedStyle(cn).fontSize),range=document.createRange();range.selectNodeContents(cn);
     const seen=[...range.getClientRects()].filter(q=>q.width>1).map(q=>[q.left,(q.top+q.bottom)/2-size/2,q.right,(q.top+q.bottom)/2+size/2]).filter(q=>q[1]>=r.top-1&&q[3]<=r.bottom+1);
     return {rows:new Set(seen.map(q=>Math.round(q[1]))).size,ink:[Math.min(...seen.map(q=>q[0])),Math.min(...seen.map(q=>q[1])),Math.max(...seen.map(q=>q[2])),Math.max(...seen.map(q=>q[3]))],
      foot:Math.max(...jp.map(q=>q.bottom)),left:Math.min(...jp.map(q=>q.left)),more:row.hasAttribute('data-more'),scrolls:row.hasAttribute('data-scroll'),box:[r.left,r.top,r.right,r.bottom],
      covers:chars.some(c=>jp.some(q=>Math.min(c.right,q.right)-Math.max(c.left,q.left)>2&&Math.min(c.bottom,q.bottom)-Math.max(c.top,q.top)>2))};
    },{rows:TWO,zh:ZH,client:[SW,SH],rects:[...row(TWO[0],559.99),...row(TWO[1],600.99)]});
    const at=JSON.stringify(m);t.diagnostic(at);
    assert.equal(m.rows,1,'one whole row '+at);assert.ok(m.scrolls&&m.more,'the arrow says that there is more, the wheel brings it '+at);
    assert.ok(m.ink[1]>=m.foot-2&&m.ink[0]<=m.left+4,'under the line, from its left edge '+at);
    assert.ok(m.ink[0]>=0&&m.ink[2]<=SW&&m.ink[3]<=SH-8+1,'inside the game, off its lower edge '+at);
    assert.equal(m.covers,false,'on none of the Japanese '+at);
   }finally{await page.close();}
  });
  await t.test('the first half stays on the screen when it comes again as a new row with the second half',async t=>{
   const page=await open(browser);try{
    const m=await page.evaluate(async({half,rest,client,first,both,shown})=>{
     const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),count=eval(shown),n=[...half].length;
     b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[{id:5,text:half,rects:first}]});
     send({hookActive:true,hookSource:half,hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:5});
     for(let i=0;i<200&&count()<n;i++)await wait(20);
     const before=count();let low=before;const look=()=>{low=Math.min(low,count());};
     /* the game types the second half: the same row again, under a new line, the source of the whole line comes later */
     for(let k=1;k<=[...rest].length;k++){b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[{id:6,text:half+[...rest].slice(0,k).join(''),rects:both.slice(0,n+k)}]});
      for(let f=0;f<3;f++){await new Promise(r=>requestAnimationFrame(r));look();}}
     for(let f=0;f<20;f++){await new Promise(r=>requestAnimationFrame(r));look();}
     return {before,low,n};
    },{half:HALF,rest:REST,client:[SW,SH],first:row(HALF,559.99),both:row(HALF+REST,559.99),shown:SHOWN});
    const at=JSON.stringify(m);t.diagnostic(at);
    assert.equal(m.before,m.n,'the first half was on the screen '+at);
    assert.equal(m.low,m.n,'and none of it went away '+at);
   }finally{await page.close();}
  });
  await t.test('the first half stays when the game clears its row and sends it again at once ([l] in TyranoScript)',async t=>{
   const page=await open(browser);try{
    const m=await page.evaluate(async({half,rest,client,first,both,shown})=>{
     const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(r=>requestAnimationFrame(r)),count=eval(shown),n=[...half].length;
     b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[{id:5,text:half,rects:first}]});
     send({hookActive:true,hookSource:half,hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:5});
     for(let i=0;i<200&&count()<n;i++)await wait(20);
     const before=count();
     /* the records of the Wine run: line 5 cleared (gone, empty page), a frame drawn, line 6 from the same first characters */
     b.textPlace({gone:true,text:half});b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[]});
     await frame();await frame();
     let low=n,back=0;
     for(let k=1;k<=[...rest].length;k++){b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[{id:6,text:half+[...rest].slice(0,k).join(''),rects:both.slice(0,n+k)}]});
      /* the first frame that shows the reader again after the clear: what it shows */
      if(k===1){for(let f=0;f<300&&!back;f++){await frame();back=count();}}
      for(let f=0;f<2;f++){await frame();low=Math.min(low,count());}}
     for(let f=0;f<20;f++){await frame();low=Math.min(low,count());}
     return {before,back,low,n};
    },{half:HALF,rest:REST,client:[SW,SH],first:row(HALF,559.99),both:row(HALF+REST,559.99),shown:SHOWN});
    const at=JSON.stringify(m);t.diagnostic(at);
    assert.equal(m.before,m.n,'the first half was on the screen '+at);
    assert.equal(m.back,m.n,'it is back whole with the new row, not typed again '+at);
    assert.equal(m.low,m.n,'and stays '+at);
   }finally{await page.close();}
  });
 }finally{await browser.close();}
});
