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
  let value, clock;
  try {
   const result = await c.send('Runtime.evaluate', {
    expression:'({value:window.__replayProbe(),clock:window.__replayClock?.()})', returnByValue:true
   });
   if (!result.exceptionDetails) ({value, clock} = result.result?.value || {});
  } catch { /* a failed attempt still counts against the timing proof */ }
  const end = performance.now();
  parentPort.postMessage({asked:start-origin, at:end-origin, wallAt:Date.now(), value, clock});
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
 const ready = Promise.withResolvers(), done = Promise.withResolvers(), probes = [], checks = [], frames = [], ticks = [];
 // The page's clock against the replay clock: a probe ran after it was asked for and before its reply arrived.
 let early = -Infinity, late = Infinity;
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
   receive = ({asked, at, wallAt, value, clock}) => {
    if (Number.isFinite(clock?.at) && Array.isArray(clock.frames)) {
     early = Math.max(early, clock.at - at);
     late = Math.min(late, clock.at - asked);
     if (frames.length < 4096) frames.push(...clock.frames);
    }
    // Match the native hit regions at observation time, even if the runtime
    // advanced before this worker message could be delivered to the driver.
    while (next < sent.length && sent[next].at <= origin + at) {
     const {m} = sent[next++];
     if (m.type === 'hitRegions') hits = m.regions || [];
    }
    if (probes.length < 65536) {
     probes.push({asked, at, ok:!!value && typeof value === 'object' && !Array.isArray(value) && !value.error});
     checks.push({at, wallAt});
    } else truncated = true;
    if (value) {
     const sample = {...value, mark:'tick', watch:true, at, hitRegions:hits, src:value.hookSource};
     samples.push(sample);
     ticks.push({sample, pageAt:clock?.at});
    }
   };
   worker.postMessage({origin});
  },
  stop() { worker.postMessage('stop'); return done.promise; },
  // After the last probe, when the driver thread has read every message the page sent.
  pairHitRegions(sent) { return pairHitRegions(ticks, sent); },
  addEvidence(timing) {
   // Worker threads share process performance.timeOrigin. These wall/monotonic
   // pairs were captured when the DOM replies arrived, alongside the samples.
   const combined = timing.wallChecks.concat(checks).sort((a,b) => a.at-b.at);
   timing.truncated ||= truncated || combined.length > 65536;
   timing.wallChecks = combined.slice(0,65536);
   timing.probes = probes;
   timing.readerFrames = onReplayClock(frames, early, late);
  },
  close() { return worker.terminate(); }
 };
}

// The driver thread stamps a hit-region message when it reads it. Busy with the service work of the tape it reads it late,
// and a sample taken meanwhile on the sampler thread was paired with the regions before it. On the page's own clock the order
// is known: a sample gets the last regions the page had asked for (sent[].pageAt) when its probe ran (ticks[].pageAt).
// Without the page clock on every one of them the pairing by arrival stays.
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

// -> [{start, end}] on the replay clock, each shortened by what is not known about the offset between the two clocks
function onReplayClock(frames, early, late) {
 if (!(early <= late)) return [];
 const shift = (early + late) / 2, slack = (late - early) / 2, out = [];
 for (const frame of frames) {
  if (!Array.isArray(frame) || !Number.isFinite(frame[0]) || !Number.isFinite(frame[1])) continue;
  const start = frame[0] - shift + slack, end = frame[1] - shift - slack;
  if (end > start) out.push({start, end});
 }
 return out.sort((a, b) => a.start - b.start);
}

if (require.main === module && parentPort) observe().catch(error => { throw error; });
module.exports = {connect, onReplayClock, pairHitRegions};
