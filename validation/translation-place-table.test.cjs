// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Where the translation stands, one row for every case an earlier fix was made for. The real reader page in headless Edge, the line
   brought in every way a game's text can reach the reader. What is checked is what is seen: where the characters are, how many rows,
   the arrow. MEGULIT_TABLE=<file> writes the measured table there, to lay two versions side by side. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const {startWeb}=require('./library-views-perf.cjs');
const Profiles=require('../core/profiles/index.cjs');
const skip=!findBrowser()&&'no browser';
const W=1600,H=900,EM=30,PITCH=48,X=300;
const JP=['「先輩の演奏を聞いたら、','きっと何も言えなくなる。','だから、もう一度だけ。」'];
const SHORT='“再弹一次吧。”',LONG='“听了学长的演奏，我肯定什么话都说不出来，所以请再为我弹一次吧，就这一次，拜托了。”';
const PREFS={japaneseSize:24,translationSize:24,sizeSource:'user',autoScale:true,translationAutoShrink:false,translationAutoPlace:false,translationPlace:'below',furigana:false,typewriter:false,
 display:'bilingual',x:18.75,y:60,width:60,height:30,paddingX:0,paddingY:0,gap:-2,translationLineHeight:0,chineseSpacingPx:0,translationWidth:75,translationInline:false,lineHeight:null};
const open=Profiles.profileFor({engine:'ciel',exe:'C:\\g\\a.exe',title:'x'}),kernel={...open,placement:{...open.placement,translationAboveFirst:false}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let web,browser,page,seq=10;const table={};
test.before(async()=>{if(skip)return;
 web=await startWeb({call(){}});browser=await launch({viewport:{width:W,height:H}});page=browser.page;
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args?.request||{};
  if(cmd==='service'&&r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};
  if(cmd==='service'&&r.action==='reader_bootstrap')return {engines:[],native:{}};return {replies:[]};}};});
});
test.after(async()=>{await browser?.close();if(web)await new Promise(r=>web.close(r));if(process.env.MEGULIT_TABLE)fs.writeFileSync(process.env.MEGULIT_TABLE,JSON.stringify(table,null,1));});
/* way: box (the reader's own), band (a dialogue box measured beforehand), anchor (from the first character), glyph (each character on its
   own), page (the rows of a page), native (a page the game draws itself), island (a page of sentences). y: the first row's top */
async function show(way,{rows=1,y=620,zh=SHORT,prefs={},calibrated=false,others=[],drawn=null,buttons=null,lines=null,x=X,em=EM,pitch=PITCH}={}){
 const text=lines||JP.slice(0,rows),jp=text.join(way==='box'||way==='band'?'\n':'');
 await openAppPage(page,'reader','http://127.0.0.1:'+web.address().port+'/reader/index.html');
 const area={client:[W,H],x:X,y,w:960,h:Math.min(H-y,text.length*pitch+130)},data=structuredClone(calibrated||way==='band'?kernel:open);
 if(way==='band')data.placement.dialogueArea=area;
 const own={...PREFS,...(way==='box'&&{y:y/H*100}),...prefs};
 await page.evaluate(([data,prefs,top,W,H])=>{const b=window.__megulitChinese;
  window.MeguLitProfile={data,get:(key,or)=>key.split('.').reduce((v,k)=>v?.[k],data)??or};window.__megulitMode.set('translation');
  const send=window.__megulitTranslateRequest;window.asked=[];window.__megulitTranslateRequest=m=>{try{window.asked.push(JSON.parse(m));}catch{}return send?.(m);};
  b.galLayout({readerX:300,readerY:top,readerWidth:960,readerHeight:270,clientX:0,clientY:0,clientWidth:W,clientHeight:H});
  b.galStatus({bound:true,hookActive:true,dialogVisible:true,interfaceMode:'translation'});b.applyGalPreferences(prefs,{persist:false});
 },[data,own,own.y/100*H,W,H]);
 const rects=text.flatMap((r,n)=>[...r].map((_,i)=>[x+i*em,y+n*pitch,em,em])),other=others.map((at,i)=>({id:100+i,text:'前の行です。',rects:[...'前の行です。'].map((_,k)=>[X+k*EM,at,EM,EM])}));
 if(way==='island'){
  const starts=text.map((r,n)=>[text.slice(0,n).join('').length,X,y+n*PITCH]);
  await page.evaluate(([jp,starts,y,W,H,EM])=>{const b=window.__megulitChinese,token=new window.MeguLitIslandPage.Page().source(jp,1,0).token;
   b.hookPage({type:'hookPage',engine:'nitroplus',line:2,same:false,token,at:Date.now()});
   b.textPosition({type:'hookTextPos',engine:'nitroplus_screen_v1',line:2,token,x0:starts[0][1],x1:starts[0][1]+EM*((starts[1]?.[0]??jp.length)-1),y0:y,y1:starts.at(-1)[2],size:EM,sw:W,sh:H,count:jp.length,rows:starts});
   b.galStatus({hookActive:true,dialogVisible:true,hookSequence:20,hookSourceOrigin:'live',hookSourceEngine:'nitroplus',hookSourceLine:2,hookSource:jp});},[jp,starts,y,W,H,EM]);
  await page.waitForFunction(t=>window.asked.some(m=>m.text===t&&m.id),jp,{timeout:8000});
  await page.evaluate(([jp,zh])=>window.__megulitChinese.deliverPageTranslation(window.asked.findLast(m=>m.text===jp&&m.id).id,zh,false,''),[jp,zh]);
 }else{
  await page.evaluate(([way,jp,rects,other,drawn,buttons,seq,W,H])=>{const b=window.__megulitChinese,client=[W,H];
   b.textPlaceMode({on:way!=='box',game:'1'});b.textPlaceAnchor(way!=='glyph');
   b.galStatus({hookActive:true,dialogVisible:true,hookSequence:seq,hookSourceOrigin:'live',hookSource:jp});
   if(way==='box')return;if(drawn)b.textPlaceDrawn({client,plain:0,frame:0,...drawn});if(buttons)b.textPlaceButtons({client,rects:buttons});
   if(way==='page'||way==='native')b.textPlacePage({awake:true,armed:way==='page',client,lines:[...other.filter(o=>o.rects[0][1]<rects[0][1]),{id:seq,text:jp,rects},...other.filter(o=>o.rects[0][1]>rects[0][1])]});
   else if(way!=='band')b.textPlace({text:jp,engine:'engine',client,rects});
  },[way,jp,rects,other,drawn,buttons,++seq,W,H]);
  await wait(150);
  await page.evaluate(async([jp,zh])=>{const b=window.__megulitChinese;
   for(let i=0;i<60;i++){if(b.current&&document.querySelector('.megulit-hook-reader .char-token')){b.deliverBackfill(b.current,zh,'better',{source:'machine',target:'zh'});
    if(document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent===zh)return;}await new Promise(r=>setTimeout(r,50));}
   throw Error('no translation shown for '+b.current);},[jp,zh]);
 }
 await page.evaluate(()=>document.fonts.ready.then(()=>{}));await wait(200);
 const m=await look(way,y+(text.length-1)*pitch+em);if(way==='native')m.jpTop=y;return m;
}
const set=(prefs,way,foot)=>page.evaluate(p=>{window.__megulitChinese.applyGalPreferences(p,{preview:true});},prefs).then(()=>look(way,foot));
async function look(way,foot){const m=await page.evaluate(async()=>{for(let i=0;i<6;i++)await new Promise(r=>requestAnimationFrame(r));
 const w=document.querySelector('.megulit-island-pair')||document.querySelector('.megulit-hook-reader'),cn=w.querySelector('.megulit-cn-output'),row=cn.closest('.megulit-cn-row');
 const clip=[w,row,cn].filter(n=>getComputedStyle(n).overflowY!=='visible').map(n=>n.getBoundingClientRect()),chars=[],walk=document.createTreeWalker(cn,NodeFilter.SHOW_TEXT),size=parseFloat(getComputedStyle(cn).fontSize);
 for(let n;n=walk.nextNode();)for(let i=0;i<n.data.length;i++){const q=document.createRange();q.setStart(n,i);q.setEnd(n,i+1);const r=q.getBoundingClientRect();if(r.width)chars.push({x:r.left,right:r.right,mid:(r.top+r.bottom)/2});}
 const seen=chars.filter(c=>clip.every(r=>c.mid+size*.45<=r.bottom+1&&c.mid-size*.45>=r.top-1)),rows=l=>new Set(l.map(c=>Math.round(c.mid))).size;
 /* the letters themselves: a token's box is its line's, its middle is theirs */
 const jp=[...w.querySelectorAll('.sentence-text:not(.megulit-old-line) .char-token')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').map(n=>{const r=n.getBoundingClientRect(),s=parseFloat(getComputedStyle(n).fontSize);return {top:(r.top+r.bottom-s)/2,foot:(r.top+r.bottom+s)/2,right:r.right};});
 return {top:Math.min(...chars.map(c=>c.mid))-size/2,foot:Math.max(...seen.map(c=>c.mid))+size/2,left:Math.min(...chars.map(c=>c.x)),right:Math.max(...chars.map(c=>c.right)),rows:rows(chars),seen:rows(seen),size,
  arrow:[row,cn].some(n=>{const s=getComputedStyle(n,'::after');return s.content!=='none'&&s.display!=='none';}),jpTop:Math.min(...jp.map(r=>r.top)),jpFoot:Math.max(...jp.map(r=>r.foot))};});
 if(way==='native')m.jpFoot=foot;if(way==='native')m.jpTop=foot-EM;
 for(const k in m)if(typeof m[k]==='number')m[k]=Math.round(m[k]*10)/10;m.under=Math.round((m.top-m.jpFoot)*10)/10;return m;}
const WAYS=['box','band','anchor','glyph','page','native','island'];
const row=(name,way,scene,check)=>test(way+': '+name,{skip},async t=>{const m=await show(way,scene);table[way+': '+name]=m;t.diagnostic(JSON.stringify(m));check(m,JSON.stringify(m));});
module.exports={WAYS};

/* the default: right under the last row, all of it, at the user's size */
for(const way of WAYS)for(const rows of [1,2])row(rows+' row(s), room under it',way,{rows,y:520,zh:LONG},(m,at)=>{
 assert.ok(m.under>=0&&m.under<=EM,'close under the last row '+at);assert.ok(m.rows===m.seen&&!m.arrow,'all of it '+at);assert.equal(m.size,24*W/1280,at);assert.ok(m.right<=W,at);});
/* #2816 #2992: one row, the arrow, never over the line, inside the window */
for(const way of WAYS)for(const calibrated of [false,true])row('3 rows with 50 px under them'+(calibrated?', calibrated':''),way,{rows:3,y:H-50-2*PITCH-EM,zh:LONG,calibrated},(m,at)=>{
 assert.ok(m.seen===1&&m.arrow,'one row and the arrow '+at);assert.ok(m.under>=-1&&m.foot<=H+1,'between the line and the edge '+at);});
/* #2992: not half a row of room: right of the last character, or over the line; not on it */
for(const way of WAYS)row('3 rows down to the edge of the window',way,{rows:3,y:H-(way==='box'?40:4)/* the reader's own rows are further apart */-2*PITCH-EM,zh:LONG},(m,at)=>{
 assert.ok(m.foot<=H+1&&m.top>=-1,at);assert.ok(m.seen>=1,at);});
/* #2990: over the line for who asks for it */
for(const way of WAYS)row('译文位置 on 原文上面',way,{rows:2,prefs:{translationPlace:'above'}},(m,at)=>{
 assert.ok(m.foot<=m.jpTop+1&&m.foot>=m.jpTop-75/* over the name where there is one */,at);assert.equal(m.rows,m.seen,at);});
/* #1675 #1888: smaller, with the switch on, if all of it shows then */
for(const way of WAYS)row('自动缩小 on, a little too long',way,{rows:2,y:H-135-PITCH-EM,zh:LONG,prefs:{translationAutoShrink:true}},(m,at)=>{
 assert.ok(m.under>=-1&&m.foot<=H+1,at);assert.ok(m.size<=24*W/1280,at);});
/* #2349 #2720: moved, with the switch on */
for(const way of WAYS)row('自动挪开 on, 3 rows with no row under them',way,{rows:3,y:H-20-2*PITCH-EM,zh:LONG,prefs:{translationAutoPlace:true}},(m,at)=>{
 assert.ok(m.seen>=1&&m.foot<=H+1&&m.top>=-1,at);});
/* #2701: a page of several paragraphs, nothing on another one */
for(const way of ['page','native'])row('between two lines of a page',way,{rows:1,y:400,zh:LONG,others:[330,500]},(m,at)=>{assert.ok(m.under>=-1&&m.foot<=501,at);});
/* #2818 #2996: the game's buttons and what the picture shows there */
for(const way of ['anchor','glyph','page'])row('a row of buttons under the line',way,{rows:2,zh:LONG,buttons:[[X,760,400,30]]},(m,at)=>{assert.ok(m.under>=-1&&m.foot<=761,at);});
for(const way of ['anchor','glyph','page'])row('icons seen at the foot of a box',way,{rows:2,zh:LONG,drawn:{rects:[[X,760,400,30]],frame:800}},(m,at)=>{assert.ok(m.under>=-1&&m.foot<=761,at);});
row('译文换行宽度 50 %','anchor',{rows:2,zh:LONG,prefs:{translationWidth:50}},(m,at)=>{assert.ok(m.right<=X+W/2+40&&m.rows===m.seen,at);});

/* the game's own places as its hook told them (1920 x 1080 and 1440 x 900, brought to this window): 千恋＊万花（千恋万花） and WHITE ALBUM2（白色相簿2） */
for(const way of ['anchor','glyph'])for(const calibrated of [true,false]){
 const told=(name,scene)=>row(name+(calibrated?', calibrated':''),way,{zh:LONG,calibrated,...scene},(m,at)=>{assert.ok(m.under>=-1&&m.under<=scene.em,'close under the last row '+at);assert.ok(m.foot<=H+1&&(m.rows===m.seen)!==m.arrow,at);});
 told('千恋＊万花, one row',{lines:['「……わかりました。じゃあ、ここでいいです」'],x:390,y:737.5,em:32.5,pitch:42.5});
 told('WHITE ALBUM2, three rows',{lines:['「エントリー条件には『自薦・他薦を問わず』とある','けど、もちろん本人の承諾がなければ','ステージに上がることはできないんです」'],x:309,y:615.5,em:31,pitch:46.7});
 /* read off a recording at 1280 x 720, its box ends at 676 */
 told('たいせつなきみのために、ぼくにできるいちばんのこと, two rows',{lines:['「大切な人のために、僕に','できることは何だろうか」'],x:306,y:623.75,em:26.25,pitch:36.25,drawn:calibrated?null:{rects:[],frame:845}});
 /* no recorded places of these two: a box of the usual shape */
 told('素晴らしき日々, three rows',{lines:['「世界の限界を越えるのではなく、','その限界の内側に、ちゃんと','生きているということです」'],x:280,y:680,em:30,pitch:42});
 told('星空鉄道とシロの旅, one row',{lines:['「星がきれいですね、シロ」'],x:340,y:700,em:32,pitch:46});
}

/* columns: the same rule with the rows turned. 3 columns of a page, the translation left of the last one */
async function columns(foot,zh,prefs={}){
 await show('page',{rows:1,zh:SHORT});
 return page.evaluate(async([foot,zh,prefs])=>{const b=window.__megulitChinese,text='あくまでもそれは。',wait=ms=>new Promise(r=>setTimeout(r,ms)),rects=[...text].map((_,i)=>[foot,100+i*30,30,30]);
  const pick={...b.galPreferences(),...prefs};b.applyGalPreferences(pick,{preview:true});
  b.textPlacePage({awake:true,armed:true,client:[1600,900],lines:[{id:900,text:'そこまで。',vertical:true,rects:[...'そこまで。'].map((_,i)=>[foot+48,100+i*30,30,30])},{id:901,text,vertical:true,rects}]});
  b.galStatus({hookActive:true,dialogVisible:true,hookSequence:901,hookSourceOrigin:'live',hookSource:text});
  const out=()=>document.querySelector('.megulit-hook-reader .megulit-cn-output');
  for(let i=0;i<60&&out()?.textContent!==zh;i++){if(b.current===text)b.deliverBackfill(text,zh,'better',{source:'machine',target:'zh'});await wait(50);}
  const look=async()=>{for(let i=0;i<6;i++)await new Promise(r=>requestAnimationFrame(r));const row=out().closest('.megulit-cn-row'),r=row.getBoundingClientRect();return {vertical:row.classList.contains('megulit-vertical-row'),left:r.left,right:r.right,scroll:row.hasAttribute('data-vscroll')};};
  const m=await look();m.gaps=[];for(let gap=-12;gap<=40;gap+=4){b.applyGalPreferences({...pick,gap},{preview:true});m.gaps.push((await look()).right);}return m;
 },[foot,zh,prefs]);}
for(const [name,foot,scroll] of [['room left of them',900,false],['a column of room left of them',60,true]])test('columns: '+name,{skip},async()=>{
 const m=table['columns: '+name]=await columns(foot,LONG);const at=JSON.stringify(m);
 assert.ok(m.vertical&&m.left>=-1&&m.right<=foot+1&&m.right>=foot-30,at);assert.equal(m.scroll,scroll,at);
 if(!scroll)for(let i=1;i<m.gaps.length;i++)assert.ok(Math.abs(m.gaps[i-1]-m.gaps[i]-4*W/1280)<1,at);
});

/* 原文与译文间距: a pixel for a pixel until the foot of the room stops it, in every way a line can come, over the line too */
const SWEEP=Array.from({length:18},(_,i)=>-28+i*4);
for(const way of WAYS)for(const rows of [1,2])test(way+': 原文与译文间距 from -28 to 40, '+rows+' row(s)',{skip},async()=>{
 const foot=620+(rows-1)*PITCH+EM;await show(way,{rows});const tops=[];
 for(const gap of SWEEP)tops.push((await set({gap},way,foot)).top);
 table[way+': gap '+rows]=tops;
 for(let i=1;i<tops.length;i++)assert.ok(Math.abs(tops[i]-tops[i-1]-4*W/1280)<1,SWEEP[i]+': '+JSON.stringify(tops));
});
