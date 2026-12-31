// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* How much memory a piece of work takes (2026-12-31, task 1225 row 51): the process's resident memory before it, after it and at
   its highest while it ran, plus the JS heap before and after. The highest value is sampled from a worker thread, so a step that
   blocks the main thread (a parse, a decompression) is still seen. A process's resident memory is shared by its threads, so the
   worker reads the same number the main thread would.
     const {measure,line}=require('./memory-meter.cjs');
     const result=await measure(async()=>{ ...the work... });
     console.log(line(result)); // memory MB before 48.2 after 61.0 peak 302.7 heap 5.1 7.9 ms 412
   From the command line, a file whose export is that function:
     node validation/helpers/memory-meter.cjs <file.cjs> */
const {Worker}=require('node:worker_threads');

const SAMPLER=`const {workerData,parentPort}=require('node:worker_threads');
const peak=new Float64Array(workerData.shared),stop=new Int32Array(workerData.stop);
const look=()=>{const rss=process.memoryUsage.rss();if(rss>peak[0])peak[0]=rss;};
parentPort.postMessage('ready');
(function loop(){look();if(Atomics.load(stop,0))return parentPort.postMessage('done');setTimeout(loop,workerData.every);})();`;

async function measure(work,{every=2}={}){
 global.gc?.();
 const shared=new SharedArrayBuffer(8),stop=new SharedArrayBuffer(4),peak=new Float64Array(shared);
 const before=process.memoryUsage();peak[0]=before.rss;
 const worker=new Worker(SAMPLER,{eval:true,workerData:{shared,stop,every}});
 await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});
 const started=performance.now();let result,failure;
 try{result=await work();}catch(error){failure=error;}
 const ms=performance.now()-started,after=process.memoryUsage();
 Atomics.store(new Int32Array(stop),0,1);
 await new Promise(resolve=>{worker.once('message',resolve);worker.once('exit',resolve);});
 await worker.terminate();
 const highest=Math.max(peak[0],after.rss);
 if(failure)throw Object.assign(failure,{memory:{before:before.rss,after:after.rss,peak:highest}});
 return {before:before.rss,after:after.rss,peak:highest,heapBefore:before.heapUsed,heapAfter:after.heapUsed,ms,result};
}
const mb=n=>(n/1048576).toFixed(1);
/* one line of numbers, in MB, and the time in ms */
const line=r=>`memory MB before ${mb(r.before)} after ${mb(r.after)} peak ${mb(r.peak)} heap ${mb(r.heapBefore)} ${mb(r.heapAfter)} ms ${Math.round(r.ms)}`;

module.exports={measure,line};

if(require.main===module){
 const file=process.argv[2];
 if(!file){console.error('usage: node validation/helpers/memory-meter.cjs <file.cjs>');process.exit(2);}
 const work=require(require('node:path').resolve(file));
 measure(typeof work==='function'?work:work.default).then(r=>console.log(line(r)),error=>{console.error(error.message);if(error.memory)console.log(line({...error.memory,heapBefore:0,heapAfter:0,ms:0}));process.exit(1);});
}
