// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
/* #2832: MeguLit disconnected while playing and the voice never finished loading. The logs of that computer: no memory left for hours, the
   local model loaded four times for one line ("advice gpu", then failed to load), AivisSpeech started again and again for three minutes
   each, the voice separation failing for every line. What is asserted is which programs MeguLit starts. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-memory-'));test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
let Memory={_reset(){},HOLD_MS:60000};try{Memory=require('../core/memory-pressure.cjs');}catch{}
test.beforeEach(()=>Memory._reset());
const later=(t,ms)=>{const real=Date.now;t.mock.method(Date,'now',()=>real()+ms);};
const GB=1024,A=require('../core/hardware-advisor.cjs'),{LocalLlm}=require('../core/local-llm.cjs');
const models=[{id:'galtransl4b',size:2.8}];
const pc=commitFreeMB=>({gpus:[{name:'Test GPU',vendor:'nvidia',vramMB:12*GB,freeVramMB:10*GB,integrated:false}],ramMB:32*GB,freeRamMB:18*GB,commitFreeMB,freeDiskMB:200*GB});
function llm({commit,accept=()=>false}){
 const starts=[];let live=false,s;
 s=new LocalLlm({root,models:{status:()=>({models:[{id:'galtransl4b',file:'g.gguf',installed:true}]}),file:()=>path.join(root,'none.gguf')},fetchImpl:async()=>({ok:live&&!!s.server&&!s.server.exited}),
  advise:(id,o)=>A.serverArgs(id,{...o,file:undefined,sizeMB:2900,models,detectNow:async()=>pc(commit.free)}),
  spawnImpl:(exe,args)=>{const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr=new EventEmitter();c.kill=()=>setImmediate(()=>c.emit('exit',0));const ngl=Number(args[args.indexOf('-ngl')+1]);starts.push(ngl);if(accept(ngl))live=true;else setImmediate(()=>c.emit('exit',1));return c;}});
 s.exe=()=>'llama-server.exe';const line=options=>s.ensure({provider:'sakura',baseUrl:'http://127.0.0.1:8080/v1'},options).then(()=>'ready',e=>e.message);
 return {starts,line,s};
}

test('the local model is not started when Windows has no memory left to promise, however empty the graphics card is',async t=>{
 const commit={free:700},m=llm({commit,accept:()=>true});
 assert.equal(await m.line(),'LOCAL_SERVER_FAILED');assert.deepEqual(m.starts,[]);
 commit.free=20*GB;later(t,Memory.HOLD_MS+1000);
 assert.equal(await m.line(),'ready');assert.deepEqual(m.starts,[99],'the memory is back: on the card, as ever');
});

test('memory for the CPU alone: the model goes there instead of failing on the card first',async()=>{
 const m=llm({commit:{free:3*GB},accept:ngl=>ngl===0});
 assert.equal(await m.line(),'ready');assert.deepEqual(m.starts,[0]);
});

test('a model that did not start is not loaded again for every line; the button in the settings tries at once',async t=>{
 const m=llm({commit:{free:20*GB}});
 assert.equal(await m.line(),'LOCAL_SERVER_FAILED');const once=m.starts.length;assert.ok(once>1);
 for(let i=0;i<5;i++)assert.equal(await m.line(),'LOCAL_SERVER_FAILED');
 assert.equal(m.starts.length,once,'five more lines start nothing');
 await m.line({manual:true});assert.ok(m.starts.length>once);
 const before=m.starts.length;later(t,Memory.HOLD_MS+1000);await m.line();assert.ok(m.starts.length>before,'a minute later it is tried again');
});

test('out of memory, the voice engine is ended at once, the next words do not start it again, a click does',{timeout:20000},async t=>{
 const dir=path.join(root,'speech'),exe=path.join(dir,'run.exe');fs.mkdirSync(path.join(dir,'logs'),{recursive:true});fs.mkdirSync(path.join(dir,'cache'));fs.writeFileSync(exe,'');
 let starts=0,ended=0;const {Services}=require('../core/services.cjs');
 const s=new Services(dir,{exe,prepare:async()=>{},killTree:async()=>{ended++;},portOpen:async()=>false,startWaitMs:6000,fetch:async()=>({ok:false}),
  spawn:(_exe,args,options)=>{starts++;fs.writeSync(options.stdio[1],'OpenBLAS error: Memory allocation still failed after 10 retries, giving up.\n');return new EventEmitter();}});
 t.after(()=>s.stop());
 const began=Date.now();await assert.rejects(s.ensureSpeech(),{code:'SPEECH_OUT_OF_MEMORY'});
 assert.ok(Date.now()-began<4000,'not kept until the start times out');assert.equal(ended,1);
 for(let i=0;i<3;i++)await assert.rejects(s.ensureSpeech(undefined,true,{background:true}),{code:'SPEECH_OUT_OF_MEMORY'});
 await s.warmSpeech({aivisUrl:'http://127.0.0.1:10101',aivisGpu:true},'game');
 assert.equal(starts,1);
 await assert.rejects(s.ensureSpeech(),{code:'SPEECH_OUT_OF_MEMORY'});assert.equal(starts,2);
 assert.match(fs.readFileSync(path.join(__dirname,'../services/reader.cjs'),'utf8'),/ensureSpeech\(config\.aivisUrl,config\.aivisGpu,\{background:action==='prefetch'\}\)/);
});

/* the stderr lines of that computer's vocal-sep.log */
for(const stderr of ['OpenBLAS error: Memory allocation still failed after 10 retries, giving up.\n','onnxruntime.capi.onnxruntime_pybind11_state.Fail: [ONNXRuntimeError] : 1 : FAIL : BFCArena::AllocateRawInternal Failed to allocate memory for requested buffer of size 150994944\n'])
test('a voice separation without memory is not started again for the lines after it: '+stderr.slice(0,24),async t=>{
 const dir=fs.mkdtempSync(path.join(root,'vs-')),cp=require('node:child_process'),old=process.env.MEGULIT_VOCAL_PYTHON;let runs=0;
 t.mock.method(cp,'execFile',(file,args,options,done)=>{runs++;setImmediate(()=>done(Error('failed'),'',stderr));return {pid:0};});
 const file=require.resolve('../services/vocal-sep.cjs');delete require.cache[file];const v=require(file);delete require.cache[file];
 process.env.MEGULIT_VOCAL_PYTHON='python-stand-in';t.after(()=>{if(old===undefined)delete process.env.MEGULIT_VOCAL_PYTHON;else process.env.MEGULIT_VOCAL_PYTHON=old;});
 const at=path.join(dir,'data','vocal-sep');fs.mkdirSync(path.join(dir,'logs'));for(const p of ['onnxruntime','numpy'])fs.mkdirSync(path.join(at,'pylib',p),{recursive:true});
 fs.closeSync(fs.openSync(path.join(at,v.MODEL.name),'w'));fs.truncateSync(path.join(at,v.MODEL.name),v.MODEL.size);
 for(let i=0;i<4;i++)assert.equal(await v.isolate(dir,Buffer.alloc(5000,i),{line:true}),null,'the recording is kept as it is');
 assert.equal(runs,1);
});

test('a full graphics card is no full computer: the voice engine still goes on to the CPU',()=>{
 assert.equal(Memory.short('onnxruntime CUDA: BFCArena Failed to allocate memory for requested buffer of size 1'),false);
});
