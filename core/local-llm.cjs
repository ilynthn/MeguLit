// SPDX-License-Identifier: GPL-3.0-or-later
// Runs the downloaded offline translation models (user, 2026-11-03: Sakura/GalTransl only printed "fetch failed",
// because nothing served http://127.0.0.1:8080; ToMe downloaded the GGUF files but never ran them).
// ToMe now keeps a pinned llama.cpp runtime (official ggml-org release, Vulkan build: one package for NVIDIA, AMD and
// Intel GPUs, falls back to the CPU), starts llama-server with an installed model when a local engine is used and
// nothing answers on its address, and stops it when ToMe exits. A server the user runs on that address is used as is.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn,execFile}=require('node:child_process');

// Pinned build, about two weeks old when chosen; the digest is GitHub's published SHA-256 for this asset.
const RUNTIME={version:'b11765',file:'llama-b11765-bin-win-vulkan-x64.zip',size:36750848,
 url:'https://github.com/ggml-org/llama.cpp/releases/download/b11765/llama-b11765-bin-win-vulkan-x64.zip',
 sha256:'950f31438859814166547b7d70feb3fb3a7afeffc413a95487cd80a98dd05b45'};
// Which installed model a local engine starts with: Galgame models first for Sakura, the general model first otherwise.
/* a model none of whose starts worked is not loaded again for the next lines: each start reads gigabytes (#2832: four starts per line) */
const AGAIN_MS=60000;
const ORDER={sakura:['galtransl4b','sakuragal7b','sakura7b','sakuragal14b','sakura14b','qwen3_8b'],llamacpp:['qwen3_8b','galtransl4b','sakuragal7b','sakura7b','sakuragal14b','sakura14b']};

class LocalLlm{
 /* advise(model,{file,manualCtx}): the -c and -ngl to start with (core/hardware-advisor.cjs serverArgs, from what is free right then);
    prefs(): the user's settings (the 本地模型窗口 choice) */
 constructor({root,models,logs,fetchImpl=globalThis.fetch,spawnImpl=spawn,extract,advise,prefs=()=>({}),gameRunning=()=>false}){
  this.gameRunning=gameRunning;this.generation=0;this.failed=new Map();this.gaveUp=new Map();
  this.root=root;this.models=models;this.fetch=fetchImpl;this.spawn=spawnImpl;this.advise=advise||((id,o)=>require('./hardware-advisor.cjs').serverArgs(id,o));this.prefs=prefs;this.dir=path.join(root,'runtime','llama');
  this.logFile=logs?path.join(logs,'local-llm.log'):null;this.job=null;this.server=null;this.starting=null;
  this.extract=extract||((zip,dir)=>new Promise((resolve,reject)=>execFile(path.join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),['-xf',zip,'-C',dir],{windowsHide:true},e=>e?reject(e):resolve())));
 }
 log(line){if(!this.logFile)return;try{fs.appendFileSync(this.logFile,new Date().toISOString()+' '+line+'\n');}catch{}}
 exe(){if(process.platform==='darwin')return '';const direct=path.join(this.dir,'llama-server.exe');if(fs.existsSync(direct))return direct;
  try{for(const d of fs.readdirSync(this.dir,{withFileTypes:true}))if(d.isDirectory()){const p=path.join(this.dir,d.name,'llama-server.exe');if(fs.existsSync(p))return p;}}catch{}return '';}
 status(){const j=this.job;return {placement:this.server&&this.placement?this.placement:null,...(process.platform==='darwin'?{external:true,version:'',size:0}:{version:RUNTIME.version,size:RUNTIME.size}),installed:!!this.exe(),running:!!this.server,starting:!!this.starting,model:this.server?.model||'',modelId:this.server?.modelId||'',ngl:this.server?Number(this.server.ngl):null,ctx:this.server?.ctx||null,job:j?{state:j.state,received:j.received,total:j.total,error:j.error}:null};}
 download(){
  if(process.platform==='darwin')throw Error('LOCAL_SERVER_OFFLINE');
  if(this.job?.state==='downloading')return this.status();
  const controller=new AbortController(),job={state:'downloading',received:0,total:RUNTIME.size,error:'',controller};this.job=job;
  const zip=path.join(this.root,'runtime',RUNTIME.file),stage=this.dir+'.new';
  job.work=(async()=>{try{
    fs.mkdirSync(path.dirname(zip),{recursive:true});
    /* v1.1.4 (user: download speed is the big problem): mainland China lists the GitHub mirrors from setup/runtime.json
       first, like the runtime packs. 2026-11-19: core/fast-download.cjs measures them all at once and pulls the fast ones
       in parallel Range pieces; a slow or silent connection moves to another source; finished pieces survive a retry.
       SHA-256 must match. */
    /* 2026-11-20: every source for the GitHub URL from setup/runtime.json (core/download-sources.cjs, the list setup uses too) */
    const fast=require('./fast-download.cjs'),china=fast.inChina();
    const urls=require('./download-sources.cjs').expand(RUNTIME.url,{china,root:this.root});
    await fast.download({urls,china,dest:zip,size:RUNTIME.size,sha256:RUNTIME.sha256,fetch:this.fetch,signal:controller.signal,onProgress:p=>{job.received=p.received;},log:line=>this.log('runtime '+line)});
    this.log('runtime downloaded');
    fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(stage,{recursive:true});await this.extract(zip,stage);
    if(!fs.existsSync(path.join(stage,'llama-server.exe'))&&!fs.readdirSync(stage).some(n=>fs.existsSync(path.join(stage,n,'llama-server.exe'))))throw Error('llama-server.exe missing');
    await this.stop();fs.rmSync(this.dir,{recursive:true,force:true});fs.renameSync(stage,this.dir);job.state='done';this.log('runtime '+RUNTIME.version+' installed');
   }catch(e){job.state=controller.signal.aborted?'cancelled':'error';job.error=controller.signal.aborted?'':String(e.message||e);this.log('runtime download failed: '+job.error);}
   finally{try{fs.rmSync(zip,{force:true});}catch{}try{fs.rmSync(stage,{recursive:true,force:true});}catch{}}})();
  return this.status();
 }
 cancel(){this.job?.controller?.abort();return this.status();}
 async remove(){await this.stop();fs.rmSync(this.dir,{recursive:true,force:true});this.job=null;return this.status();}
 // A local engine pointing at this machine: make sure something answers there, starting llama-server if needed.
 local(options){const provider=String(options?.provider||'');if(!ORDER[provider])return null;
  let url;try{url=new URL(String(options.baseUrl||'http://127.0.0.1:8080/v1'));}catch{return null;}
  if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))return null;
  return {provider,port:Number(url.port)||(url.protocol==='https:'?443:80),origin:url.origin,model:String(options.model||'')};}
 async alive(origin){try{const res=await this.fetch(origin+'/health',{redirect:'error',signal:AbortSignal.timeout(1500)});return res.ok;}catch{return false;}}
 /* 2026-11-29 who serves a local engine's address: 'megulit' (this server runs there), 'user' (something else answers there, on
    /health or, for servers without it, /v1/models: it is used as it is), or 'none' (MeguLit starts its own there when translating).
    The one place this is decided: ensure() and the 模型名 field (services/runtime.cjs local_models) both ask it. */
 async owner(target){
  if(this.server&&!this.server.exited&&this.server.port===target.port&&await this.alive(target.origin))return 'megulit';
  if(await this.alive(target.origin))return 'user';
  try{const res=await this.fetch(target.origin+'/v1/models',{redirect:'error',signal:AbortSignal.timeout(1500)});if(res.ok)return 'user';}catch{}
  return 'none';
 }
 pick(target){const installed=this.models.status().models.filter(m=>m.installed);if(!installed.length)return null;
  const named=installed.find(m=>m.id===target.model||m.file===target.model);if(named)return named;
  for(const id of ORDER[target.provider]){const m=installed.find(x=>x.id===id);if(m)return m;}return installed[0];}
 /* 2026-11-29 the request is told which model file MeguLit's server runs (options.localModel): Sakura and GalTransl models take
    different prompts (core/providers.cjs sakuraFamily). A server the user runs keeps what the user typed as the model name. */
 async ensure(options,{signal,manual=false}={}){
  try{await this.ensureServer(options,signal,manual);}finally{
  if(options){const target=this.local(options);
  if(target&&this.server&&!this.server.exited&&this.server.port===target.port)options.localModel=this.server.model;else delete options.localModel;}}
 }
 async ensureServer(options,signal,manual=false){
  signal?.throwIfAborted();
  const target=this.local(options);if(!target)return;
  if(this.server&&this.server.port===target.port&&await this.alive(target.origin))return;
  if(!this.server&&(await this.owner(target))==='user')return; // the user's own server
  if(process.platform==='darwin')throw Error('LOCAL_SERVER_OFFLINE');
  if(this.starting)return this.starting;
  signal?.throwIfAborted();
  /* v1.1.1: the model alone cannot translate. Fetch the pinned runtime in the background and say so, instead of failing
     every line; the next line after the download finishes starts the server. */
  if(!this.exe()){if(this.job?.state!=='downloading'){this.log('runtime missing; downloading for '+target.provider);this.download();}
   const j=this.job,pct=j&&j.total?Math.floor(j.received/j.total*100):0;throw Object.assign(Error('LOCAL_RUNTIME_DOWNLOADING:'+pct),{code:'LOCAL_RUNTIME_DOWNLOADING'});}
  this.starting=this.start(target,signal,manual).finally(()=>{this.starting=null;});return this.starting;
 }
 async start(target,signal,manual=false){
  const exe=this.exe();if(!exe)throw Object.assign(Error('LOCAL_RUNTIME_MISSING'),{code:'LOCAL_RUNTIME_MISSING'});
  const model=this.pick(target);if(!model)throw Object.assign(Error('LOCAL_MODEL_MISSING'),{code:'LOCAL_MODEL_MISSING'});
  const Memory=require('./memory-pressure.cjs'),fail=()=>{throw Object.assign(Error('LOCAL_SERVER_FAILED'),{code:'LOCAL_SERVER_FAILED'});};
  if(!manual&&(Date.now()-(this.gaveUp.get(model.id)??-Infinity)<AGAIN_MS||Memory.held()))fail();
  await this.stop();this.placement=null;
  /* a Stop (or Remove, an update, closing MeguLit) while this start runs ends it: no further fallback is started after it */
  const generation=this.generation;
  /* 2026-11-29 the window and the layers on the graphics card from what is free now, read after the old server let go of its memory
     (core/hardware-advisor.cjs). When a start fails: a smaller window, then fewer layers, then the CPU, never forcing more onto the
     card than it holds. Unknown hardware or model: the old order, everything on the card, then the CPU, with 4096. */
  const plan=await this.plan(model);
  if(!plan.length){this.log('not started: no memory left');this.gaveUp.set(model.id,Date.now());Memory.note();fail();}
  for(const {ctx,ngl} of plan){const layers=String(ngl);
   signal?.throwIfAborted();
   if(generation!==this.generation){this.log('start cancelled');throw Object.assign(Error('LOCAL_SERVER_STOPPED'),{code:'LOCAL_SERVER_STOPPED'});}
   /* a start that failed in the last half hour is not tried again first (each try reloads the model) */
   const tried=this.failed.get(model.id+'|'+ctx+'|'+ngl);if(tried&&Date.now()-tried<30*60*1000&&plan.some(p=>!this.failed.has(model.id+'|'+p.ctx+'|'+p.ngl)))continue;
   const args=['-m',this.models.file(model),'--host','127.0.0.1','--port',String(target.port),'-ngl',layers,'-c',String(ctx)];
   this.log('start '+model.file+' port='+target.port+' ngl='+layers+' ctx='+ctx);
   const child=this.spawn(exe,args,{cwd:path.dirname(exe),windowsHide:true,stdio:['ignore','pipe','pipe']});
   const server={child,port:target.port,model:model.file,modelId:model.id,ngl:Number(layers),ctx,exited:false,tail:''};this.server=server;
   const keep=d=>{server.tail=(server.tail+String(d)).slice(-2000);};child.stdout?.on('data',keep);child.stderr?.on('data',keep);
   child.on('exit',code=>{server.exited=true;this.log('server exit code='+code+' '+server.tail.replace(/\s+/g,' ').slice(-400));if(this.server===server)this.server=null;});
   child.on('error',e=>{server.exited=true;this.log('server error '+e.message);if(this.server===server)this.server=null;});
   // Loading a 4-8 GB model takes a while on the first start.
   for(let waited=0;waited<180000&&!server.exited;waited+=500){
    signal?.throwIfAborted();
    if(await this.alive(target.origin)){this.placement=this.describe(plan,{ctx,ngl},model);this.log('ready ngl='+layers+' ctx='+ctx);this.gaveUp.delete(model.id);return;}
    await new Promise(r=>setTimeout(r,500));
   }
   signal?.throwIfAborted();
   this.failed.set(model.id+'|'+ctx+'|'+ngl,Date.now());
   if(!server.exited){this.log('server not ready in time');await this.stop();break;}
  }
  this.gaveUp.set(model.id,Date.now());fail();
 }
 /* the starts to try, best first; none when no start can get its memory */
 async plan(model){
  const out=[],add=(ctx,ngl)=>{if(!out.some(a=>a.ctx===ctx&&a.ngl===ngl))out.push({ctx,ngl});};
  let advice=null;try{advice=await this.advise(model.id,{file:this.models.file(model),manualCtx:Number(this.prefs()?.localContext)||undefined,gameRunning:!!this.gameRunning()});}catch(error){this.log('advice failed: '+error.message);}
  out.layers=advice?.layers||null;
  if(advice&&advice.fits!=='no'){
   this.log('advice '+advice.fits+' ctx='+advice.ctx+' ngl='+advice.ngl+(advice.layers?'/'+advice.layers:''));
   add(advice.ctx,advice.ngl);
   for(const c of [8192,4096])if(c<advice.ctx)add(c,advice.ngl);
   if(advice.ngl>0){const all=advice.ngl>=99?(advice.layers||32):advice.ngl;for(const n of [Math.floor(all*3/4),Math.floor(all/2)])if(n>0&&n<all)add(4096,n);}
  }else if(advice?.commitShort)return out;
  else if(!advice?.cardShort)add(4096,99);
  add(4096,0);
  return out;
 }
 /* what the panel says about the start: the planned one, or how far it had to fall back */
 describe(plan,used,model){return {ctx:used.ctx,ngl:used.ngl,layers:plan.layers||null,fellBack:plan[0]&&(plan[0].ctx!==used.ctx||plan[0].ngl!==used.ngl),model:model.id};}
 async stop(){this.generation++;this.placement=null;const s=this.server;this.server=null;if(!s||s.exited)return;
  await new Promise(resolve=>{s.child.once('exit',resolve);try{s.child.kill();}catch{resolve();}setTimeout(resolve,3000);});}
}
module.exports={LocalLlm,RUNTIME};
