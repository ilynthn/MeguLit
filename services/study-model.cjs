// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {randomUUID}=require('node:crypto');
const {language,base}=require('../core/study-languages.cjs');
const {ENGINES,supportsTranslationTarget}=require('../core/engines.cjs');
const catalog=require('../core/local-model-catalog.cjs');
const {createTranslationService}=require('../core/providers.cjs');
const {Settings}=require('./settings.cjs');

function direction(request){
 const sourceLanguage=language(request.sourceLanguage),raw=request.targets??[request.targetLanguage];
 const targets=Array.isArray(raw)?[...new Set(raw.map(language))]:[];
 if(!sourceLanguage||!targets.length||targets.length>2||targets.some(tag=>!tag||tag===sourceLanguage))
  throw Error('MODEL_DIRECTION');
 return {sourceLanguage,targets};
}
function choices(request){
 if(request.sourceLanguage===undefined&&request.targetLanguage===undefined&&request.targets===undefined)return {};
 const d=direction(request);
 const models=require('../core/model-store.cjs').MODELS.filter(model=>
  d.targets.every(target=>supportsTranslationTarget(catalog.builtinProvider(model.id),target,d.sourceLanguage)));
 return {models,direction:d};
}

// A probe is chosen here. Neither a line from the current game nor a text
// supplied by the renderer is part of a deployment or a provider check.
const samples={
 ja:['図書館はどこですか？',/図書館/],zh:['请问图书馆在哪里？',/图书馆/],
 'zh-Hant':['請問圖書館在哪裡？',/圖書館/],ko:['도서관은 어디에 있나요?',/도서관/],
 en:['Where is the library?',/\blibrary\b/i],fr:['Où se trouve la bibliothèque ?',/bibliothèque/i],
 es:['¿Dónde está la biblioteca?',/\bd[oó]nde\b.*\bbiblioteca\b/iu],de:['Wo ist die Bibliothek?',/Bibliothek|Bücherei/i],
 it:['Dov’è la biblioteca?',/\bdov(?:e|['’]\s*è).*?\bbiblioteca\b/iu],pt:['Onde fica a biblioteca?',/\bonde\b.*\bbiblioteca\b/iu],
 ru:['Где находится библиотека?',/библиотек/iu],vi:['Thư viện ở đâu?',/thư viện/iu]
};
function sample(tag){
 return /^zh-(?:Hant|TW|HK|MO)(?:-|$)/.test(tag)?samples['zh-Hant']:samples[base(tag)];
}
function probe(source,target){
 const a=sample(source),b=sample(target);
 if(a&&b&&a!==b)return {text:a[0],accept:out=>b[1].test(out)&&!a[1].test(out)};
 // For other BCP 47 locales use names provided by the host's ICU data.
 if(Intl.DisplayNames.supportedLocalesOf([source,target]).length<2)throw Error('MODEL_DIRECTION');
 const from=new Intl.DisplayNames(source,{type:'region'}),to=new Intl.DisplayNames(target,{type:'region'});
 const names=['DE','US','ES','FR','GB','JP','IT','CN','GR','KR','BR','ZA'].map(code=>[from.of(code),to.of(code)])
  .filter(([x,y])=>x!==y).slice(0,3);
 if(names.length<2)throw Error('MODEL_DIRECTION');
 return {text:names.map(r=>r[0]).join(', '),accept:out=>names.filter(r=>out.includes(r[1])).length>=2};
}
async function testDirection(d,translate){
 const result=[];
 for(const target of d.targets){
  const {text,accept}=probe(d.sourceLanguage,target);
  const answer=await translate(text,{sourceLanguage:d.sourceLanguage,targetLanguage:target,detached:true,contextEnabled:false});
  if(typeof answer!=='string'||answer.length>256||!answer.trim()||answer===text||!accept(answer))throw Error('MODEL_TRIAL');
  result.push({sourceLanguage:d.sourceLanguage,targetLanguage:target,sample:text,translation:answer.trim()});
 }
 return result;
}
function options(id){
 const provider=catalog.builtinProvider(id);
 return {provider,model:id,baseUrl:ENGINES[provider].baseUrl,localPrompt:'auto',enabled:true};
}
const done=job=>['failed','ready','cancelled'].includes(job.status);
function state(job){
 const {token,id,status,reason,results,direction}=job;
 return {token,id,status,direction,...(reason&&{reason}),...(results&&{results}),...(status==='ready'&&{provider:options(id).provider})};
}
async function download(job,start,read){
 const {signal}=job.controller;
 signal.throwIfAborted();
 const already=read()?.state==='downloading';
 if(!already)start();
 const active=read();
 if(!active?.work)throw Error('MODEL_DOWNLOAD');
 // Attaching to the user's download does not transfer ownership. Cancellation
 // must let shutdown continue even if this transfer has hours left to run.
 const detached=Promise.withResolvers();
 const cancel=()=>{if(already)detached.resolve();else active.controller.abort();};
 signal.addEventListener('abort',cancel,{once:true});
 try{await (already?Promise.race([active.work,detached.promise]):active.work);}
 finally{signal.removeEventListener('abort',cancel);}
 signal.throwIfAborted();
 if(active.state!=='done')throw Error(active.error==='MODEL_INTEGRITY'?'MODEL_INTEGRITY':'MODEL_DOWNLOAD');
}
class Deployment{
 constructor(runtime){this.runtime=runtime;}
 status(token){
  return this.job&&token===this.job.token?state(this.job):{status:'unknown'};
 }
 async request(request){
  if(request.operation==='status')return this.status(request.token);
  if(request.operation==='cancel'){
   if(this.job&&this.job.token===request.token&&!done(this.job))this.job.controller.abort();
   return this.status(request.token);
  }
  if(request.confirmed!==true)return {status:'confirmation'};
  if(this.job&&!done(this.job))return {status:'busy'};
  const d=direction(request);
  if(request.operation==='try-provider'){
   const results=await testDirection(d,async(text,pair)=>{
    const value=await this.runtime.call({action:'translate_preview',text,...pair});
    return value.text;
   });
   return {status:'ready',direction:d,results};
  }
  if(request.operation!=='deploy'||!catalog.byId(request.id))throw Error('MODEL_UNKNOWN');
  const job={token:randomUUID(),id:request.id,status:'checking',controller:new AbortController(),direction:d};
  this.job=job;
  job.work=this.run(job,['hf','mirror','megulit'].includes(request.source)?request.source:'hf');
  return state(job);
 }
 async run(job,source){
  const runtime=this.runtime,{id,direction:d,controller:{signal}}=job;
  const change=status=>{job.status=status;runtime.emit?.('study-model',state(job));};
  let previous=null,changed=false;
  try{
   const settings=new Settings(runtime.root),before=settings.translationSnapshot();
   const advice=await runtime.call({action:'model_advice',purpose:'translate',fresh:true,...d});
   const model=advice.choices.find(m=>m.id===id);
   if(!model||!choices(d).models.some(m=>m.id===id))throw Error('MODEL_DIRECTION');
   if(model.fits==='no')throw Error('MODEL_CAPACITY');
   for(const target of d.targets)probe(d.sourceLanguage,target);
   signal.throwIfAborted();
   const llm=runtime.local(),files=runtime.models(),settingsForModel=options(id);
   const target=llm.local(settingsForModel);
   if(!target||llm.status().external||llm.status().starting||await llm.owner(target)==='user')throw Error('MODEL_PORT');
   if(!model.installed){
    change('downloading');
    await download(job,()=>files.download(id,source,{verify:true}),()=>files.jobs[id]);
   }
   change('verifying');
   await files.verify(id,signal);
   if(!llm.status().installed){
    change('runtime');
    await download(job,()=>llm.download(),()=>llm.job);
   }
   signal.throwIfAborted();
   if(llm.status().starting||await llm.owner(target)==='user')throw Error('MODEL_PORT');
   signal.throwIfAborted();
   change('starting');
   const current=llm.server;
   if(current&&!current.exited)previous={...options(current.modelId),baseUrl:'http://127.0.0.1:'+current.port+'/v1'};
   changed=!previous||previous.model!==id||current.port!==target.port;
   if(changed&&previous)await llm.stop();
   const candidate={...settingsForModel};
   await llm.ensure(candidate,{signal});
   if(llm.status().modelId!==id||await llm.owner(target)!=='megulit')throw Error('MODEL_START');
   signal.throwIfAborted();
   change('trial');
   const translator=createTranslationService((url,init)=>{
    if(new URL(url).origin!==target.origin)throw Error('MODEL_PORT');
    return fetch(url,{...init,redirect:'error',signal:AbortSignal.any([signal,init.signal].filter(Boolean))});
   });
   const results=await testDirection(d,(text,pair)=>translator.translate(text,{...candidate,...pair},()=>!signal.aborted));
   signal.throwIfAborted();
   if(runtime.stopped||llm.status().modelId!==id||await llm.owner(target)!=='megulit')throw Error('MODEL_START');
   signal.throwIfAborted();
   settings.commitTranslation(before,settingsForModel);
   job.results=results;
   changed=false;
   change('ready');
   try{await runtime.settingsSaved?.({scope:'translation',values:settingsForModel});}catch{}
  }catch(error){
   job.reason=/^MODEL_[A-Z_]+$/.test(error.message)?error.message:'MODEL_'+job.status.toUpperCase();
   if(changed){
    const llm=runtime.local();
    try{
     if(llm.server?.modelId===id)await llm.stop();
     if(!runtime.stopped&&previous&&!llm.server)await llm.ensure(previous);
    }catch{job.reason='MODEL_RESTORE';}
   }
   change(signal.aborted?'cancelled':'failed');
  }
 }
 async stop(){
  this.job?.controller.abort();
  await this.job?.work;
 }
}
module.exports={direction,choices,probe,testDirection,Deployment};
