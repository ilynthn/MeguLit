// SPDX-License-Identifier: GPL-3.0-or-later
// Offline translation models (GGUF weight files) for local servers such as llama.cpp, Ollama or LM Studio.
// ToMe only downloads and deletes these data files in models\; running a model server is up to that server.
'use strict';
const fs=require('node:fs'),path=require('node:path');

/* the recommended models (core/local-model-catalog.json, its owner since 2026-12-12): size in GB, vram = what an 8k window needs, in GB */
const MODELS=require('./local-model-catalog.cjs').MODELS.map(m=>({id:m.id,label:m.name+' '+m.quant,repo:m.repo,file:m.file,size:m.sizeGB,vram:m.vramGB}));
// HuggingFace, or its mainland China mirror.
/* E448 every source is tried in turn (the chosen one first), then MeguLit's own relay; a source that sends nothing for 30 s is dropped */
const SOURCES={hf:'https://huggingface.co',mirror:'https://hf-mirror.com',megulit:'https://dl.megulit.com/hf'};

class ModelStore{
 constructor(root){this.dir=path.join(root,'models');this.jobs={};}
 find(id){const m=MODELS.find(x=>x.id===id);if(!m)throw Error('未知模型');return m;}
 file(m){return path.join(this.dir,m.file);}
 status(){return {dir:this.dir,models:MODELS.map(m=>{const j=this.jobs[m.id];return {id:m.id,label:m.label,size:m.size,vram:m.vram,file:m.file,installed:fs.existsSync(this.file(m)),job:j?{state:j.state,received:j.received,total:j.total,error:j.error}:null};})};}
 download(id,source='hf',{verify=false}={}){
  const m=this.find(id),base=SOURCES[source]||SOURCES.hf;const old=this.jobs[id];if(old?.state==='downloading')return this.status();
  const controller=new AbortController(),job={state:'downloading',received:0,total:0,error:'',controller};this.jobs[id]=job;
  const target=this.file(m);
  job.work=(async()=>{try{
    fs.mkdirSync(this.dir,{recursive:true});
    /* 2026-11-19: core/fast-download.cjs measures every source at once (the chosen one first in the list) and pulls the
       fast ones in parallel Range pieces; a slow or silent connection moves to another source and finished pieces survive
       a cancel or a restart (<file>.part.json), so a 5 GB model never starts over. The size comes from the servers. */
    const order=[base,...Object.values(SOURCES).filter(x=>x!==base),'https://cn-dl.megulit.com/hf'];
    const pinned=verify&&require('./local-model-catalog.cjs').byId(id);
    const urls=order.map(src=>src+'/'+m.repo+'/resolve/'+(pinned?pinned.revision:'main')+'/'+encodeURIComponent(m.file)+(src.includes('dl.megulit.com')?'':'?download=true'));
    job.total=pinned?pinned.bytes:Math.round(m.size*1073741824);
    try{await require('./fast-download.cjs').download({urls,dest:target,...(pinned&&{size:pinned.bytes,sha256:pinned.sha256}),signal:controller.signal,onProgress:p=>{job.received=p.received;if(p.total)job.total=p.total;}});}
    catch(e){if(controller.signal.aborted)throw Error('cancelled');if(pinned&&['HASH_MISMATCH','SIZE_MISMATCH'].includes(e.code))throw Error('MODEL_INTEGRITY');throw Error('下载失败：HuggingFace、国内镜像和 MeguLit 中转都连不上（'+String((e.last&&e.last.message)||e.message||e)+'），请检查网络后重试');}
    job.state='done';
   }catch(e){job.state=controller.signal.aborted?'cancelled':'error';job.error=controller.signal.aborted?'':String(e.message||e);}})();
  return this.status();
 }
 async verify(id,signal){
  const model=this.find(id),file=this.file(model),expected=require('./local-model-catalog.cjs').byId(id);
  const stat=fs.lstatSync(file,{bigint:true});
  if(!stat.isFile()||stat.size!==BigInt(expected.bytes))throw Error('MODEL_INTEGRITY');
  const hash=require('node:crypto').createHash('sha256');
  for await(const block of fs.createReadStream(file,{signal}))hash.update(block);
  const after=fs.lstatSync(file,{bigint:true});
  if(after.ino!==stat.ino||after.dev!==stat.dev||after.mtimeNs!==stat.mtimeNs||after.size!==stat.size||
     hash.digest('hex')!==expected.sha256)throw Error('MODEL_INTEGRITY');
 }
 cancel(id){this.jobs[id]?.controller.abort();return this.status();}
 remove(id){const m=this.find(id);if(this.jobs[id]?.state==='downloading')this.cancel(id);fs.rmSync(this.file(m),{force:true});delete this.jobs[id];return this.status();}
}
module.exports={ModelStore,MODELS};
