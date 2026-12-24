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
 t.after(()=>fs.rmSync(work,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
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
test('binding a game and showing its first line loads no system font family in the reader page', async t => {
 // A family is loaded on the first layout that uses it. The reader preloads the faces it paints once bound
 // (web/reader/font-warmup.js) before it reports ready, so the first bound frame does not load them.
 const os=require('node:os'),path=require('node:path');
 const {replay}=require('../services/cardinal/run.cjs');
 const {attachSteps}=require('../core/cardinal/timeline.cjs');
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'cardinal-font-warmup-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 const game={pid:42453,exe:path.join(work,'fixture.exe'),title:'Fixture'},text='「おはよう」と彼女は言った。';
 /* CI (#2037, busy runner): 'the bound reader drew the first line' was false. The timeline ended at a fixed 1.6 s; a reader page that
    is slow (blocked for 1.8 s in a local reproduction) draws the line after that, and no sample showed it. The timeline now waits until
    the reader's own probe shows the line drawn (20 s at most) and takes a sample there.
    The line also comes only once binding is complete (the page has had activeGame and the hook's latest state is not 'disabled'), as
    on a player's PC, where the reader is up before the game says anything. Under load a line fed while binding was still under way
    was a few times never drawn even after 20 s; the reader was traced to pass it to the page, and the cause was not found. */
 /* the page also keeps a short log of what it received (time, type, the line it carried) for the report below when the line is not drawn */
 const seen=String(()=>{window.__replayTypes=new Set();window.__replayLog=[];const t0=performance.now(),pass=window.__replayEvent;window.__replayEvent=m=>{if(m?.type)window.__replayTypes.add(m.type);
  if(m?.type==='hook'&&typeof m.replacementState==='string')window.__replayHookState=m.replacementState;
  window.__replayLog.push([Math.round(performance.now()-t0),m?.type||'(untyped)',typeof m?.hookSource==='string'?m.hookSource.slice(0,20):m?.hookSource===null?null:undefined,m?.replacementState]);
  if(window.__replayLog.length>120)window.__replayLog.shift();return pass(m);};});
 /* the marked sample carries that log and the hook state */
 const report=`()=>{const probe=window.__replayProbe;window.__replayProbe=()=>({...probe(),received:window.__replayLog,hookState:window.__replayHookState});}`;
 const bound=`async()=>{for(const end=Date.now()+20000;Date.now()<end&&!(window.__replayTypes.has('activeGame')&&window.__replayHookState&&window.__replayHookState!=='disabled');)
  await new Promise(r=>setTimeout(r,25));}`;
 const drawn=`async()=>{const text=${JSON.stringify(text)};for(const end=Date.now()+20000;Date.now()<end;){const s=window.__replayProbe?.();
  if(s&&s.hookSource===text&&(s.glyphs||[]).some(g=>g.text&&text.includes(g.text)))return;await new Promise(r=>setTimeout(r,50));}}`;
 const steps=[...attachSteps(game,0),{page:bound,pageTimeoutMs:25000},{t:400,hb:{type:'hookSource',text,sourceName:'hook',sourceCode:'',hookActive:true}},
  {page:drawn,pageTimeoutMs:25000},{page:report},{mark:'first line drawn',settle:0},{t:1600}];
 /* keep: the replay's logs stay in work (removed by t.after) so a failure can quote them */
 /* no engine is named for this game: with the hide on, the first line would be the game's own to show while MeguLit learns its places from it,
    and the reader would draw nothing. With the hide off the reader draws beside the game from the first line, the frame this test is about */
 const out=await replay({game,steps,galPreferences:{hookAutoStart:false,bindEnabled:true,maskMode:'hook',hookProfile:'read',hookHide:false},before:[seen],models:false,sampleEvery:90,fontLoads:true},{work,keep:true});
 assert.deepEqual(out.errors,[]);
 const drewLine=out.samples.some(s=>s.hookSource===text&&(s.glyphs||[]).some(g=>g.text&&text.includes(g.text)));
 /* not drawn (cause still unknown, see above): say what the page received, the hook state, what the reader showed and its last log lines */
 const diagnosis=()=>{
  const mark=out.samples.find(s=>s.mark==='first line drawn')||{},found={};
  const walk=dir=>{for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory())walk(f);else (found[e.name]??=[]).push(f);}};
  try{walk(work);}catch{}
  const tail=name=>(found[name]||[]).map(f=>fs.readFileSync(f,'utf8').trim().split(/\r?\n/).slice(-15).join('\n')).join('\n');
  return 'page received (ms, type, line, hook state):\n'+(mark.received||[]).map(r=>r.map(v=>v===undefined?'-':JSON.stringify(v)).join(' ')).join('\n')+
   '\n'+JSON.stringify({hookState:mark.hookState,shown:{hookSource:mark.hookSource,glyphs:(mark.glyphs||[]).length},
    sentToPage:out.events?.slice(-40).map(e=>e.type+'@'+Math.round(e.at)),line:out.sourceEpisodes})+
   '\nhook-events.log:\n'+tail('hook-events.log')+'\nreader-host.log:\n'+tail('reader-host.log');
 };
 assert.ok(drewLine,drewLine?'':'the bound reader drew the first line\n'+diagnosis());
 assert.equal(out.fontLoads,0,'font families loaded after the reader reported ready');
});
test('a bundled face first used during the replay is not sent over the debugger transport while the timeline runs', async t => {
 // The replay serves the page's files with Fetch.fulfillRequest; a 6 MB font held the driver and the sampler's reply.
 const os=require('node:os'),path=require('node:path');
 const {replay}=require('../services/cardinal/run.cjs');
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'cardinal-late-font-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true,maxRetries:10,retryDelay:150}));
 const steps=[{t:0,page:String(()=>{const p=document.createElement('p');p.style.fontFamily="'Noto Serif JP'";p.textContent='明朝の台詞';document.body.append(p);})},{t:900}];
 const out=await replay({game:{exe:'fixture.exe'},steps,sampleEvery:90,tailMs:200},{work});
 assert.deepEqual(out.errors,[]);
 assert.ok(out.samples.length>3,'the replay sampled the page');
 assert.deepEqual(out.lateFiles.filter(f=>/\/fonts\//.test(f.url)),[],'font files served after the timeline started');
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
 assert.ok(o.samples.some(sample => sample.mark === 'tick' && sample.hitRegions.length), 'the bound reader asked for hit regions and samples carry them');
 assert.equal(o.hitRegionOrder, 'page', 'every region message carried the page time, so samples are paired in the page order');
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
