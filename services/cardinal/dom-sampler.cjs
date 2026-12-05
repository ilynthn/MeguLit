// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {Worker, parentPort, workerData} = require('node:worker_threads');
const {Conn} = require('./cdp.cjs');

// The runtime delivers the tape on the driver thread. Synchronous game binding
// or database work there must not prevent observing what Edge is displaying.
async function observe() {
 const c = new Conn(workerData.url);
 await c.ready;
 let timer, running = false, stopped = false, origin;
 function close() { c.close(); parentPort.postMessage('stopped'); parentPort.close(); }
 async function probe() {
  running = true;
  const start = performance.now();
  let value;
  try {
   const result = await c.send('Runtime.evaluate', {
    expression:workerData.diag?'(()=>{const a=performance.now(),v=window.__replayProbe();v.__d=[performance.timeOrigin+a,performance.now()-a];return v;})()':'window.__replayProbe()', returnByValue:true
   });
   if (!result.exceptionDetails) value = result.result?.value;
  } catch { /* a failed attempt still counts against the timing proof */ }
  const end = performance.now();
  parentPort.postMessage({at:end-origin, wallAt:Date.now(), value, askedAt:performance.timeOrigin+start, gotAt:performance.timeOrigin+end});
  running = false;
  if (stopped) close();
  else timer = setTimeout(probe, Math.max(0, start + workerData.interval - end));
 }
 parentPort.on('message', message => {
  if (message === 'stop') {
   stopped = true;
   clearTimeout(timer);
   if (!running) close();
  } else {
   origin = message.origin;
   void probe();
  }
 });
 parentPort.postMessage('ready');
}

async function connect(url, interval, diag) {
 const worker = new Worker(__filename, {workerData:{url, interval, diag:!!diag}});
 const ready = Promise.withResolvers(), done = Promise.withResolvers(), probes = [], checks = [];
 let receive, truncated = false;
 done.promise.catch(() => {}); // also observed by stop() if the worker fails mid-tape
 worker.on('message', message => {
  if (message === 'ready') ready.resolve();
  else if (message === 'stopped') done.resolve();
  else receive(message);
 });
 worker.on('error', error => { ready.reject(error); done.reject(error); });
 worker.on('exit', code => {
  const error = Error('DOM sampler exited with code ' + code);
  ready.reject(error);
  done.reject(error); // a normal stop has already acknowledged its last probe
 });
 try { await ready.promise; } catch (error) { await worker.terminate(); throw error; }
 return {
  start(origin, samples, sent) {
   let next = 0, hits = [];
   receive = ({at, wallAt, value, askedAt, gotAt}) => {
    if (diag) { (diag.probes ||= []).push([askedAt, gotAt, value?.__d?.[0], value?.__d?.[1], performance.timeOrigin+performance.now(), value ? JSON.stringify(value).length : 0]); if (value) delete value.__d; }
    // Match the native hit regions at observation time, even if the runtime
    // advanced before this worker message could be delivered to the driver.
    while (next < sent.length && sent[next].at <= origin + at) {
     const {m} = sent[next++];
     if (m.type === 'hitRegions') hits = m.regions || [];
    }
    if (probes.length < 65536) {
     probes.push({at, ok:!!value && typeof value === 'object' && !Array.isArray(value) && !value.error});
     checks.push({at, wallAt});
    } else truncated = true;
    if (value) samples.push({...value, mark:'tick', watch:true, at, hitRegions:hits, src:value.hookSource});
   };
   worker.postMessage({origin});
  },
  stop() { worker.postMessage('stop'); return done.promise; },
  addEvidence(timing) {
   // Worker threads share process performance.timeOrigin. These wall/monotonic
   // pairs were captured when the DOM replies arrived, alongside the samples.
   const combined = timing.wallChecks.concat(checks).sort((a,b) => a.at-b.at);
   timing.truncated ||= truncated || combined.length > 65536;
   timing.wallChecks = combined.slice(0,65536);
   timing.probes = probes;
  },
  close() { return worker.terminate(); }
 };
}

if (require.main === module && parentPort) observe().catch(error => { throw error; });
module.exports = {connect};
