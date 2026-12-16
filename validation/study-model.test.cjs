// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-model-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
const {Settings}=require('../services/settings.cjs');
const {Reader}=require('../services/reader.cjs');
const study=require('../services/study-dialogue.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
test('saving only the dictionary cannot consent to a default external translator when a script is missing',async()=>{
 const settings=new Settings(root);
 settings.save({scope:'dictionary',values:{lookupProvider:'moji'}});
 const reader=new Reader({root,folder:settings.folder,config:()=>({})});
 let calls=0;
 reader.translator=()=>({translate:async()=>{calls++;return 'unexpected';}});
 reader.loadKeys=()=>{};
 const line=await study.translate(reader,'Where is the library?','en','ko',()=>true);
 assert.equal(calls,0);
 assert.equal(line.state,'unverified');
 settings.save({scope:'translation',values:{provider:'google'}});
 settings.save({scope:'dictionary',values:{lookupProvider:'moji'}});
 assert.equal(reader.prefs().provider,'google');
 await study.translate(reader,'Where is the library?','en','ko',()=>true);
 assert.equal(calls,1);
});

const {Runtime}=require('../services/runtime.cjs');
const advisor=require('../core/hardware-advisor.cjs');
const {ModelStore}=require('../core/model-store.cjs');
const {LocalLlm}=require('../core/local-llm.cjs');
const catalog=require('../core/local-model-catalog.cjs');
const big={ramMB:32768,freeRamMB:24000,freeDiskMB:76000,gpus:[{name:'GPU',vramMB:12288,freeVramMB:11264,integrated:false}]};
const pair={sourceLanguage:'en',targets:['ko','ja']};
function fixture(t){
 const dir=fs.mkdtempSync(path.join(root,'runtime-')),settings=new Settings(dir),events=[];
 const runtime=Object.assign(Object.create(Runtime.prototype),{root:dir,folder:settings.folder,config:()=>({}),
  libraryOnly:()=>false,emit:(type,info)=>events.push([type,info]),settingsSaved:async()=>{}});
 const hardware=structuredClone(big);
 t.mock.method(advisor,'detect',async()=>hardware);
 return {dir,runtime,hardware,settings,events};
}
test('the existing hardware advisor filters by actual source, both requested targets, RAM, video memory and free disk',async t=>{
 const {runtime,hardware}=fixture(t);
 const recommend=values=>runtime.call({action:'model_advice',...values});
 const ja=await recommend({sourceLanguage:'ja',targets:['zh-Hans']});
 assert.ok(ja.choices.some(r=>r.template==='sakura-v1'));
 for(const d of [pair,{sourceLanguage:'fr',targets:['en']},{sourceLanguage:'ja',targets:['zh','ko']},
  {sourceLanguage:'ko',targets:['zh']},{sourceLanguage:'ja',targets:['zh-Hant']}]){
  const advice=await recommend(d);
  assert.deepEqual(advice.choices.map(row=>row.id),['qwen3_8b']);
  assert.equal(advice.best,'qwen3_8b');assert.deepEqual(advice.direction,d);
 }
 hardware.freeDiskMB=1024;
 assert.equal((await recommend(pair)).best,null);
 hardware.freeDiskMB=76000;hardware.freeRamMB=900;hardware.gpus[0].freeVramMB=128;
 assert.equal((await recommend(pair)).best,null);
 await assert.rejects(recommend({sourceLanguage:'und',targets:['ja']}),/MODEL_DIRECTION/);
 assert.ok((await recommend({})).choices.length>10);
});
function isolated(t,{wrongAnswer=false,port=false,old=false,invalid=false,beforeAnswer}={}){
 const f=fixture(t),{runtime,settings}=f;
 const calls=[],starts=[],requested=[];
 settings.save({scope:'translation',values:{provider:'gpt',model:'old-choice',baseUrl:'https://example.invalid/v1'}});
 const prior=settings.translationSnapshot();
 const files=runtime.models(),server=runtime.local(),id='qwen3_8b';
 let installed=false,engine=false;
 t.mock.method(files,'status',()=>({models:[{id,installed}]}));
 t.mock.method(files,'download',(key,source,options)=>{
  assert.equal(key,id);assert.equal(options.verify,true);
  calls.push('download');installed=true;
  files.jobs[id]={state:'done',work:Promise.resolve(),controller:new AbortController()};
 });
 t.mock.method(files,'verify',async()=>{calls.push('verify');if(invalid)throw Error('MODEL_INTEGRITY');});
 t.mock.method(server,'download',()=>{calls.push('runtime');engine=true;server.job={state:'done',work:Promise.resolve(),controller:new AbortController()};});
 t.mock.method(server,'status',()=>({running:!!server.server,installed:engine,modelId:server.server?.modelId,ngl:1,ctx:4096}));
 t.mock.method(server,'owner',async()=>port?'user':server.server?'megulit':'none');
 t.mock.method(server,'stop',async()=>{server.server=null;});
 t.mock.method(server,'ensure',async options=>{
  starts.push(options.model);server.server={modelId:options.model,port:8080};options.localModel=catalog.byId(options.model).file;
 });
 if(old)server.server={modelId:'sakura7b',port:8080};
 t.mock.method(global,'fetch',async(url,options)=>{
  assert.equal(new URL(url).origin,'http://127.0.0.1:8080');
  const body=JSON.parse(options.body);requested.push(body.messages);
  beforeAnswer?.(f,requested.length);
  const answer=requested.length===1?'도서관은 어디인가요?':wrongAnswer?'Where is the library?':'図書館はどこですか？';
  return Response.json({choices:[{message:{content:answer}}]});
 });
 const request=o=>runtime.call({action:'study_model',...o});
 async function deploy(fields={}){
  const first=await request({operation:'deploy',confirmed:true,id,source:'hf',...pair,text:'Private game dialogue',...fields});
  assert.ok(first.token);
  await runtime.studyModel.job.work;
  return request({operation:'status',token:first.token});
 }
 return {...f,prior,server,files,calls,starts,requested,request,deploy};
}
test('deployment tests every missing direction locally before saving a model, with no game context or user text',async t=>{
 const f=isolated(t);
 assert.equal((await f.request({operation:'deploy',...pair,id:'qwen3_8b'})).status,'confirmation');
 assert.deepEqual(f.calls,[]);
 const result=await f.deploy();
 assert.equal(result.status,'ready',JSON.stringify(result));
 assert.deepEqual(f.calls,['download','verify','runtime']);
 assert.equal(f.settings.read('translation').provider,'llamacpp');
 assert.equal(f.settings.read('translation').model,'qwen3_8b');
 assert.equal(f.requested.length,2);
 assert.match(JSON.stringify(f.requested[0]),/English.*Korean/);
 assert.match(JSON.stringify(f.requested[1]),/English.*Japanese/);
 assert.doesNotMatch(JSON.stringify(f.requested),/Private game dialogue|old-choice/);
 assert.deepEqual(f.events.filter(r=>r[0]==='study-model').map(r=>r[1].status),
  ['downloading','verifying','runtime','starting','trial','ready']);
});
for(const [name,params,reason] of [['invalid file',{invalid:true},'MODEL_INTEGRITY'],['occupied port',{port:true},'MODEL_PORT'],
 ['second trial in the wrong language',{wrongAnswer:true,old:true},'MODEL_TRIAL']]){
 test(name+' leaves both configuration files intact',async t=>{
  const f=isolated(t,params);
  const result=await f.deploy();
  assert.deepEqual([result.status,result.reason],['failed',reason]);
  assert.deepEqual(f.settings.translationSnapshot(),f.prior);
  if(params.old){
   assert.deepEqual(f.starts,['qwen3_8b','sakura7b']);
   assert.equal(f.server.server.modelId,'sakura7b');
  }else assert.deepEqual(f.starts,[]);
 });
}
test('a change made by the user during the trial wins, even when both probes pass',async t=>{
 const f=isolated(t,{beforeAnswer:({settings},n)=>{
  if(n===1)settings.save({scope:'translation',values:{provider:'gpt',model:'picked-while-loading'}});
 }});
 const result=await f.deploy();
 assert.equal(result.reason,'MODEL_SETTINGS_CHANGED');
 assert.equal(f.settings.read('translation').model,'picked-while-loading');
});
test('cancelling an attached deployment leaves the existing download running and returns immediately',async t=>{
 const f=isolated(t),id='qwen3_8b';
 const pending=Promise.withResolvers();
 const shared=f.files.jobs[id]={state:'downloading',work:pending.promise,controller:new AbortController()};
 const first=await f.request({operation:'deploy',confirmed:true,id,...pair});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await f.request({operation:'status',token:first.token})).status,'downloading');
 try{
  await f.request({operation:'cancel',token:first.token});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await f.request({operation:'status',token:first.token})).status,'cancelled');
  assert.equal(shared.controller.signal.aborted,false);
  assert.deepEqual(f.settings.translationSnapshot(),f.prior);
  assert.deepEqual(f.calls,[]);
 }finally{pending.resolve();await f.runtime.studyModel.job.work;}
});
test('a cancelled launch plan never spawns its local server or retries on a different device',async t=>{
 const {runtime}=fixture(t),llm=runtime.local(),controller=new AbortController();
 let launches=0;
 t.mock.method(llm,'exe',()=>path.join(runtime.root,'inert.exe'));
 t.mock.method(llm,'owner',async()=> 'none');
 t.mock.method(llm,'pick',()=>catalog.byId('qwen3_8b'));
 t.mock.method(llm,'plan',async()=>{controller.abort();return [{ctx:4096,ngl:0}];});
 t.mock.method(llm,'spawn',()=>{launches++;throw Error('unexpected spawn');});
 await assert.rejects(llm.ensure({provider:'llamacpp',model:'qwen3_8b'},{signal:controller.signal}),{name:'AbortError'});
 assert.equal(launches,0);
 assert.equal(llm.server,null);
});
test('a Japanese-only model is not fetched for English dialogue, and inadequate disk space also stops before download',async t=>{
 const f=isolated(t);
 assert.equal((await f.deploy({id:'galtransl4b'})).reason,'MODEL_DIRECTION');
 f.hardware.freeDiskMB=100;
 assert.equal((await f.deploy()).reason,'MODEL_CAPACITY');
 assert.deepEqual(f.calls,[]);
});

test('the trial for an explicitly chosen service accepts only synthetic samples and the requested direction',async t=>{
 const f=fixture(t);
 const body=[];
 f.runtime.translator={setKey(){},async translate(text,options){
  body.push({text,source:options.sourceLanguage,target:options.targetLanguage,detached:options.detached});
  return options.targetLanguage==='ko'?'도서관이 어디입니까?':'図書館はどこですか？';
 }};
 const request={action:'study_model',operation:'try-provider',...pair,confirmed:true,text:'Never send a live line'};
 await assert.rejects(f.runtime.call(request),/MODEL_PROVIDER/);
 assert.deepEqual(body,[]);
 f.settings.save({scope:'translation',values:{provider:'google'}});
 const result=await f.runtime.call(request);
 assert.equal(result.status,'ready');
 assert.deepEqual(body,[{source:'en',target:'ko',text:'Where is the library?',detached:true},
  {source:'en',target:'ja',text:'Where is the library?',detached:true}]);
});
test('Spanish, Italian and Portuguese trials distinguish all six directions despite the shared noun',async t=>{
 const f=fixture(t),samples={es:'¿Dónde está la biblioteca?',it:'Dov’è la biblioteca?',pt:'Onde fica a biblioteca?'};
 f.settings.save({scope:'translation',values:{provider:'google'}});
 let answer;
 f.runtime.translator={setKey(){},async translate(){return answer;}};
 for(const sourceLanguage of Object.keys(samples))for(const target of Object.keys(samples)){
  if(sourceLanguage===target)continue;
  const request={action:'study_model',operation:'try-provider',sourceLanguage,targets:[target],confirmed:true};
  answer=samples[target];
  assert.equal((await f.runtime.call(request)).status,'ready');
  answer=samples[Object.keys(samples).find(tag=>tag!==target&&tag!==sourceLanguage)];
  await assert.rejects(f.runtime.call(request),/MODEL_TRIAL/);
 }
});
test('only a confirmed reader save authorizes Google for a missing track and retains reader fields',async t=>{
 const {runtime,settings}=fixture(t),reader=new Reader(runtime);
 let calls=0;
 reader.loadKeys=()=>{};
 reader.translator=()=>({translate:async()=>{calls++;return '도서관';}});
 const send=configureId=>reader.message({type:'configure',configureId,provider:'google',settings:{provider:'google',color:'#112233',enabled:true}});
 const line=()=>study.translate(reader,'library','en','ko',()=>true);
 await send(undefined);
 assert.equal((await line()).state,'unverified');
 assert.equal(calls,0);
 assert.equal((await send(1)).replies[0].args[0],true);
 assert.equal((await line()).text,'도서관');
 assert.equal(calls,1);
 assert.equal(reader.prefs().color,'#112233');
 assert.ok(Object.hasOwn(JSON.parse(fs.readFileSync(settings.file('translation-profiles.json'))),'google'));
});
test('a passive Google preference and an unrelated toggle do not authorize dialogue upload',async t=>{
 const {runtime,settings}=fixture(t),reader=new Reader(runtime);
 reader.translator=()=>({translate:async()=>assert.fail('unexpected translation')});
 reader.loadKeys=()=>{};
 await reader.message({type:'configure',provider:'google',settings:{provider:'google',color:'#112233'}});
 settings.save({scope:'translation',values:{enabled:true}});
 assert.equal((await study.translate(reader,'library','en','ko',()=>true)).state,'unverified');
});
test('failure to publish the provider profile restores the old preferences byte for byte',t=>{
 const {settings}=fixture(t),prior={provider:'gpt',model:'chosen-model',baseUrl:'https://example.invalid/v1'};
 settings.save({scope:'translation',values:prior});
 const before=settings.translationSnapshot(),move=fs.renameSync;
 t.mock.method(fs,'renameSync',(from,to)=>{
  if(to===settings.file('translation-profiles.json'))throw Error('write denied');
  return move(from,to);
 });
 assert.throws(()=>settings.commitTranslation(before,{provider:'llamacpp',model:'qwen3_8b'}),/write denied/);
 assert.deepEqual(settings.translationSnapshot(),before);
});
test('guided deployment requests the pinned revision, exact bytes and digest, and never replaces a corrupt existing file',async t=>{
 const dir=fs.mkdtempSync(path.join(root,'integrity-')),store=new ModelStore(dir);
 const entry=catalog.byId('qwen3_8b'),file=store.file(store.find(entry.id));
 for(const model of catalog.MODELS){
  assert.match(model.revision,/^[a-f0-9]{40}$/);assert.match(model.sha256,/^[a-f0-9]{64}$/);
  assert.ok(Math.abs(model.sizeGB-model.bytes/(1024**3))<0.01);
 }
 let sent;
 t.mock.method(require('../core/fast-download.cjs'),'download',async opts=>{
  sent=opts;throw Object.assign(Error('corrupt'),{code:'HASH_MISMATCH'});
 });
 store.download(entry.id,'hf',{verify:true});
 await store.jobs[entry.id].work;
 assert.equal(store.jobs[entry.id].error,'MODEL_INTEGRITY');
 assert.ok(sent.urls.every(name=>name.includes('/resolve/'+entry.revision+'/')));
 assert.equal(sent.size,entry.bytes);assert.equal(sent.sha256,entry.sha256);
 assert.equal(fs.existsSync(file),false);
 fs.writeFileSync(file,'unavailable');
 await assert.rejects(store.verify(entry.id),/MODEL_INTEGRITY/);
 assert.equal(fs.readFileSync(file,'utf8'),'unavailable');
});
test('the existing picker forwards direction only and never falls back to an incompatible catalog',async()=>{
 const file=path.join(root,'picker.mjs');
 fs.copyFileSync(path.join(__dirname,'..','web/local-model-picker.js'),file);
 const {studyModelPicker,builtinRows}=await import(require('node:url').pathToFileURL(file).href);
 const calls=[];
 const api=async(action,data)=>{calls.push([action,data]);return {status:'ok'};};
 const picker=studyModelPicker(api,{...pair,text:'not a sample',hookSequence:9});
 await picker.advice(true);await picker.deploy('qwen3_8b','hf');await picker.trial();
 assert.deepEqual(calls,[
  ['model_advice',{purpose:'translate',fresh:true,...pair}],
  ['study_model',{operation:'deploy',id:'qwen3_8b',source:'hf',...pair,confirmed:true}],
  ['study_model',{operation:'try-provider',...pair,confirmed:true}]
 ]);
 assert.deepEqual(builtinRows({direction:pair,choices:[]},{models:[{id:'sakura7b'}]}),[]);
});

test('only directed translations on the managed Qwen GGUF reserve the generation budget for an answer',async()=>{
 const {createTranslationService}=require('../core/providers.cjs');
 const sent=[];
 for(const options of [{localModel:catalog.byId('qwen3_8b').file},{}, {targetLanguage:undefined,localModel:catalog.byId('qwen3_8b').file}]){
  const service=createTranslationService(async(url,init)=>{
   sent.push(JSON.parse(init.body));
   return Response.json({choices:[{message:{content:options.targetLanguage===undefined&&Object.hasOwn(options,'targetLanguage')?'图书馆在哪里？':'도서관은 어디입니까?'}}]});
  });
  const answer=await service.translate('Where is the library?',{provider:'llamacpp',model:'qwen3_8b',
   sourceLanguage:'en',targetLanguage:'ko-KR',localPrompt:'auto',...options});
  assert.ok(answer);
 }
 assert.deepEqual(sent.map(p=>p.chat_template_kwargs),[{enable_thinking:false},undefined,undefined]);
});
