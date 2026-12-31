// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (CI: the underline pictures of settings-pages-apply.test.cjs now and then showed an empty page). The start of the app plays for two
   seconds. A page opened meanwhile came in, and when the start was over it faded out and in once more, with nothing touched. The real web/ UI in headless
   Edge; how opaque the page is, is read in every frame. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

test('a page comes in once: the end of the start does not play its entrance again',{skip:!hasEdge,timeout:180000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-enters-once-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 /* the page is asked for in the frame the start begins to play, or once it is over */
 for(const [route,during] of [['settings',true],['history',true],['settings',false]]){
  await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/?${route}${during}`);
  const got=await browser.evaluate(`(async()=>{const html=document.documentElement,main=document.querySelector('#main'),frame=()=>new Promise(requestAnimationFrame);
   const until=async(ok,what)=>{for(const end=performance.now()+30000;!ok();await frame())if(performance.now()>end)throw Error('Timed out waiting for '+what);};
   if(!html.classList.contains('app-boot'))await until(()=>html.classList.contains('app-boot'),'the start');
   if(!${during})await until(()=>!html.classList.contains('app-boot'),'the end of the start');
   const boot=html.classList.contains('app-boot');window.__megulitTest.navigate('${route}');
   /* the page itself, not the spinner that stands there while it is read */await until(()=>main.dataset.lastRoute==='${route}','the page');
   const seen=[],t0=performance.now();let over=null;
   /* to half a second after the start is over (an entrance takes 0.28 s), and on a slow machine until enough frames were seen */
   for(;;){await frame();const now=performance.now()-t0,page=[...main.children].filter(n=>n.checkVisibility()&&!n.matches('.tabs,dialog'));
    if(page.length)seen.push([Math.round(now),Math.min(...page.map(n=>Number(getComputedStyle(n).opacity)))]);
    if(!html.classList.contains('app-boot'))over??=now;if(over!==null&&now>over+500&&now>1000&&seen.length>10)break;if(now>20000)throw Error('The start does not end');}
   const up=seen.findIndex(([,o])=>o===1);return {boot,frames:seen.length,up:seen[up]?.[0]??null,over:Math.round(over),again:up<0?[]:seen.slice(up).filter(([,o])=>o<1).slice(0,5)};})()`);
  const say=route+' '+JSON.stringify(got);
  assert.equal(got.boot,during,say);assert.ok(got.frames>10&&got.up!==null,'the page came in: '+say);
  assert.deepEqual(got.again,[],'the page stood there and faded once more: '+say);
 }
});
