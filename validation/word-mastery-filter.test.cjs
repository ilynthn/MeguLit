// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test("掌握度筛选、列表、计数及修改后的结果使用同一状态",{skip:!hasEdge},async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-view-'));
 const server=await startWeb();let browser;
 t.after(async()=>{try{await browser?.stop();}finally{server.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 browser=await startEdge(path.join(profile,'edge'));
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/i18n.js'});
 const result=await browser.evaluate(`(async()=>{
  document.body.replaceChildren();
  await Promise.all(["detail-collect.css"].map(file=>new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/'+file;link.onload=resolve;link.onerror=reject;document.head.append(link);})));
  const {mountWords}=await import('/detail-collect.js');
  const root=document.createElement('div');root.className='study-words';document.body.append(root);
  document.body.style.cssText='background:#242124;color:#eee;width:960px;margin:18px';
  mountWords(root,{words:['波','空','夢','声','間際','大雑把'].map((spelling,id)=>({id,spelling,status:Math.min(id,4),reading:'',definitions:'[]',times:[]})),
   counts:{total:6,byStatus:{0:1,1:1,2:1,3:1,4:2}},state:{},esc:String,scope:'all',locale:'zh',onStatus:async()=>{}});
  const chip=name=>[...root.querySelectorAll('[data-f]')].find(b=>b.firstChild.textContent===name);
  chip('已掌握').click();
  const badges=()=>[...root.querySelectorAll('.esr-row .esr-mt')].map(s=>s.textContent);
  return {selected:badges(),count:chip('已掌握').querySelector('b').textContent};
 })()`);
 const edited=await browser.evaluate(`(async()=>{
  const root=document.querySelector('.study-words');
  const badges=()=>[...root.querySelectorAll('.esr-row .esr-mt')].map(s=>s.textContent);
  const sel=root.querySelector('[data-status]');sel.value='4';sel.dispatchEvent(new Event('change',{bubbles:true}));
  await new Promise(r=>setTimeout(r,0));
  const remaining=badges();[...root.querySelectorAll('[data-f]')].find(b=>b.firstChild.textContent==='熟练')?.click();
  return {remaining,fluent:badges()};
 })()`);
 assert.deepEqual({...result,...edited},{selected:['已掌握'],count:'1',remaining:[],fluent:['熟练','熟练','熟练']});
});
