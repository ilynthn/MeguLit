'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-13 (owner, 1.4.40: 「撤回设置什么的无法切到别的窗口了」「游戏内面板预览直接消失了」) the library scan held the service thread:
   telling the engine of a folder full of web-project files walked it synchronously, and every page request (a settings save, the panel
   preview's ui_state) waited until the scan was done. Here a library folder holds such a folder (about 12 000 small .js files under
   build/) and the real service answers ui_state within a second all through a library scan, which still finishes and reports. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startService}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('the service answers page requests while the library scan reads a large folder',{timeout:600000},async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-scan-thread-'));const root=path.join(temp,'root'),games=path.join(temp,'games');
 const work=path.join(games,'workspace','build');
 for(let i=0;i<3000;i++){const dir=path.join(work,'p'+(i%40),'q'+(i%7),'r'+i);fs.mkdirSync(dir,{recursive:true});for(let k=0;k<4;k++)fs.writeFileSync(path.join(dir,'m'+k+'.js'),'x');}
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});
 fs.writeFileSync(path.join(root,'data','config','library.json'),JSON.stringify({setupDone:true,steamPath:'',folders:[games],games:[]}));
 const service=startService(root);
 t.after(async()=>{await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'ui_state'});
 let done=false,slowest=0,asked=0;const scan=service.call({action:'library_scan'},300000).finally(()=>{done=true;});
 const started=Date.now();
 while(!done){const t0=Date.now();await service.call({action:'ui_state'});slowest=Math.max(slowest,Date.now()-t0);asked++;await sleep(50);}
 const result=await scan,took=Date.now()-started;
 assert.ok(result&&typeof result==='object','the scan finished and reported');
 assert.ok(slowest<1000,`the slowest ui_state during a ${took} ms library scan took ${slowest} ms`);
 assert.ok(asked>=3,`ui_state was asked during the scan (${asked} times in ${took} ms)`);
});
