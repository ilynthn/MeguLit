// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-13 (the owner's Anki opened by itself during test runs) tests never start the Anki of the PC they run on. A test
   service starts Anki 1.5 s after it starts (随 MeguLit 启动 Anki, on by default) and finds the PC's own Anki, so every service
   test on a desk with Anki installed started it, hidden. The test helpers now start their services with Anki auto start off
   (validation/helpers/test-service-root.cjs); this guard makes any start of anki.exe / ankiw.exe inside a test throw, and the
   error is also raised as an uncaught exception, so the test (or the test service, which then exits) fails on the spot even
   when the code under test swallows it.
   Loaded by core/anki-process.cjs inside node --test, and by CI for every node process (NODE_OPTIONS --require).
   A test that checks how Anki is started hands AnkiProcess its own spawner, or names a fake program it made in
   MEGULIT_TEST_FAKE_ANKI (paths joined with path.delimiter). */
const path=require('node:path'),childProcess=require('node:child_process');
const ANKI=/^ankiw?(\.exe)?$/i;
const fakes=()=>new Set(String(process.env.MEGULIT_TEST_FAKE_ANKI||'').split(path.delimiter).filter(Boolean).map(file=>path.resolve(file).toLowerCase()));
/* the program a call starts: the file of spawn / execFile, or the first word of a shell command line */
function programOf(name,args){
 const first=args[0];
 if(typeof first!=='string')return '';
 if(name==='exec'||name==='execSync'){const m=/^\s*(?:"([^"]+)"|(\S+))/.exec(first);return m?m[1]||m[2]:'';}
 return first;
}
function refuse(file,name){
 const error=Object.assign(new Error(`tests must not start the Anki of this PC (${name} ${file}); hand AnkiProcess a spawner, or name a fake program in MEGULIT_TEST_FAKE_ANKI`),{code:'MEGULIT_REAL_ANKI_IN_TEST'});
 process.exitCode=1;setImmediate(()=>{throw error;});
 return error;
}
function check(name,args){
 const file=programOf(name,args);
 if(file&&ANKI.test(path.basename(file))&&!fakes().has(path.resolve(file).toLowerCase()))throw refuse(file,name);
}
function install(){
 const custom=require('node:util').promisify.custom;
 for(const name of ['spawn','spawnSync','execFile','execFileSync','exec','execSync']){
  const inner=childProcess[name];if(typeof inner!=='function'||inner.megulitNoRealAnki)continue;
  const guarded=function(...args){check(name,args);return inner.apply(this,args);};
  /* util.promisify(execFile / exec) keeps resolving to {stdout, stderr} */
  if(inner[custom])guarded[custom]=function(...args){check(name,args);return inner[custom].apply(this,args);};
  guarded.megulitNoRealAnki=true;childProcess[name]=guarded;
 }
}
install();
module.exports={install,check};
