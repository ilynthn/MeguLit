// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner: the library's left column and the settings nav are one design, and in both a group head was drawn
   smaller than the rows under it (settings: 12px heads over 14px rows), in a hard-to-read size and a serif face.
   Both pages, in the real app in headless Edge (the real service on a temporary data directory, nothing read from or written to a user directory):
   every group head is at least as large as its rows and at least as heavy, and both use the navigation's sans face. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('左栏层级：库和设置两处，分组标题不小于子项、不比子项细，都是导航的无衬线',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-side-list-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,browser;
 t.after(async()=>{await browser?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:'http://127.0.0.1:9/',ankiAutoStart:false,ankiPath:''}});
 web=await startWeb(service);
 browser=await startEdge(path.join(temp,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(browser,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await sleep(100);}throw Error('timed out: '+label+' '+await ev("JSON.stringify([window.__megulitRoute?.().route,[...document.querySelectorAll('.lm-side button')].slice(0,12).map(b=>b.className+':'+b.textContent.trim().slice(0,8))])").catch(()=>''));};
 const go=route=>ev(`(async()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});await window.__megulitTest.navigate(${JSON.stringify(route)},'');return 1;})()`);
 const read=(head,item)=>ev(`JSON.stringify((()=>{const one=sel=>{const e=[...document.querySelectorAll(sel)].find(e=>e.offsetWidth);if(!e)return null;const s=getComputedStyle(e);return {size:parseFloat(s.fontSize),weight:+s.fontWeight,family:s.fontFamily};};return {head:one(${JSON.stringify(head)}),item:one(${JSON.stringify(item)})};})())`).then(JSON.parse);
 const check=(where,{head,item})=>{
  assert.ok(head&&item,`${where}: both a group head and a row are on screen`);
  assert.ok(head.size>=item.size,`${where}: group heads ${head.size}px are not smaller than rows ${item.size}px`);
  assert.ok(head.weight>=item.weight,`${where}: group heads (${head.weight}) are not lighter than rows (${item.weight})`);
  assert.ok(item.size>=14,`${where}: rows are readable (${item.size}px)`);
  for(const [k,v] of Object.entries({head,item}))assert.match(v.family,/Segoe UI/,`${where} ${k}: the navigation's sans face, not a serif (${v.family})`);
 };
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await go('library');
 await until("!!document.querySelector('.lm-side .lm-group-head')&&!!document.querySelector('.lm-side :is(.lm-side-row,.lm-item)')",'library left column');
 check('库',await read('.lm-side .lm-group-head','.lm-side :is(.lm-side-row,.lm-item)'));
 await go('settings');
 await until("!!document.querySelector('.settings-nav .settings-category>summary')&&!!document.querySelector('.settings-nav .settings-category-items>button')",'settings nav');
 check('设置',await read('.settings-nav .settings-category>summary','.settings-nav .settings-category-items>button'));
});
