// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-04 (user: 「游戏内功能未就绪」 sat over the home totals, the 文库 book page and the bookshelf, with no game running):
   1. the notice was a fixed panel over every page. It now shows only on the pages that use in-game features (游戏库, a game's
      page, a series) and can be dismissed. 2026-12-17 it is a pill in the title bar (reader-notice-layout.test.cjs);
   2. the startup library scan started before the reader was opened. A scan that keeps the service busy for longer than a
      status read waits (12 s) made that read give up, so the reader was never opened and the notice stayed. The scan now
      starts after the reader is up.
   The real web/ UI runs in headless Edge against the real service. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {waitForReader}=require('./helpers/novel-reader-test.cjs');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),CI=!!(process.env.CI||process.env.GITHUB_ACTIONS);
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const SEEN=`(()=>{const p=document.querySelector('#reader-notice'),r=p.getBoundingClientRect(),bar=document.querySelector('.titlebar').getBoundingClientRect();
 return {shown:r.width>0&&r.height>0&&getComputedStyle(p).visibility!=='hidden',inBar:!!p.closest('.titlebar-end')&&r.top>=bar.top&&r.bottom<=bar.bottom,title:p.querySelector('.reader-notice-title').textContent,detail:p.querySelector('.reader-notice-detail')?.textContent||''};})()`;
const OPEN=`(async()=>{const pop=document.querySelector('#reader-notice-pop');if(!pop.matches(':popover-open'))document.querySelector('#reader-notice .reader-notice-pill').click();await new Promise(r=>setTimeout(r,200));return pop.matches(':popover-open');})()`;
/* the bookshelf page itself: since 2026-12-15 a plain navigate('novel') lands in the library (the 书架 tab is folded into it), so the page is opened the way the tours open it */
const go=route=>`(async()=>{await window.__megulitGo(${JSON.stringify(route)});await new Promise(r=>setTimeout(r,400));return 1;})()`;
async function withApp(call,run){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-reader-notice-context-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,cdp;
 try{web=await startWeb({warm:service.warm,call:request=>call(request,service)});cdp=await startEdge(path.join(temp,'edge'));
  await service.call({action:'home'});
  await openAppPage(cdp,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
  await run(cdp);
 }finally{await cdp?.stop();web?.close();await service.stop();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
}
test('reader notice: not on 文库 / 首页 / 学习 / 日报, shown in the title bar on 游戏库 with a working 重新连接',{skip:!hasEdge&&'Edge not installed',timeout:CI?400000:180000},async()=>{
 await withApp((request,service)=>request.action==='reader_status'?{error:'READER_NATIVE_MISSING'}:service.call(request),async cdp=>{
  /* the reader status arrives after the home window is ready */
  await cdp.evaluate(`new Promise(resolve=>{const panel=document.querySelector('#reader-notice');const pill=panel.querySelector('.reader-notice-pill');if(pill.dataset.tooltip)return resolve(1);
   const changed=new MutationObserver(()=>{changed.disconnect();resolve(1);});changed.observe(pill,{attributes:true,attributeFilter:['data-tooltip']});})`);
  await cdp.evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});const t=window.__MEGULIT_TEST_TRANSPORT__;window.__commands=[];
   window.__MEGULIT_TEST_TRANSPORT__=(command,args)=>{window.__commands.push(command);return t(command,args);};return 1;})()`);
  assert.equal((await cdp.evaluate(SEEN)).shown,false,'首页: no notice over the totals');
  for(const route of ['novel','learning','daily']){await cdp.evaluate(go(route));assert.equal((await cdp.evaluate(SEEN)).shown,false,route+': no notice');}
  await cdp.evaluate(go('library'));
  const seen=await cdp.evaluate(SEEN);
  assert.equal(seen.shown,true,'游戏库: the notice is shown');
  assert.equal(seen.title,'游戏内功能未就绪');assert.match(seen.detail,/READER_NATIVE_MISSING/);
  assert.ok(seen.inBar,'2026-12-17: the notice is a pill in the title bar, not a strip over the page');
  assert.equal(await cdp.evaluate(OPEN),true,'the pill opens its popover');
  await cdp.evaluate(`(async()=>{document.querySelector('#reader-notice [data-reader-retry]').click();await new Promise(r=>setTimeout(r,600));return 1;})()`);
  assert.ok((await cdp.evaluate('window.__commands')).includes('reader_restart'),'重新连接 asks the desktop to restart the reader');
  assert.equal((await cdp.evaluate(SEEN)).shown,true,'still shown while the reader is still down');
  await cdp.evaluate(go('novel'));assert.equal((await cdp.evaluate(SEEN)).shown,false,'文库 again: hidden');
  await cdp.evaluate(go('library'));assert.equal((await cdp.evaluate(SEEN)).shown,true,'游戏库 again: back');
  /* a language change rebuilds the window chrome: the open error is written again, in the new language */
  // navigate starts renderRoute without awaiting settings_get. Wait for the
  // controls and the saved language before checking the rebuilt notice.
  await cdp.evaluate(`window.__megulitTest.navigate('settings')`);
  await waitForReader(cdp,`!!document.querySelector('.settings-nav [data-section=general]')`);
  await waitForReader(cdp,`!!document.querySelector('.settings-content form [name=language]')`,
    `document.querySelector('.settings-nav [data-section=general]').click();`);
  await waitForReader(cdp,`document.documentElement.lang==='en-US'`,`
    const field=document.querySelector('.settings-content form [name=language]');
    field.value='en';field.dispatchEvent(new Event('change',{bubbles:true}));`);
  await cdp.evaluate(go('library'));
  const english=await cdp.evaluate(SEEN);
  assert.equal(english.shown,true,'after a language change: still shown on the library page');
  assert.equal(english.title,'In-game features not ready','after a language change: the title is there, in the new language');
  assert.match(english.detail,/quarantined by antivirus.*READER_NATIVE_MISSING/,'after a language change: the explanation is there, in the new language');
  assert.equal(await cdp.evaluate(OPEN),true,'after a language change: the popover opens');
  await cdp.evaluate(`(async()=>{document.querySelector('[data-reader-dismiss]').click();await new Promise(r=>setTimeout(r,200));return 1;})()`);
  assert.equal((await cdp.evaluate(SEEN)).shown,false,'收起 hides it');
 });
});
test('reader notice: a slow startup library scan does not keep the reader from opening',{skip:!hasEdge&&'Edge not installed',timeout:CI?400000:180000},async()=>{
 /* the service of a large library: while the scan runs, nothing else is answered */
 let scan=null,scanStarted=0;const order=[];
 await withApp(async(request,service)=>{
  if(request.action==='library_scan'){order.push('library_scan');scanStarted=Date.now();let done;scan=new Promise(r=>{done=r;});await sleep(14000);const result=await service.call(request);scan=null;done();return result;}
  if(request.action==='reader_status'){if(scan)await scan;order.push('reader_status');return {ready:true,hotkey:true,game:false,hookPermission:null,permissionInReader:false,error:'',phase:'ready'};}
  return service.call(request);
 },async cdp=>{
  await cdp.evaluate(go('library'));
  while(!scanStarted)await sleep(200);
  /* longer than the 12 s a status read waits */
  await sleep(scanStarted+13000-Date.now());
  const seen=await cdp.evaluate(SEEN);
  assert.equal(seen.shown,false,'no 「游戏内功能未就绪」 after a slow startup scan (shown: '+seen.title+' '+seen.detail+')');
  assert.equal(order[0],'reader_status','the reader is asked for before the scan starts: '+order.slice(0,4).join(', '));
 });
});
