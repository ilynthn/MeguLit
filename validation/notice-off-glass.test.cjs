// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-07 (user: 把左下角不再提示的样式搞好看点): the start notice's 「当前版本不再提示」 was a hard-edged gold plate with a
   square box, next to the frosted glass 下一步 pill. This test opens the real notice (mountDevNotice from web/feedback-ui.js,
   every stylesheet of web/index.html) in a headless Edge with its own temporary profile and checks what the reader sees and does:
   no gold frame around the row, a rounded box, Tab reaches the box and Space ticks it, and the tick still stores this version
   under megulit.startupNoticeOff. MEGULIT_SHOT_DIR=<folder> saves the screenshots used for the PR. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web');
const origin='https://notice-off.invalid';
const styles=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]);
const types={'.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const html=theme=>'<!doctype html><html lang="zh-CN" data-theme="'+theme+'"><head><meta charset="utf-8">'+styles.map(f=>`<link rel="stylesheet" href="${origin}/${f}">`).join('')+'</head><body><main class="main"></main></body></html>';

async function key(page,code,keyName,vk,text){
 await page.c.send('Input.dispatchKeyEvent',{type:'keyDown',key:keyName,code,windowsVirtualKeyCode:vk,text});
 await page.c.send('Input.dispatchKeyEvent',{type:'keyUp',key:keyName,code,windowsVirtualKeyCode:vk});
}

for(const theme of ['dark','light'])test(`「当前版本不再提示」 (${theme}): no gold frame, a rounded box, Tab + Space tick it, the tick stores this version`,async()=>{
 const browser=await launch({viewport:{width:1360,height:900}}),page=browser.page;
 const shots=process.env.MEGULIT_SHOT_DIR||'';
 try{
  page.route(url=>{const u=new URL(url);if(u.origin!==origin)return 'abort';if(u.pathname==='/probe.html')return {body:Buffer.from(html(theme)),headers:{'content-type':'text/html; charset=utf-8'}};const file=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return {status:404,body:''};return {body:fs.readFileSync(file),headers:{'content-type':types[path.extname(file)]||'application/octet-stream'}};});
  await page.c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await page.goto(origin+'/probe.html');
  await page.evaluate(async o=>{localStorage.clear();const m=await import(o+'/feedback-ui.js');m.mountDevNotice({api:async()=>[],locale:'zh',esc:s=>String(s),version:'1.4.36',force:true});await document.fonts.ready;await new Promise(r=>setTimeout(r,500));},origin);
  const look=await page.evaluate(()=>{const alpha=c=>{if(c==='transparent')return 0;const m=c.match(/^rgba\(.*,\s*([\d.]+)\)$/)||c.match(/\/\s*([\d.]+)\)$/);return m?Number(m[1]):1;},label=document.querySelector('.dev-notice-off'),box=label.querySelector('input'),go=document.querySelector('.dev-notice-page[data-page="1"] .notice-go'),l=getComputedStyle(label),b=getComputedStyle(box);
   const lr=label.getBoundingClientRect(),gr=go.getBoundingClientRect();
   return {border:l.borderTopWidth+' '+l.borderTopStyle+' '+l.borderTopColor,borderW:parseFloat(l.borderTopWidth),borderAlpha:alpha(l.borderTopColor),
    background:l.backgroundColor,labelRadius:parseFloat(l.borderTopLeftRadius),boxRadius:parseFloat(b.borderTopLeftRadius),boxW:box.getBoundingClientRect().width,boxH:box.getBoundingClientRect().height,
    labelH:lr.height,goH:gr.height,centreGap:Math.abs((lr.top+lr.bottom)/2-(gr.top+gr.bottom)/2)};});
  if(shots){fs.mkdirSync(shots,{recursive:true});const d=await page.c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(shots,`notice-${theme}.png`),Buffer.from(d.data,'base64'));}
  const problems=[];
  /* a visible frame is a border that is both drawn and not nearly transparent (the old one was 1px gold at 60%) */
  if(look.borderW>0&&look.borderAlpha>.25)problems.push(`row has a hard frame: ${look.border}`);
  if(!/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(look.background))problems.push(`row has a filled plate at rest: ${look.background}`);
  if(look.labelRadius<16)problems.push(`row corners are ${look.labelRadius}px, not a pill`);
  if(look.boxRadius<4)problems.push(`tick box corners are ${look.boxRadius}px, a hard square`);
  if(Math.abs(look.boxW-17)>.01||Math.abs(look.boxH-17)>.01)problems.push(`tick box is ${look.boxW}x${look.boxH}, not 17x17`);
  if(Math.abs(look.labelH-look.goH)>2)problems.push(`row is ${look.labelH}px tall, 下一步 is ${look.goH}px`);
  if(look.centreGap>2)problems.push(`row centre is ${look.centreGap.toFixed(1)}px off the 下一步 centre`);
  /* keyboard: Tab from the control before it lands on the box, the focus ring shows, Space ticks and unticks */
  await page.evaluate(()=>document.querySelector('.dev-notice-form button').focus());
  await key(page,'Tab','Tab',9);
  const focused=await page.evaluate(()=>{const a=document.activeElement,l=getComputedStyle(document.querySelector('.dev-notice-off'));return {on:a?.matches('[data-notice-off]')||false,ring:l.outlineStyle!=='none'&&parseFloat(l.outlineWidth)>0};});
  if(!focused.on)problems.push('Tab from 提交 does not reach the box');
  if(!focused.ring)problems.push('no focus ring around the row when the box has keyboard focus');
  if(shots&&focused.on){const r=await page.evaluate(()=>{const b=document.querySelector('.dev-notice-off').getBoundingClientRect();return {x:b.x-12,y:b.y-12,width:b.width+24,height:b.height+24};});const d=await page.c.send('Page.captureScreenshot',{format:'png',clip:{...r,scale:2}});fs.writeFileSync(path.join(shots,`notice-off-focus-${theme}.png`),Buffer.from(d.data,'base64'));}
  await key(page,'Space',' ',32,' ');
  const ticked=await page.evaluate(()=>({checked:document.querySelector('[data-notice-off]').checked,stored:localStorage.getItem('megulit.startupNoticeOff')}));
  if(!ticked.checked)problems.push('Space does not tick the box');
  if(ticked.stored!=='1.4.36')problems.push(`ticked, megulit.startupNoticeOff is ${JSON.stringify(ticked.stored)}, not "1.4.36"`);
  if(shots&&ticked.checked){const r=await page.evaluate(()=>{const b=document.querySelector('.dev-notice-off').getBoundingClientRect();return {x:b.x-12,y:b.y-12,width:b.width+24,height:b.height+24};});await page.evaluate(()=>{document.activeElement.blur();return new Promise(r=>setTimeout(r,400));});const d=await page.c.send('Page.captureScreenshot',{format:'png',clip:{...r,scale:2}});fs.writeFileSync(path.join(shots,`notice-off-checked-${theme}.png`),Buffer.from(d.data,'base64'));await page.evaluate(()=>document.querySelector('[data-notice-off]').focus());}
  await key(page,'Space',' ',32,' ');
  const unticked=await page.evaluate(()=>({checked:document.querySelector('[data-notice-off]').checked,stored:localStorage.getItem('megulit.startupNoticeOff')}));
  if(unticked.checked||unticked.stored!==null)problems.push(`unticked: checked=${unticked.checked}, stored=${JSON.stringify(unticked.stored)}`);
  assert.deepEqual(problems,[]);
 }finally{await browser.close();}
});
