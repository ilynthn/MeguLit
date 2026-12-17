// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

/* 2026-12-14 (owner screenshots of the library list): a 合集 card's cover was a size smaller than a single game's, the 合集 covers
   differed from each other (ひぐらし wide, 月姫 and 死に逝く short) and their title rows sat at other heights; the covers stacked
   behind showed as a cut-off strip. series.css shrank the front cover (scale .88) and put it in flow, so the image's own shape
   set the frame's height; the list gives every card paint containment, which cut whatever stuck out of the card.
   The real web UI in headless Edge on a temp data root: single games and 合集 with wide, tall and square covers. */

const SHAPES={wide:[480,270],tall:[240,400],square:[300,300]};
const COLOURS=[[[235,40,60],[60,70,235]],[[240,200,40],[220,50,160]],[[40,200,90],[40,90,230]]];
const GAMES=[['Solo wide','wide'],['Solo tall','tall'],['Solo square','square'],
 ['Wide A','wide'],['Wide B','wide'],['Tall A','tall'],['Tall B','tall'],['Tall C','tall'],['Square A','square'],['Square B','square']];
const SERIES=[['Wide Saga','Wide'],['Tall Saga','Tall'],['A Square Saga With A Title Too Long For One Line','Square']];

async function openLibrary(t,{reduce=false}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-collection-cover-')),data=path.join(temp,'data');fs.mkdirSync(data);
 let service,server,edge;
 t.after(async()=>{await edge?.stop();server?.close();await service?.stop();fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 try{edge=await startEdge(path.join(temp,'browser'));}catch(error){if(error.message==='EDGE_NOT_FOUND'){t.skip('Edge unavailable');return null;}throw error;}
 service=startService(data);
 for(const [i,[title]] of GAMES.entries()){
  const folder=path.join(temp,'games',String(i));fs.mkdirSync(folder,{recursive:true});const executable=path.join(folder,'game.exe');fs.writeFileSync(executable,'MZ');
  await service.call({action:'save_game',title,executable});
 }
 const ids=Object.fromEntries((await service.call({action:'home'})).games.map(game=>[game.title,game.id]));
 for(const [i,[title,shape]] of GAMES.entries()){
  const file=path.join(temp,'cover'+i+'.png');fs.writeFileSync(file,png(...SHAPES[shape],...COLOURS[i%COLOURS.length]));
  await service.call({action:'game_cover',id:ids[title],path:file});
 }
 for(const [name,prefix] of SERIES)await service.call({action:'series_create',name,gameIds:GAMES.filter(([title])=>title.startsWith(prefix+' ')).map(([title])=>ids[title])});
 server=await startWeb(service);const {send,evaluate}=edge;
 const wait=async(expression,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(expression))return;await sleep(50);}throw Error('Timed out: '+expression);};
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:reduce?'reduce':'no-preference'}]});
 await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
 await evaluate(`document.documentElement.classList.remove('app-boot-pre');document.querySelectorAll('dialog').forEach(d=>{d.close();d.remove()});
  localStorage.setItem('megulit-library-edition','old');localStorage.setItem('megulit-library-view','list');window.__megulitTest.navigate('library');1`);
 /* a 合集's games stay in the grid, hidden, under their 合集 card */
 await wait(`(()=>{const shown=[...document.querySelectorAll('.library-grid .library-card')].filter(c=>c.offsetWidth);
  return shown.length===6&&shown.every(c=>[...c.querySelectorAll('img')].every(i=>i.complete&&i.naturalWidth));})()`);
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});const st=document.createElement('style');
  st.textContent='.toast,.toast-stack,[class*=toast],#reader-notice{display:none!important}';document.head.append(st);return 1;})()`);
 await sleep(1500);
 return {send,evaluate,wait};
}

/* every card in the list: its cover frame, the front cover, the title row, and each cover stacked behind with the box that clips it */
const MEASURE=`(()=>{const R=e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
 const clipper=el=>{const r=el.getBoundingClientRect();for(let a=el.parentElement;a&&a!==document.documentElement;a=a.parentElement){const c=getComputedStyle(a);
   if(c.overflowX==='visible'&&c.overflowY==='visible'&&!/paint|strict|content/.test(c.contain)&&c.contentVisibility!=='auto'&&c.clipPath==='none')continue;
   const b=a.getBoundingClientRect();if(r.left<b.left-.5||r.right>b.right+.5||r.top<b.top-.5||r.bottom>b.bottom+.5)return a.className||a.tagName;}return null;};
 return [...document.querySelectorAll('.library-grid .library-card')].filter(c=>c.offsetWidth).map(card=>{const frame=card.querySelector('.cover-frame'),front=frame.querySelector(':scope>.cover,:scope>.hero-placeholder');
  return {name:card.querySelector('.game-caption').textContent.trim(),series:card.classList.contains('series-collection'),card:R(card),frame:R(frame),front:R(front),
   caption:R(card.querySelector('.game-caption')),meta:R(card.querySelector('.library-card-meta')),layers:[...frame.querySelectorAll('.series-layer')].map(l=>({...R(l),clippedBy:clipper(l),transition:getComputedStyle(l).transitionProperty,duration:getComputedStyle(l).transitionDuration}))};});})()`;
const near=(a,b,what)=>assert.ok(Math.abs(a-b)<=0.5,`${what}: ${a} vs ${b}`);

test('合集卡和单作卡的封面是同一个 3:4 矩形、同一位置，标题行对齐；横图、竖图、方图都一样',{timeout:180000},async t=>{
 const page=await openLibrary(t);if(!page)return;
 const cards=await page.evaluate(MEASURE);
 assert.equal(cards.filter(c=>c.series).length,3,'three 合集 cards');assert.equal(cards.filter(c=>!c.series).length,3,'three single games');
 const single=cards.find(c=>!c.series),rowTop=Math.min(...cards.map(c=>c.card.top));
 near(single.frame.width*4/3,single.frame.height,'single cover is 3:4');
 for(const c of cards){
  near(c.frame.width,single.frame.width,c.name+' frame width');near(c.frame.height,single.frame.height,c.name+' frame height');
  /* the front cover fills its frame exactly, at the same place in the card */
  near(c.front.width,c.frame.width,c.name+' cover width');near(c.front.height,c.frame.height,c.name+' cover height');
  near(c.front.left-c.card.left,single.front.left-single.card.left,c.name+' cover x in card');near(c.front.top-c.card.top,single.front.top-single.card.top,c.name+' cover y in card');
  if(Math.abs(c.card.top-rowTop)<1){near(c.caption.top,single.caption.top,c.name+' title row');near(c.caption.height,single.caption.height,c.name+' title height');near(c.meta.top,single.meta.top,c.name+' detail row');}
 }
});

test('合集后面的封面是完整的叠卡：不被任何父容器裁切，不伸进标题和相邻卡片，悬停时扇开也一样',{timeout:180000},async t=>{
 const page=await openLibrary(t);if(!page)return;
 const check=(cards,when)=>{
  const rows=cards.map(c=>c.card.left).sort((a,b)=>a-b);
  for(const c of cards.filter(c=>c.series)){
   assert.ok(c.layers.length>=1,c.name+' has covers behind');
   const next=rows.find(x=>x>c.card.left+1);
   for(const [i,l] of c.layers.entries()){
    assert.equal(l.clippedBy,null,`${when}: ${c.name} layer ${i+1} is cut by ${l.clippedBy}`);
    assert.ok(l.top>=c.frame.top-.5&&l.bottom<=c.frame.bottom+.5,`${when}: ${c.name} layer ${i+1} leaves the cover's height (${l.top}-${l.bottom} vs ${c.frame.top}-${c.frame.bottom})`);
    assert.ok(l.right>=c.front.right+4,`${when}: ${c.name} layer ${i+1} does not show beside the front cover`);
    if(next!==undefined)assert.ok(l.right<=next-4,`${when}: ${c.name} layer ${i+1} reaches the next card (${l.right} vs ${next})`);
   }
  }
 };
 const rest=await page.evaluate(MEASURE);check(rest,'at rest');
 /* only compositor properties animate */
 for(const l of rest.flatMap(c=>c.layers))for(const p of l.transition.split(/,\s*/))assert.ok(/^(translate|scale|rotate|transform|opacity|all)$/.test(p)&&p!=='all',`layer transition on ${p}`);
 const target=rest.find(c=>c.layers.length===2)||rest.find(c=>c.series);
 await page.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:target.front.left+target.front.width/2,y:target.front.top+target.front.height/2,button:'none',buttons:0,pointerType:'mouse'});
 /* Wait for hover to take effect and for the frame and all layers (including the delayed back layer) to settle. */
 await page.wait(`(()=>{
  const frame=document.querySelector('.library-grid .series-collection .game-card:hover .cover-frame');
  return !!frame&&!frame.getAnimations({subtree:true}).some(a=>a instanceof CSSTransition&&a.playState!=='finished');
 })()`);
 const hovered=await page.evaluate(MEASURE);check(hovered,'hovered');
 const before=rest.find(c=>c.name===target.name),after=hovered.find(c=>c.name===target.name);
 assert.ok(after.layers.at(-1).right-before.layers.at(-1).right>=3,'hovering fans the stack out');
 /* the front cover stays on its frame (which lifts on hover like every game's) and the grid does not move */
 near(after.front.left-after.frame.left,before.front.left-before.frame.left,'front cover x on hover');near(after.front.top-after.frame.top,before.front.top-before.frame.top,'front cover y on hover');
 near(after.front.width,before.front.width,'front cover width on hover');
 for(const [i,c] of hovered.entries())near(c.card.left,rest[i].card.left,c.name+' card x on hover');
});

test('减少动态效果时叠卡没有过渡动画',{timeout:180000},async t=>{
 const page=await openLibrary(t,{reduce:true});if(!page)return;
 const layers=(await page.evaluate(MEASURE)).flatMap(c=>c.layers);
 assert.ok(layers.length>0);
 for(const l of layers)assert.ok(l.duration.split(/,\s*/).every(d=>parseFloat(d)<=.01),'reduced motion: '+l.duration);
});
