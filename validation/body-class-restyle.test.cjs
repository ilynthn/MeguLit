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
/* 2026-12-26 (S12, S13, S15, S33 in the cloud): the new sentence came 60 to 100 ms after its text did, most of it spent styling the page: seven times
   for one sentence, every character each time. One rule with a :has() on body (a card over the open log) marks body, and from then on a node put in
   or taken out anywhere is taken as one that could change any element under it. */
test('一个元素放进来或拿走，不会让整页的字重算一遍样式', {timeout:90000}, async t => {
 const reader=await openReader(t,()=>({replies:[]}));if(!reader)return;
 const tab=reader.page,browser=tab.context().browser();
 const rooted=await tab.evaluate(()=>{const out=[],walk=rules=>{for(const r of rules){if(r.selectorText&&/(?:^|[\s,(>~+])(?:html|body|:root)(?:\.[\w-]+|\[[^\]]*\]|:not\([^()]*\))*:has\(/.test(r.selectorText))out.push(r.selectorText.slice(0,160));if(r.cssRules)walk(r.cssRules);}};
  for(const sheet of document.styleSheets)walk(sheet.cssRules);return out;});
 assert.deepEqual(rooted,[],'no :has() on html or body');
 await tab.evaluate(async()=>{
  const page=document.createElement('div');page.className='sentence-text';for(let i=0;i<300;i++){const c=document.createElement('span');c.className='char-token';c.textContent='字';page.append(c);}document.body.append(page);
  /* the card a looked-up word opens, once */
  const card=document.createElement('div');card.className='megulit-selection-card';document.body.append(card);card.offsetHeight;await new Promise(r=>setTimeout(r,800));card.remove();document.body.offsetHeight;
 });
 await browser.startTracing(tab,{categories:['devtools.timeline','blink.user_timing']});
 await tab.evaluate(()=>{const mark=document.createElement('i');mark.style.cssText='position:fixed;left:0;top:0';
  for(const step of [()=>document.body.append(mark),()=>mark.remove()]){document.body.offsetHeight;performance.mark('node-start');step();document.body.offsetHeight;performance.mark('node-end');}});
 const {traceEvents:events}=JSON.parse((await browser.stopTracing()).toString()),mark=n=>events.filter(e=>e.name===n).map(e=>e.ts).sort((a,b)=>a-b);
 const from=mark('node-start'),to=mark('node-end');assert.equal(from.length,2);assert.equal(to.length,2);
 const styled=from.map((ts,i)=>events.filter(e=>e.name==='UpdateLayoutTree'&&e.ts>=ts&&e.ts<=to[i]).reduce((n,e)=>n+(e.args.elementCount||0),0));
 t.diagnostic('styled again: '+styled);assert.ok(styled.every(n=>n<=20),'elements styled again for one node: '+styled);
});
