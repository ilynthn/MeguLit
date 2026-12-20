// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-15 (user: 优化一下这里的排版): the 「游戏内功能未就绪」 notice squeezed its title and buttons and showed a bare SERVICE_FAILED.
   2026-12-17 (user: 这个组件缺失的时候太占位置了啊卧槽，必须优化，换到别的位置): the notice was a strip under the title bar that pushed
   the whole page down. It is now a small pill in the title bar before the QQ and 学习模式 controls, and the page starts where it does without an error.
   The pill opens a popover with the reason and code, 重新连接 and (after two failures) 复制诊断信息; a code other than READER_*
   reads as a sentence, the raw text stays in the pill's tooltip. On a narrow window only the icon is left.
   The real web/ UI runs in headless Edge. Skipped without Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),CI=!!(process.env.CI||process.env.GITHUB_ACTIONS);
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
/* where the page content starts: #main and its first block */
const CONTENT=`(()=>{const m=document.querySelector('#main'),first=m.firstElementChild;return {main:m.getBoundingClientRect().top,first:first?first.getBoundingClientRect().top:null};})()`;
const SET=(err,failures=0)=>`(async()=>{const old=document.querySelector('#reader-notice [data-reader-diagnostics]');old&&old.remove();window.__megulitTest.readerNotice(${JSON.stringify(err)},${failures});await new Promise(r=>setTimeout(r,300));return 1;})()`;
const PILL=`(()=>{const p=document.querySelector('#reader-notice'),pill=p.querySelector('.reader-notice-pill'),q=n=>n.getBoundingClientRect().toJSON(),title=p.querySelector('.reader-notice-title');
 return {shown:!p.hidden&&q(pill).width>0,pill:q(pill),bar:q(document.querySelector('.titlebar')),inEnd:!!p.closest('.titlebar-end'),
  qq:q(document.querySelector('.titlebar-end .qq-titlebar .qq-pill')),learning:q(document.querySelector('.titlebar-end .learning-mode')),
  title:title.textContent,titleShown:q(title).width>0,tip:pill.dataset.tooltip||pill.title,label:pill.getAttribute('aria-label')};})()`;
const POP=`(async()=>{const pop=document.querySelector('#reader-notice-pop');if(!pop.matches(':popover-open'))document.querySelector('#reader-notice .reader-notice-pill').click();await new Promise(r=>setTimeout(r,300));
 const q=n=>n.getBoundingClientRect().toJSON(),buttons=[...pop.querySelectorAll('.reader-notice-actions>button')];
 return {open:pop.matches(':popover-open'),pop:q(pop),pill:q(document.querySelector('#reader-notice .reader-notice-pill')),detail:pop.querySelector('.reader-notice-detail').textContent,
  close:!!pop.querySelector('[data-reader-dismiss]'),font:getComputedStyle(pop.querySelector('.reader-notice-detail')).fontFamily,buttons:buttons.map(b=>({text:b.textContent,r:q(b),fit:b.scrollWidth<=b.clientWidth+1}))};})()`;
test('reader notice: a pill before QQ and 学习模式 that leaves the page where it is, with the reason, 重新连接 and diagnostics in its popover',{skip:!hasEdge&&'Edge not installed',timeout:CI?400000:180000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-reader-notice-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,cdp;
 const startupError='READER_NATIVE_MISSING';
 try{web=await startWeb({warm:service.warm,call:request=>request.action==='reader_status'?{error:startupError}:service.call(request)});cdp=await startEdge(path.join(temp,'edge'));
  await service.call({action:'home'});
  await openAppPage(cdp,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
  // The reader status arrives asynchronously after the home window is ready.
  const tip=await cdp.evaluate(`new Promise(resolve=>{const panel=document.querySelector('#reader-notice'),seen=()=>panel.querySelector('.reader-notice-pill[data-tooltip]')||(panel.dataset.tooltip?panel:null);if(seen())return resolve(seen().dataset.tooltip);
   const changed=new MutationObserver(()=>{if(!seen())return;changed.disconnect();resolve(seen().dataset.tooltip);});changed.observe(panel,{attributes:true,subtree:true,attributeFilter:['data-tooltip']});})`);
  assert.equal(tip,startupError,'the raw error is the tooltip');
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
  await cdp.evaluate(`(async()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});await window.__megulitTest.navigate('library');return 1;})()`);
  await sleep(800);
  /* the page content starts at the same place with and without the error */
  await cdp.evaluate(SET(''));const clean=await cdp.evaluate(CONTENT);
  await cdp.evaluate(SET(startupError));const broken=await cdp.evaluate(CONTENT);
  assert.equal(await cdp.evaluate(`!document.querySelector('#reader-notice').hidden`),true,'the notice is shown on the library page');
  assert.equal(broken.main,clean.main,'the page is not pushed down by the notice: #main top '+broken.main+' with the error, '+clean.main+' without');
  assert.equal(broken.first,clean.first,'the first block of the page stays where it was: '+broken.first+' vs '+clean.first);
  const p=await cdp.evaluate(PILL);
  assert.ok(p.inEnd&&p.pill.top>=p.bar.top&&p.pill.bottom<=p.bar.bottom,'the pill sits in the title bar: '+JSON.stringify(p.pill));
  assert.ok(p.pill.height<=24,'a small pill, '+p.pill.height+'px high');
  assert.equal(p.title,'游戏内功能未就绪');assert.equal(p.titleShown,true,'the short label is shown on a wide window');
  for(const [w,narrow] of [[1600,false],[800,true]]){
   await cdp.send('Emulation.setDeviceMetricsOverride',{width:w,height:720,deviceScaleFactor:1,mobile:false});await sleep(400);
   for(const err of ['SERVICE_FAILED','READER_START_TIMEOUT']){
    await cdp.evaluate(SET(err,2));
    const pill=await cdp.evaluate(PILL),s=await cdp.evaluate(POP),tag=w+' '+err;
    assert.ok(pill.pill.width>0&&pill.qq.width>0&&pill.learning.width>0,tag+': all three title bar controls are visible');
    assert.ok(pill.pill.left>=0&&pill.pill.right<=pill.qq.left&&pill.qq.right<=pill.learning.left&&pill.learning.right<=w,
     tag+': notice, QQ and 学习模式 fit without overlap '+JSON.stringify([pill.pill,pill.qq,pill.learning]));
    assert.equal(pill.titleShown,!narrow,tag+': label '+(narrow?'hidden, icon only':'shown'));
    if(narrow)assert.ok(pill.pill.width<=28,tag+': icon-only pill, '+pill.pill.width+'px wide');
    assert.equal(pill.label,'游戏内功能未就绪',tag+': the label stays for screen readers');
    assert.equal(s.open,true,tag+': the pill opens the popover');
    assert.ok(s.pop.left>=0&&s.pop.right<=w&&s.pop.top>=s.pill.bottom,tag+': popover under the pill, inside the window '+JSON.stringify(s.pop));
    // The kana-only "MeguLit Kana" face (#2543) sits in front of the UI stack; the Latin/CJK text is still Segoe UI.
    assert.match(s.font,/^("MeguLit Kana",\s*)?"?Segoe UI/,tag+': sans-serif popover text, '+s.font);
    assert.equal(s.close,true,tag+': 收起 in the popover');
    assert.deepEqual(s.buttons.map(b=>b.text),['复制诊断信息','重新连接'],tag+': copy diagnostics after two failures, 重新连接 last');
    for(const b of s.buttons)assert.ok(b.fit&&b.r.height<=40,tag+': button label on one line '+JSON.stringify(b.r));
    assert.ok(Math.abs(s.buttons[0].r.top-s.buttons[1].r.top)<1,tag+': buttons on one row');
    if(err==='SERVICE_FAILED'){assert.doesNotMatch(s.detail,/SERVICE_FAILED/,'no bare error code in the message');assert.match(s.detail,/游戏连接服务启动失败/);assert.equal(pill.tip,'SERVICE_FAILED','raw code kept in the tooltip');}
    else assert.match(s.detail,/READER_START_TIMEOUT/);
   }}
  /* one failure only: 重新连接 alone */
  await cdp.evaluate(SET('READER_NATIVE_EXITED',0));
  assert.deepEqual((await cdp.evaluate(POP)).buttons.map(b=>b.text),['重新连接'],'no diagnostics before two failures');
  /* 收起 hides the pill until the state changes */
  await cdp.evaluate(`(async()=>{document.querySelector('[data-reader-dismiss]').click();await new Promise(r=>setTimeout(r,200));return 1;})()`);
  assert.equal((await cdp.evaluate(PILL)).shown,false,'收起 hides the pill');
  assert.equal(await cdp.evaluate(`document.querySelector('#reader-notice-pop').matches(':popover-open')`),false,'and closes the popover');
  await cdp.evaluate(SET('READER_NATIVE_MISSING',0));
  assert.equal((await cdp.evaluate(PILL)).shown,true,'a new state shows it again');
 }finally{await cdp?.stop();web?.close();await service.stop();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});
