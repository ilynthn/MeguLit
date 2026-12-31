'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{EventEmitter}=require('node:events');
const {Services}=require('../core/services.cjs'),{prepareDefaultVoices}=require('../core/voice-pack.cjs');

const ids=['a59cb814-0083-4369-8542-f51a29e72af7','22e8ed77-94fe-4ef2-871f-a86f94e9a579'];
const files=ids.map(id=>id+'.aivmx').sort(),data=Buffer.from('synthetic voice model bytes');
const checksum=createHash('sha256').update(data).digest('hex');
const meta=()=>Response.json({model_files:[{model_type:'AIVMX',license_type:'ACML 1.0',file_size:data.length,checksum}]});
const model=(bytes=data)=>new Response(bytes,{status:206,headers:{'Content-Range':`bytes 0-${data.length-1}/${data.length}`}});

function rig(t,answer=()=>{},ready=false,options={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-speech-first-'));
 const appData=process.env.APPDATA;
 process.env.APPDATA=root;
 const dir=path.join(root,'AivisSpeech-Engine','Models'),exe=path.join(root,'aivis-engine.exe');
 const calls=[],starts=[];
 fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(path.join(root,'logs'));fs.writeFileSync(exe,'');
 const services=new Services(root,{exe,prepare:async()=>{},killTree:async()=>{},portOpen:async()=>false,...options,
  fetch:async(url,opts)=>{
   if(url.endsWith('/version'))return {ok:ready||starts.length>0};
   const [,id,download]=/^https:\/\/api\.aivis-project\.com\/v1\/aivm-models\/([a-f\d-]+)(\/download\?model_type=AIVMX)?$/.exec(url)||[];
   assert.ok(ids.includes(id),'unexpected model request: '+url);
   calls.push(id);
   return answer({id,download,opts})??(download?model():meta());
  },
  spawn:()=>{starts.push(fs.readdirSync(dir).filter(name=>/\.aivmx$/i.test(name)).sort());return new EventEmitter();},
 });
 t.after(async()=>{
  await services.stop();
  if(appData===undefined)delete process.env.APPDATA;else process.env.APPDATA=appData;
  fs.rmSync(root,{recursive:true,force:true});
 });
 return {dir,stage:path.join(path.dirname(dir),'.megulit-first-voices'),calls,starts,services,log:()=>fs.readFileSync(path.join(root,'logs','speech-engine.log'),'utf8')};
}

test('the local engine sees both verified defaults at its first spawn',async t=>{
 const {dir,calls,starts,services}=rig(t);
 fs.rmdirSync(dir);
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[files]);
 assert.deepEqual([...new Set(calls)],ids);
 for(const file of files)assert.deepEqual(fs.readFileSync(path.join(dir,file)),data);
});

test('one bad checksum leaves neither default and starts the engine fallback',async t=>{
 const {dir,starts,services,log}=rig(t,({id,download})=>{
  if(id===ids[1]&&download)return model(Buffer.alloc(data.length));
 });
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[[]]);
 assert.deepEqual(fs.readdirSync(dir),[]);
 assert.match(log(),/default voice preparation failed.*校验失败/);
});

/* #2832: two voices were installed, the engine's own default コハク was not. AivisSpeech downloads a missing default on every
   start before it opens its port, so preparation has to bring it whatever else is there. */
test('a user model does not stop the missing defaults from being prepared, and stays as it was',async t=>{
 const {dir,starts,services}=rig(t);
 fs.writeFileSync(path.join(dir,'user.AIVMX'),'my voice');
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[[...files,'user.AIVMX'].sort()]);
 assert.equal(fs.readFileSync(path.join(dir,'user.AIVMX'),'utf8'),'my voice');
});

test('with one default installed only the other is downloaded',async t=>{
 const {dir,calls,starts,services}=rig(t),file=ids[0]+'.aivmx';
 fs.writeFileSync(path.join(dir,file),'manual model');
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[files]);
 assert.deepEqual([...new Set(calls)],[ids[1]]);
 assert.equal(fs.readFileSync(path.join(dir,file),'utf8'),'manual model');
});

test('a slow download that keeps sending bytes is waited for, past the stall limit',async t=>{
 const {starts,services}=rig(t,({download})=>{
  if(!download)return;
  let at=0;const step=3;
  return model(new ReadableStream({async pull(c){
   await new Promise(done=>setTimeout(done,60));
   if(at>=data.length)return c.close();
   c.enqueue(data.subarray(at,at+=step));
  }}));
 },false,{voiceIdleMs:400});
 const began=Date.now();
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[files]);
 assert.ok(Date.now()-began>800,'longer than the stall limit in all');
});

test('an interrupted start keeps the finished voice; the next one downloads only the other',async t=>{
 let cut=true;
 const {dir,stage,calls,starts,services}=rig(t,({id,download})=>{
  if(cut&&id===ids[1]&&!download)throw Error('connection lost');
 });
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[[]]);
 assert.deepEqual(fs.readdirSync(stage),[ids[0]+'.aivmx']);
 await services.stopSpeech();
 cut=false;starts.length=calls.length=0;
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[files]);
 assert.deepEqual([...new Set(calls)],[ids[1]]);
 assert.deepEqual(fs.readdirSync(dir).sort(),files);
 assert.equal(fs.existsSync(stage),false);
});

test('staging folders and the marker left inside Models by earlier versions are removed, a user folder is not',async t=>{
 const {dir,services}=rig(t),old=path.join(dir,'.megulit-first-voices-AbC123');
 fs.mkdirSync(old);fs.writeFileSync(path.join(old,'x.part'),'half');fs.mkdirSync(path.join(dir,'mine'));
 fs.writeFileSync(path.join(dir,'.megulit-default-voices-pending'),'');
 const before=new Date(Date.now()-2*3600000);fs.utimesSync(old,before,before);
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(fs.readdirSync(dir).sort(),[...files,'mine'].sort());
});

test('an already running remote engine leaves the local models alone',async t=>{
 const {calls,starts,services}=rig(t,undefined,true);
 await services.ensureSpeech('http://voice.example.test:10101');
 assert.deepEqual(starts,[]);
 assert.deepEqual(calls,[]);
});

test('a voice host that sends nothing leaves the original engine fallback available',async t=>{
 const {dir,starts,services,log}=rig(t,({download,opts})=>{
  if(!download)return;
  return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true}));
 },false,{voiceIdleMs:200});
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[[]]);
 assert.deepEqual(fs.readdirSync(dir),[]);
 assert.match(log(),/default voice preparation failed/);
});

test('an expired preparation budget leaves an absent model folder untouched',async t=>{
 const {dir}=rig(t);
 fs.rmdirSync(dir);
 const signal=AbortSignal.abort(new Error('voice preparation timed out'));
 await assert.rejects(prepareDefaultVoices({dir,signal,fetch:()=>assert.fail('unexpected download')}),/voice preparation timed out/);
 assert.equal(fs.existsSync(dir),false);
});

test('closing after validation stops publication and keeps both checked voices for the next start',async t=>{
 const rename=fs.renameSync,{dir,stage,starts,services}=rig(t);
 let stopping;
 t.mock.method(fs,'renameSync',(source,target)=>{
  rename(source,target);
  if(target===path.join(stage,ids[1]+'.aivmx'))stopping=services.stop();
 });
 await assert.rejects(services.ensureSpeech(undefined,false),/语音启动已取消/);
 await stopping;
 assert.deepEqual(starts,[]);
 assert.deepEqual(fs.readdirSync(dir),[]);
 assert.deepEqual(fs.readdirSync(stage).sort(),files);
});

test('a model installed at publication keeps its original bytes',async t=>{
 const {dir,starts,services}=rig(t);
 const link=fs.linkSync;
 t.mock.method(fs,'linkSync',(source,target)=>{
  if(path.basename(target)===files[0])fs.writeFileSync(target,'concurrent install',{flag:'wx'});
  return link(source,target);
 });
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[files]);
 assert.equal(fs.readFileSync(path.join(dir,files[0]),'utf8'),'concurrent install');
 assert.deepEqual(fs.readFileSync(path.join(dir,files[1])),data);
});

test('failed publication retries only the missing default and preserves the installed model',async t=>{
 const {dir,calls,starts,services,log}=rig(t),link=fs.linkSync;
 let fail=true;
 const installed=ids[0]+'.aivmx';
 t.mock.method(fs,'linkSync',(source,target)=>{
  if(fail&&target===path.join(dir,ids[1]+'.aivmx'))throw Object.assign(Error('could not publish defaults'),{code:'EACCES'});
  return link(source,target);
 });
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[[installed]]);
 assert.deepEqual(fs.readdirSync(dir),[installed]);
 assert.match(log(),/could not publish defaults/);
 const manual=path.join(dir,'manual.tmp');
 fs.writeFileSync(manual,'manually replaced default');
 fs.renameSync(manual,path.join(dir,installed));
 await services.stopSpeech();
 starts.length=0;
 calls.length=0;
 fail=false;
 await services.ensureSpeech(undefined,false);
 assert.deepEqual(starts,[files]);
 assert.deepEqual(calls,[],'the checked copy is still in the staging folder');
 assert.deepEqual(fs.readdirSync(dir),files);
 assert.equal(fs.readFileSync(path.join(dir,installed),'utf8'),'manually replaced default');
});

test('closing during a download waits for it to stop and never spawns the engine',async t=>{
 const opaque=Promise.withResolvers();
 const {dir,stage,starts,services}=rig(t,({id,download,opts})=>{
  if(id!==ids[1]||!download)return;
  opaque.resolve();
  return new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(opts.signal.reason),{once:true}));
 });
 const job=services.ensureSpeech(undefined,false);
 const stopped=assert.rejects(job,/语音启动已取消/);
 await Promise.race([opaque.promise,job]);
 await services.stop();
 assert.deepEqual(starts,[]);
 assert.deepEqual(fs.readdirSync(dir),[]);
 assert.ok(fs.existsSync(path.join(stage,ids[0]+'.aivmx')));
 await stopped;
});

test('closing while BERT prepares does not wait for its uncancellable work',async t=>{
 const {dir,starts,services}=rig(t),entered=Promise.withResolvers(),bert=Promise.withResolvers();
 services.prepare=()=>{entered.resolve();return bert.promise;};
 const job=services.ensureSpeech(undefined,false),stopped=assert.rejects(job,/语音启动已取消/);
 await entered.promise;
 await services.stop();
 assert.deepEqual(starts,[]);
 assert.deepEqual(fs.readdirSync(dir),[]);
 bert.resolve();
 await stopped;
});
