// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

test("打开书和切章时，进度提示在横排和滚动正文的上页边内",{skip:!hasEdge},async t=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-view-'));
 const server=await startWeb();let browser;
 t.after(async()=>{try{await browser?.stop();}finally{server.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:100});}});
 browser=await startEdge(path.join(profile,'edge'));
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/i18n.js'});
 const result=await browser.evaluate(`(async()=>{
  document.body.replaceChildren();
  await Promise.all(["novel.css"].map(file=>new Promise((resolve,reject)=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/'+file;link.onload=resolve;link.onerror=reject;document.head.append(link);})));
  const {showReadingProgress}=await import('/novel-reader-controls.js');
  const root=document.createElement('main');
  root.className='novel-reader';root.dataset.uiTheme='light';
  root.style.cssText='width:480px;height:360px';
  document.body.append(root);
  root.innerHTML='<div class="nr-reading-spread"><div class="nr-stage"><div class="nr-viewport"><div class="nr-body"></div></div></div></div><div class="nr-reader-ui"></div>';
  const paragraph=document.createElement('p');
  paragraph.textContent='朝の光が静かな図書館の窓を照らしていた。'.repeat(12);
  root.querySelector('.nr-body').append(paragraph);
  const cover='<svg xmlns="http://www.w3.org/2000/svg" width="60" height="90"><rect width="60" height="90" fill="#96523a"/></svg>';
  showReadingProgress(root.querySelector('.nr-reader-ui'),'zh',{chapter:2,page:3,pages:12,percent:.25,
    chapterTitle:'图书馆的早晨',switched:true,cover:'data:image/svg+xml,'+encodeURIComponent(cover)});
  const card=root.querySelector('[role=status]');
  await new Promise(resolve=>{if(card.hasAttribute('data-entry-ready')) return resolve();
    const observer=new MutationObserver(()=>{if(card.hasAttribute('data-entry-ready')){observer.disconnect();resolve();}});
    observer.observe(card,{attributes:true});});
  for(const motion of card.getAnimations({subtree:true}))motion.finish();
  const layouts=[];
  for(const mode of ['scroll','paged']){
    root.dataset.mode=mode;
    const range=document.createRange();range.selectNodeContents(paragraph);
    const bounds=card.getBoundingClientRect();
    layouts.push([...range.getClientRects()].every(line=>bounds.bottom<=line.top||bounds.top>=line.bottom||bounds.right<=line.left||bounds.left>=line.right));
  }
  return {layouts,aboveText:card.getBoundingClientRect().bottom<=root.querySelector('.nr-viewport').getBoundingClientRect().top,
    page:card.querySelector('strong').textContent,percent:card.querySelector('.nr-entry-percent').textContent};
 })()`);
 assert.deepEqual(result,{layouts:[true,true],aboveText:true,page:'第 2 章 · 第 3 / 12 页',percent:'25%'});
});
