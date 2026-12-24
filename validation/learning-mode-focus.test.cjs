// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 the learning switch pressed while a game is in front: the press also brings the window forward, the home page refreshes
   itself, and that older answer put the switch back to where it was. The next press then asked for the wrong state. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const web=path.resolve(__dirname,'../web'),origin='http://learning-focus.test';
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
test('the learning switch shows the confirmed state when the home page refreshes at the same time',async t=>{
 let chromium;
 try{({chromium}=require('./helpers/playwright.cjs'));}catch{return t.skip('playwright-core unavailable');}
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'learning-focus-'));
 process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
 const store=require('../services/store.cjs'),db=store.openStore(root);
 t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:6});});
 const home=store.home(db,root),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 let learning=true,homeDelay=0,switchDelay=0;const asked=[];let homes=0;
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   const file=path.resolve(web,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
   if(!file.startsWith(web+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file,contentType:types[path.extname(file)]||'application/octet-stream'});
  });
  await page.exposeFunction('testInvoke',async(command,args)=>{
   if(command!=='service')return null;
   const r=args.request;
   switch(r.action){
    case 'home':{const launchDefaults={learningMode:learning,locked:false};await wait(homeDelay);homes++;return {...home,preferences:{...home.preferences,language:'zh'},launchDefaults};}
    case 'learning_mode':asked.push(r.enabled);await wait(switchDelay);learning=r.enabled;return {learningMode:learning,locked:false};
    case 'reader_status':return {ready:true};
    case 'tutorial_state':return {v:1,done:{},ever:{},step:{},asked:{},quiet:true};
    case 'site_updates':return [];
    case 'ui_state':return {'megulit-onboarding':'{"seen":true}'};
    case 'first_player':return {state:'off'};
    default:return null;
   }
  });
  const version=/VERSION\s*=\s*['"]([^'"]+)/.exec(fs.readFileSync(path.join(web,'about.js'),'utf8'))[1];
  await page.addInitScript(v=>{localStorage.setItem('megulit.startupNoticeOff',v);
   window.__MEGULIT_TEST_TRANSPORT__=(command,args)=>window.testInvoke(command,args||{});},version);
  await page.goto(origin+'/');
  await page.waitForFunction(()=>window.__MEGULIT_READY__&&document.querySelector('[data-learning-mode]')&&document.querySelector('[data-home-discover]'));
  await wait(500);
  const shown=()=>page.evaluate(()=>document.querySelector('[data-learning-mode]').checked);
  const press=async()=>{const before=homes;
   await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.querySelector('[data-learning-mode]').click();});
   await page.waitForFunction(()=>!document.querySelector('[data-learning-mode]').hasAttribute('aria-busy'));
   for(let i=0;homes===before&&i<100;i++)await wait(50);
   await wait(300);};
  assert.equal(await shown(),true);
  homeDelay=0;switchDelay=400;await press();
  assert.equal(await shown(),false,'refresh answered while the switch was waiting');
  await press();
  assert.equal(await shown(),true);
  /* the other order: the refresh asked first answers last, then something draws the title bar from the page's own data again */
  homeDelay=500;switchDelay=0;await press();
  assert.equal(await shown(),false,'refresh answered after the switch');
  homeDelay=0;await press();
  assert.equal(await shown(),true);
  assert.deepEqual(asked,[false,true,false,true]);
 }finally{await browser.close();}
});
