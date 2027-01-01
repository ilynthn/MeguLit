// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 full-screen pages (沙耶の唄 (沙耶之歌), ISLAND): the Japanese of a page was set on the reader's own rows, taller than the
   game's, and its translation under it at full height, so both ran over the paragraphs below. The real reader page in headless Edge
   (stub Tauri transport), told of a page the way the hooks tell it. What the reader sees is checked: every Japanese row on the game's
   row at the game's size, no character of a translation on another paragraph's row or outside the game, and what does not fit within
   reach of the wheel, down to its last character. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const options={skip:!hasEdge&&'Edge not installed',timeout:120000};
const VIEW={width:1280,height:960};/* 800 x 600 at 1.6 */
const K=1.6,SIZE=24,STEP=36,X0=60,Y0=68;
const STRIP=VIEW.height-SIZE*K*1.5;/* kept for the game's buttons */

/* a paragraph as the game lays it: `cells` characters a row, `row` = the page row it starts on */
function paragraph(row,length,translation,{rows=true,vertical=false,cells=vertical?20:26}={}){
 const text=[...'朝の光が窓から差し込み部屋の中を静かに照らしていた。彼女は本を閉じて外を見る。'.repeat(12)].slice(0,length).join('');
 const n=Math.ceil(length/cells),across=Math.min(length,cells)-1;
 /* columns run from the right edge of the page to the left */
 const first=vertical?[716-STEP*row,Y0]:[X0,Y0+STEP*row];
 const starts=Array.from({length:n},(_,i)=>vertical?[i*cells,first[0]-STEP*i,first[1]]:[i*cells,first[0],first[1]+STEP*i]);
 const pos=vertical?{x0:starts.at(-1)[1],x1:first[0],y0:first[1],y1:first[1]+SIZE*across}:{x0:first[0],x1:first[0]+SIZE*across,y0:first[1],y1:starts.at(-1)[2]};
 return {text,translation,pos:{...pos,size:SIZE,sw:800,sh:600,count:length,...(rows?{rows:starts}:{}),...(vertical?{vertical:true}:{})},starts,cells,vertical};
}
const words=n=>[...'早晨的阳光从窗户照进来，静静地照亮了整个房间。她合上书，向外面望去。'.repeat(20)].slice(0,n).join('');

/* one browser for the file, the page opened anew for each test: a start of Edge each would be a dozen on a busy runner */
let shared,temp,web,browser;
test.after(async()=>{await browser?.close();if(web)await new Promise(r=>web.close(r));if(temp)fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200});});
const start=()=>shared??=(async()=>{
 temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-page-fit-'));
 web=await startWeb({call(){}});browser=await launch({viewport:VIEW,profileDir:path.join(temp,'edge')});const {page}=browser;
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
 return {page,url:'http://127.0.0.1:'+web.address().port+'/reader/index.html'};
})();
async function reader(){
 const {page,url}=await start();
 await openAppPage(page,'reader',url);
 await page.evaluate(([w,h])=>{const b=window.__megulitChinese,send=window.__megulitTranslateRequest;window.__asked=[];
  window.__megulitTranslateRequest=m=>{try{window.__asked.push(JSON.parse(m));}catch{}return send?.(m);};
  window.__megulitMode.set('translation');window.__megulitReaderIntervals.setBound(true);
  /* 光, 静 and 外 carry readings, so rows with and without them stand on one page */
  const known={光:'ひかり',静:'しず',外:'そと'};b.localTokenize=async text=>[...text].map(c=>({surface:c,reading:known[c]||c,pos:'名詞',source:'SudachiDict Full'}));
  b.applyGalPreferences({translationPlace:'below'},{persist:false});/* the profile is shared: one test's choice is not the next one's */
  b.galLayout({clientX:0,clientY:0,clientWidth:w,clientHeight:h,readerX:100,readerY:640,readerWidth:1000,readerHeight:260});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});},[VIEW.width,VIEW.height]);
 return page;
}
/* the reader comes in with a short animation when it is switched on */
const settled=page=>page.waitForFunction(()=>!document.getAnimations().some(a=>a.animationName==='megulit-box-in'),null,{timeout:8000});
const frames=page=>page.evaluate(()=>new Promise(r=>setTimeout(()=>requestAnimationFrame(()=>requestAnimationFrame(r)),80)));
async function show(page,lines,{shrink=true,engine='nitroplus',from=0,...more}={}){
 await page.evaluate(([shrink,more])=>window.__megulitChinese.applyGalPreferences({translationSize:24,autoScale:false,typewriter:false,display:'bilingual',furigana:true,translationAutoShrink:shrink,translationAutoPlace:true,...more},{persist:false}),[shrink,more]);
 for(const [i,l] of lines.entries()){
  await page.evaluate(([l,i,engine,from])=>{const b=window.__megulitChinese,line=(from+i+1)*2;
   const token=new window.MeguLitIslandPage.Page().source(l.text,1,0).token;
   b.hookPage({type:'hookPage',engine,line,same:i>0,token,at:Date.now()});
   b.textPosition({type:'hookTextPos',engine:engine+'_screen_v1',line,token,...l.pos});
   b.galStatus({hookActive:true,dialogVisible:true,hookSequence:20+from+i,hookSourceOrigin:'live',hookSourceEngine:engine,hookSourceLine:line,hookSource:l.text});},[l,i,engine,from]);
  await page.waitForFunction(text=>window.__asked.some(m=>m.text===text&&m.id),l.text,{timeout:8000});
  await page.evaluate(([text,translation])=>window.__megulitChinese.deliverPageTranslation(window.__asked.findLast(m=>m.text===text&&m.id).id,translation,false,''),[l.text,l.translation]);
 }
 /* a character whose font is still on its way measures as nothing */
 await frames(page);await page.evaluate(()=>document.fonts.ready.then(()=>{}));await frames(page);await settled(page);
}
/* what is on screen: each Japanese character's middle and size, each translation character's visible square, the box that scrolls */
const look=page=>page.evaluate(()=>[...document.querySelectorAll('.megulit-island-pair')].filter(n=>!n.hidden).map(n=>{
 const middle=e=>{const r=e.getBoundingClientRect();return [(r.left+r.right)/2,(r.top+r.bottom)/2];};
 const jp=[...n.querySelectorAll('.sentence-text .char-token')].map(e=>({c:e.textContent,at:middle(e),size:parseFloat(getComputedStyle(e).fontSize)}));
 const cn=n.querySelector('.megulit-cn-output'),row=n.querySelector('.megulit-cn-row'),box=[cn,row].find(e=>e.matches('[data-scroll],[data-vscroll]')),clip=(box||cn).getBoundingClientRect(),size=parseFloat(getComputedStyle(cn).fontSize);
 const chars=[...cn.children].filter(e=>e.getClientRects().length).map(e=>middle(e)),seen=chars.filter(([x,y])=>x>clip.left&&x<clip.right&&y>clip.top&&y<clip.bottom);
 return {text:jp.map(c=>c.c).join(''),jp,size,line:parseFloat(getComputedStyle(cn).lineHeight),chars:chars.length,seen,scrolls:!!box,last:!!seen.length&&seen.at(-1)===chars.at(-1),box:[clip.left,clip.top,clip.right,clip.bottom]};}));
const square=([x,y],size)=>[x-size/2,y-size/2,x+size/2,y+size/2];
const meet=(a,b,slack)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>slack&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>slack;

function checkJapanese(shown,lines){
 for(const l of lines){const s=shown.find(x=>x.text===l.text);assert.ok(s,'on screen: '+l.text.slice(0,8));
  for(const [i,c] of s.jp.entries()){const q=l.starts.findLast(r=>r[0]<=i),along=(i-q[0])*SIZE,want=(l.vertical?[q[1],q[2]+along]:[q[1]+along,q[2]]).map(v=>(v+SIZE/2)*K);
   assert.ok(Math.abs(c.at[0]-want[0])<=SIZE*K*.12&&Math.abs(c.at[1]-want[1])<=SIZE*K*.12,'「'+c.c+'」 #'+i+' stands where the game drew it: '+c.at.map(Math.round)+' for '+want.map(Math.round));
   assert.ok(Math.abs(c.size-SIZE*K)<.5,'the Japanese keeps the game\'s size: '+c.size);}}
}
function checkClear(shown,lines){
 for(const s of shown)for(const at of s.seen){const q=square(at,s.size);
  assert.ok(q[0]>=-1&&q[1]>=-1&&q[2]<=VIEW.width+1&&q[3]<=VIEW.height+1,'the translation stays in the game: '+q.map(Math.round));
  for(const o of shown)for(const c of o.jp)assert.ok(!meet(q,square(c.at,c.size),2),'the translation of 「'+s.text.slice(0,6)+'」 lies on 「'+c.c+'」 of 「'+o.text.slice(0,6)+'」: '+q.map(Math.round));}
}
/* both at once, so a failure names what is wrong with the Japanese and with the translation */
function check(shown,lines){const wrong=[];for(const one of [checkJapanese,checkClear])try{one(shown,lines);}catch(e){if(e.code!=='ERR_ASSERTION')throw e;wrong.push(e.message);}assert.deepEqual(wrong,[]);}
async function wheel(page,[x,y],delta){await page.c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await page.c.send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:delta});await frames(page);}
async function readToEnd(page,text){let s;for(let i=0;i<30;i++){s=(await look(page)).find(x=>x.text===text);if(s.last)return s;await wheel(page,[(s.box[0]+s.box[2])/2,(s.box[1]+s.box[3])/2],120);}return s;}

for(const vertical of [false,true]){
 const way=vertical?'columns':'rows';
 /* one blank row between the paragraphs: the first translation has that much room, the last the rest of the page */
 const spaced=(a,b)=>[paragraph(0,40,words(a),{vertical}),paragraph(3,34,words(b),{vertical})];

 test(way+': a translation that just fits stands whole, at the size asked for, on both settings',options,async t=>{
  const page=await reader(),lines=spaced(20,20);
  for(const shrink of [true,false]){await show(page,lines,{shrink,from:shrink?0:10});const shown=await look(page);
   check(shown,lines);
   for(const s of shown){assert.equal(s.size,24);assert.equal(s.seen.length,s.chars);assert.equal(s.scrolls,false);}}
 });

 test(way+': far too long with 译文自动缩小 off: size and row distance as set, whole rows shown, the wheel reaches the last character',options,async t=>{
  const page=await reader(),lines=spaced(300,20);await show(page,lines,{shrink:false});let shown=await look(page);
  check(shown,lines);
  const long=shown.find(s=>s.text===lines[0].text),other=shown.find(s=>s.text===lines[1].text);
  assert.equal(long.size,24,'the size the user set');assert.equal(long.line,other.line,'the row distance the user set');
  assert.ok(long.scrolls&&long.seen.length>=10&&long.seen.length<long.chars,'part of it shows: '+long.seen.length+' of '+long.chars);
  const end=await readToEnd(page,lines[0].text);assert.ok(end.last,'its last character comes into view');
  shown=await look(page);check(shown,lines);
 });

 test(way+': too long with 译文自动缩小 on: made smaller first, scrolled only when that is not enough',options,async t=>{
  const page=await reader();let lines=spaced(vertical?40:66,20);await show(page,lines,{shrink:true});let shown=await look(page),long=shown.find(s=>s.text===lines[0].text);
  check(shown,lines);
  assert.ok(long.size<24&&long.size>=19.19,'smaller, at most to .8 of the size set: '+long.size);assert.equal(long.seen.length,long.chars,'and whole');assert.equal(long.scrolls,false);
  assert.equal(shown.find(s=>s.text===lines[1].text).size,24,'a translation with room keeps its size');
  lines=spaced(400,20);await show(page,lines,{shrink:true,from:10});shown=await look(page);check(shown,lines);
  long=shown.find(s=>s.text===lines[0].text);
  assert.equal(long.size,24,'too long even at .8: the size set, not a smaller one that scrolls all the same');assert.equal(long.line,shown.find(s=>s.text===lines[1].text).line,'and the row distance set');assert.ok(long.scrolls);
  assert.ok((await readToEnd(page,lines[0].text)).last,'its last character comes into view');
 });

 test(way+': one paragraph low on the page keeps its translation in the game',options,async t=>{
  const page=await reader(),low=vertical?14:11;
  for(const [i,[count,shrink]] of [[12,true],[12,false],[400,true],[400,false]].entries()){const lines=[paragraph(low,40,words(count),{vertical})];
   await show(page,lines,{shrink,from:i*10});const shown=await look(page);check(shown,lines);
   assert.ok(shown[0].seen.length>0,'some of it shows');if(!shrink)assert.equal(shown[0].size,24);if(count===12)assert.equal(shown[0].seen.length,12);
   assert.ok((await readToEnd(page,lines[0].text)).last,'all of it can be read');}
 });
}

/* 沙耶の唄 writes its paragraphs without a blank row; ISLAND names no row breaks */
for(const [engine,rows] of [['nitroplus',true],['cs2',false]])test(engine+': paragraphs row on row: the earlier translation takes the rest of its own last row',options,async t=>{
 const page=await reader();
 for(const [i,shrink] of [true,false].entries()){const lines=[paragraph(0,36,words(90),{rows}),paragraph(2,58,words(26),{rows}),paragraph(5,30,words(26),{rows})];
  await show(page,lines,{shrink,engine,from:i*10});const shown=await look(page);check(shown,lines);
  for(const l of lines){const s=shown.find(x=>x.text===l.text);assert.ok(s.seen.length>=8,'the translation of every paragraph can be seen');if(!shrink)assert.equal(s.size,24);
   assert.ok((await readToEnd(page,l.text)).last,'and read to its end');}}
});

test('a paragraph that fills its last row, with the next right under it, shows no translation rather than one on the next paragraph',options,async t=>{
 const page=await reader(),lines=[paragraph(0,52,words(30)),paragraph(2,30,words(20))];await show(page,lines,{shrink:false});const shown=await look(page);
 check(shown,lines);assert.equal(shown.find(s=>s.text===lines[1].text).seen.length,20);
});

/* the page is full to its foot and the paragraph being read ends at the right edge of its last row */
for(const shrink of [true,false])test('the paragraph being read shows a row of its translation wherever it stands, 译文自动缩小 '+(shrink?'on':'off'),options,async t=>{
 const page=await reader(),lines=[paragraph(11,50,words(30)),paragraph(13,52,words(120))];await show(page,lines,{shrink});let shown=await look(page);checkJapanese(shown,lines);
 const [past,now]=lines.map(l=>shown.find(s=>s.text===l.text));checkClear([now],lines);
 assert.equal(past.chars,0,'a paragraph already read gives way');
 assert.ok(now.seen.length>=10,'the one being read shows a row: '+now.seen.length);assert.equal(now.size,24);
 for(const at of now.seen){assert.ok(at[1]+now.size/2<=STRIP+1,'off the game\'s buttons: '+at.map(Math.round));assert.ok(at[1]<now.jp[0].at[1]&&at[1]>now.jp[0].at[1]-2*STEP*K,'right above its first row: '+at.map(Math.round));}
 assert.ok((await readToEnd(page,lines[1].text)).last,'and all of it by wheel');
 assert.notEqual(await page.evaluate(()=>getComputedStyle(document.querySelector('.megulit-cn-plate')).backgroundImage),'none','on a plate, over what the game draws there');
});

/* 2027-01-01: with 译文放不下时自动挪开 off the row stays under its paragraph, on the strip kept for the buttons rather than above it */
test('the paragraph being read low on a full page, 自动挪开 off: its translation stands under it, never above',options,async t=>{
 const page=await reader(),lines=[paragraph(10.6,50,words(30)),paragraph(12.6,52,words(120))];await show(page,lines,{shrink:false,translationAutoPlace:false});const shown=await look(page);checkJapanese(shown,lines);
 const now=shown.find(s=>s.text===lines[1].text);assert.ok(now.seen.length>=10,'a row shows: '+now.seen.length);assert.equal(now.size,24);
 for(const at of now.seen){assert.ok(at[1]>now.jp.at(-1).at[1]+now.size/2,'under its last row: '+at.map(Math.round)+' for '+now.jp.at(-1).at.map(Math.round));assert.ok(at[1]+now.size/2<=VIEW.height+1,'inside the game: '+at.map(Math.round));}
 assert.ok((await readToEnd(page,lines[1].text)).last,'and all of it by wheel');
});

/* 2027-01-01 (maintainer): 译文位置 日文上面 */
for(const vertical of [false,true])test((vertical?'columns: right of':'rows: over')+' the first one with 译文位置 on 日文上面, and back with 日文下面',options,async t=>{
 const page=await reader(),lines=[paragraph(2,40,words(20),{vertical}),paragraph(6,34,words(300),{vertical})];
 /* how far a character lies before (+) or behind (-) the line's first row, along the rows */
 const before=(s,at)=>vertical?at[0]-Math.max(...s.jp.map(c=>c.at[0])):Math.min(...s.jp.map(c=>c.at[1]))-at[1];
 await show(page,lines,{shrink:false,translationAutoPlace:false});const under=await look(page);check(under,lines);
 await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({translationPlace:'above'},{persist:false}));await frames(page);await frames(page);
 const shown=await look(page);check(shown,lines);
 for(const s of shown){assert.equal(s.size,24);assert.ok(s.seen.length>=10,'a row shows: '+s.seen.length);
  for(const at of s.seen)assert.ok(before(s,at)>=(SIZE*K+24)/2-2&&before(s,at)<4*STEP*K,'over its first row: '+at.map(Math.round)+' for '+s.jp[0].at.map(Math.round));}
 const [short,long]=lines.map(l=>shown.find(s=>s.text===l.text));
 assert.equal(short.seen.length,20);assert.equal(short.scrolls,false);assert.ok(long.scrolls);assert.ok((await readToEnd(page,lines[1].text)).last,'all of it by wheel');
 await page.evaluate(()=>window.__megulitChinese.applyGalPreferences({translationPlace:'below'},{persist:false}));await frames(page);await frames(page);
 assert.deepEqual((await look(page)).map(s=>s.seen),under.map(s=>s.seen),'as it was');
});

test('译文位置 日文上面: a paragraph at the top of the page, and one right under another, have it under them',options,async t=>{
 const page=await reader(),lines=[paragraph(-1.5,40,words(20)),paragraph(3,41,words(20)),paragraph(5,42,words(20))];await show(page,lines,{shrink:false,translationAutoPlace:false,translationPlace:'above'});
 const shown=await look(page);check(shown,lines);const [top,,tight]=lines.map(l=>shown.find(s=>s.text===l.text));
 assert.ok(top.seen.length>=10&&top.seen.every(at=>at[1]>top.jp[0].at[1]),'the first');assert.ok(tight.seen.length>=10&&tight.seen.every(at=>at[1]>tight.jp[0].at[1]),'the last');
});

/* one paragraph fills the page from its top edge to its foot: only its first row can give way */
for(const shrink of [true,false])test('a paragraph from the top of the game to its foot has its translation on its first row, 译文自动缩小 '+(shrink?'on':'off'),options,async t=>{
 const page=await reader(),lines=[paragraph(-1.8,16*26,words(120))];await show(page,lines,{shrink});const shown=await look(page),[s]=shown;checkJapanese(shown,lines);
 assert.ok(s.seen.length>=10,'a row of it shows: '+s.seen.length);
 checkClear([{...s,jp:s.jp.slice(26)}],lines);
 assert.ok((await readToEnd(page,lines[0].text)).last,'and all of it by wheel');
});

test('a translation is measured once its font is there, and again when more of the font has come',options,async t=>{
 const page=await reader(),lines=[paragraph(0,40,words(20))];
 await page.evaluate(()=>Object.defineProperty(document.fonts,'status',{configurable:true,value:'loading'}));
 await show(page,lines);assert.equal((await look(page))[0].chars,0,'not on sizes of a font still loading');
 await page.evaluate(()=>{delete document.fonts.status;document.fonts.dispatchEvent(new Event('loadingdone'));});await frames(page);
 const shown=await look(page);check(shown,lines);assert.equal(shown[0].seen.length,20);
});

/* 魔法使いの夜 (魔法使之夜) writes on a fixed grid of 11 rows; the game picture is 1280 x 720 in the middle of the window */
for(const place of ['below','above'])for(const shrink of [true,false])test('a page on a fixed grid: the translation of a sentence on its last rows stays in the game, 译文自动缩小 '+(shrink?'on':'off')+(place==='above'?', 译文位置 日文上面 without room there':''),options,async t=>{
 const page=await reader(),foot=(VIEW.height+720)/2,kana=n=>paragraph(0,n,'').text;
 await page.evaluate(([shrink,place])=>window.__megulitChinese.applyGalPreferences({translationSize:24,autoScale:false,typewriter:false,display:'bilingual',furigana:true,translationAutoShrink:shrink,translationAutoPlace:true,translationPlace:place},{persist:false}),[shrink,place]);
 let seq=0;const say=async(text,translation,start)=>{seq++;
  await page.evaluate(([text,seq,start])=>window.__megulitChinese.galStatus({hookActive:true,dialogVisible:true,hookSequence:20+seq,hookSourceOrigin:'live',hookSourceEngine:'nvl',hookFlowGrid:'woh',hookSourceIndex:seq,hookFlowPageStart:start,hookFlowRow:'new',hookSource:text}),[text,seq,start]);
  await page.waitForFunction(text=>window.__asked.some(m=>m.text===text&&m.id),text,{timeout:8000});
  await page.evaluate(([text,translation])=>window.__megulitChinese.deliverPageTranslation(window.__asked.findLast(m=>m.text===text&&m.id).id,translation,false,''),[text,translation]);await frames(page);};
 for(const [count,length] of [[40,30],[40,200],[54,200]]){
  await say('　'+kana(27*9-1),words(40),true);const text='「'+kana(count-1);await say(text,words(length),false);
  const s=(await look(page)).find(s=>s.text===text);assert.ok(s.seen.length>=10,'a row of it shows: '+s.seen.length);
  checkClear([s]);const last=Math.max(...s.jp.map(c=>c.at[1]));
  /* 40 characters leave half of the last row free; 54 fill both rows, and the row above them, already read, gives way */
  for(const at of s.seen){assert.ok(at[1]+s.size/2<=foot+1&&at[1]<=last+4,count+'/'+length+': inside the game, off its buttons: '+at.map(Math.round)+' of '+foot);
   assert.equal(at[1]>s.jp[0].at[1],count===40,count+'/'+length+': '+(count===40?'beside its last row: ':'right above its first row: ')+at.map(Math.round));}
  if(!shrink)assert.equal(s.size,24);assert.ok(s.size>=19.19);
  assert.ok((await readToEnd(page,text)).last,'all of it can be read');}
});

test('a page is there at once when the reader is switched on, not shrunk and spread out again',options,async t=>{
 const page=await reader();await show(page,[paragraph(0,40,words(20))]);
 assert.equal(await page.evaluate(()=>{document.documentElement.classList.add('megulit-mode-in-translation');return getComputedStyle(document.querySelector('.megulit-island-page')).animationName;}),'none');
});

for(const vertical of [false,true])test((vertical?'columns':'rows')+': the wheel over a translation is MeguLit\'s, beside it the game\'s; a page turn and the reader going away leave nothing behind',options,async t=>{
 const page=await reader(),lines=[paragraph(0,40,words(300),{vertical}),paragraph(5,34,words(20),{vertical})];await show(page,lines,{shrink:false});
 const long=(await look(page)).find(s=>s.text===lines[0].text),decide=(x,y)=>page.evaluate(([x,y])=>{window.__megulitResolveWheel(7,x,y);return window.__asked.findLast(m=>m.type==='galWheelDecision').panel;},[x,y]);
 assert.ok(long.scrolls,'it scrolls');
 assert.equal(await decide((long.box[0]+long.box[2])/2,(long.box[1]+long.box[3])/2),true);
 assert.equal(await decide(VIEW.width-6,VIEW.height-6),false);
 /* a wheel that counts in pages (deltaMode 2) goes on by what shows, not by one row or column */
 const [moved,whole]=await page.evaluate(vertical=>{const box=document.querySelector(vertical?'[data-vscroll]':'[data-scroll]'),pitch=parseFloat(getComputedStyle(vertical?box.querySelector('.megulit-cn-output'):box).lineHeight);
  box.dispatchEvent(new WheelEvent('wheel',{deltaY:1,deltaMode:2,bubbles:true,cancelable:true}));
  return [Math.abs(vertical?box.scrollLeft:box.scrollTop)/pitch,Math.floor((vertical?box.clientWidth:box.clientHeight)/pitch)];},vertical);
 assert.ok(whole>1,'more than one shows: '+whole);assert.ok(Math.abs(moved-whole)<.1,'a page is '+whole+', it moved '+moved);
 const next=[paragraph(0,30,words(18))];next[0].text='次のページ'+next[0].text.slice(5);await show(page,next,{shrink:false,from:10});
 let shown=await look(page);assert.deepEqual(shown.map(s=>s.text),[next[0].text],'the new page alone');check(shown,next);
 await page.evaluate(()=>window.__megulitChinese.galStatus({hookActive:false,hookSource:null}));await frames(page);
 assert.equal(await page.evaluate(()=>document.querySelectorAll('.megulit-island-pair').length),0,'nothing of the page is left');
});
