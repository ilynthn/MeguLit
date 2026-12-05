// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),Timing=require('../core/cardinal/timing.cjs'),{instrument}=require('./helpers/cardinal-timing.cjs');
const rules={sampleMs:90,maxLagMs:80},steps=[{t:1000}];
const output=(times=[0,90,180,270])=>instrument(steps,{samples:times.map(at=>({at,mark:'tick'})),sourceEpisodes:[]});
test('a measured monotonic sampling proof requires explicit counts, lag and a common DOM clock',()=>{
 const o=output(),p=Timing.check({steps,o,rules});assert.equal(p.reliable,true);assert.equal(p.sampleCount,4);assert.equal(p.sampleIntervals,3);assert.equal(Timing.validProof(p),true);
 for(const mutate of [o=>delete o.lag,o=>o.lag.stepP95='not-a-number',o=>o.lag.sampleP95=null,o=>o.lag.stepMax=Infinity,o=>o.lag.sampleMax=-1,o=>delete o.timing,o=>o.timing.clock='Date.now',o=>o.timing.truncated=true,o=>o.timing.steps=[],o=>o.timing.steps[0].step=3,o=>o.timing.steps[0].at=NaN,o=>o.timing.probes[0].ok=false,o=>o.timing.probes[1].at=o.timing.probes[0].at,o=>o.timing.probes[0].at=-1,o=>o.samples.pop(),o=>o.samples[0].at=1795253075191,o=>o.samples[0].error='probe failed',o=>o.sourceEpisodes=[{at:999999}]]){const bad=structuredClone(o);mutate(bad);assert.equal(Timing.check({steps,o:bad,rules}).reliable,false);}
 for(const count of [0,1,2,3]){const bad=output(Array.from({length:count},(_,i)=>i*90));assert.equal(Timing.check({steps,o:bad,rules}).reliable,false);}
});
test('slow steps, slow sampling, long isolated gaps and missing beginning/end coverage stay unreliable',()=>{
 const slowSteps=output(Array.from({length:61},(_,i)=>i*90));slowSteps.timing.steps[0].at=5000;slowSteps.lag=Timing.statistics(slowSteps.timing.steps,slowSteps.timing.probes,90).lag;assert.equal(slowSteps.lag.stepP95,5000);assert.equal(Timing.check({steps,o:slowSteps,rules}).reliable,false);
 const slow=output([0,5090,10180,15270]);assert.equal(slow.lag.sampleP95,5000);assert.equal(Timing.check({steps,o:slow,rules}).reliable,false);
 const times=Array.from({length:41},(_,i)=>i*90+(i>20?5000:0)),gap=output(times);assert.equal(gap.lag.sampleP95,0);assert.equal(gap.lag.sampleMax,5000);assert.equal(Timing.check({steps,o:gap,rules}).reliable,false);
 assert.equal(Timing.check({steps,o:output([500,590,680,770]),rules}).reliable,false);const tail=output();tail.timing.durationMs+=500;assert.equal(Timing.check({steps,o:tail,rules}).reliable,false);
});
test('pending timing proof validation does not accept legacy or incomplete boolean-only summaries',()=>{
 const p=Timing.check({steps,o:output(),rules});for(const change of [p=>delete p.sampleAttempts,p=>p.sampleCount=3,p=>p.sampleIntervals=1,p=>p.stepCount=0,p=>p.expectedStepCount=4,p=>p.stepP95=5000,p=>p.sampleP95='0',p=>p.sampleGapMax=1000,p=>p.durationMs=NaN]){const bad=structuredClone(p);change(bad);assert.equal(Timing.validProof(bad),false);}
 assert.equal(Timing.validProof({reliable:true}),false);
});
test('binding a recorded game updates the reader fonts without looking up its old PID on the host', async t => {
 const os=require('node:os'),path=require('node:path');
 const {replay}=require('../services/cardinal/run.cjs');
 const {attachSteps}=require('../core/cardinal/timeline.cjs');
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'cardinal-font-process-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const preload=path.join(work,'process-lookup.cjs'),marker=path.join(work,'unexpected-lookup');
 const game={pid:42452,exe:path.join(work,'fixture.exe'),title:'Fixture'};
 fs.writeFileSync(preload,`const cp=require('node:child_process'),execFile=cp.execFile;
 cp.execFile=function(file,args,...rest){
  if(file==='powershell.exe' && args.some(a=>a.includes('Get-Process -Id ${game.pid} '))){
   require('node:fs').writeFileSync(${JSON.stringify(marker)},'lookup');
   queueMicrotask(()=>rest.at(-1)(null,''));
   return;
  }
  return execFile.call(this,file,args,...rest);
 };`);
 const out=await replay({game,steps:attachSteps(game,0),models:false},{
  work,env:{NODE_OPTIONS:'--require '+JSON.stringify(preload.replaceAll('\\','/'))}
 });
 assert.deepEqual(out.errors,[]);
 assert.ok(out.events.some(e=>e.type==='fonts'),'the reader reported its font selection at bind');
 assert.equal(fs.existsSync(marker),false,'recorded PIDs must not resolve to processes on this host');
});
test('a real replay observes interim dialogue and failed DOM probes while its service thread is busy', async () => {
 const path=require('node:path'), os=require('node:os');
 const {replay}=require('../services/cardinal/run.cjs');
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'cardinal-observer-'));
 try {
  // Make the service thread busy just after the DOM has scheduled its changes.
  const preload=path.join(work,'block-driver.cjs');
  const timingPath=require.resolve('../core/cardinal/timing.cjs');
  fs.writeFileSync(preload,`if(require('node:worker_threads').isMainThread) {
   const timing=require(${JSON.stringify(timingPath)}), original=timing.recorder;
   timing.recorder=options=>{
    const clock=original(options), step=clock.step;
    clock.step=(index,due)=>{step(index,due);if(index===1)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1800);};
    return clock;
   };
  }`);
  const steps=[{t:0,page:String(()=>{
   const line=document.createElement('p');
   document.body.append(line);
   const read=window.__replayProbe;
   window.__replayProbe=()=>{
    if(line.textContent==='失敗')throw Error('fixture probe failed');
    return {...read(),observedLine:line.textContent};
   };
   setTimeout(()=>{line.textContent='途中の台詞';},180);
   setTimeout(()=>{line.textContent='失敗';},900);
   setTimeout(()=>{line.textContent='最終行';},1450);
  })},{t:10},{t:2000}];
  const env={NODE_OPTIONS:[process.env.NODE_OPTIONS,'--require "'+preload.replaceAll('\\','/')+'"'].filter(Boolean).join(' ')};
  const o=await replay({game:{exe:'fixture.exe'},steps,sampleEvery:90,tailMs:250},{work,env});
  assert.deepEqual(o.errors,[]);
  const ticks=o.samples.filter(s=>s.mark==='tick');
  assert.ok(ticks.some(s=>s.observedLine==='途中の台詞'),'dialogue visible only while the service thread was busy');
  assert.ok(ticks.some(s=>s.observedLine==='最終行'),'dialogue visible after the stall');
  assert.ok(o.timing.probes.some(s=>!s.ok),'the failed DOM observation stays in the timing proof');
  assert.deepEqual(ticks.map(s=>s.at),o.timing.probes.filter(s=>s.ok).map(s=>s.at));
  assert.equal(Timing.check({steps,o,rules}).reliable,false);
 } finally { fs.rmSync(work,{recursive:true,force:true}); }
});

test('a probe that waited behind one frame of the reader is not a late harness, and the stored proof still counts the wait', () => {
 // A 90 ms tick. The probe asked for at 360 is answered at 500: the reader was in one animation frame from 365 to 495.
 const waited = frames => {
  const o = output([0, 90, 180, 270, 500, 590, 680]);
  o.timing.probes.forEach((probe, i, all) => { probe.asked = i ? all[i - 1].at + 90 : 0; });
  if (frames) o.timing.readerFrames = frames;
  return o;
 };
 const one = waited([{start:365, end:495}]);
 const stored = Timing.check({steps, o:one, rules});
 assert.equal(stored.reliable, false, 'a score that is stored or uploaded counts the whole 230 ms');
 const harness = Timing.check({steps, o:one, rules, readerFrames:true});
 assert.equal(harness.reliable, true);
 assert.equal(harness.sampleGapMax, 100, '230 ms between the samples, 130 ms of it behind the frame');
 assert.equal(Timing.validProof(harness), true);

 const late = o => Timing.check({steps, o, rules, readerFrames:true}).reliable === false;
 assert.ok(late(waited(null)), 'no frame reported by the reader');
 assert.ok(late(waited([{start:275, end:355}])), 'a frame that ended before the probe was asked for kept nothing waiting');
 assert.ok(late(waited([{start:365, end:400}])), 'a 35 ms frame leaves 195 ms');
 assert.ok(late(waited([{start:362, end:412}, {start:418, end:470}])), 'between two frames the reader showed a frame nobody sampled: only the longer one counts, 178 ms are left');
 for (const broken of [[{start:495, end:365}], [{start:365, end:NaN}], [{start:400, end:495}, {start:365, end:420}], [null], 'frames']) {
  assert.ok(late(waited(broken)), 'malformed frames are no evidence: ' + JSON.stringify(broken));
 }
 const unasked = waited([{start:365, end:495}]);
 for (const probe of unasked.timing.probes) delete probe.asked;
 assert.ok(late(unasked), 'a probe with no request time cannot have waited behind a frame');
 const slowRunner = output([0, 90, 180, 270, 700, 790, 880]);
 slowRunner.timing.probes.forEach((probe, i, all) => { probe.asked = i ? all[i - 1].at + 90 : 0; });
 slowRunner.timing.readerFrames = [{start:365, end:495}];
 assert.ok(late(slowRunner), 'a 430 ms wait with a 130 ms frame in it is still a late harness');
});

test('reader frames are placed on the replay clock no more precisely than the probes pin the two clocks together', () => {
 const {onReplayClock} = require('../services/cardinal/dom-sampler.cjs');
 // The page clock is ahead of the replay clock by some amount between 1000 and 1004 ms.
 assert.deepEqual(onReplayClock([[1500, 1700], [1100, 1103], [1900, 2100]], 1000, 1004),
  [{start:500, end:696}, {start:900, end:1096}], 'each end moves inward by the 2 ms that are not known; a 3 ms frame is gone');
 assert.deepEqual(onReplayClock([[1500, 1700]], 1004, 1000), [], 'probes that contradict each other pin nothing');
 assert.deepEqual(onReplayClock([[1500, 1700]], -Infinity, Infinity), [], 'no probe carried the page clock');
 assert.deepEqual(onReplayClock([[1500, NaN], 'frame', [1500, 1700]], 1000, 1000), [{start:500, end:700}]);
});

test('a real replay reports the frame of the reader that kept a probe waiting', async () => {
 const path = require('node:path'), os = require('node:os');
 const {replay} = require('../services/cardinal/run.cjs');
 const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cardinal-reader-frame-'));
 try {
  // One task of the page keeps its main thread for 320 ms, like a menu built by many modules at once.
  const steps = [{t:0, page:String(() => {
   setTimeout(() => {
    document.body.append(document.createElement('p'));
    const until = performance.now() + 320;
    while (performance.now() < until);
   }, 400);
  })}, {t:10}, {t:1600}];
  const o = await replay({game:{exe:'fixture.exe'}, steps, sampleEvery:90, tailMs:250}, {work});
  assert.deepEqual(o.errors, []);
  const probes = o.timing.probes;
  let waited = 1;
  for (let i = 2; i < probes.length; i++) if (probes[i].at - probes[i - 1].at > probes[waited].at - probes[waited - 1].at) waited = i;
  const wait = probes[waited].at - probes[waited - 1].at;
  assert.ok(wait >= 320, 'the probe waited for the task: ' + wait + ' ms');
  assert.equal(Timing.check({steps, o, rules}).reliable, false, 'the stored proof counts the wait');
  assert.ok(Array.isArray(o.timing.readerFrames) && o.timing.readerFrames.length, 'the replay recorded the frames of the reader');
  const behind = Timing.readerFrameTime(o.timing.readerFrames, probes[waited].asked, probes[waited].at);
  assert.ok(behind >= 230, 'the reader reported the frame the probe waited behind: ' + behind + ' of ' + wait + ' ms, frames ' + JSON.stringify(o.timing.readerFrames));
  assert.ok(wait - behind <= rules.sampleMs + rules.maxLagMs, 'outside that frame the harness was on time: ' + (wait - behind) + ' ms');
  assert.ok(o.samples.every(sample => !('clock' in sample)), 'the page clock stays out of the samples the checks read');
 } finally { fs.rmSync(work, {recursive:true, force:true}); }
});

test('a sample is paired with the hit regions the page had asked for when its probe ran', () => {
 const {pairHitRegions} = require('../services/cardinal/dom-sampler.cjs');
 const region = x => [{x, y:0, width:10, height:10}];
 const ticksAt = times => times.map(pageAt => ({pageAt, sample:{hitRegions:region(9)}}));
 // The page asked for the first regions at 100 and for the second at 300 (its clock). The driver thread was busy and read
 // the second ones at 5900 (replay clock), after the sample whose probe ran at 320 had arrived from the sampler thread.
 const sent = [
  {at:5000, pageAt:100, m:{type:'hitRegions', regions:region(1)}},
  {at:5900, pageAt:300, m:{type:'hitRegions', regions:region(2)}},
  {at:5950, m:{type:'layout'}}
 ];
 const ticks = ticksAt([50, 150, 320, 400]);
 assert.equal(pairHitRegions(ticks, sent), true);
 assert.deepEqual(ticks.map(tick => tick.sample.hitRegions), [[], region(1), region(2), region(2)]);

 // Without the page clock on every message and every sample, the pairing by arrival is left as it is.
 const unstamped = ticksAt([50, 150]);
 assert.equal(pairHitRegions(unstamped, [{at:5000, m:{type:'hitRegions', regions:region(1)}}]), false);
 assert.deepEqual(unstamped.map(tick => tick.sample.hitRegions), [region(9), region(9)]);
 const noClock = [{sample:{hitRegions:region(9)}}];
 assert.equal(pairHitRegions(noClock, sent), false);
 assert.deepEqual(noClock[0].sample.hitRegions, region(9));
});

test('a real replay stamps the hit regions of a bound game with the time the page asked for them', async t => {
 const os = require('node:os'), path = require('node:path');
 const {replay} = require('../services/cardinal/run.cjs');
 const {attachSteps} = require('../core/cardinal/timeline.cjs');
 const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cardinal-hit-order-'));
 t.after(() => fs.rmSync(work, {recursive:true, force:true}));
 const game = {pid:42452, exe:path.join(work, 'fixture.exe'), title:'Fixture'};
 const o = await replay({game, steps:[...attachSteps(game, 0), {t:1500}], models:false, sampleEvery:90, tailMs:250}, {work});
 assert.deepEqual(o.errors, []);
 const withRegions = o.samples.filter(sample => sample.mark === 'tick' && sample.hitRegions.length);
 assert.ok(withRegions.length, 'the bound reader asked for hit regions and samples carry them');
 assert.equal(o.hitRegionOrder, 'page', 'every region message carried the page time, so samples are paired in the page order');
});

test('wall-clock jumps cannot mix native log offsets with monotonic DOM or survive pending retry',()=>{
 const normal=output(),good=Timing.check({steps,o:normal,rules});assert.equal(good.reliable,true);
 for(const mutate of [o=>delete o.timing.wallChecks,o=>delete o.timing.wallOrigin,o=>o.t0++,o=>o.timing.wallChecks[1].wallAt+=5000,o=>o.timing.wallChecks[1].wallAt-=5000,o=>o.timing.wallChecks[1].wallAt='1',o=>o.timing.wallChecks.pop(),o=>o.timing.wallChecks=o.timing.wallChecks.filter(c=>c.at!==90)]){const bad=structuredClone(normal);mutate(bad);assert.equal(Timing.check({steps,o:bad,rules}).reliable,false);}
 const old=structuredClone(good);delete old.wallClock;assert.equal(Timing.validProof(old),false);old.wallClock={...good.wallClock,maxDriftMs:5000};assert.equal(Timing.validProof(old),false);
 let mono=0,wall=100000;const r=Timing.recorder({sampleMs:90,now:()=>mono,wallNow:()=>wall}),raw={samples:[],sourceEpisodes:[],t0:r.wallOrigin};r.step(0,0);
 for(let i=0;i<4;i++){mono=i*90;wall=100000+mono+(i===1?5000:0);const at=r.sample(true);raw.samples.push({at,mark:'tick'});}mono+=90;wall=100000+mono;raw.timing=r.finish();raw.lag=Timing.statistics(raw.timing.steps,raw.timing.probes,90).lag;
 assert.equal(raw.timing.wallChecks.at(-1).wallAt-raw.t0,raw.timing.durationMs,'clock recovered before finish');assert.match(Timing.check({steps,o:raw,rules}).why,/wall clock changed/);
});

test('actual driver bridge timestamps and event/choice normalization use the same monotonic origin',()=>{
 const source=fs.readFileSync(require.resolve('../services/cardinal/driver.cjs'),'utf8'),start=source.indexOf('function fakeProc(name)'),end=source.indexOf("const gwb=fakeProc",start),body=source.slice(start,end);
 const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');let clock=1200;const factory=new Function('EventEmitter','PassThrough','stamp',body+'return fakeProc;')(EventEmitter,PassThrough,()=>clock),p=factory('bridge');p.stdin.write(JSON.stringify({type:'disable'})+'\n');assert.equal(p.sent[0].at,1200);clock=1250;p.stdin.write(JSON.stringify({type:'enable'})+'\n');assert.equal(p.sent[1].at,1250);
 assert.doesNotMatch(body,/Date.now/);assert.match(source,/events.push\(\{at:stamp\(\)/);assert.match(source,/offers.push\(\{at:stamp\(\)/);assert.match(source,/offers.at\(-1\).until=stamp\(\)/);assert.match(source,/t0=timing.origin;out.t0=timing.wallOrigin/);assert.deepEqual(p.sent.map(x=>x.at-1200),[0,50]);
});
