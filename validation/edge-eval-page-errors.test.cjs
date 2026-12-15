// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (CI shard 3 of #2072): profile-avatar-dialog.test.cjs failed once with only "Failed to fetch dynamically imported
   module: .../profile-page.js", which Chromium says for any failed module anywhere in the graph. A failed evaluate on the
   shared Edge driver now names the resource that failed and how. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge,listenWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file=>file&&fs.existsSync(file));
const LIMIT=60000;

/* 2026-12-14: the first test below ran into its 60 s limit once on CI (shard 3 of #2274, run 49143076230 attempt 1) and node:test
   said only "test timed out". #2278 covers a renderer that dies; whether that was this case is not known. Five seconds before the
   limit each test now logs the step it is on and every CDP call still unanswered with how long it has waited, so the next
   timeout names where it hung. */
function watch(name,limit=LIMIT){
 const state={step:'start',browser:null};
 const report=()=>{const calls=state.browser?.pending?.()||[];
  return `# ${name}: still running after ${Math.round((limit-5000)/1000)} s, step: ${state.step}; unanswered CDP calls: `+
   (calls.length?calls.map(c=>`${c.method} (${(c.ms/1000).toFixed(1)} s)`).join(', '):'none');};
 const timer=setTimeout(()=>console.log(report()),limit-5000);timer.unref();
 return Object.assign(state,{report,done:()=>clearTimeout(timer)});
}

test('a failed import names the module the server answered 500 for',{skip:!hasEdge&&'Edge not installed',timeout:LIMIT},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-eval-errors-'));
 const at=watch('a failed import names the module');
 let server,browser;
 try{
  server=await listenWeb(http.createServer((req,res)=>{
   if(req.url==='/top.js'){res.writeHead(200,{'content-type':'text/javascript'});return res.end("import {x} from './dep.js';export default x;");}
   if(req.url==='/dep.js'){res.writeHead(500);return res.end();}
   res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>t</title>');
  }));
  at.step='start Edge';
  at.browser=browser=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}`;
  at.step='navigate';
  await browser.send('Page.navigate',{url:base+'/'});
  at.step='wait for the page to load';
  for(let i=0;i<100&&!(await browser.evaluate(`document.readyState==='complete'&&location.pathname==='/'`).catch(()=>false));i++)await new Promise(r=>setTimeout(r,50));
  at.step='import /top.js';
  const error=await browser.evaluate(`import('/top.js').then(m=>m.default)`).then(()=>null,e=>e.message);
  assert.match(error,/Failed to fetch dynamically imported module: .*\/top\.js/);
  assert.match(error,/\/dep\.js [^;]*500/);
 }finally{at.step='stop Edge';await browser?.stop();at.done();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});

/* 2026-12-14 (CI shard 3 of #2274): the test above ran into its 60 s limit without naming a step. A renderer that dies under
   a pending evaluate never answers it; the driver now ends that evaluate when Chromium reports the crash. */
test('an evaluate whose renderer dies fails at once and says the page crashed',{skip:!hasEdge&&'Edge not installed',timeout:LIMIT},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-eval-crash-'));
 const at=watch('an evaluate whose renderer dies');
 let server,browser;
 try{
  server=await listenWeb(http.createServer((req,res)=>{
   // the import is still waiting for this module when the renderer goes; the request is left open
   if(req.url==='/slow.js'){browser.send('Page.crash').catch(()=>{});return;}
   res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>t</title>');
  }));
  at.step='start Edge';
  at.browser=browser=await startEdge(path.join(temp,'edge'));
  at.step='navigate';
  await browser.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  at.step='import /slow.js';
  const started=Date.now();
  const error=await browser.evaluate(`import('/slow.js')`).then(()=>null,e=>e.message);
  assert.match(error,/CDP_TARGET_CRASHED/);
  assert.ok(Date.now()-started<30000,'the evaluate ended when the renderer died, not at the driver timeout');
 }finally{at.step='stop Edge';await browser?.stop();at.done();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});

test('a test about to time out can name the step and the CDP call it is waiting on',{skip:!hasEdge&&'Edge not installed',timeout:LIMIT},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-eval-pending-'));
 const at=watch('pending report');
 let browser;
 try{
  at.step='start Edge';
  at.browser=browser=await startEdge(path.join(temp,'edge'));
  at.step='evaluate that never settles';
  const hung=browser.evaluate('new Promise(()=>{})').catch(e=>e.message);
  await new Promise(r=>setTimeout(r,300));
  const report=at.report();
  assert.match(report,/step: evaluate that never settles; unanswered CDP calls: Runtime\.evaluate \(\d+\.\d s\)$/);
  assert.ok(browser.pending().find(c=>c.method==='Runtime.evaluate').ms>=250,'the wait is timed from when the call was sent');
  at.step='stop Edge';
  await browser.stop();browser=null;
  assert.equal(await hung,'CDP_STOPPED');
 }finally{await browser?.stop();at.done();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});
