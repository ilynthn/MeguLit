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
  let value, pageAt;
  try {
   // pageAt: the page's own clock when the probe ran (see pairHitRegions)
   const result = await c.send('Runtime.evaluate', {
    expression:'({value:window.__replayProbe(),pageAt:performance.timeOrigin+performance.now()})', returnByValue:true
   });
   if (!result.exceptionDetails) ({value, pageAt} = result.result?.value || {});
  } catch { /* a failed attempt still counts against the timing proof */ }
  const end = performance.now();
  parentPort.postMessage({at:end-origin, wallAt:Date.now(), value, pageAt});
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

async function connect(url, interval) {
 const worker = new Worker(__filename, {workerData:{url, interval}});
 const ready = Promise.withResolvers(), done = Promise.withResolvers(), probes = [], checks = [], ticks = [];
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
   receive = ({at, wallAt, value, pageAt}) => {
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
    if (value) {
     const sample = {...value, mark:'tick', watch:true, at, hitRegions:hits, src:value.hookSource};
     samples.push(sample);ticks.push({sample, pageAt});
    }
   };
   worker.postMessage({origin});
  },
  stop() { worker.postMessage('stop'); return done.promise; },
  // After the last probe, once the driver thread has read every message the page sent.
  pairHitRegions(sent) { return pairHitRegions(ticks, sent); },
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

// The driver thread stamps a hit-region message when it reads it. Busy with the service work of the tape it reads it late,
// and a sample taken meanwhile on the sampler thread was paired with the regions before it (check 10 then saw drawn
// Japanese outside every region). On the page's own clock the order is known: a sample gets the last regions the page had
// asked for (sent[].pageAt) when its probe ran (ticks[].pageAt). Without the page clock on every one of them the pairing by
// arrival stays. -> whether the page order was used
function pairHitRegions(ticks, sent) {
 const regions = sent.filter(x => x.m?.type === 'hitRegions');
 if (!regions.every(x => Number.isFinite(x.pageAt)) || !ticks.every(tick => Number.isFinite(tick.pageAt))) return false;
 let next = 0, hits = null;
 for (const tick of ticks) {
  while (next < regions.length && regions[next].pageAt <= tick.pageAt) hits = regions[next++].m.regions || [];
  tick.sample.hitRegions = hits || [];
 }
 return true;
}

if (require.main === module && parentPort) observe().catch(error => { throw error; });
module.exports = {connect, pairHitRegions};
