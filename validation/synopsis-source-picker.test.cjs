// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-05 the synopsis source picker on the game detail page first showed up as a large boxed select with
   「更新简介」 pushed to the next line, and only turned into the small pill once the work's data came back and the
   overview was drawn again. The page is mounted the way app.js does it (renderGamePage, then the route styles the
   page's selects once); the picker must look the same on the first frame and after every redraw. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {views}=require('../core/synopsis-policy.cjs');
const {launch}=require('../services/cardinal/cdp.cjs');

test('the synopsis source picker is the small pill beside 「更新简介」 from the first frame on',async()=>{
 const web=path.resolve(__dirname,'../web'),origin='http://megulit-synopsis-picker.test';
 const css=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>`<link rel="stylesheet" href="${m[1]}">`).join('');
 const browser=await launch({viewport:{width:1360,height:850}}),{page}=browser;
 try{
  page.route(url=>{
   if(!url.startsWith(origin+'/'))return 'abort';
   const file=new URL(url).pathname.slice(1);
   if(!file)return {body:`<html lang="zh">${css}<body><main class="main" data-kids="dtv-bg"></main></body></html>`,headers:{'content-type':'text/html; charset=utf-8'}};
   const ext=path.extname(file),type=ext==='.js'?'text/javascript':ext==='.css'?'text/css':'';
   if(!type)return 'abort';
   try{return {body:fs.readFileSync(path.join(web,file)),headers:{'content-type':type+'; charset=utf-8'}};}
   catch{return {status:404};}
  });
  await page.goto(origin+'/');
  const state=views({en:'VNDB 1',src:{en:'VNDB'},moegirl:{text:'萌娘 1',src:'萌娘百科 · CC BY-NC-SA 3.0'}},'zh',true);
  await page.evaluate(async state=>{
   const {renderGamePage}=await import('/game-detail.js'),{enhanceSelects}=await import('/select-control.js'),empty=()=>{};
   const api=async action=>{
    if(action==='game_detail')return {...state,game:{title:'Game',available:true},info:{},counts:{sessions:0},sessions:[],reception:{reviews:[]}};
    if(action==='game_enrich')return new Promise(resolve=>{window.complete=resolve;});
    return null;
   };
   const main=document.querySelector('main');
   await renderGamePage({main,locale:'zh',id:'g',api,esc:String,icon:()=>'',cover:()=>'',number:String,datetime:String,relativeTime:()=>'',isCurrent:()=>true,
    onBack:empty,onRemove:empty,onEdit:empty,onLaunch:empty,toast:empty});
   /* what app.js does once the route has rendered */
   enhanceSelects(main);
   window.picker=()=>{
    const actions=document.querySelector('.synopsis-actions'),control=actions.querySelector('.select-control'),refresh=actions.querySelector('[data-refresh]');
    const box=node=>{const r=node?.getBoundingClientRect();return r&&{top:Math.round(r.top),height:Math.round(r.height),width:Math.round(r.width),mid:Math.round(r.top+r.height/2)};};
    return {styled:!!control?.querySelector('.select-trigger'),label:control?.querySelector('.select-trigger')?.textContent||'',picker:box(control),refresh:box(refresh)};
   };
  },state);
  const check=async moment=>{
   const {styled,label,picker,refresh}=await page.evaluate(()=>window.picker());
   assert.equal(styled,true,moment+': the picker is the shared select control');
   assert.equal(label,'萌娘百科',moment);
   assert.ok(picker.height<=32,moment+': a small pill, not the 42px boxed select (height '+picker.height+')');
   assert.ok(picker.width<=120,moment+': sized to its label (width '+picker.width+')');
   assert.ok(Math.abs(picker.mid-refresh.mid)<=2,moment+': 「更新简介」 stays on the same line ('+picker.mid+' / '+refresh.mid+')');
   return picker;
  };
  const first=await check('first frame');
  const shots=process.env.MEGULIT_SYNOPSIS_PICKER_SCREENSHOTS;
  if(shots)fs.writeFileSync(path.join(shots,'synopsis-picker-first.png'),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await page.evaluate(data=>{window.drawn=document.querySelector('.synopsis-actions');window.complete(data);},state);
  await page.waitForFunction(()=>document.querySelector('.synopsis-actions')!==window.drawn);
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  assert.deepEqual(await check('after the data arrives'),first);
  if(shots)fs.writeFileSync(path.join(shots,'synopsis-picker-redrawn.png'),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }finally{await browser.close();}
});
