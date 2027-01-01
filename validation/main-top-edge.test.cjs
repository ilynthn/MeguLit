// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 顶栏下面的一条亮带：.workspace>.main 顶部 14px、22px 的渐隐遮罩把页面自己的深色底也淡掉，自定义背景从那里透出来。
   真页面在无头 Edge 里逐页打开，滚动区不许有遮罩：滚上去的内容就切在顶栏下沿。服务端是替身，不联网、不读用户目录。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const SIGNED_OUT={account_status:{configured:true,loggedIn:false},forum_status:{configured:true,signedIn:false},leaderboard_view:{state:'offline'},daily_view:{state:'error',news:null,words:null}};
const PAGES=['home','library','learning','history','profile','leaderboard','daily','settings','tools','about'];

test('滚动区顶部没有渐隐遮罩：自定义背景不会在顶栏下面透成一条亮带',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-top-edge-')),relay=process.env.MEGULIT_RELAY_BASE;process.env.MEGULIT_RELAY_BASE='off';
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const real=startService(root);let browser,server;
 t.after(async()=>{await browser?.stop();server?.close();await real.stop();if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb({warm:real.warm,call:async request=>request.action in SIGNED_OUT?structuredClone(SIGNED_OUT[request.action]):real.call(request)});
 browser=await startEdge(path.join(root,'edge'));
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 const seen={};
 for(const page of PAGES){
  await browser.evaluate(`window.__megulitTest.navigate(${JSON.stringify(page)}).then(()=>1)`);
  seen[page]=await browser.evaluate(`(async()=>{const main=document.querySelector('.workspace>.main'),open=()=>main.dataset.route===${JSON.stringify(page)}&&main.children.length;
   for(let i=0;i<200&&!open();i++)await new Promise(r=>setTimeout(r,50));const s=getComputedStyle(main);
   return {open:!!open(),mask:s.maskImage};})()`);
 }
 assert.deepEqual(seen,Object.fromEntries(PAGES.map(page=>[page,{open:true,mask:'none'}])),JSON.stringify(seen));
});
