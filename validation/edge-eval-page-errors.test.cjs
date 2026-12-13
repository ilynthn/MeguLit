// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (CI shard 3 of #2072): profile-avatar-dialog.test.cjs failed once with only "Failed to fetch dynamically imported
   module: .../profile-page.js", which Chromium says for any failed module anywhere in the graph. A failed evaluate on the
   shared Edge driver now names the resource that failed and how. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {startEdge,listenWeb}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file=>file&&fs.existsSync(file));

test('a failed import names the module the server answered 500 for',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-eval-errors-'));
 let server,browser;
 try{
  server=await listenWeb(http.createServer((req,res)=>{
   if(req.url==='/top.js'){res.writeHead(200,{'content-type':'text/javascript'});return res.end("import {x} from './dep.js';export default x;");}
   if(req.url==='/dep.js'){res.writeHead(500);return res.end();}
   res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>t</title>');
  }));
  browser=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}`;
  await browser.send('Page.navigate',{url:base+'/'});
  for(let i=0;i<100&&!(await browser.evaluate(`document.readyState==='complete'&&location.pathname==='/'`).catch(()=>false));i++)await new Promise(r=>setTimeout(r,50));
  const error=await browser.evaluate(`import('/top.js').then(m=>m.default)`).then(()=>null,e=>e.message);
  assert.match(error,/Failed to fetch dynamically imported module: .*\/top\.js/);
  assert.match(error,/\/dep\.js [^;]*500/);
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});

/* 2026-12-14 (CI shard 3 of #2274): the test above ran into its 60 s limit without naming a step. A renderer that dies under
   a pending evaluate never answers it; the driver now ends that evaluate when Chromium reports the crash. */
test('an evaluate whose renderer dies fails at once and says the page crashed',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-eval-crash-'));
 let server,browser;
 try{
  server=await listenWeb(http.createServer((req,res)=>{
   // the import is still waiting for this module when the renderer goes; the request is left open
   if(req.url==='/slow.js'){browser.send('Page.crash').catch(()=>{});return;}
   res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>t</title>');
  }));
  browser=await startEdge(path.join(temp,'edge'));
  await browser.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  const started=Date.now();
  const error=await browser.evaluate(`import('/slow.js')`).then(()=>null,e=>e.message);
  assert.match(error,/CDP_TARGET_CRASHED/);
  assert.ok(Date.now()-started<30000,'the evaluate ended when the renderer died, not at the driver timeout');
 }finally{await browser?.stop();server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
});
