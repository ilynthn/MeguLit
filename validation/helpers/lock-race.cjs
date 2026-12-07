// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Harness for the lock race tests (validation/lock-claim.test.cjs, validation/game-copies.test.cjs).

   workers(n, body) starts n node processes that stay alive between rounds, so a lock a worker won is held by a live process (a winner
   that exits makes its lock legitimately dead, and the next taker may take it over: that is not a race). Every round the parent sends
   {..., worker} to all of them at once and gets back what body returned. In the workers half the fs calls first busy-wait a random
   0-400 µs, so the steps of the processes interleave differently in every round (Windows timers are too coarse for sleeping). */
const {spawn,spawnSync}=require('node:child_process'),readline=require('node:readline');

const JITTER=`(()=>{const fs=require('node:fs');let s=(process.pid*2654435761)>>>0||1;const r=()=>{s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;return s/4294967296;};
 for(const k of ['statSync','lstatSync','readFileSync','writeFileSync','linkSync','unlinkSync','mkdirSync','rmdirSync','rmSync','openSync','closeSync','renameSync']){const o=fs[k];
  fs[k]=function(...a){if(r()<0.5){const until=process.hrtime.bigint()+BigInt(Math.floor(r()*400000));while(process.hrtime.bigint()<until);}return o.apply(this,a);};}})();`;

function workers(n,body){
 const code=JITTER+`const run=(${body});require('node:readline').createInterface({input:process.stdin}).on('line',async l=>{let out;
  try{out=await run(JSON.parse(l));}catch(e){out={error:String((e&&(e.code||e.message))||e),stack:String(e&&e.stack).split('\\n').slice(0,4).join(' / ')};}process.stdout.write(JSON.stringify(out===undefined?null:out)+'\\n');});`;
 const ps=Array.from({length:n},()=>{const c=spawn(process.execPath,['-e',code],{stdio:['pipe','pipe','inherit'],windowsHide:true});
  const q=[];readline.createInterface({input:c.stdout}).on('line',l=>{const f=q.shift();if(f)f(JSON.parse(l));});return {c,q};});
 return {round:arg=>Promise.all(ps.map((p,worker)=>new Promise(res=>{p.q.push(res);p.c.stdin.write(JSON.stringify({...arg,worker})+'\n');}))),
  close:()=>{for(const p of ps){try{p.c.stdin.end();}catch{}try{p.c.kill();}catch{}}}};}

/* A pid that is not running now (a process that has exited and whose pid nobody has taken again yet). */
function deadPid(){for(;;){const pid=spawnSync(process.execPath,['-e','0'],{windowsHide:true}).pid;if(!running(pid))return pid;}}
/* CI runs the quick count (still red on the old code every time, see PR #2052); MEGULIT_STRESS=1 runs the full stress count. */
const rounds=(quick,full)=>process.env.MEGULIT_STRESS==='1'?full:quick;
const running=pid=>{try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}};

module.exports={workers,deadPid,running,rounds};
