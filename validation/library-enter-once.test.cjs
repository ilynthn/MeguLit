// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner (screen recording): clicking 库 showed the page, faded it, showed it again and again before it settled. The
   library drew itself as soon as the page opened, then once more when the folders (library_collections) answered and once more
   when the bookshelf (novel_shelf) answered. The real app in headless Edge, the real service on a temporary data directory with
   one game and one book, the shelf and the folders answering half a second late: entering the library builds its view once, the first time and on a later visit. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('库: entering the library draws it once',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-library-once-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,browser;
 t.after(async()=>{await browser?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 const exe=path.join(temp,'games','g','game.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
 await service.call({action:'save_game',title:'一度だけの作品',executable:exe});
 const book=path.join(temp,'book.txt');fs.writeFileSync(book,'第一章\n本文です。\n');
 await service.call({action:'novel_import',path:book}).catch(()=>{});
 /* a user's folders were moved into the service once, long ago (loadLibraryCollections); a new data directory would do it on this visit */
 await service.call({action:'library_collection_import',key:'manage-dynamic',collections:[]});
 /* a library with many books and folders answers these after the page has opened (the owner's: about half a second) */
 let scanned=0;const call=service.call.bind(service);service.call=async request=>{if(['novel_shelf','library_collections'].includes(request?.action))await sleep(500);try{return await call(request);}finally{if(request?.action==='library_scan')scanned=Date.now();}};
 web=await startWeb(service);browser=await startEdge(path.join(temp,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(browser,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<200;i++){if(await ev(expr).catch(()=>false))return;await sleep(100);}throw Error('timed out: '+label);};
 await ev("(()=>{const drop=()=>document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});drop();new MutationObserver(drop).observe(document.body,{childList:true,subtree:true});return 1;})()");
 await until("!!document.querySelector('.hd')",'home');
 /* the scan after start (app.js refreshLibrary startup) redraws whatever page is open once; this test is about entering the library */
 for(let i=0;i<300&&!scanned;i++)await sleep(100);await sleep(800);
 /* every time the view is built anew its side list is a new node */
 await ev("(()=>{window.__builds=0;const seen=new WeakSet();new MutationObserver(()=>{const list=document.querySelector('#library-results .lm-list');if(list&&!seen.has(list)){seen.add(list);window.__builds++;}}).observe(document.querySelector('#main'),{childList:true,subtree:true});return 1;})()");
 for(const visit of ['first','second']){
  await ev("window.__builds=0,document.querySelector('.top-tab[data-route=\"library\"]').click(),1");
  await until("!!document.querySelector('#library-results .lm-list [data-open-game]')",visit+' visit: the library');
  await sleep(3000);
  assert.equal(await ev('window.__builds'),1,`${visit} visit: the library view is built once, not again when the folders and the bookshelf answer`);
  await ev("document.querySelector('.top-tab[data-route=\"home\"]').click(),1");
  await until("!!document.querySelector('.hd')",'back home');
 }
});
