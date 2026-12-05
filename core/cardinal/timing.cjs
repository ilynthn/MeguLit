// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const q=(a,p)=>a.length?[...a].sort((a,b)=>a-b)[Math.min(a.length-1,Math.floor(a.length*p))]:0;
const close=(a,b)=>finite(a)&&finite(b)&&Math.abs(a-b)<.01;
/* timing.readerFrames (services/cardinal/dom-sampler.cjs): the reader's own long animation frames, [{start,end}] on the replay clock.
   One such frame is a task and the rendering after it: the screen keeps the previous frame until it ends, and a probe that was
   asked for meanwhile (probe.asked) waits behind it. readerFrameTime = the longest part of that wait spent inside one of them.
   Only one frame counts: between two frames the reader puts a new frame on screen, which has to be sampled like any other. */
const validFrames=frames=>Array.isArray(frames)&&frames.length<=4096&&frames.every((f,i)=>f&&Number.isFinite(f.start)&&Number.isFinite(f.end)&&f.end>f.start&&(!i||f.start>=frames[i-1].end));
function readerFrameTime(frames,from,to){let longest=0;for(const f of frames){if(f.start>=to)break;longest=Math.max(longest,Math.min(to,f.end)-Math.max(from,f.start));}return longest;}
/* frames: only for a caller that asks whether the harness kept up (check readerFrames); the waits are then counted without them */
function statistics(steps,probes,sampleMs,frames=[]){const late=steps.map(s=>Math.max(0,s.at-s.due)),gaps=probes.slice(1).map((s,i)=>s.at-probes[i].at-(frames.length&&finite(s.asked)&&s.asked>=probes[i].at&&s.asked<=s.at?readerFrameTime(frames,s.asked,s.at):0)),samples=gaps.map(n=>Math.max(0,n-sampleMs));return {lag:{stepP95:q(late,.95),stepMax:q(late,1),sampleP95:q(samples,.95),sampleMax:q(samples,1)},sampleGapMax:q(gaps,1)};}
const WALL_LIMIT_MS=25;
function recorder({sampleMs,now=()=>performance.now(),wallNow=()=>Date.now()}={}){const origin=now(),wallOrigin=wallNow(),steps=[],probes=[],wallChecks=[];let truncated=false;const elapsed=()=>{const at=now()-origin;if(wallChecks.length>=65536)truncated=true;else wallChecks.push({at,wallAt:wallNow()});return at;};return {origin,wallOrigin,elapsed,step(step,due){if(steps.length>=65536){truncated=true;return;}steps.push({step,due,at:elapsed()});},sample(ok){const at=elapsed();if(probes.length>=65536)truncated=true;else probes.push({at,ok:ok===true});return at;},finish(){const durationMs=elapsed();return {schema:1,source:'driver-monotonic',clock:'performance.now',sampleMs,steps,probes,durationMs,truncated,wallOrigin,wallChecks};}};}
function validProof(p){return !!(p?.schema===1&&p.source==='driver-monotonic'&&p.clock==='performance.now'&&p.reliable===true&&p.wallClock?.source==='driver-wall-checkpoints'&&p.wallClock.limitMs===WALL_LIMIT_MS&&integer(p.wallClock.checkCount)&&p.wallClock.checkCount>=4&&finite(p.wallClock.maxDriftMs)&&p.wallClock.maxDriftMs<=WALL_LIMIT_MS&&finite(p.sampleMs)&&p.sampleMs>=30&&p.sampleMs<=1000&&finite(p.maxLagMs)&&p.maxLagMs>=10&&p.maxLagMs<=5000&&finite(p.durationMs)&&p.durationMs>0&&integer(p.stepCount)&&p.stepCount>0&&p.stepCount===p.expectedStepCount&&integer(p.sampleCount)&&p.sampleCount>=4&&p.sampleCount===p.sampleAttempts&&p.sampleIntervals===p.sampleCount-1&&['firstSampleAt','lastSampleAt','sampleGapMax','stepP95','stepMax','sampleP95','sampleMax'].every(k=>finite(p[k]))&&p.lastSampleAt>p.firstSampleAt&&p.lastSampleAt<=p.durationMs&&p.firstSampleAt<=p.sampleMs+p.maxLagMs&&p.durationMs-p.lastSampleAt<=p.sampleMs+p.maxLagMs&&p.sampleGapMax>0&&p.sampleGapMax<=p.sampleMs+p.maxLagMs&&p.stepP95<=p.maxLagMs&&p.sampleP95<=p.maxLagMs&&p.stepMax>=p.stepP95&&p.sampleMax>=p.sampleP95&&p.sampleCount>=Math.ceil((p.lastSampleAt-p.firstSampleAt)/(p.sampleMs+p.maxLagMs))+1);}
/* readerFrames (off for every score that is stored or uploaded): a wait between two samples counts only the time in which the
   reader could have put something new on screen, that is without the longest animation frame of the reader inside it. A caller
   that plays a run again when the runner was late asks with it, since playing again does not shorten a frame of the reader. */
function check({steps=[],o={},rules={},readerFrames=false}={}){
 const t=o.timing,expected=steps.flatMap((s,i)=>s.t!=null?[i]:[]),proof={schema:1,source:'driver-monotonic',clock:'performance.now',reliable:false,why:'missing timing evidence',sampleMs:rules.sampleMs,maxLagMs:rules.maxLagMs,expectedStepCount:expected.length};
 const fail=why=>({...proof,reliable:false,why});
 if(!t||t.schema!==1||t.source!==proof.source||t.clock!==proof.clock||t.truncated!==false||!Array.isArray(t.steps)||!Array.isArray(t.probes)||!Array.isArray(o.samples)||!Array.isArray(o.sourceEpisodes)||!finite(t.durationMs)||t.durationMs<=0||t.sampleMs!==rules.sampleMs||!finite(t.sampleMs)||!finite(rules.maxLagMs))return fail('missing or invalid timing fields');
 if(t.steps.length!==expected.length||!t.steps.length||t.steps.some((s,i)=>!s||s.step!==expected[i]||!finite(s.at)||!finite(s.due)||s.at>=t.durationMs||s.at+.01<s.due||i>0&&(s.at<t.steps[i-1].at||s.due<t.steps[i-1].due)))return fail('invalid or missing step clock');
 if(t.probes.length<4||t.probes.some((s,i)=>!s||s.ok!==true||!finite(s.at)||s.at>t.durationMs||i>0&&s.at<=t.probes[i-1].at))return fail('invalid, failed or insufficient sample clock');
 const ticks=(o.samples||[]).filter(s=>s.mark==='tick');if(ticks.length!==t.probes.length||ticks.some((s,i)=>s.error||!close(s.at,t.probes[i].at)))return fail('sample count or clock domain mismatch');
 if(o.samples.some(s=>s.error||!finite(s.at)||s.at>t.durationMs)||o.sourceEpisodes.some(s=>!finite(s.at)||s.at>t.durationMs))return fail('observation outside measured clock');
 if(!finite(t.wallOrigin)||o.t0!==t.wallOrigin||!Array.isArray(t.wallChecks)||t.wallChecks.length<4||t.wallChecks.some((s,i)=>!s||!finite(s.at)||!finite(s.wallAt)||s.at>t.durationMs||i>0&&s.at<t.wallChecks[i-1].at))return fail('missing or invalid wall/monotonic clock evidence');
 const covered=at=>{let lo=0,hi=t.wallChecks.length;while(lo<hi){const mid=(lo+hi)>>>1;if(t.wallChecks[mid].at<at-.009)lo=mid+1;else hi=mid;}return lo<t.wallChecks.length&&close(t.wallChecks[lo].at,at);};
 if(t.wallChecks[0].at>WALL_LIMIT_MS||!close(t.wallChecks.at(-1).at,t.durationMs)||[...t.probes,...t.steps,...o.sourceEpisodes].some(s=>!covered(s.at)))return fail('wall clock checks do not cover observation clocks');
 const drift=Math.max(...t.wallChecks.map(s=>Math.abs(s.wallAt-t.wallOrigin-s.at)));if(drift>WALL_LIMIT_MS)return fail('wall clock changed during replay');
 proof.wallClock={source:'driver-wall-checkpoints',limitMs:WALL_LIMIT_MS,checkCount:t.wallChecks.length,maxDriftMs:drift};
 const measured=statistics(t.steps,t.probes,t.sampleMs);if(!o.lag||Object.keys(measured.lag).some(k=>!close(o.lag[k],measured.lag[k])))return fail('invalid or inconsistent lag summary');
 if(readerFrames&&validFrames(t.readerFrames)){const own=statistics(t.steps,t.probes,t.sampleMs,t.readerFrames);measured.lag=own.lag;measured.sampleGapMax=own.sampleGapMax;}
 Object.assign(proof,measured.lag,{durationMs:t.durationMs,stepCount:t.steps.length,sampleAttempts:t.probes.length,sampleCount:ticks.length,sampleIntervals:t.probes.length-1,firstSampleAt:t.probes[0].at,lastSampleAt:t.probes.at(-1).at,sampleGapMax:measured.sampleGapMax,reliable:true,why:''});
 return validProof(proof)?proof:fail('slow or insufficient sampling coverage');
}
module.exports={recorder,statistics,check,validProof,readerFrameTime,WALL_LIMIT_MS};
