// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-07 (user: 这里的滚动条有问题 只要红灰的那个就行): the start notice's update list drew its own scrollbar — a gold block on a
   thin grey rail from notice-ledger.js — instead of the app's one scrollbar (scrollbar.css: a grey thumb with a red #c8323c top edge,
   turning red on hover). This test opens the real notice (mountDevNotice + notice-ledger.js, every stylesheet of web/index.html) in a
   headless Edge with its own temporary profile and scrollbars painted, and reads the pixels of the list's scrollbar: the native bar is
   there, its thumb carries the global red, nothing in it is gold, and no second rail is drawn beside it.
   MEGULIT_SHOT_DIR=<folder> saves the screenshots used for the PR. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web');
const origin='https://notice-scrollbar.invalid';
const styles=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]);
const types={'.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml'};
const html=theme=>'<!doctype html><html lang="zh-CN" data-theme="'+theme+'"><head><meta charset="utf-8">'+styles.map(f=>`<link rel="stylesheet" href="${origin}/${f}">`).join('')+'</head><body><main class="main"></main></body></html>';
/* the shared launcher hides scrollbars for stable screenshots; this test is about the scrollbar, so it starts Edge without that flag */
const showScrollbars=(exe,args,options)=>spawn(exe,args.filter(a=>a!=='--hide-scrollbars'),{...options,windowsHide:true});
const rows=Array.from({length:40},(_,i)=>({date:`2026-11-${String(30-i%28).padStart(2,'0')}`,text:`1.4.${40-i}: 第 ${i+1} 条更新，书架、阅读层和适配的修复，一行写不下时换行继续写`}));

for(const theme of ['dark','light'])test(`the start notice's update list (${theme}) uses the app's grey-and-red scrollbar, not a gold rail`,async()=>{
 const browser=await launch({viewport:{width:1360,height:900}},{spawn:showScrollbars}),page=browser.page;
 const shots=process.env.MEGULIT_SHOT_DIR||'';
 try{
  page.route(url=>{const u=new URL(url);if(u.origin!==origin)return 'abort';if(u.pathname==='/probe.html')return {body:Buffer.from(html(theme)),headers:{'content-type':'text/html; charset=utf-8'}};const file=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return {status:404,body:''};return {body:fs.readFileSync(file),headers:{'content-type':types[path.extname(file)]||'application/octet-stream'}};});
  await page.goto(origin+'/probe.html');
  await page.evaluate(async({o,rows})=>{localStorage.clear();await import(o+'/notice-ledger.js');const m=await import(o+'/feedback-ui.js');
   m.mountDevNotice({api:async()=>rows,locale:'zh',esc:s=>String(s),version:'1.4.36',force:true});await document.fonts.ready;
   /* focus stops the ledger's slow self-scroll, so the thumb stays at the top for the reading */
   await new Promise(r=>setTimeout(r,600));document.querySelector('.dev-notice-updates').focus({preventScroll:true});await new Promise(r=>setTimeout(r,300));},{o:origin,rows});
  const geo=await page.evaluate(()=>{const ul=document.querySelector('.dev-notice-updates'),r=ul.getBoundingClientRect();
   return {rows:ul.children.length,scrolls:ul.scrollHeight>ul.clientHeight+1,bar:ul.offsetWidth-ul.clientWidth,rail:!!document.querySelector('.u-rail'),x:r.right,y:r.top,h:Math.min(r.height-30,160)};});
  if(shots){fs.mkdirSync(shots,{recursive:true});const d=await page.c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(shots,`notice-updates-${theme}.png`),Buffer.from(d.data,'base64'));
   const z=await page.c.send('Page.captureScreenshot',{format:'png',clip:{x:geo.x-260,y:geo.y-10,width:300,height:geo.h+20,scale:2}});fs.writeFileSync(path.join(shots,`notice-scrollbar-${theme}.png`),Buffer.from(z.data,'base64'));}
  assert.ok(geo.rows>12&&geo.scrolls,`the update list must overflow for this test (rows ${geo.rows})`);
  const problems=[];
  if(geo.rail)problems.push('a second scrollbar (.u-rail) is drawn beside the list');
  if(geo.bar<8)problems.push(`the list's own scrollbar is hidden (${geo.bar}px wide)`);
  /* the strip right of the text: the list's scrollbar plus 24px of gutter, where a rail of its own would be drawn */
  const strip={x:geo.x-Math.max(geo.bar,0)-24,y:geo.y,width:Math.max(geo.bar,0)+24,height:geo.h,scale:2};
  const png=(await page.c.send('Page.captureScreenshot',{format:'png',clip:strip})).data;
  const ink=await page.evaluate(async png=>{const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);const d=g.getImageData(0,0,c.width,c.height).data;
   let red=0,gold=0;for(let i=0;i<d.length;i+=4){const [r,gr,b]=[d[i],d[i+1],d[i+2]];
    /* scrollbar.css paints the thumb's top edge #c8323c (200,50,60) */
    if(Math.abs(r-200)<=24&&Math.abs(gr-50)<=24&&Math.abs(b-60)<=24)red++;
    /* the old rail was --g-gold #edb56e (237,181,110) at 70% */
    if(r>150&&gr>105&&b<130&&r-b>60&&gr-b>25&&r-gr<90)gold++;}
   return {red,gold};},png);
  if(ink.red<4)problems.push(`the scrollbar thumb carries no global red (#c8323c): ${ink.red} px`);
  if(ink.gold>0)problems.push(`gold pixels in the scrollbar strip: ${ink.gold}`);
  assert.deepEqual(problems,[]);
 }finally{await browser.close();}
});
