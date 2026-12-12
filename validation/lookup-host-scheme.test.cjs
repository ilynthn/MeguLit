// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (light theme: opening a book turned the whole page black) the 点读 layer (web/lookup-host.js) is a full-window iframe whose
   page (reader/library.html) starts with color-scheme:dark; with the main window in light the two schemes differ and the browser backs
   the iframe with an opaque dark plate over the book. In headless Edge, the real web/lookup-host.js under a light page, with a stand-in
   for the layer's page: the layer is not drawn until its page says it is up, then its scheme is the page's own, and it follows when that
   page changes scheme (the light/dark switch). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
let chromium;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}
const HARNESS=`<!doctype html><html style="color-scheme:light"><meta charset="utf-8"><body style="margin:0;background:#f5ede2">
<script type="module">
 import {lookupHost} from '/web/lookup-host.js';
 window.state=()=>{const f=document.querySelector('iframe[aria-label="MeguLit lookup"]');if(!f)return null;const inner=f.contentDocument?.documentElement;
  return {visibility:getComputedStyle(f).visibility,frame:getComputedStyle(f).colorScheme,inner:inner?getComputedStyle(inner).colorScheme:''};};
 window.up=0;lookupHost.warm().then(()=>{window.up=1;},e=>{window.up=String(e);});
</script>`;
/* the layer's page: dark by default like reader.css, says it is up only when the test asks */
const LAYER=`<!doctype html><meta charset="utf-8"><style>:root{color-scheme:dark}</style><body>
<script>
 const quiet=()=>{};window.__megulitLibraryHost=new Proxy({},{get:(_,key)=>key==='then'?undefined:quiet});
 window.ready=()=>window.parent.dispatchEvent(new window.parent.CustomEvent('megulit-lookup-host',{detail:{ready:true}}));
</script>`;

test('in light the 点读 layer never lays a dark plate over the page',{skip:!chromium&&'no playwright-core'},async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await (await browser.newContext({viewport:{width:800,height:500}})).newPage();
  await page.route('http://megulit.test/**',route=>{const u=new URL(route.request().url());
   if(u.pathname==='/harness.html')return route.fulfill({contentType:'text/html',body:HARNESS});
   if(u.pathname==='/web/reader/library.html')return route.fulfill({contentType:'text/html',body:LAYER});
   const f=path.join(root,decodeURIComponent(u.pathname));return fs.existsSync(f)?route.fulfill({path:f,contentType:'text/javascript'}):route.fulfill({status:404,body:''});});
  await page.goto('http://megulit.test/harness.html');
  await page.waitForFunction(()=>document.querySelector('iframe[aria-label="MeguLit lookup"]')?.contentWindow?.ready);
  assert.equal((await page.evaluate(()=>window.state())).visibility,'hidden','not drawn while its page is still coming up');
  await page.evaluate(()=>document.querySelector('iframe[aria-label="MeguLit lookup"]').contentWindow.ready());
  await page.waitForFunction(()=>window.up);
  assert.equal(await page.evaluate(()=>window.up),1);
  const up=await page.evaluate(()=>window.state());
  assert.deepEqual(up,{visibility:'visible',frame:'dark',inner:'dark'},'drawn, with the scheme of the page inside it');
  /* the page inside turns light (the theme switch): the frame follows, so no plate appears either way */
  await page.evaluate(()=>{document.querySelector('iframe[aria-label="MeguLit lookup"]').contentDocument.documentElement.style.colorScheme='light';});
  await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate(()=>window.state()),{visibility:'visible',frame:'light',inner:'light'},'the frame follows');
 }finally{await browser.close();}
});
