// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (user: 所有这种窗口 比如教程或者开屏公告 全部都用这种设计 红色的翻页按钮也是): every window is the 我的网盘 / NAS
   sheet (18px corners, hairline) and every primary is the frosted glass pill; only 启动游戏 keeps the crimson folded plate.
   Real page, real stylesheets, real dialogs, computed styles in headless Edge. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test('tutorial, confirm, first-run and close windows are rounded sheets with glass pill primaries; 启动游戏 keeps its plate',{skip:!hasEdge&&'Edge not installed'},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-glass-dialogs-'));let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb({call:async()=>{throw Error('OFFLINE');}});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 for(let i=0;i<80;i++){if(await browser.evaluate('document.readyState==="complete"&&[...document.styleSheets].length>40').catch(()=>false))break;await new Promise(r=>setTimeout(r,250));}
 const read=theme=>browser.evaluate(`(async()=>{
  document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});
  document.documentElement.dataset.theme=${JSON.stringify(theme)};
  const esc=s=>String(s),api=async()=>({});
  const style=el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return {radius:s.borderTopLeftRadius,clip:s.clipPath,image:s.backgroundImage,color:s.color,blur:s.backdropFilter,fontSize:s.fontSize,height:Math.round(r.height)};};
  (await import('/nsfw.js')).confirmAdult({locale:'zh',esc});
  const confirm=document.querySelector('dialog.nsfw-ask');
  const out={confirm:style(confirm),confirmGo:style(confirm.querySelector('[data-yes]')),confirmNo:style(confirm.querySelector('[data-no]'))};confirm.close();confirm.remove();
  (await import('/feedback-ui.js')).openGuide({api,locale:'zh',esc,toast:()=>{}});
  const guide=document.querySelector('dialog.guide-panel');
  guide.querySelector('.tut-card[data-topic="add-local"]').click();
  Object.assign(out,{guide:style(guide),guideTitle:style(guide.querySelector(':scope>h2')),guideNext:style(guide.querySelector('[data-tut-start]'))});guide.close();guide.remove();
  localStorage.clear();(await import('/first-run.js')).maybeFirstRun({gamesCount:0,api,invoke:async()=>null,locale:'zh',esc,toast:()=>{}});
  const first=document.querySelector('dialog.first-run');first.querySelector('[data-scan]').disabled=false;
  Object.assign(out,{first:style(first),firstGo:style(first.querySelector('[data-scan]')),firstNo:style(first.querySelector('[data-later]'))});first.close();first.remove();
  (await import('/grimoire.js')).closeDialog('zh');
  const close=document.querySelector('.grimoire-modal');
  Object.assign(out,{close:style(close),closeGo:style(close.querySelector('[data-x=ok]')),closeNo:style(close.querySelector('[data-x=cancel]'))});close.parentElement.remove();
  const main=document.createElement('div');main.className='main';main.innerHTML='<div class="detail-actions"><button type="button" class="primary">启动游戏</button></div>';
  document.body.append(main);out.launch=style(main.querySelector('button'));main.remove();
  /* a page primary with its own label span and icon (语法页 开始学习): the label and icon take the pill's ink, readable on its glass */
  const page=document.createElement('div');page.className='main';page.innerHTML='<div class="gm-page"><button type="button" class="primary gm-hero-go"><span>开始</span><svg viewBox="0 0 10 10"><path d="M0 0h10v10H0z"/></svg></button></div>';
  document.body.append(page);const go=page.querySelector('button'),gs=getComputedStyle(go);
  const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  const lum=c=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=getComputedStyle(document.body).backgroundColor;ctx.fillRect(0,0,1,1);ctx.fillStyle=c;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);};
  const stops=gs.backgroundImage.match(/(?:rgba?|color)\([^)]*\)/g)||[],face=lum(stops.at(-1)||gs.backgroundColor),ink=lum(gs.color);
  if(!stops.length)throw Error('no glass stops in '+gs.backgroundImage);
  out.page={face:stops.at(-1),color:gs.color,span:getComputedStyle(go.querySelector('span')).color,svg:getComputedStyle(go.querySelector('svg')).color,ratio:(Math.max(face,ink)+.05)/(Math.min(face,ink)+.05)};page.remove();
  out.ink=getComputedStyle(document.documentElement).getPropertyValue('--mgc-ink').trim();
  return out;})()`);
 for(const theme of ['dark','light']){
  const s=await read(theme);
  for(const k of ['confirm','guide','first','close'])assert.equal(s[k].radius,'18px',theme+' '+k+' window corners');
  for(const k of ['confirm','first','close']){
   assert.equal(s[k+'No'].height,s[k+'Go'].height,theme+' '+k+': cancel and confirm are one height');
   assert.equal(s[k+'No'].radius,'999px',theme+' '+k+': cancel is a pill too');
  }
  for(const k of ['confirmGo','guideNext','firstGo','closeGo']){
   assert.equal(s[k].radius,'999px',theme+' '+k+' is a pill');
   assert.equal(s[k].clip,'none',theme+' '+k+' has no folded corner');
   assert.match(s[k].image,/linear-gradient/,theme+' '+k+' glass fill');
   assert.match(s[k].blur,/blur\(18px\)/,theme+' '+k+' frosted');
  }
  assert.match(s.confirmGo.color,theme==='light'?/rgb\(42, 26, 26\)/:/rgb\(240, 229, 218\)/,theme+' primary label is ink, not white on red');
  assert.equal(s.guideTitle.fontSize,'22px',theme+' tutorial title is the sheet head, not a poster');
  assert.match(s.launch.clip,/polygon/,theme+' 启动游戏 keeps its folded plate');
  assert.equal(s.page.span,s.page.color,theme+' a primary label span takes the pill ink');
  assert.equal(s.page.svg,s.page.color,theme+' a primary icon takes the pill ink');
  assert.ok(s.page.ratio>=4.5,theme+' primary label on its glass: contrast '+s.page.ratio.toFixed(2));
 }
});
