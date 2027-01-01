'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-13 (the owner's Anki opened by itself during test runs) tests never start the Anki of the PC they run on.
   A service a test starts (validation/library-views-perf.cjs startService and the tests that start services/server.cjs
   themselves) had 随 MeguLit 启动 Anki on, found the PC's Anki and started it, hidden, 1.5 s after it started. Now its data folder
   has the setting off (validation/helpers/test-service-root.cjs), and tools/no-real-anki.cjs fails any test that starts an
   anki.exe / ankiw.exe that is not a fake the test made and named. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const windows=process.platform==='win32';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* catches what the guard raises as an uncaught error, for the length of fn */
async function uncaught(fn){
 const prev=process.exitCode,caught=[],on=e=>caught.push(e?.code);process.prependListener('uncaughtException',on);
 const keep=process.listeners('uncaughtException').filter(l=>l!==on);keep.forEach(l=>process.removeListener('uncaughtException',l));
 try{await fn();await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));return caught;}
 finally{process.removeListener('uncaughtException',on);keep.forEach(l=>process.on('uncaughtException',l));process.exitCode=prev;}
}
/* an "installed Anki" of the test's own: a small Windows program under the Anki 25.x folder, the place MeguLit looks first */
function fakeAnki(t){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-fake-anki-')),local=path.join(temp,'local'),exe=path.join(local,'AnkiProgramFiles','.venv','Scripts','ankiw.exe');
 fs.mkdirSync(path.dirname(exe),{recursive:true});fs.copyFileSync(path.join(process.env.WINDIR||'C:\\Windows','System32','whoami.exe'),exe);
 const keys=['LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)','ProgramW6432'],saved=keys.map(k=>process.env[k]);
 process.env.LOCALAPPDATA=local;for(const k of keys.slice(1))process.env[k]=path.join(temp,'none');
 t.after(()=>{keys.forEach((k,i)=>{if(saved[i]===undefined)delete process.env[k];else process.env[k]=saved[i];});/* the fake may still be running from its folder for a moment */try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:20,retryDelay:250});}catch{}});
 return {exe,temp};
}

test('a service started by the test helpers on a PC with Anki installed starts no Anki',{skip:!windows&&'the Anki MeguLit starts is the Windows one',timeout:120000},async t=>{
 const {exe,temp}=fakeAnki(t),root=path.join(temp,'root');
 /* AnkiConnect of this PC, if open, must not answer for the fake: the service then goes on to look for Anki */
 fs.mkdirSync(path.join(root,'data','config'),{recursive:true});fs.writeFileSync(path.join(root,'data','config','v4-preferences.json'),JSON.stringify({ankiUrl:'http://127.0.0.1:1'}));
 const {startService}=require('./library-views-perf.cjs'),service=startService(root);t.after(()=>service.stop());
 await service.call({action:'ui_state'});
 /* Anki auto start runs 1.5 s after the service starts; a start of the Anki found (or the wait for one already open) shows in logs/anki-process.log */
 const log=path.join(root,'logs','anki-process.log'),read=()=>{try{return fs.readFileSync(log,'utf8');}catch{return '';}};
 for(const until=Date.now()+5000;Date.now()<until&&!/started Anki|auto start failed|Anki already running/.test(read());)await sleep(100);
 assert.doesNotMatch(read(),/started Anki|auto start failed|Anki already running/,'the service did not start the Anki of this PC ('+exe+')');
 const settings=await service.call({action:'settings_get'});
 assert.equal(JSON.stringify(settings).match(/"ankiAutoStart":(true|false)/)?.[1],'false','随 MeguLit 启动 Anki is off in a test service');
 assert.ok(await service.call({action:'ui_state'}),'the service is still running');
});

test('the guard refuses the Anki of this PC through every way to start a program, and lets a named fake through',{skip:!windows&&'Windows programs',timeout:60000},async t=>{
 require('../tools/no-real-anki.cjs');
 const cp=require('node:child_process'),real='C:\\Program Files\\Anki\\anki.exe',launcher=path.join(os.homedir(),'AppData','Local','AnkiProgramFiles','.venv','Scripts','ankiw.exe');
 const caught=await uncaught(async()=>{
  for(const [name,call] of [['spawn',()=>cp.spawn(real,[],{windowsHide:true})],['spawnSync',()=>cp.spawnSync(launcher,[],{windowsHide:true})],['execFile',()=>cp.execFile(real,{windowsHide:true})],
   ['execFileSync',()=>cp.execFileSync(launcher,{windowsHide:true})],['exec',()=>cp.exec(`"${real}"`,{windowsHide:true})],['execSync',()=>cp.execSync('ankiw.exe',{windowsHide:true})]])
   assert.throws(call,e=>e.code==='MEGULIT_REAL_ANKI_IN_TEST',name+' refuses the Anki of this PC');
 });
 assert.equal(caught.length,6,'each is raised as an uncaught error too, so a swallowed one still fails the test');
 /* other programs, and util.promisify(execFile), are as before */
 assert.equal(cp.execFileSync(process.execPath,['-e','process.stdout.write("ok")'],{encoding:'utf8',windowsHide:true}),'ok');
 assert.equal((await require('node:util').promisify(cp.execFile)(process.execPath,['-e','process.stdout.write("ok")'],{windowsHide:true})).stdout,'ok');
 /* a fake the test made and named starts */
 const {exe}=fakeAnki(t),prev=process.env.MEGULIT_TEST_FAKE_ANKI;process.env.MEGULIT_TEST_FAKE_ANKI=exe;
 t.after(()=>{if(prev===undefined)delete process.env.MEGULIT_TEST_FAKE_ANKI;else process.env.MEGULIT_TEST_FAKE_ANKI=prev;});
 assert.equal(cp.spawnSync(exe,[],{windowsHide:true}).status,0,'the named fake ran');
});

test('AnkiProcess, as a test would use it without its own spawner, fails on the Anki of this PC and starts a named fake',{skip:!windows&&'Windows programs',timeout:60000},async t=>{
 const {AnkiProcess}=require('../core/anki-process.cjs');
 const make=exe=>{let up=false;const p=new AnkiProcess({config:()=>({ankiAutoStart:true,ankiUrl:'http://127.0.0.1:1'}),anki:{call:async()=>{if(!up)throw Error('ANKI_OFFLINE');return 6;}},
  running:()=>false,windowControl:async()=>0,watcher:()=>({kill(){}}),wait:async()=>{up=true;},log:()=>{}});p.find=()=>exe;return p;};
 let refused;const caught=await uncaught(async()=>{refused=await make('C:\\Program Files\\Anki\\anki.exe').auto();});
 assert.match(String(refused?.error),/tests must not start the Anki of this PC/,'the start is refused');
 /* as administrator (GitHub's PCs) AnkiProcess has two ways to start it, as the desktop user and as itself: each is refused */
 assert.ok(caught.length,'and the test fails');assert.deepEqual([...new Set(caught)],['MEGULIT_REAL_ANKI_IN_TEST']);
 const {exe}=fakeAnki(t),prev=process.env.MEGULIT_TEST_FAKE_ANKI;process.env.MEGULIT_TEST_FAKE_ANKI=exe;
 t.after(()=>{if(prev===undefined)delete process.env.MEGULIT_TEST_FAKE_ANKI;else process.env.MEGULIT_TEST_FAKE_ANKI=prev;});
 assert.deepEqual(await make(exe).auto(),{running:true,started:true},'the named fake is started');
});
