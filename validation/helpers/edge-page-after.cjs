// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A page server and headless Edge for one test, closed after the test instead of inside it.
   CI 2026-12-10 (profile-card-edit.test.cjs, both tests "timed out after 60000ms" on a busy runner, 3.5-8 s otherwise):
   the page work was done in seconds, then browser.stop() in the test's finally waited about a minute for the processes of
   Edge's job to exit (reproduced with 48 busy loops on a 16-core PC: stop 62-82 s, the page 4 s). That wait is kept, so no
   Edge outlives the test and the profile folder can go, but it runs in t.after, which node:test does not time with the
   test. The hook is registered before anything starts, and waits for an Edge that is still starting. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startWeb,startEdge}=require('../library-views-perf.cjs');

async function openEdgePage(t,prefix){
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),prefix));
 let server,edge,ended=false;
 t.after(async()=>{
  ended=true;
  try{await (await edge?.catch(()=>null))?.stop();}
  finally{server?.close();try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:150});}catch(error){if(!['EBUSY','EPERM','ENOTEMPTY'].includes(error?.code))throw error;}}
 });
 server=await startWeb({call:async()=>null});
 if(ended)throw Error('TEST_ENDED_BEFORE_EDGE');
 edge=startEdge(path.join(temp,'edge'));
 return {server,browser:await edge,base:`http://127.0.0.1:${server.address().port}`};
}
module.exports={openEdgePage};
