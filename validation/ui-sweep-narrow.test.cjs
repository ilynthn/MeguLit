// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 interface sweep of the newest main (Chinese, English, Japanese at 1920, 1280 and 620 px), the real web/ UI and service in
   headless Edge. Four faults it found:
   - the work page's 启动选项 menu (position:fixed) sat inside a page part that the entrance animation had left with transform:translateY(0)
     (fill both): placed off its gear and painted under the tab row and buttons below it (grimoire.css g-enter, now backwards);
   - at 620 px the library's type button showed 「全.」 / 「E..」 for 全部 / Everything (library-manage.css, the ≤820px column);
   - at 620 px in English, with 游戏内功能未就绪 beside it, the top bar cut 「Feedback」 to 「Feedba」 (titlebar-rows.css);
   - at 620 px the learning page's 回收站 and 「?」 were pushed out of the window by the tab capsule (subtabs.css). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/* a headless page counts as hidden, and app.css pauses every animation then: the entrances would never end */
const VISIBLE="Object.defineProperty(Document.prototype,'hidden',{configurable:true,get:()=>false});Object.defineProperty(Document.prototype,'visibilityState',{configurable:true,get:()=>'visible'});Document.prototype.hasFocus=()=>true;";
const WAIT=`window.__wait=async(read,ms=15000)=>{const until=Date.now()+ms;let v;while(!(v=read())&&Date.now()<until)await new Promise(r=>setTimeout(r,50));return v;};
 window.__settled=()=>Promise.race([Promise.all(document.getAnimations().filter(a=>a.effect&&a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>0))),new Promise(r=>setTimeout(r,4000))]);1`;

async function open(t,locale,width){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-sweep-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:locale}));
 const exe=path.join(root,'game','moon.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ moon');
 {const db=require('../services/store.cjs').openStore(root);try{db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run('moon','Moon Post Office',exe);}finally{db.close();}}
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:VISIBLE});
 await browser.send('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(WAIT);
 return browser;
}

test('the 启动选项 menu opens under its gear, above the rest of the work page',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const browser=await open(t,'zh',1280);
 const seen=await browser.evaluate(`(async()=>{await window.__megulitTest.navigate('game');const menu=await __wait(()=>document.querySelector('[data-dh-menu="settings"]'));await __settled();await new Promise(r=>setTimeout(r,300));
  menu.querySelector('summary').click();const pop=await __wait(()=>{const p=menu.querySelector('.dh-pop');return p&&p.getBoundingClientRect().height>0&&p;});await __settled();
  /* the launcher's own notices (dev notice, first-visit tips) are dialogs of their own: out of the way, so only the page is measured */
  document.querySelectorAll('dialog.game-dialog[open]').forEach(d=>{try{d.close();}catch{}d.remove();});document.querySelectorAll('.guide-success').forEach(e=>e.remove());
  const gear=menu.querySelector('summary').getBoundingClientRect(),r=pop.getBoundingClientRect();
  const points=[[r.left+24,r.top+20],[r.left+r.width/2,r.top+r.height/2],[r.right-24,r.bottom-20]];
  return {below:Math.round(r.top-gear.bottom),rightEdge:Math.round(r.right-gear.right),onTop:points.map(([x,y])=>pop.contains(document.elementFromPoint(x,y)))};})()`);
 assert.ok(seen.below>=0&&seen.below<=16,'the menu opens just under the gear: '+JSON.stringify(seen));
 assert.ok(Math.abs(seen.rightEdge)<=2,'the menu ends where the gear ends: '+JSON.stringify(seen));
 assert.deepEqual(seen.onTop,[true,true,true],'nothing of the page is painted over the menu');
});

for(const [locale,names] of [['zh','全部,游戏,小说,漫画,影视'],['en','All,Games,Novels,Manga,Shows'],['ja','すべて,ゲーム,小説,漫画,映像']])
 test(`620 px (${locale}): the library's five sections show whole (${names}), and the learning page keeps 回收站 in the window`,{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
  const browser=await open(t,locale,620);
  const library=await browser.evaluate(`(async()=>{await window.__megulitTest.navigate('library');await __wait(()=>document.querySelector('.lm-sections'));await __settled();const all=[...document.querySelectorAll('.lm-sections [data-section]')],row=document.querySelector('.lm-side').getBoundingClientRect();
   return {text:all.map(one=>one.textContent).join(),cut:Math.max(...all.map(one=>one.scrollWidth-one.clientWidth)),out:all.at(-1).getBoundingClientRect().right-row.right,lines:new Set(all.map(one=>one.offsetTop)).size};})()`);
  assert.equal(library.text,names);
  assert.ok(library.cut<=0,`no section's name is cut (${library.cut}px)`);
  assert.ok(library.out<=0&&library.lines===1,'one row inside the sidebar: '+JSON.stringify(library));
  const learning=await browser.evaluate(`(async()=>{await window.__megulitTest.navigate('learning','review');const tool=await __wait(()=>document.querySelector('.mg-subnav [data-tools-start]'));await __settled();
   const help=document.querySelector('.mg-subnav .tut-help'),box=e=>e&&e.getBoundingClientRect();
   return {tool:Math.round(box(tool).right),help:help?Math.round(box(help).right):0,width:innerWidth,overlap:Math.round(box(document.querySelector('.mg-subnav-track')).right-box(tool).left)};})()`);
  assert.ok(learning.tool<=learning.width&&learning.help<=learning.width,'the tools stay in the window: '+JSON.stringify(learning));
  assert.ok(learning.overlap<=0,'the tab capsule ends before 回收站: '+JSON.stringify(learning));
 });

test('620 px in English: with 游戏内功能未就绪 shown, the first row still fits 「Feedback」',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const browser=await open(t,'en',620);
 const row=await browser.evaluate(`(async()=>{/* the service says the in-game parts are missing (none on this machine) once a page asks for the reader's state */await window.__megulitTest.navigate('library');const shown=await __wait(()=>document.querySelector('.titlebar-end .reader-notice')?.offsetWidth,20000);if(!shown)return {noNotice:true};await __settled();await new Promise(r=>setTimeout(r,400));
  const util=document.querySelector('.top-tabs-util'),feedback=util.querySelector('[data-top-feedback]');
  return {label:feedback.textContent,overflow:util.scrollWidth-util.clientWidth,end:Math.round(feedback.getBoundingClientRect().right),edge:Math.round(util.getBoundingClientRect().right)};})()`);
 assert.ok(!row.noNotice,'游戏内功能未就绪 is shown');
 assert.equal(row.label,'Feedback');
 assert.ok(row.overflow<=1&&row.end<=row.edge+1,'nothing in the row is cut: '+JSON.stringify(row));
});
