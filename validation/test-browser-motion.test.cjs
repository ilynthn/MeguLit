// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 12-03..12-07: the 特效 demo test failed 13 times on CI and passed on every desk. The GitHub Windows runner has Windows
   "animation effects" off, so headless Edge reported prefers-reduced-motion: reduce there and the demo, by design, never played
   (#1972 pinned it inside that one test). Both shared headless-Edge launchers now pin the developer-desk value, so a page under
   test animates the same on the runner and on a desk, and a test that wants reduce still gets it with Emulation.setEmulatedMedia.
   On a desk with animations on this passes either way; on the runner (or a desk with animation effects off) it fails without the pin. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const REDUCE='matchMedia("(prefers-reduced-motion: reduce)").matches';

test('Cardinal launch: a page under test sees normal motion whatever the host setting, and can still ask for reduce',async()=>{
 const browser=await launch({viewport:{width:320,height:240}});
 try{
  assert.equal(await browser.page.evaluate(REDUCE),false,'prefers-reduced-motion is pinned to no-preference');
  await browser.page.c.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await browser.page.evaluate(REDUCE),true,'a test can still emulate reduce');
 }finally{await browser.close();}
});

test('layout Edge (startEdge): a page under test sees normal motion whatever the host setting, and can still ask for reduce',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-browser-motion-'));
 let edge;
 try{
  edge=await startEdge(path.join(root,'edge'));
  assert.equal(await edge.evaluate(REDUCE),false,'prefers-reduced-motion is pinned to no-preference');
  await edge.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await edge.evaluate(REDUCE),true,'a test can still emulate reduce');
 }finally{await edge?.stop();fs.rmSync(root,{recursive:true,force:true});}
});
