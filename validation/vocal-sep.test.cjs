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
 const reader=fs.readFileSync(path.join(__dirname,'..','services','reader.cjs'),'utf8');assert.match(reader,/extra\.recorded&&config\.ankiVoiceIsolate!==false/);assert.match(reader,/'storeMediaFile',\{filename:name/);});

/* #2893, #2810: skipping left one separation per line waiting, each on half the processor at the game's own priority */
test('skipping through voiced lines leaves one separation waiting, a card goes before it, and the game keeps the processor',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-vs-')),dir=path.join(root,'data','vocal-sep');t.after(()=>{cp.execFile=realExec;os.setPriority=realPriority;delete process.env.MEGULIT_VOCAL_PYTHON;fs.rmSync(root,{recursive:true,force:true});});
 fs.mkdirSync(path.join(root,'logs'));for(const p of ['onnxruntime','numpy'])fs.mkdirSync(path.join(dir,'pylib',p),{recursive:true});
 fs.closeSync(fs.openSync(path.join(dir,v.MODEL.name),'w'));fs.truncateSync(path.join(dir,v.MODEL.name),v.MODEL.size);process.env.MEGULIT_VOCAL_PYTHON='python-stand-in';
 const clip=n=>Buffer.alloc(5000,n),tick=()=>new Promise(r=>setTimeout(r,20)),got={};
 const lines=[1,2,3,4,5,6].map(n=>v.isolate(root,clip(n),{line:true}).then(out=>{got[n]=out&&out[0];}));
 const card=v.isolate(root,clip(9)).then(out=>{got.card=out&&out[0];});
 await tick();assert.equal(runs.length,1,'one at a time');
 for(let i=0;i<runs.length;i++){runs[i].finish();await tick();}
 await Promise.all([...lines,card]);
 assert.deepEqual(runs.map(r=>r.first),[1,9,6],'the clip under way, the card, then only the newest line');
 assert.deepEqual(got,{1:1,2:null,3:null,4:null,5:null,6:6,card:9},'a line pushed out keeps its recording');
 assert.deepEqual(low.map(l=>l[1]),[1,2,3].map(()=>os.constants.priority.PRIORITY_LOW));
 const py=fs.readFileSync(path.join(__dirname,'..','services','vocal-sep.py'),'utf8');assert.match(py,/intra_op_num_threads = min\(4, max\(1, /);
 assert.match(fs.readFileSync(path.join(__dirname,'..','services','reader.cjs'),'utf8'),/isolate\(this\.root,wav,\{line:true\}\)/,'the reader marks the clips of lines');});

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
