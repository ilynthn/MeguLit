'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
process.env.MEGULIT_VOCAL_NO_FETCH='1';
/* the separation program, stood in for: it finishes when the test says so */
const cp=require('node:child_process'),realExec=cp.execFile,realPriority=os.setPriority,runs=[],low=[];
cp.execFile=(file,args,options,done)=>{const run={src:args[4],first:fs.readFileSync(args[4])[0],finish(){fs.writeFileSync(args[5],Buffer.alloc(100,run.first));done(null,'','');}};runs.push(run);return {pid:900000+runs.length};};
os.setPriority=(pid,p)=>{low.push([pid,p]);};
const v=require('../services/vocal-sep.cjs');
test('E455 without the model a clip is left as it is and nothing is fetched',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-vs-'));fs.mkdirSync(path.join(root,'logs'));
 assert.equal(v.ready(root),false);assert.equal(await v.isolate(root,Buffer.alloc(5000)),null);assert.equal(await v.prepare(root),false);
 assert.equal(fs.existsSync(path.join(root,'data','vocal-sep','pylib')),false);});
test('E455 the model is pinned by revision, size and SHA-256, and the mirror allows its repository',()=>{
 assert.match(v.MODEL.revision,/^[0-9a-f]{40}$/);assert.equal(v.MODEL.size,66762490);assert.match(v.MODEL.sha256,/^[0-9a-f]{64}$/);
 const mirror=fs.readFileSync(path.join(__dirname,'..','site','mirror','src','index.mjs'),'utf8');assert.match(mirror,/'LeeAeron\/uvr_mdx-net'/);
 const py=fs.readFileSync(path.join(__dirname,'..','services','vocal-sep.py'),'utf8');assert.match(py,/N_FFT, HOP, DIM_F, DIM_T, COMPENSATE = 44100, 7680, 1024, 3072, 256, 1\.021|SR, N_FFT, HOP, DIM_F, DIM_T, COMPENSATE = 44100, 7680, 1024, 3072, 256, 1\.021/);});
test('E455 the setting exists, is on by default, and a recorded card clip is replaced in the background',()=>{
 const {cleanV4}=require('../core/v4-config.cjs');assert.equal(cleanV4({}).ankiVoiceIsolate,true);assert.equal(cleanV4({ankiVoiceIsolate:false}).ankiVoiceIsolate,false);
 const card=fs.readFileSync(path.join(__dirname,'..','services','card-voice.cjs'),'utf8');assert.match(card,/extra\.recorded&&config\.ankiVoiceIsolate!==false/);assert.match(card,/'storeMediaFile',\{filename,/);assert.match(fs.readFileSync(path.join(__dirname,'..','services','reader.cjs'),'utf8'),/card-voice\.cjs'\)\.isolate\(/);});

/* #2893, #2810: skipping left one separation per line waiting, each on half the processor at the game's own priority */
test('skipping through voiced lines starts no separation, a card goes at once, and the line the reader stops at is separated',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-vs-')),dir=path.join(root,'data','vocal-sep');t.after(()=>{cp.execFile=realExec;os.setPriority=realPriority;delete process.env.MEGULIT_VOCAL_PYTHON;fs.rmSync(root,{recursive:true,force:true});});
 fs.mkdirSync(path.join(root,'logs'));for(const p of ['onnxruntime','numpy'])fs.mkdirSync(path.join(dir,'pylib',p),{recursive:true});
 fs.closeSync(fs.openSync(path.join(dir,v.MODEL.name),'w'));fs.truncateSync(path.join(dir,v.MODEL.name),v.MODEL.size);process.env.MEGULIT_VOCAL_PYTHON='python-stand-in';
 const clip=n=>Buffer.alloc(5000,n),tick=()=>new Promise(r=>setTimeout(r,20)),got={};
 const read=n=>v.isolate(root,clip(n),{line:true}).then(out=>{got[n]=out&&out[0];}),until=async n=>{for(const end=Date.now()+10000;runs.length<n&&Date.now()<end;)await tick();assert.equal(runs.length,n);};
 /* the reader skips for two seconds, a line every 200 to 500 ms */
 const lines=[];for(const [n,ms] of [[1,200],[2,500],[3,300],[4,500],[5,500]]){lines.push(read(n));await new Promise(r=>setTimeout(r,ms));}
 assert.equal(runs.length,0,'no program runs while lines are skipped');
 lines.push(read(6));const card=v.isolate(root,clip(9)).then(out=>{got.card=out&&out[0];});
 await tick();assert.deepEqual(runs.map(r=>r.first),[9],'a card waits for nothing');
 await new Promise(r=>setTimeout(r,1700));assert.equal(runs.length,1,'one at a time');
 runs[0].finish();await until(2);runs[1].finish();await Promise.all([...lines,card]);
 assert.deepEqual(runs.map(r=>r.first),[9,6],'then the line the reader stopped at');
 assert.deepEqual(got,{1:null,2:null,3:null,4:null,5:null,6:6,card:9},'a line skipped keeps its recording');
 /* reading on at an ordinary pace, every line is separated as before */
 for(const n of [7,8]){const done=read(n);await until(n-4);runs.at(-1).finish();await done;assert.equal(got[n],n);}
 assert.deepEqual(low.map(l=>l[1]),[1,2,3,4].map(()=>os.constants.priority.PRIORITY_LOW));
 const py=fs.readFileSync(path.join(__dirname,'..','services','vocal-sep.py'),'utf8');assert.match(py,/intra_op_num_threads = min\(4, max\(1, /);
 assert.match(fs.readFileSync(path.join(__dirname,'..','services','reader.cjs'),'utf8'),/isolate\(this\.root,wav,\{line:true,/,'the reader marks the clips of lines');});

/* #2835: every voiced line took up to 5.2 GB; on a computer whose page file could not grow the window bridge died of it. The program itself runs, with
   stand-ins for numpy and onnxruntime that write down how the session was asked for. */
const python=process.env.MEGULIT_PYTHON||'python',hasPython=!cp.spawnSync(python,['-c',''],{windowsHide:true}).error;
test('a separation gives its memory back while it runs, and does not start on the last of it',{skip:!hasPython&&'no Python'},t=>{
 const lib=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-vs-lib-'));t.after(()=>fs.rmSync(lib,{recursive:true,force:true}));
 fs.writeFileSync(path.join(lib,'numpy.py'),['class Any:',' def __getattr__(s,n):return s',' def __call__(s,*a,**k):return s',
  ...['add','radd','sub','rsub','mul','rmul','truediv','pow'].map(n=>' def __'+n+'__(s,o):return s'),'_x=Any()','def __getattr__(n):',' if n.startswith("__"):raise AttributeError(n)',' return _x'].join('\n'));
 fs.writeFileSync(path.join(lib,'onnxruntime.py'),['import sys,json','class SessionOptions:',' enable_cpu_mem_arena=True;enable_mem_pattern=True',
  'def InferenceSession(model,opts,providers):',' print(json.dumps([opts.enable_cpu_mem_arena,opts.enable_mem_pattern]));sys.exit(0)'].join('\n'));
 const program=path.join(__dirname,'..','services','vocal-sep.py');
 const run=free=>cp.spawnSync(python,['-c','import sys,runpy;sys.path.insert(0,sys.argv[1]);m=runpy.run_path(sys.argv[2]);m["main"].__globals__["free_commit_mb"]=lambda:'+free+';m["main"]()',lib,program,'model','in.wav','out.wav'],{encoding:'utf8',windowsHide:true});
 for(const free of ['64000','None']){const r=run(free);assert.deepEqual(JSON.parse(r.stdout||'null'),[false,false],'freed buffers go back to Windows '+r.stderr);}
 const low=run('1500');assert.equal(low.stdout,'','no session is made');assert.equal(low.status,1);assert.match(low.stderr,/not enough memory: 1500 MB free/);});
