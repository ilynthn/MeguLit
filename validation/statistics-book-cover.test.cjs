// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test("直接进入统计时，无图书籍显示书架布面封面，有图书籍显示原图",{skip:!hasEdge},async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-view-'));
 const server=await startWeb();let browser;
 t.after(async()=>{try{await browser?.stop();}finally{server.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 browser=await startEdge(path.join(profile,'edge'));
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/i18n.js'});
 const result=await browser.evaluate(`(async()=>{
  document.body.replaceChildren();
  await Promise.all(["statistics-grimoire.css"].map(file=>new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/'+file;link.onload=resolve;link.onerror=reject;document.head.append(link);})));
  const {mountStatistics}=await import('/statistics-grimoire.js');
  document.body.style.cssText='margin:24px;width:900px;background:#191617';
  const image=document.createElement('canvas').toDataURL();
  const novels=[{id:'missing',title:'蜘蛛の糸',author:'芥川龍之介',seconds:120,characters:320},
   {id:'with',title:'雪国',author:'川端康成',seconds:60,characters:150}];
  const data={period:{range:'month',date:'2026-11-05'},novels,games:[],totals:{seconds:180},buckets:[],hours:[],weekdays:[],topLookups:[]};
  const api=async (action,{id}={})=>action==='novel_history_cover'?{cover:id==='with'?image:''}:data;
  await mountStatistics(document.body,{api,env:{locale:'zh',esc:String},selection:data.period});
  const panel=document.querySelector('[data-p="books"]');panel.scrollIntoView();
  const loaded=()=>panel.querySelector('.stg-book:nth-child(2) img');
  if(!loaded()) await new Promise(resolve=>{const observer=new MutationObserver(()=>{if(loaded()){observer.disconnect();resolve();}});observer.observe(panel,{subtree:true,childList:true});});
  const cloth=panel.querySelector('.stg-cv .nv-spine'),title=cloth?.querySelector('span');
  return {text:title?.textContent,paint:cloth&&getComputedStyle(cloth).backgroundImage.includes('gradient'),direction:title&&getComputedStyle(title).writingMode,withImage:!!loaded()};
 })()`);
 assert.deepEqual(result,{text:'蜘蛛の糸',paint:true,direction:'horizontal-tb',withImage:true});
});
