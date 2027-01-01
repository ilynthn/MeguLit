// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 1.4.49 整包验收：MeguLit 在后台开 Anki 时，Anki 的窗口会闪出来 10–290 毫秒。看守每 50 毫秒才看一眼，子进程的窗口最多要等一秒才认得；
   Anki 又可能在看守就位之前就开始运行。这里不启动真的 Anki：替身程序在单独的桌面上运行。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const {AnkiProcess}=require('../core/anki-process.cjs');

test('Anki 的窗口从头到尾看不见，哪怕它在刚开的子进程里、显示以后正忙着不理消息；藏好以后窗口还是原样',{skip:process.platform!=='win32'&&'Windows windows',timeout:180000},t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-flash-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true,maxRetries:20,retryDelay:250}));
 const csc=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),app=path.join(folder,'app'),exe=path.join(app,'quiet.exe'),desk=path.join(folder,'desk.exe');
 fs.mkdirSync(app);
 execFileSync(csc,['/nologo','/target:winexe','/out:'+exe,path.join(__dirname,'helpers','FakeAnkiWindows.cs')],{windowsHide:true});
 execFileSync(csc,['/nologo','/out:'+desk,path.join(__dirname,'..','tools','RunOnTestDesktop.cs')],{windowsHide:true});
 const run=spawnSync(desk,[String(process.pid),process.execPath,path.join(__dirname,'helpers','anki-window-scene.cjs'),exe],{windowsHide:true,encoding:'utf8',timeout:150000,env:{...process.env,TEMP:folder,TMP:folder}});
 assert.equal(run.status,0,'the scene ran: '+run.stderr);
 const seen=fs.readFileSync(path.join(app,'seen.txt'),'utf8').trim().split('\n').map(line=>line.trim());
 t.diagnostic('seen ms: '+seen.join(', '));
 assert.equal(seen.length,5);
 assert.ok(seen.every(line=>/ hidden ordinary$/.test(line)),seen.join(', '));
 /* the middle one of five: a busy PC may hold one of them up */
 const ms=seen.map(line=>parseInt(line,10)).sort((a,b)=>a-b);assert.equal(ms[2],0,'seen ms: '+seen.join(', '));
});

function rig(ready){
 const seen=[];let up=false,watch=0;
 const p=new AnkiProcess({config:()=>({}),anki:{call:async()=>{if(!up)throw Error('ANKI_OFFLINE');return 6;}},running:async()=>false,windowControl:async()=>0,wait:()=>new Promise(setImmediate),elevated:async()=>true,
  watcher:()=>{seen.push('watch');watch++;return {ready,kill(){}};},spawner:()=>{throw Error('not this way');},
  desktopStart:async()=>({pid:22,async begin(){seen.push('run');up=true;},drop(){seen.push('drop');}})});
 p.find=async()=>'C:\\Anki\\anki.exe';
 const until=async()=>{for(let i=0;i<1000&&!watch;i++)await new Promise(setImmediate);for(let i=0;i<20;i++)await new Promise(setImmediate);};
 return {p,seen,until};
}
test('窗口有人盯着以后 Anki 才开始运行',async()=>{
 let ready;const {p,seen,until}=rig(new Promise(r=>{ready=r;})),starting=p.start();await until();
 assert.deepEqual(seen,['watch'],'看守还没就位，Anki 一条指令也没跑');
 ready();assert.deepEqual(await starting,{running:true,started:true});assert.deepEqual(seen,['watch','run']);assert.equal(p.hidden,true);
});
test('等看守的时候 MeguLit 要退出：没跑起来的 Anki 直接丢掉',async()=>{
 let ready;const {p,seen,until}=rig(new Promise(r=>{ready=r;})),starting=p.start();await until();
 await p.stop();ready();
 await assert.rejects(starting,/ANKI_OFFLINE/);assert.deepEqual(seen,['watch','drop']);
});
test('看守起不来也不会卡住：记进日志，Anki 照样启动',{skip:process.platform!=='win32'&&'Windows PowerShell',timeout:60000},async()=>{
 /* this watch ends by itself at once: the process it is asked about is older than the start it is told */
 const logs=[],p=new AnkiProcess({config:()=>({}),log:line=>logs.push(line)}),now=Date.now;
 let watched;try{Date.now=()=>now()-36e5*24*365;watched=p.watchOwned(process.pid,Date.now());}finally{Date.now=now;}
 assert.ok(watched?.then,'启动的一方知道什么时候可以放行');await watched;
 assert.match(logs.join('\n'),/Anki windows are not watched yet \(EXIT\)/);
});
