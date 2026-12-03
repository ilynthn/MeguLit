// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService}=require('./library-views-perf.cjs');

test('the validation service releases deadlines for both successful and rejected replies',{timeout:120000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-service-timers-')),service=startService(root);
 t.after(async()=>{
  try{await service.stop();}finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
 });
 const deadlines=new Set(),set=globalThis.setTimeout,clear=globalThis.clearTimeout;
 // Only advance a request deadline when the test chooses to expire it. The child,
 // its pipes and the test runner's hang guard still use real time.
 t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>{
  if(ms!==31001)return set(fn,ms,...args);
  deadlines.add(fn);return fn;
 });
 t.mock.method(globalThis,'clearTimeout',timer=>{if(!deadlines.delete(timer))clear(timer);});
 const replies=Promise.allSettled([service.call({action:'settings_get'},31001),service.call({action:'unknown_test_request'},31001)]);
 assert.equal(deadlines.size,2);
 const [success,failure]=await replies;
 assert.equal(success.status,'fulfilled');assert.equal(failure.status,'rejected');
 assert.equal(deadlines.size,0);
 await assert.rejects(service.call({action:'settings_get',value:1n},31001),TypeError);
 assert.equal(deadlines.size,0);
 const slow=service.call({action:'settings_get'},31001);
 assert.equal(deadlines.size,1);
 const [expire]=deadlines;deadlines.delete(expire);expire();
 await assert.rejects(slow,/SERVICE_TIMEOUT/);
 await service.call({action:'settings_get'},31001);assert.equal(deadlines.size,0);
 await service.stop();
 await assert.rejects(service.call({action:'settings_get'},200),/SERVICE_CLOSED/);
});
