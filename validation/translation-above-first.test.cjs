// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24, レイジングループ（人狼村之谜）, nobody calibrated it: three rows of Japanese over the game's button bar leave no row for the
   translation, and it stood right of the last row, half a sentence of it, on the game's page mark. The kernel's real placement
   with the engine's own profile into the real reader page (headless Edge, off screen); the line comes the ways text-place.js can
   place it: a page of the engine's rows, a line pinned to the game's first character, characters on their boxes one by one. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const ROWS=['「せっかくの声をお楽しみになるためや。','　とつじょ絶叫が響き渡らないために。','　イヤホンなどされるのもよいかと」'];
const ZH='“为了能好好欣赏难得的语音，也为了不让突如其来的尖叫响彻四周，我觉得戴上耳机之类的也不错。”';
const SW=1600,SH=900,W=54,H=75.4,X=256.2,Y=607.5,BAR=870;
const cells=ROWS.flatMap((row,r)=>[...row].map((c,k)=>({c,box:[X+k*W,Y+r*H,W,H]}))).filter(cell=>cell.c!=='　');
const NAME={id:7,kind:'n',text:'りかこ',rects:[0,1,2].map(i=>[266+i*37,538,37,50])};

/* 2026-12-24, a KiriKiri game that draws its names itself: the translation of two rows went over them, on
   the speaker's name, with room for a row of it under them. */
const ROOM=(n,name)=>{const rows=['「あー、ダメじゃん！','　そこ、先生が触っちゃいけませんって言ってたよ！」','　もう帰らなくちゃね」'].slice(0,n),y=878;
 return {rows,cells:rows.flatMap((row,r)=>[...row].map((c,k)=>({c,box:[445+k*36,y+r*51,36,36]}))).filter(cell=>cell.c!=='　'),client:[1920,1080],size:46,...(name&&{over:name})};};
async function place(page,way,on,name,scene={}){
 const {over,...own}=scene;
 return page.evaluate(async({way,on,name,cells,rows,zh,profile,client,size,over,tag='',stays=false,say,prefs={},earlier=[]})=>{if(say)zh=window.saying=say;
  const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),text=cells.map(c=>c.c).join(''),rects=cells.map(c=>c.box);
  profile.placement.translationAboveFirst=on;profile.page.engineRows=way==='page';/* the pinned line stays on the game's rows */profile.placement.translationGrowsDown=way==='anchor';
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:{声:'コエ',絶:'ゼツ',叫:'キョウ',響:'ヒビ'}[c]||c,pos:'名詞',source:'SudachiDict Full'}));
  b.galLayout({clientX:0,clientY:0,clientWidth:client[0],clientHeight:client[1],readerX:64,readerY:630,readerWidth:1472,readerHeight:243});
  b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:true,japaneseSize:54,translationSize:size,rubyScale:.45,typewriter:false,translationAutoShrink:!stays,translationAutoPlace:!stays,...prefs},{persist:false});
  b.textPlaceMode({on:true,game:'1'});b.textPlaceAnchor(way==='anchor');
  if(name)b.textPlaceExtra({client,items:[name]});
  if(way==='page')b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[...earlier,{id:1,text:tag+text,rects:[...[...tag].map((_,i)=>[rects[0][0]-([...tag].length-i)*rects[0][2],...rects[0].slice(1)]),...rects],...(over&&{over})}]});
  else b.textPlace({text,engine:'engine',client,rects});
  send({hookActive:true,hookSource:rows.join('\n'),hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:1});
  for(let i=0;i<200&&!document.querySelector('.megulit-hook-reader .char-token');i++)await wait(20);
  for(let i=0;i<200&&!(document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh&&document.querySelector('.megulit-hook-reader [data-megulit-reading]'));i++)await wait(20);
  await document.fonts.ready;await wait(700);
  const row=document.querySelector('.megulit-hook-reader .megulit-cn-row'),cn=row.querySelector('.megulit-cn-output'),r=row.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(cn);const ink=range.getBoundingClientRect();
  const read=[...document.querySelectorAll('.megulit-hook-reader .megulit-ruby-base[data-megulit-reading]')].map(n=>n.getBoundingClientRect().top-parseFloat(getComputedStyle(n,'::before').fontSize));
  const jp=[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].map(n=>n.getBoundingClientRect()).filter(q=>q.width);
  return {shown:cn.textContent===zh,left:r.left,top:r.top,right:r.right,bottom:r.bottom,height:r.height,ink:[ink.left,ink.top,ink.right,ink.bottom],
   scrolls:row.hasAttribute('data-scroll'),jpTop:Math.min(...jp.map(q=>q.top)),lastTop:Math.max(...jp.map(q=>q.top)),jpRight:Math.max(...jp.filter(q=>q.top>=Math.max(...jp.map(p=>p.top))-2).map(q=>q.right)),read:Math.min(...read)};
 },{way,on,name,cells,rows:ROWS,zh:ZH,profile:structuredClone(Profiles.profileFor({engine:'unity'})),client:[SW,SH],size:36,...own,over});
}

test('a line alone on the screen with no room under it',{skip:!chromium&&'playwright-core unavailable',timeout:180000},async t=>{
 assert.equal(Profiles.get(Profiles.profileFor({engine:'unity'}),'placement.translationAboveFirst'),true,'on for a game nobody calibrated');
 assert.equal(require('../core/profiles/defaults.cjs').placement?.translationAboveFirst,false,'off in the kernel');
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const open=async()=>{const page=await browser.newPage({viewport:{width:SW,height:SH}});
   await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
   await page.addInitScript(zh=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
    switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,window.saying||zh,null]}]:[]};default:return {};}}};},ZH);
   await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');return page;};
  for(const way of ['page','anchor','glyph'])for(const name of [NAME,null])await t.test(way+(name?' under a name':' without a name'),async t=>{
   const page=await open();try{
    const m=await place(page,way,true,name),at=JSON.stringify(m);t.diagnostic(at);
    assert.ok(m.shown&&!m.scrolls,'all of it is shown '+at);
    assert.ok(m.top>=0&&m.left>=0&&m.right<=SW,'inside the game '+at);
    assert.ok(m.ink[3]<=(name?NAME.rects[0][1]:Math.min(m.jpTop,m.read))+1,'over the name, or over the line and its readings '+at);
   }finally{await page.close();}
  });
  const at1080=async(way,scene)=>{const page=await open();try{await page.setViewportSize({width:1920,height:1080});return await place(page,way,true,null,scene);}finally{await page.close();}};
  for(const way of ['page','glyph'])await t.test(way+': a whole row under two rows of Japanese stays there and scrolls',async t=>{
   const m=await at1080(way,ROOM(2)),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&m.scrolls,'the wheel brings the rest '+at);
   const middle=(m.top+m.bottom)/2;/* one row: its 46 px characters stand in the middle of it */
   assert.ok(m.height<92&&middle-23>=m.lastTop+36&&middle+23<=1080-36*1.5,'its characters under the line and over the strip of the buttons '+at);
  });
  for(const [what,over] of [['nobody told of the name',0],['the engine told its lower edge',866]])await t.test('no row under three: over the line, clear of the name, '+what,async t=>{
   const m=await at1080('page',ROOM(3,over)),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&m.top>=0&&m.bottom<=830,'over the name drawn from 830 to 865 '+at);
  });
  /* 2026-12-25 (a Ren'Py game opened again): a line without quotes, the name over it drawn by the game, and no picture read yet */
  await t.test('no row under three, no quotes and no picture of the game yet: over the line, clear of the name',async t=>{
   const scene=ROOM(3,0),cells=scene.cells.map(c=>/[「『]/.test(c.c)?{...c,c:'声'}:/[」』]/.test(c.c)?{...c,c:'。'}:c),rows=scene.rows.map(r=>r.replace(/[「『]/g,'声').replace(/[」』]/g,'。'));
   const m=await at1080('page',{...scene,rows,cells}),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&m.top>=0&&m.bottom<=830,'over the name drawn from 830 to 865 '+at);
  });
  await t.test('off: as before, right of the last row',async t=>{
   const page=await open();try{
    const m=await place(page,'page',false,NAME),at=JSON.stringify(m);t.diagnostic(at);
    assert.ok(m.left>=m.jpRight&&m.bottom>m.lastTop&&m.bottom<=BAR+H&&m.scrolls,at);
   }finally{await page.close();}
  });
  /* 2026-12-25, rUGP: the box says 【武】「…」 in one row and the reader's line is what he says */
  await t.test('the name in brackets at the head of the row is no text over the line',async t=>{
   const page=await open();try{
    const m=await place(page,'page',true,null,{tag:'【武】'}),at=JSON.stringify(m);t.diagnostic(at);
    assert.ok(m.shown&&!m.scrolls&&m.ink[3]<=Math.min(m.jpTop,m.read)+1,'over the line, not beside its last row '+at);
   }finally{await page.close();}
  });
  /* 2027-01-01 (サクラノ詩（樱之诗）, nobody calibrated it): 「译文放不下时自动挪开」 is off as MeguLit comes, and the translation still went over a line that
     reaches down to the edge of the window. It stays under the line, at the user's size: 40 px under the line for 46 px characters, then none */
  for(const [room,y] of [[40,902],[20,922]])for(const way of ['page','glyph'])for(const first of [true,false])await t.test(`switch off, ${room} px under three rows, ${way}${first?'':', calibrated'}: never over the line`,async t=>{
   const scene=ROOM(3),cells=scene.cells.map(c=>({...c,box:[c.box[0],c.box[1]-878+y,c.box[2],c.box[3]]})),page=await open();
   try{await page.setViewportSize({width:1920,height:1080});
    const m=await place(page,way,first,null,{...scene,cells,stays:true}),at=JSON.stringify(m);t.diagnostic(at);
    const middle=(m.top+m.bottom)/2;/* one row: its 46 px characters stand in the middle of it */
    assert.ok(m.shown&&m.scrolls,'one row, the wheel brings the rest '+at);
    assert.ok(m.top>=m.lastTop-20,'never over the line '+at);
    assert.ok(middle+23<=1081,'inside the window '+at);
    assert.ok(middle-23>=m.lastTop+36-23||m.left>=m.jpRight,'off the Japanese, or right of its last character '+at);
   }finally{await page.close();}
  });
 /* 2027-01-01 (maintainer): under the Japanese as it comes, over it for who asks for it: Alt+T 译文位置 */
  const high=(y,n=2)=>{const scene=ROOM(n);return {...scene,cells:scene.cells.map(c=>({...c,box:[c.box[0],c.box[1]-878+y,c.box[2],c.box[3]]})),stays:true};};
  const open1080=async f=>{const page=await open();try{await page.setViewportSize({width:1920,height:1080});return await f(page);}finally{await page.close();}};
  const head=m=>Math.min(m.jpTop,m.read),inkBottom=m=>m.bottom-(m.height-46)/2;/* of a single row of 46 px characters */
  for(const way of ['page','anchor','glyph'])await t.test('译文位置 日文上面, '+way+': right over the first row, room under the line or not',async t=>open1080(async page=>{
   const m=await place(page,way,false,null,{...high(600),say:'已经该回去了。',prefs:{translationPlace:'above'}}),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&!m.scrolls,at);
   assert.ok(inkBottom(m)<=head(m)+1&&inkBottom(m)>=head(m)-69,'right over the line, off its characters and readings '+at);
   const wide=await place(page,way,false,null,{...high(600),say:'已经该回去了。',prefs:{translationPlace:'above',gap:28}});
   assert.ok(Math.abs(m.bottom-wide.bottom-30*1920/1280)<=3||m.bottom-wide.bottom>20,'原文与译文间距 moves it up '+JSON.stringify([m.bottom,wide.bottom]));
   assert.ok(Math.abs(m.jpTop-wide.jpTop)<1,'the Japanese stays '+at);
  }));
  await t.test('译文位置 日文上面: one that does not fit shows one row over the line, the wheel brings the rest',async t=>open1080(async page=>{
   const m=await place(page,'glyph',false,null,{...high(130),prefs:{translationPlace:'above'},say:ZH.repeat(3)}),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&m.scrolls&&m.height<92,'one row '+at);
   assert.ok(inkBottom(m)<=head(m)+1&&m.bottom-(m.height+46)/2>=-1,'over the line, inside the window '+at);
  }));
  for(const way of ['page','glyph'])await t.test('译文位置 日文上面, no room for a row over the line, '+way+': under it',async t=>open1080(async page=>{
   const m=await place(page,way,false,null,{...high(30),prefs:{translationPlace:'above'},say:'已经该回去了。'}),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&!m.scrolls&&m.top>=m.lastTop+30,at);
  }));
  await t.test('译文位置 日文上面: over the name drawn there, not on it',async t=>open1080(async page=>{
   const name={id:7,kind:'n',text:'りかこ',rects:[0,1,2].map(i=>[445+i*37,540,37,50])};
   const m=await place(page,'glyph',false,name,{...high(600),prefs:{translationPlace:'above'},say:'已经该回去了。'}),at=JSON.stringify(m);t.diagnostic(at);
   assert.ok(m.shown&&inkBottom(m)<=541&&m.bottom>440,at);
  }));
  await t.test('译文位置 日文上面: never on the line of the page above it',async t=>open1080(async page=>{
   const earlier=y=>[{id:9,text:'前の行です。',rects:[...'前の行です。'].map((_,i)=>[445+i*36,y,36,36])}],lone=y=>place(page,'page',false,null,{...high(600),earlier:earlier(y),prefs:{translationPlace:'above'},say:'已经该回去了。'});
   let m=await lone(470);t.diagnostic(JSON.stringify(m));assert.ok(inkBottom(m)<=601&&inkBottom(m)-46>=505,'between the two '+JSON.stringify(m));
   m=await lone(549);t.diagnostic(JSON.stringify(m));assert.ok(m.top>=m.lastTop+30,'row on row: under it '+JSON.stringify(m));
  }));
 }finally{await browser.close();}
});
