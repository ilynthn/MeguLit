// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MeguLit hot-path benchmarks (docs/perf-baseline.md).

   node tools/bench/run.cjs                     all cases that need nothing outside the repository
   node tools/bench/run.cjs --only home,history only these cases (name prefixes)
   node tools/bench/run.cjs --runtime <dir>     also the tokenizer cases: <dir> is an installed MeguLit's runtime folder
                                                (python, reading, dictionaries are linked read-only into a temp root)
   node tools/bench/run.cjs --edge              also the page cases (headless Edge, own profile, off-screen)
   node tools/bench/run.cjs --json <file>       also write the results as JSON
   node tools/bench/run.cjs --list              list the cases

   Every case runs in its own node process on a fresh temp MEGULIT_ROOT, so "first" is a cold first call (empty module
   and file caches of the service) and later rounds are the steady state. Nothing reads or writes a real install. */
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const CASES=[...require('./cases.cjs'),...require('./web-cases.cjs'),...require('./reader-cases.cjs')];

function args(argv){const out={only:[],runtime:process.env.MEGULIT_BENCH_RUNTIME||'',edge:false,json:'',list:false,child:''};
 for(let i=0;i<argv.length;i++){const a=argv[i];
  if(a==='--only')out.only=String(argv[++i]||'').split(',').filter(Boolean);
  else if(a==='--runtime')out.runtime=path.resolve(argv[++i]||'');
  else if(a==='--edge')out.edge=true;
  else if(a==='--json')out.json=path.resolve(argv[++i]||'');
  else if(a==='--list')out.list=true;
  else if(a==='--child')out.child=argv[++i];}
 return out;}

const now=()=>Number(process.hrtime.bigint())/1e6;
const quantile=(sorted,q)=>sorted.length?sorted[Math.min(sorted.length-1,Math.floor(q*(sorted.length-1)+0.5))]:NaN;

/* one case, in this (child) process: setup, a timed first call, then rounds */
async function runChild(name,opts){
 const c=CASES.find(x=>x.name===name);if(!c)throw Error('no case '+name);
 const ctx={runtime:opts.runtime,edge:opts.edge};const state=await c.setup(ctx);
 try{
  const times=[];let note='';
  const rounds=c.rounds??10;
  for(let i=0;i<=rounds;i++){const t=now();let r=await c.run(state,i);const wall=now()-t;
   /* a case that times itself (pages: click -> settled) returns {ms, note} */
   if(r&&typeof r==='object'&&Number.isFinite(r.ms)){times.push(r.ms);r=r.note;}else times.push(wall);
   if(i===0&&r!==undefined)note=typeof r==='string'?r:JSON.stringify(r).slice(0,80);}
  const first=times[0],rest=times.slice(1).sort((a,b)=>a-b);
  return {name,title:c.title,first,median:quantile(rest,0.5),p95:quantile(rest,0.95),rounds,note,extra:state?.extra};
 }finally{await c.teardown?.(state);}
}

function wanted(c,opts){if(opts.only.length&&!opts.only.some(p=>c.name.startsWith(p)))return false;
 const needs=String(c.needs||'').split('+');if(needs.includes('runtime')&&!opts.runtime)return false;if(needs.includes('edge')&&!opts.edge)return false;return true;}

const fmt=v=>Number.isFinite(v)?(v>=100?v.toFixed(0):v>=10?v.toFixed(1):v.toFixed(2)):'—';

async function main(){
 const opts=args(process.argv.slice(2));
 if(opts.child){const result=await runChild(opts.child,opts);process.stdout.write('\n@@RESULT '+JSON.stringify(result)+'\n');return;}
 if(opts.list){for(const c of CASES)console.log(c.name.padEnd(26),(c.needs||'').padEnd(8),c.title);return;}
 const results=[];
 console.log('case'.padEnd(26),'first ms'.padStart(10),'median ms'.padStart(10),'p95 ms'.padStart(10),'  note');
 for(const c of CASES.filter(x=>wanted(x,opts))){
  const child=spawnSync(process.execPath,['--no-warnings',__filename,'--child',c.name,...(opts.runtime?['--runtime',opts.runtime]:[]),...(opts.edge?['--edge']:[])],{encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:20*60*1000,env:{...process.env,MEGULIT_RELAY_BASE:'off'}});
  const line=String(child.stdout||'').split('\n').find(l=>l.startsWith('@@RESULT '));
  if(!line){console.log(c.name.padEnd(26),'FAILED',String(child.stderr||child.error||'').trim().split('\n').slice(-3).join(' | '));results.push({name:c.name,failed:true});continue;}
  const r=JSON.parse(line.slice(9));results.push(r);
  console.log(r.name.padEnd(26),fmt(r.first).padStart(10),fmt(r.median).padStart(10),fmt(r.p95).padStart(10),' ',r.note||'');
 }
 if(opts.json){fs.writeFileSync(opts.json,JSON.stringify({node:process.version,at:new Date().toISOString(),results},null,1));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
