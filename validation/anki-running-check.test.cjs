'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-13 (CI, library-scan-thread.test.cjs: 「the slowest ui_state during a 10744 ms library scan took 10128 ms」) the service
   starts Anki 1.5 s after it starts (随 MeguLit 启动 Anki, on by default). Asking whether Anki already runs (PowerShell, tasklist)
   and looking for an Anki that is not in its usual folder (reg.exe, Start menu shortcuts, about 4 s on a desk PC) both ran
   synchronously on the service thread; on a busy PC that took 10-30 s, and every page request (a settings save, the 游戏内面板
   preview's ui_state) waited until it was done. Here the real check and the real look run, and a page request that comes in
   meanwhile is answered before they are done: on start-up (auto start) and from Settings (重新连接 Anki).
   Nothing is started: the program start is refused, AnkiConnect never answers, and waits are instant. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const MODULE=require.resolve('../core/anki-process.cjs');

/* a fresh module each time: the place a look found is kept in it, and each case here looks for itself */
function runner(options={}){
 delete require.cache[MODULE];const {AnkiProcess}=require(MODULE);
 return new AnkiProcess({config:()=>({ankiAutoStart:true,ankiUrl:'http://127.0.0.1:8765'}),anki:{call:async()=>{throw Error('ANKI_OFFLINE');}},
  windowControl:async()=>0,portOwners:async()=>[],spawner:()=>{throw Error('ANKI_START_REFUSED');},wait:async()=>{},log:()=>{},...options});
}
/* a page request in the service: answered on the next turn of its thread */
const pageRequest=order=>new Promise(resolve=>setTimeout(()=>{order.push('page request answered');resolve();},0));
const checks=[['auto start',p=>p.auto()],['重新连接',p=>p.reconnect({timeout:0,installed:()=>false}).catch(error=>({error:error.message}))]];

test('a page request is answered while MeguLit checks whether Anki runs',{skip:process.platform!=='win32'&&'the check is the Windows one',timeout:120000},async()=>{
 for(const [name,check] of checks){
  const order=[],page=pageRequest(order),p=runner();p.find=()=>'';
  const result=await check(p);order.push('Anki check done');await page;
  /* no Anki here: no program to start; an Anki already open on this PC: AnkiConnect does not answer / is not installed */
  assert.match(String(result?.error),/^ANKI_(EXECUTABLE_MISSING|OFFLINE|CONNECT_MISSING)$/,`${name}: the check ended (${JSON.stringify(result)})`);
  assert.deepEqual(order,['page request answered','Anki check done'],`${name}: the page request waited for the Anki check`);
 }
});

test('a page request is answered while MeguLit looks for an Anki outside its usual folders',{skip:process.platform!=='win32'&&'the look is the Windows one',timeout:120000},async t=>{
 /* the usual folders are empty, so the look goes on to the registry and the Start menu (read only) */
 const empty=fs.mkdtempSync(path.join(os.tmpdir(),'megu-anki-none-')),keys=['LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)','ProgramW6432'],saved=keys.map(k=>process.env[k]);
 for(const k of keys)process.env[k]=empty;
 t.after(()=>{keys.forEach((k,i)=>{if(saved[i]===undefined)delete process.env[k];else process.env[k]=saved[i];});fs.rmSync(empty,{recursive:true,force:true});});
 for(const [name,check] of checks){
  const order=[],page=pageRequest(order);
  const result=await check(runner({running:()=>false}));order.push('Anki look done');await page;
  /* no Anki anywhere: nothing to start; an Anki the registry or a shortcut names: its start is refused here */
  assert.match(String(result?.error),/^ANKI_(EXECUTABLE_MISSING|START_REFUSED|CONNECT_MISSING)$/,`${name}: the look ended (${JSON.stringify(result)})`);
  assert.deepEqual(order,['page request answered','Anki look done'],`${name}: the page request waited for the look for Anki`);
 }
});
