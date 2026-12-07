// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* tools/bench/run.cjs (docs/perf-baseline.md) keeps working: two quick cases run in their own processes on temp roots and
   report finite timings; the page and tokenizer cases stay off without --edge / --runtime. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const run=path.join(__dirname,'..','tools','bench','run.cjs');

test('the benchmark lists every case and runs the quick ones with finite timings',()=>{
 const list=spawnSync(process.execPath,[run,'--list'],{encoding:'utf8',windowsHide:true});
 assert.equal(list.status,0,list.stderr);
 for(const name of ['service.start','page.home','learn.first-line','web.boot','web.settings-search'])assert.match(list.stdout,new RegExp('^'+name.replace('.','\\.')+'\\s','m'));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-bench-test-'));
 try{
  const json=path.join(dir,'out.json');
  const r=spawnSync(process.execPath,[run,'--only','store.open,page.history','--json',json],{encoding:'utf8',windowsHide:true,timeout:240000,env:{...process.env,MEGULIT_RELAY_BASE:'off',MEGULIT_BENCH_RUNTIME:''}});
  assert.equal(r.status,0,r.stderr);
  const {results}=JSON.parse(fs.readFileSync(json,'utf8'));
  assert.deepEqual(results.map(x=>x.name),['store.open','page.history']);
  for(const x of results){assert.equal(x.failed,undefined,x.name);for(const k of ['first','median','p95'])assert.ok(Number.isFinite(x[k])&&x[k]>=0,x.name+' '+k);}
  assert.match(results[1].note,/^500 rows/,'the history page lists the 500 newest sessions of the seeded library');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
