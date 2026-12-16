// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-12-05 (user: 鼠标放上去之后这个悬浮窗也美化一下) hovering the big home cover showed the white system title box
   ("素晴らしき日々 · 上次 · …"), out of place in the dark window. The real web UI in headless Edge: hovering the cover shows
   the game's name and last-played date inside the styled 单击/双击 hint, and no element anywhere in the page keeps a title
   attribute that would open the system box. Other hover hints (home rail, library card numbers, keyboard focus) use the shared
   styled hint, inside the viewport, and never take the pointer.
   Screenshots: MEGULIT_SHOTS=<dir> node --test validation/tooltip-hover.test.cjs */
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge,png}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SHOTS=process.env.MEGULIT_SHOTS||'';
const LONG='素晴らしき日々～不連続存在～ 長いタイトルのテスト版';

/* every element that would still open the system tooltip */
const NATIVE=`[...document.querySelectorAll('[title]')].filter(e=>e instanceof HTMLElement&&!['LINK','STYLE','META','IFRAME','OPTION'].includes(e.tagName)).map(e=>e.outerHTML.slice(0,120))`;
const BOX=sel=>`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect(),cs=getComputedStyle(e);
 return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,vw:document.documentElement.clientWidth,vh:document.documentElement.clientHeight,
 shown:+cs.opacity>.9&&cs.display!=='none'&&cs.visibility!=='hidden',pe:cs.pointerEvents,text:e.innerText,border:cs.borderTopColor,bg:cs.backgroundImage};})()`;
const inView=b=>b.l>=0&&b.t>=0&&b.r<=b.vw&&b.b<=b.vh;

test('hover hints in the main window are the styled MeguLit hint, never the system title box',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-tooltip-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:300});}catch{}});
 for(let i=0;i<3;i++){const dir=path.join(temp,'games','g'+i);fs.mkdirSync(dir,{recursive:true});const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'MZ');
  await service.call({action:'save_game',title:i===0?LONG:'テストゲーム '+(i+1),executable:exe});}
 const home=await service.call({action:'home'});
 for(const [i,g] of (home.games||[]).entries()){const file=path.join(temp,'c'+i+'.png');fs.writeFileSync(file,png(240,320,[200,60+i*50,90],[240,230,210]));
  await service.call({action:'game_cover',id:g.id,path:file});}
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const wait=async(expression,ms=30000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(expression).catch(()=>false))return;await sleep(100);}throw Error('Timed out: '+expression);};
 await wait(`!!document.querySelector('.tv-cover .tv-face')&&!!document.querySelector('.tv-pop')`,60000);
 await sleep(2500);
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});const st=document.createElement('style');
  st.textContent='.toast,.toast-stack,[class*=toast],#reader-notice{display:none!important}';document.head.append(st);return 1;})()`);
 const shot=async name=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,name+'.png'),Buffer.from(r.data,'base64'));};
 const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'none',buttons:0,pointerType:'mouse'});
 const hoverCenter=async(sel,fx=.5,fy=.5)=>{const b=await evaluate(BOX(sel));assert.ok(b,'on screen: '+sel);const x=Math.round(b.l+b.w*fx),y=Math.round(b.t+b.h*fy);
  for(let k=0;k<=6;k++){await mouse('mouseMoved',x-30+k*5,y-30+k*5);await sleep(30);}return {x,y};};
/* "the pointer leaves": a point of the page with nothing under it that carries a hint. A fixed corner is not one: since the two-row
    title bar (#2446) the top-left corner is the MeguLit menu icon, which has its own hint. */
 const away=async()=>{const p=await evaluate(`(()=>{const hinted=e=>!e||!!e.closest('[data-tooltip],[title],[aria-describedby],.tv-cover,.tv-chip,button,a,input,select,label,summary,.titlebar,header');
   for(let y=Math.round(innerHeight*.3);y<innerHeight-8;y+=24)for(let x=Math.round(innerWidth*.98);x>8;x-=24)if(!hinted(document.elementFromPoint(x,y)))return {x,y};return null;})()`);
  assert.ok(p,'a blank point to move the pointer to');await mouse('mouseMoved',p.x,p.y);return p;};

 assert.deepEqual(await evaluate(NATIVE),[],'no element keeps a title attribute that opens the system tooltip');
 /* clearing a hint the way the pages do (title='') drops the hint and the text screen readers got from it */
 await evaluate(`(()=>{const b=document.createElement('button');b.id='tip-clear';b.textContent='x';b.title='old source file';document.body.append(b);return 1;})()`);
 await wait(`document.getElementById('tip-clear').dataset.tooltip==='old source file'`);
 /* pages read a hint back through el.title (sentence-voice restores it, the home picker builds aria-label from it): it still answers */
 assert.equal(await evaluate(`document.getElementById('tip-clear').title`),'old source file','el.title still reads the adopted hint');
 await evaluate(`(()=>{document.getElementById('tip-clear').title='';return 1;})()`);
 await wait(`!('tooltip' in document.getElementById('tip-clear').dataset)`);
 assert.equal(await evaluate(`document.getElementById('tip-clear').title`),'','a cleared hint reads back empty');
 assert.equal(await evaluate(`document.getElementById('tip-clear').getAttribute('aria-description')`),null,'the cleared hint leaves no screen-reader text');
 await evaluate(`(()=>{document.getElementById('tip-clear').remove();return 1;})()`);

 /* the big cover: name and last-played date head the existing 单击/双击 hint */
 await away();await sleep(800);
 const cur=await evaluate(`document.querySelector('.tv-cover').dataset.popTitle`);
 await hoverCenter('.tv-cover .tv-face',.5,.8);
 await wait(`getComputedStyle(document.querySelector('.tv-pop')).opacity>.9`,5000);await sleep(300);
 const pop=await evaluate(BOX('.tv-pop'));await shot('1-home-cover');
 assert.equal(await evaluate(`document.querySelector('.tv-cover').hasAttribute('title')`),false,'the cover has no title attribute');
 assert.equal(await evaluate(`document.querySelector('.tv-pop .tv-pop-head strong').textContent`),cur,'the hint is headed by the shown game');
 assert.match(pop.text,/单击|クリック|Click/,'the click / double-click rows stay');
 assert.ok(inView(pop),'the cover hint is inside the window: '+JSON.stringify(pop));
 assert.equal(pop.pe,'none','the cover hint never takes the pointer');
 assert.match(await evaluate(`document.querySelector('.tv-cover').getAttribute('aria-description')||''`),new RegExp(cur.slice(0,6)),'screen readers still get the name');

 /* the long title wraps inside the hint rather than stretching it */
 if(cur!==LONG){await evaluate(`(()=>{const c=document.querySelector('.tv-cover');c.dataset.popTitle=${JSON.stringify(LONG)};return 1;})()`);}
 const head=await evaluate(`(()=>{const h=document.querySelector('.tv-pop-head');if(h.querySelector('strong').textContent!==${JSON.stringify(LONG)})h.querySelector('strong').textContent=${JSON.stringify(LONG)};
  const s=h.querySelector('strong'),r=s.getBoundingClientRect();return {w:r.width,lines:Math.round(r.height/parseFloat(getComputedStyle(s).lineHeight))};})()`);
 assert.ok(head.w<=301&&head.lines>=2,'a long name wraps inside the hint: '+JSON.stringify(head));

 /* the home rail chips use the shared hint, inside the viewport */
 await away();await sleep(600);
 const chip=await evaluate(`(()=>{const c=[...document.querySelectorAll('.tv-chip')].find(e=>e.getBoundingClientRect().width>0);if(!c)return null;c.id='tip-chip';return c.dataset.tooltip;})()`);
 assert.ok(chip,'the home rail chips carry their name as a styled hint');
 await hoverCenter('#tip-chip');
 await wait(`!!document.querySelector('.megu-tip.on')`,5000);await sleep(350);
 const tip=await evaluate(BOX('.megu-tip'));await shot('2-home-chip');
 assert.ok(tip.shown,'the styled hint shows');assert.equal(tip.text.replace(/\s+/g,''),chip.replace(/\s+/g,''),'it carries the chip name');
 assert.ok(inView(tip),'the hint is inside the window: '+JSON.stringify(tip));assert.equal(tip.pe,'none','the hint never takes the pointer');
 assert.equal(await evaluate(`document.elementFromPoint(${Math.round((tip.l+tip.r)/2)},${Math.round((tip.t+tip.b)/2)})?.closest('.megu-tip')||null`),null,'clicks pass through the hint');
 await away();await sleep(500);
 assert.equal(await evaluate(`!!document.querySelector('.megu-tip.on')`),false,'the hint goes when the pointer leaves');

 /* keyboard focus shows the same hint; the chip keeps its accessible name */
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16});
 await evaluate(`document.getElementById('tip-chip').focus();1`);
 await wait(`!!document.querySelector('.megu-tip.on')`,5000);
 assert.ok(inView(await evaluate(BOX('.megu-tip'))),'the focus hint is inside the window');
 assert.equal(await evaluate(`document.getElementById('tip-chip').getAttribute('aria-label')`),chip,'the chip still has its accessible name');
 await evaluate(`document.activeElement.blur();1`);await sleep(300);

 /* the library toolbar, then the window button at the top-right corner: the hint stays inside the window there too */
 await evaluate(`window.__megulitTest.navigate('library');1`);
 await wait(`!!document.querySelector('.lf-toggle[data-tooltip]')&&document.querySelector('.lf-toggle').getBoundingClientRect().width>0`);await sleep(1500);
 assert.deepEqual(await evaluate(NATIVE),[],'the library keeps no system title box either');
 await evaluate(`(()=>{[...document.querySelectorAll('.window-action')].filter(e=>e.getBoundingClientRect().width>0).pop().id='tip-win';return 1;})()`);
 for(const [sel,name] of [['.lf-toggle','3-library-filter'],['#tip-win','4-window-corner']]){
  await mouse('mouseMoved',400,400);await sleep(500);
  const want=await evaluate(`document.querySelector(${JSON.stringify(sel)}).dataset.tooltip`);assert.ok(want,'has a styled hint: '+sel);
  await hoverCenter(sel);await wait(`!!document.querySelector('.megu-tip.on')`,5000);await sleep(350);
  const box=await evaluate(BOX('.megu-tip'));await shot(name);
  assert.equal(box.text.replace(/\s+/g,''),want.replace(/\s+/g,''),'the hint carries its text: '+sel);
  assert.ok(inView(box),'the hint is inside the window: '+sel+' '+JSON.stringify(box));}
});
