// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the context window a model on this computer actually runs with, read from its server, so the previous lines and the
   game profile a request carries fill it instead of assuming 4k (core/context-budget.cjs LOCAL_TOKENS):
   - llama-server (MeguLit's own, a user's): GET /props, default_generation_settings.n_ctx (per slot)
   - Ollama: GET /api/ps, context_length of the model while it is loaded (what it runs with, whatever set it); before it is loaded,
     POST /api/show {model}: the num_ctx the model was given, else Ollama's own default (4096), never past its training length
   - LM Studio: GET /api/v0/models, loaded_context_length of the model (never max_context_length, the training length)
   - an Ollama or LM Studio port that does not answer as one: /props, in case it is a llama-server
   null when the server says nothing usable; the caller keeps the 4k assumption. Read once per server and model, kept 5 minutes. */
const OLLAMA_DEFAULT=4096,TTL=5*60*1000;

async function json(fetcher,url,init={}){
 const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(1500),...init});
 if(!r?.ok)return null;try{return await r.json();}catch{return null;}
}
const positive=v=>{const n=Number(v);return Number.isSafeInteger(n)&&n>=512&&n<=1048576?n:null;};
async function read(fetcher,{provider,baseUrl,model}){
 let origin;try{origin=new URL(baseUrl).origin;}catch{return null;}
 const name=String(model||'');
 if(provider==='ollama'||/:11434$/.test(origin)){
  const ps=await json(fetcher,origin+'/api/ps').catch(()=>null);
  if(Array.isArray(ps?.models)){const m=ps.models.find(x=>x?.name===name||x?.model===name);if(m&&positive(m.context_length))return positive(m.context_length);}
  const v=await json(fetcher,origin+'/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:name})}).catch(()=>null);
  if(v){const set=/(?:^|\n)\s*num_ctx\s+(\d+)/.exec(String(v.parameters||''));
   const train=Object.entries(v.model_info||{}).find(([k])=>/\.context_length$/.test(k))?.[1];
   const n=positive(set?.[1])||OLLAMA_DEFAULT;return positive(train)?Math.min(n,positive(train)):n;}
 }
 if(provider==='lmstudio'||/:1234$/.test(origin)){
  const v=await json(fetcher,origin+'/api/v0/models').catch(()=>null);
  if(Array.isArray(v?.data)){const m=v.data.find(x=>x?.id===name)||(v.data.filter(x=>x?.state==='loaded').length===1?v.data.find(x=>x?.state==='loaded'):null);return positive(m?.loaded_context_length);}
 }
 const v=await json(fetcher,origin+'/props').catch(()=>null);
 return positive(v?.default_generation_settings?.n_ctx??v?.n_ctx);
}
/* one cache per translation service. peek(): the window last read (null when unknown or not read yet), never waiting; refresh():
   reads it again when it is older than TTL, after a translation, so a request never waits on it (the first lines of a session go
   with the 4k assumption) */
function windows(fetcher){
 const cache=new Map(),busy=new Set(),keyOf=o=>[o.provider,o.baseUrl,o.model].join('|');
 const peek=options=>cache.get(keyOf(options))?.n??null;
 /* a request the server refused: what was read may be out of date (the server restarted with a smaller window) */
 const forget=options=>{cache.delete(keyOf(options));};
 const refresh=async options=>{const key=keyOf(options),hit=cache.get(key);if((hit&&Date.now()-hit.at<TTL)||busy.has(key))return hit?.n??null;
  busy.add(key);let n=null;try{n=await read(fetcher,options);}catch{}finally{busy.delete(key);}cache.set(key,{n,at:Date.now()});return n;};
 return {peek,refresh,forget};
}
/* the tokens the previous lines and the profile may take in a window of n: the rest holds the instructions, the per-game prompt,
   the line and the answer. 4096 gives about the old 1500. */
const RESERVE=2600;
function contextTokens(n,promptTokens=0){return n?Math.max(500,Math.min(16000,n-RESERVE-promptTokens)):null;}

module.exports={windows,read,contextTokens,RESERVE,OLLAMA_DEFAULT};
