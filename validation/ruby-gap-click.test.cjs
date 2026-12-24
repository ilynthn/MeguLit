// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24, an AliceSoft game nobody calibrated: with the readings on, every character of the line took the place of a reading over it,
   its own or not. A click some 30 px over a row without readings went to MeguLit and the game stood still.
   The real reader page in headless Edge; what is checked is the click regions it hands to the window: over a character without a reading
   the press is the game's; the readings, the characters and their outlines stay inside MeguLit's own regions (they are painted there). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),Profiles=require('../core/profiles/index.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const ROWS=['「この志はずっとここにあるから、','いつまでもそこにいてほしいの」'],ZH='“这份志向一直都在这里，希望你永远留在那里。”';
const W=36,X=300,Y=420,PITCH=70,CLIENT=[1280,720];
const cells=ROWS.flatMap((row,r)=>[...row].map((c,k)=>({c,box:[X+k*W,Y+r*PITCH,W,W]})));

async function look(page,way){
 return page.evaluate(async({way,cells,rows,zh,profile,client})=>{
  const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms)),text=rows.join(''),rects=cells.map(c=>c.box);
  let regions=[];const forward=window.__megulitTranslateRequest;
  window.__megulitTranslateRequest=s=>{try{const m=JSON.parse(s);if(m.type==='galHitRegions')regions=m.regions;}catch{}return forward(s);};
  window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
  b.localTokenize=async t=>[...t].map(c=>({surface:c,reading:c==='志'?'ココロザシ':c,pos:'名詞',source:'SudachiDict Full'}));
  b.galLayout({clientX:0,clientY:0,clientWidth:client[0],clientHeight:client[1],readerX:200,readerY:380,readerWidth:900,readerHeight:280});
  b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
  b.applyGalPreferences({furigana:true,japaneseSize:36,translationSize:26,rubyScale:.5,typewriter:false},{persist:false});
  if(way==='placed'){b.textPlaceMode({on:true,game:'1'});b.textPlaceAnchor(false);b.textPlacePage({awake:true,armed:true,engineRows:true,client,lines:[{id:1,text,rects}]});}
  send({hookActive:true,hookSource:rows.join('\n'),hookSequence:5,hookSourceOrigin:'live',hookSourceEngine:'unity',hookSourceLine:1});
  const q=s=>document.querySelector('.megulit-hook-reader '+s);
  for(let i=0;i<300&&!(q('.megulit-cn-output')?.textContent===zh&&q('[data-megulit-reading]'));i++)await wait(20);
  await document.fonts.ready;await wait(900);window.__megulitHitRegionsRefresh(true);await wait(100);
  const at=(x,y)=>regions.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  const owner=(x,y)=>{const hit=at(x,y);return hit.some(r=>!r.pass)?'megulit':hit.length&&!hit.every(r=>r.toGame)?'lost':'game';};
  const whole=(l,t,r,bottom)=>{for(let i=0;i<=20;i++)for(let j=0;j<=6;j++)if(owner(l+(r-l)*i/20,t+(bottom-t)*j/6)!=='megulit')return false;return true;};
  const base=q('.megulit-ruby-base[data-megulit-reading]'),o=base.getBoundingClientRect(),css=getComputedStyle(base,'::before'),px=k=>parseFloat(css[k])||0,m=new DOMMatrix(css.transform);
  const width=px('width')*m.a,left=o.left+px('left')+px('marginLeft')+m.e+(px('width')-width)/2,top=o.top+px('top')+m.f,reading=[left,top,left+width,top+px('height')];
  const tokens=[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].filter(n=>n.textContent.trim()).map(n=>({c:n.textContent,r:n.getBoundingClientRect(),read:!!n.closest('[data-megulit-reading]')}));
  /* the row over it may reach into that place with its own characters: those points are the characters' */
  const taken=(x,y)=>tokens.some(t=>x>t.r.left-7&&x<t.r.right+7&&y>t.r.top-7&&y<t.r.bottom+7);
  const gap=tokens.filter(t=>!t.read&&!taken(t.r.left+t.r.width/2,t.r.top-13)&&(t.r.left>reading[2]+12||t.r.right<reading[0]-12||t.r.top>reading[3]+30)).map(t=>[t.c,owner(t.r.left+t.r.width/2,t.r.top-13)]);
  const cn=q('.megulit-cn-output').getBoundingClientRect(),under=[];for(const dy of [14,40,70,100])for(const dx of [.1,.4,.8])under.push(owner(cn.left+cn.width*dx,cn.bottom+dy));
  return {zh:q('.megulit-cn-output').textContent===zh,reading,word:[o.left,o.right],readingWhole:whole(reading[0]-1,reading[1],reading[2]+1,reading[3]),
   glyphs:tokens.filter(t=>!whole(t.r.left-4,t.r.top-4,t.r.right+4,t.r.bottom+4)).map(t=>t.c),count:tokens.length,gap,under,
   room:tokens.filter(t=>!t.read).every(t=>at(t.r.left+t.r.width/2,t.r.top-13).length>0)};
 },{way,cells,rows:ROWS,zh:ZH,profile:structuredClone(Profiles.profileFor({engine:'unity'})),client:CLIENT});
}

test('the place of a reading is MeguLit\'s only over a word that has one',{skip:!chromium&&'playwright-core unavailable',timeout:120000},async t=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  for(const way of ['placed','own box']){
   const page=await browser.newPage({viewport:{width:CLIENT[0],height:CLIENT[1]}});let m;
   try{
    await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
    await page.addInitScript(zh=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){const m=args?.request?.message;if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
     switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:m?.text&&!m.type?[{method:'deliver',args:[m.id,zh,null]}]:[]};default:return {};}}};},ZH);
    await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
    m=await look(page,way);
   }finally{await page.close();}
   const say=JSON.stringify(m);t.diagnostic(way+' '+say);
   await t.test(way+': a click over a character without a reading goes to the game',()=>{
    assert.ok(m.gap.length>=10,'enough of them '+say);assert.deepEqual(m.gap.filter(g=>g[1]!=='game'),[],say);
    assert.ok(m.room,'the room itself stays painted, for a reading that comes later '+say);
   });
   await t.test(way+': the reading, the characters and their outlines are whole',()=>{
    assert.ok(m.reading[2]-m.reading[0]>m.word[1]-m.word[0]+20,'a reading much wider than its word '+say);
    assert.ok(m.readingWhole,say);assert.ok(m.count>=28&&m.glyphs.length===0,say);
   });
   await t.test(way+': a click up to 100 px under the translation goes to the game',()=>{assert.ok(m.zh,say);assert.deepEqual(m.under.filter(o=>o!=='game'),[],say);});
  }
 }finally{await browser.close();}
});
