// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (S60 in the cloud, a page that keeps its sentences): between two sentences the reader's text stood empty while the page was styled again.
   The reader tells its state by classes on body, three or four of them change with every sentence, and one rule of the menu ([class*=…] with any
   element under it) had each change style every character of the page anew. A state that no rule asks about costs nothing. */
const test=require('node:test'),assert=require('node:assert/strict');
const {openReader}=require('./helpers/study-reader.cjs');
test('a class changed on body does not style the whole page again, and the background tab looks the same',{timeout:90000},async t=>{
 const reader=await openReader(t,()=>({replies:[]}));if(!reader)return;
 const tab=reader.page,browser=tab.context().browser();
 const padding=await tab.evaluate(async()=>{
  const page=document.createElement('div');page.className='sentence-text';for(let i=0;i<300;i++){const c=document.createElement('span');c.className='char-token';c.textContent='字';page.append(c);}document.body.append(page);
  const names=['actions','grid','hint','menu','panel','panels','range','selected','surfaces','tab'].map(n=>'megulit-bg-'+n),out={};
  const dialog=document.createElement('div');dialog.className='megulit-cn-dialog';const content=document.createElement('div');content.className='megulit-menu-content';dialog.append(content);document.body.append(dialog);
  const boxes={},pads=box=>[...box.querySelectorAll('summary,div')].map(x=>{const c=getComputedStyle(x);return c.paddingTop+' '+c.paddingRight;}).join();
  for(const n of ['megulit-bg',...names]){const box=document.createElement('div');box.className=n;box.innerHTML='<details open><summary>a</summary><div>b</div></details>';content.append(box);boxes[n]=box;out[n]=[pads(box)];}
  /* the rule as it was, laid over the page: nothing may move */
  const was=document.createElement('style'),R='html'+Array.from({length:9},(_,i)=>':not(#mgp'+(i+1)+')').join('')+' body .megulit-cn-dialog .megulit-menu-content [class*=megulit-bg] details>';was.textContent=R+'summary{padding:0 14px!important}'+R+':not(summary){padding-inline:14px!important}';document.head.append(was);
  for(const n in boxes)out[n].push(pads(boxes[n]));was.remove();
  dialog.remove();await new Promise(r=>setTimeout(r,800));return out;});
 for(const [n,[now,before]] of Object.entries(padding))assert.ok(now===before,n+': '+now+' / as it was '+before);
 await browser.startTracing(tab,{categories:['devtools.timeline','blink.user_timing']});
 await tab.evaluate(()=>{for(const on of [true,false]){document.body.offsetHeight;performance.mark('toggle-start');document.body.classList.toggle('megulit-nobody-asks',on);getComputedStyle(document.body).color;document.body.offsetHeight;performance.mark('toggle-end');}});
 const {traceEvents:events}=JSON.parse((await browser.stopTracing()).toString()),mark=n=>events.filter(e=>e.name===n).map(e=>e.ts).sort((a,b)=>a-b);
 const from=mark('toggle-start'),to=mark('toggle-end');assert.equal(from.length,2);assert.equal(to.length,2);
 const styled=from.map((ts,i)=>events.filter(e=>e.name==='UpdateLayoutTree'&&e.ts>=ts&&e.ts<=to[i]).reduce((n,e)=>n+(e.args.elementCount||0),0));
 t.diagnostic('styled again: '+styled);assert.ok(styled.every(n=>n<=20),'elements styled again for one class: '+styled);
});
