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
 /* every folder the look reads is an empty one of the test's own (review of #2234: no real user folder is read): the usual
    folders (LOCALAPPDATA, Program Files), the Start menu (APPDATA, ProgramData) and Scoop (USERPROFILE). WINDIR stays, so the
    look asks the registry through reg.exe (read only): that ask is the slow part a page request must not wait for */
 const empty=fs.mkdtempSync(path.join(os.tmpdir(),'megu-anki-none-')),keys=['LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)','ProgramW6432','APPDATA','ProgramData','USERPROFILE'],saved=keys.map(k=>process.env[k]);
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

/* review of #2234: the asks take seconds now that they do not hold the thread, and a start used to look at its turn only before
   them. MeguLit closed a few seconds after it opened (stop) still started a hidden Anki that stayed open; 重新连接 Anki (repair)
   while the start-up start was asking started two. A start whose turn was taken meanwhile now starts nothing. */
test('closing MeguLit or reconnecting while the start-up start is still looking for Anki starts at most one Anki, and none after closing',async()=>{
 const rig=()=>{
  const looks=[],spawned=[];
  const p=runner({running:async()=>false,anki:{call:async()=>{if(!spawned.length)throw Error('ANKI_OFFLINE');return 6;}},watcher:()=>({kill(){}}),
   spawner:exe=>{spawned.push(exe);return {pid:4321,once(event,fn){if(event==='spawn')queueMicrotask(fn);},unref(){}};}});
  /* the look for Anki answers when the test says so */
  p.find=()=>new Promise(resolve=>looks.push(resolve));
  const found=()=>{for(const answer of looks.splice(0))answer('C:\\Anki\\anki.exe');};
  const looking=async count=>{while(looks.length<count)await new Promise(r=>setImmediate(r));};
  return {p,spawned,found,looking};
 };

 /* closed while the start-up start is looking */
 {const {p,spawned,found,looking}=rig();
  const startup=p.auto();await looking(1);
  await p.stop();found();
  const result=await startup;
  assert.deepEqual(spawned,[],`closing MeguLit left no Anki started (${JSON.stringify(result)})`);}

 /* 重新连接 while the start-up start is looking: one Anki, the reconnect's */
 {const {p,spawned,found,looking}=rig();
  const startup=p.auto();await looking(1);
  const repair=p.repair();await looking(2);found();
  const [first,second]=await Promise.all([startup,repair]);
  assert.equal(spawned.length,1,`one Anki started, not ${spawned.length} (${JSON.stringify([first,second])})`);
  assert.equal(second.running,true,'the reconnect connected');}
});
