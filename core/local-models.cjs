// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the models a server on this computer offers, for the 模型名 field (owner: 「这里不用改模型名吗」): a list to pick from,
   the one loaded now, or that the server cannot be reached.
   - Ollama: GET /api/tags (installed), GET /api/ps (loaded now)
   - LM Studio: GET /api/v0/models (each with state loaded / not-loaded), else /v1/models
   - llama-server and others: GET /v1/models (the file it runs)
   Only addresses on this computer are asked; nothing goes elsewhere. */
const {isLocalBase,normalizeBase}=require('./providers.cjs');

async function json(fetcher,url){
 const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(1500)});
 if(!r?.ok)throw Error('HTTP '+r?.status);return r.json();
}
const names=list=>[...new Set((Array.isArray(list)?list:[]).map(x=>typeof x==='string'?x:x?.id||x?.name||x?.model).filter(x=>typeof x==='string'&&x.trim()).map(x=>x.slice(0,200)))].slice(0,200);

/* {reachable, models, loaded, origin}; reachable false when nothing answered; local false for an address elsewhere */
async function list(fetcher,{provider,baseUrl}){
 let base;try{base=normalizeBase(baseUrl||'');}catch{return {local:false,reachable:false,models:[],loaded:''};}
 if(!isLocalBase(base))return {local:false,reachable:false,models:[],loaded:''};
 const origin=new URL(base).origin;
 try{
  if(provider==='ollama'||/:11434$/.test(origin)){
   const tags=await json(fetcher,origin+'/api/tags');let ps=null;try{ps=await json(fetcher,origin+'/api/ps');}catch{}
   return {local:true,reachable:true,origin,models:names(tags?.models),loaded:names(ps?.models)[0]||''};
  }
  if(provider==='lmstudio'||/:1234$/.test(origin)){
   try{const v=await json(fetcher,origin+'/api/v0/models');const all=(v?.data||[]).filter(m=>!m.type||m.type==='llm'||m.type==='vlm');
    return {local:true,reachable:true,origin,models:names(all),loaded:names(all.filter(m=>m.state==='loaded'))[0]||''};}catch{}
  }
  /* llama-server may give the path it was started with as the id: the file name only (a path can name the Windows user) */
 const v=await json(fetcher,base+'/models');const models=[...new Set(names(v?.data||v?.models).map(n=>n.split(/[\\/]/).pop()))];
  /* llama-server serves one model: that is the loaded one */
  return {local:true,reachable:true,origin,models,loaded:provider==='lmstudio'?'':models[0]||''};
 }catch{return {local:true,reachable:false,origin,models:[],loaded:''};}
}

module.exports={list};
