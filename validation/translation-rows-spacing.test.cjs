// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02, たいせつなきみのために、ぼくにできるいちばんのこと（只要你不再悲伤）: 原文与译文间距 dragged from 19 to -22 did not move the translation by a
   pixel, it stood more than a row under the line, and with a wider letter spacing its second row was not shown. The real reader page in headless
   Edge, the line placed in every way text-place.js knows, the settings changed as the sliders do. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const Profiles=require('../core/profiles/index.cjs');
const skip=!findBrowser()&&'no browser';
const JP='「先輩の演奏を聞いたら、きっと何も言えなくなりますよ」',ZH='「听了学长的演奏，我肯定什么话都说不出来哦。」';
const SHORT=['「大波羅先輩！」','「大波罗学姐！」'];
const FRAME={bottom:846,right:1176},SCALE=1.25;
/* a piece of the character behind the glass box, and the frame of that box */
const GLASS={rects:[[330,690,160,30]],plain:0,frame:FRAME.bottom,aside:FRAME.right,client:[1600,900]};
const PREFS={japaneseSize:18,translationSize:31,sizeSource:'user',autoScale:true,translationAutoShrink:false,translationAutoPlace:false,furigana:false,typewriter:false,
 display:'bilingual',x:19.4,y:67.8,width:54.1,height:26,paddingX:-10,paddingY:2,gap:19,translationLineHeight:-.15,chineseSpacingPx:0,translationWidth:75,translationInline:false};
const profile=Profiles.profileFor({engine:'ciel',exe:'C:\\g\\a.exe',title:'x'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let web,browser,page,seq=10;
test.before(async()=>{if(skip)return;
 web=await startWeb({call(){}});browser=await launch({viewport:{width:1600,height:900}});page=browser.page;
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
});
test.after(async()=>{await browser?.close();if(web)await new Promise(r=>web.close(r));});
async function line(way,[jp,zh,split=99],drawn){
 await page.evaluate(([way,jp,drawn,seq,split])=>{const b=window.__megulitChinese;
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:seq,hookSourceOrigin:'live',hookSource:jp});
  if(way==='box')return;
  const rects=[...jp].map((_,i)=>[310+i%split*24,640+Math.floor(i/split)*36,24,24]),client=[1600,900];
  b.textPlaceMode({on:true,game:'1'});b.textPlaceAnchor(way==='anchor');b.textPlaceDrawn(drawn||{rects:null});
  if(way==='page'||way==='native')b.textPlacePage({awake:true,armed:way==='page',client,lines:[{id:seq,text:jp,rects}]});else b.textPlace({text:jp,engine:'engine',client,rects});
 },[way,jp,drawn||null,++seq,split]);
 await wait(200);
 await page.evaluate(async([jp,zh])=>{const b=window.__megulitChinese;
  for(let i=0;i<60;i++){if(b.current===jp&&document.querySelector('.megulit-hook-reader .char-token')){b.deliverBackfill(jp,zh,'better',{source:'machine',target:'zh'});
   if(document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh)return;}await new Promise(r=>setTimeout(r,50));}
  throw Error('no translation shown for '+b.current);},[jp,zh]);await wait(200);
}
async function open(way,pair,prefs={},drawn,readerWidth=866){
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 await page.evaluate(([data,prefs,readerWidth])=>{const b=window.__megulitChinese;
  window.MeguLitProfile={data,get:(key,or)=>key.split('.').reduce((v,k)=>v?.[k],data)??or};window.__megulitMode.set('translation');
  b.galLayout({readerX:310,readerY:610,readerWidth,readerHeight:236,clientX:0,clientY:0,clientWidth:1600,clientHeight:900});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});b.applyGalPreferences(prefs,{persist:false});
 },[profile,{...PREFS,...prefs},readerWidth]);
 await line(way,pair,drawn);
}
const set=prefs=>page.evaluate(p=>{window.__megulitChinese.applyGalPreferences(p,{preview:true});},prefs);
/* what is seen: the rows of characters inside the translation's own window, the last character, the arrow */
const view=()=>page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r));
 const w=document.querySelector('.megulit-hook-reader'),cn=w.querySelector('.megulit-cn-output'),row=cn.closest('.megulit-cn-row');
 const clip=[row,cn].filter(n=>getComputedStyle(n).overflowY!=='visible').map(n=>n.getBoundingClientRect()),chars=[],walk=document.createTreeWalker(cn,NodeFilter.SHOW_TEXT);
 const spacing=parseFloat(getComputedStyle(cn).letterSpacing)||0,size=parseFloat(getComputedStyle(cn).fontSize);
 for(let n;n=walk.nextNode();)for(let i=0;i<n.data.length;i++){const q=document.createRange();q.setStart(n,i);q.setEnd(n,i+1);const r=q.getBoundingClientRect();if(r.width)chars.push({c:n.data[i],x:r.left,right:r.right-spacing,mid:(r.top+r.bottom)/2});}
 const seen=chars.filter(c=>clip.every(r=>c.mid+size*.45<=r.bottom+1&&c.mid-size*.45>=r.top-1));
 const jp=[...w.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token')].map(n=>n.getBoundingClientRect()).filter(r=>r.height);
 const arrow=[row,cn].some(n=>{const s=getComputedStyle(n,'::after');return s.content!=='none'&&s.display!=='none';});
 return {top:Math.min(...chars.map(c=>c.mid))-size/2,jpBottom:Math.max(...jp.map(r=>r.bottom)),rows:new Set(chars.map(c=>Math.round(c.mid))).size,seenRows:new Set(seen.map(c=>Math.round(c.mid))).size,
  foot:Math.max(...seen.map(c=>c.mid))+size/2,right:Math.max(...chars.map(c=>c.right)),left:Math.min(...chars.map(c=>c.x)),pitch:parseFloat(getComputedStyle(cn).lineHeight),size,spacing,arrow,events:getComputedStyle(cn,'::after').pointerEvents};});

for(const way of ['box','anchor','placed','page','native'])test('原文与译文间距 moves the translation: '+way,{skip},async()=>{
 await open(way,SHORT,{gap:-2});
 const at=async gap=>{await set({gap});return {gap,...await view()};},first=await at(-2);
 /* the game draws the line of a native page itself: its characters end at 664 */
 const foot=way==='native'?664:first.jpBottom;
 assert.ok(first.top-foot<20&&first.top>foot-4,'close under the line as it comes '+JSON.stringify(first));
 for(const gap of [19,-8,-22,40]){const m=await at(gap);assert.ok(Math.abs(m.top-first.top-(gap+2)*SCALE)<1.5,gap+': '+JSON.stringify([first.top,m.top]));}
 /* the next line, and the settings as a start of the reader puts them */
 const held=await at(19);await line(way,['「小鳩ちゃん！」','「小鸠！」']);
 assert.ok(Math.abs((await view()).top-held.top)<1.5,'the next line stands the same');
 await open(way,SHORT,{gap:19});assert.ok(Math.abs((await view()).top-held.top)<1.5,'and so does a reader opened with it');
});
test('a piece of the scene behind a glass box neither pushes the translation down nor holds it there',{skip},async()=>{
 await open('anchor',SHORT,{gap:-2},GLASS);const tops=[];
 for(const gap of [-2,-22,19,40]){await set({gap});tops.push((await view()).top);}
 assert.ok(tops.every((t,i)=>Math.abs(t-tops[0]-([-2,-22,19,40][i]+2)*SCALE)<1.5),JSON.stringify(tops));
});
for(const [name,pair,y] of [['one row',SHORT,690],['two rows',[JP,'「听了学长的演奏。」',16],724]])test('dragged step by step the translation follows by as much each time, also over the line: '+name,{skip},async()=>{
 await open('anchor',pair,{gap:-2,translationSize:24},{...GLASS,rects:[[330,y,160,30]]});
 const m=await view();assert.ok(m.top>=m.jpBottom-10&&m.top<m.jpBottom+20,'right under the last row, not on it '+JSON.stringify(m));
 const tops=[];for(let gap=-28;gap<=20;gap+=4){await set({gap});tops.push((await view()).top);}
 for(let i=1;i<tops.length;i++)assert.ok(Math.abs(tops[i]-tops[i-1]-4*SCALE)<1,JSON.stringify(tops));
});
test('a row of icons told as such stays clear',{skip},async()=>{
 const icons=[330,740,160,20];await open('anchor',[JP,ZH],{gap:-2,chineseSpacingPx:16},{...GLASS,rects:[icons],icons});
 const m=await view();assert.equal(m.seenRows,1);assert.ok(m.arrow&&m.foot<=740,JSON.stringify(m));
});
for(const way of ['box','anchor'])test('a wider letter spacing wraps the translation and all of its rows are shown: '+way,{skip},async()=>{
 await open(way,[JP,ZH],{gap:6},GLASS);
 for(const chineseSpacingPx of [0,4,16]){await set({chineseSpacingPx});const m=await view(),say=chineseSpacingPx+': '+JSON.stringify(m);
  if(chineseSpacingPx===16)assert.ok(m.rows>=2,say);assert.equal(m.seenRows,m.rows,say);assert.equal(m.arrow,false,say);
  assert.ok(Math.abs(m.size-31*SCALE)<.1,'the size the user set '+say);assert.ok(m.right<=FRAME.right+1&&m.foot<=FRAME.bottom+1,'inside the box '+say);}
});
test('the closing mark stays inside the box at a width the user set in % of the game',{skip},async()=>{
 await open('anchor',[JP,ZH],{gap:6,translationWidth:65,translationSize:33},GLASS,1100);
 const m=await view();assert.ok(m.right<=FRAME.right,JSON.stringify(m));assert.equal(m.seenRows,m.rows);
});
test('two rows whose characters fit are shown, the blank under them takes no room; what does not fit shows one row and the arrow',{skip},async()=>{
 /* the foot of the room there is: the reader keeps 1.5 characters of the line for the game's buttons */
 const room=900-1.5*18*SCALE,met={whole:0,blank:0,one:0};await open('box',[JP+'\nもう一度だけ。',ZH],{chineseSpacingPx:16,translationSize:40,gap:0});
 for(let translationLineHeight=0;translationLineHeight<1.6;translationLineHeight+=.1){await set({translationLineHeight});
  const m=await view(),foot=m.top+m.pitch+m.size,say=JSON.stringify({translationLineHeight,foot,room,...m});assert.equal(m.rows,2,say);
  if(Math.abs(foot-room)<2)continue;
  assert.equal(m.seenRows,foot<room?2:1,say);assert.equal(m.arrow,foot>room,say);assert.equal(m.events,'none',say);
  met[foot>room?'one':foot+(m.pitch-m.size)/2>room?'blank':'whole']++;}
 assert.ok(met.whole&&met.blank&&met.one,JSON.stringify(met));
});
test('译文行距 and 译文换行宽度 take effect in every placement',{skip},async()=>{
 for(const way of ['box','anchor','placed','page']){await open(way,[JP,ZH],{chineseSpacingPx:16,translationWidth:50,gap:-2,translationSize:20});
  const a=await view();assert.ok(a.rows>=1);await set({translationLineHeight:.3});const b=await view();assert.ok(b.pitch-a.pitch>20*SCALE*.4,way+' line height '+JSON.stringify([a,b]));
  await set({translationWidth:30});const c=await view();assert.ok(c.right-c.left<b.right-b.left-20,way+' width '+JSON.stringify([b,c]));}
});
test('紧随原文: on, the gap is the space after the line; where the translation needs its own rows it moves them',{skip},async()=>{
 await open('anchor',SHORT,{translationInline:true,gap:0});const a=await view();await set({gap:30});const b=await view();
 assert.ok(b.left-a.left>30&&Math.abs(a.top-a.jpBottom-b.top+b.jpBottom)<1,JSON.stringify([a,b]));
 await set({translationInline:false});assert.ok((await view()).top>a.top+30,'off: under the line');
});
test('Alt+T: the distance is on the translation tab too, the two sliders are one setting, and a paddings row that is off says why',{skip},async()=>{
 await open('anchor',SHORT,{gap:-2});const before=await view();
 await page.evaluate(()=>window.__megulitChinese.openSettings?.());await wait(600);
 const seen=await page.evaluate(async()=>{const d=document.querySelector('.megulit-cn-dialog'),copy=d.querySelector('[data-gal-gap-copy]'),own=d.querySelector('[name=galGap]');
  const from=[Number(copy.value),Number(own.value)];copy.value='20';copy.dispatchEvent(new Event('input',{bubbles:true}));const there=Number(own.value);
  await new Promise(r=>setTimeout(r,300));own.value='10';own.dispatchEvent(new Event('input',{bubbles:true}));const back=Number(copy.value);await new Promise(r=>setTimeout(r,300));
  const pad=d.querySelector('[name=galPaddingX]'),note=d.querySelector('.megulit-pad-note');
  return {from,there,back,tab:!!copy.closest('[data-text-chinese]'),off:pad.disabled,note:note.hidden?'':note.textContent,above:!!(note.compareDocumentPosition(pad)&Node.DOCUMENT_POSITION_FOLLOWING)};});
 assert.deepEqual([seen.from.map(Math.round),seen.there,seen.back,seen.tab],[[-2,-2],20,10,true]);
 assert.ok(seen.off&&seen.above&&seen.note.length>8,JSON.stringify(seen));
 assert.ok(Math.abs((await view()).top-before.top-12*SCALE)<1.5,'and the translation is where the slider says');
});
