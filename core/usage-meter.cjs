// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「你咋知道翻译句子耗费多少 token 呢」): what a translated line really costs, measured. Each provider splits text
   into tokens its own way, so the settings page cannot know the tokens of a line from its characters; the provider says how many it
   counted in the usage of its answer. Each request is kept as a sample: the characters MeguLit sent (core/context-budget.cjs chars)
   and the tokens the provider reported. The settings page multiplies the characters the chosen context would send by the measured
   tokens per character of that engine and model (web/translation-settings.js estimate).
   Machine translation reports no tokens and bills by the character: its samples hold the characters only.
   The samples stay on this computer (translation-usage.json in the config folder) and are never sent anywhere. */
const fs=require('node:fs'),path=require('node:path');
const {chars,lineChars}=require('./context-budget.cjs');

/* the last KEEP requests of each engine and model */
const KEEP=50;
const FILE='translation-usage.json';
/* what the page assumes before any request was measured: a 25-character line and a translation of about the same length, the
   instructions, the line and the JSON around them, and the range of tokens per character the hosted models give for this mix of
   Japanese, Chinese and JSON (DeepSeek, Qwen and Gemini toward the low end, OpenAI in the middle, Claude toward the high end).
   No typical game profile: until one is measured, the page takes what core/game-memory.cjs forRequest sends of its sample. */
const TYPICAL={line:50,entry:81,fixed:200,current:25};
const RANGE=[0.6,1.5];

/* the engine and model a sample belongs to; machine translation has no model worth telling apart */
const keyOf=(provider,model,billing)=>String(provider||'')+'|'+(billing==='chars'?'':String(model||''));

const count=v=>{const n=Number(v);return Number.isFinite(n)&&n>=0?n:null;};
/* the input and output tokens of an answer, whichever form the service reports them in:
   - OpenAI-compatible (OpenAI, DeepSeek, Qwen, Kimi, GLM, the OpenAI-compatible endpoints of Gemini and Claude, llama-server, Ollama,
     LM Studio): usage.prompt_tokens / completion_tokens, cached tokens included in prompt_tokens
   - Anthropic Messages: usage.input_tokens / output_tokens, the cache reads and writes counted apart from input_tokens
   - Gemini generateContent: usageMetadata.promptTokenCount / candidatesTokenCount
   null when the answer says nothing usable */
function usageOf(body){
 const u=body?.usage,g=body?.usageMetadata;
 if(u&&count(u.prompt_tokens)!==null)return {input:count(u.prompt_tokens),output:count(u.completion_tokens)??0};
 if(u&&count(u.input_tokens)!==null)return {input:count(u.input_tokens)+(count(u.cache_read_input_tokens)??0)+(count(u.cache_creation_input_tokens)??0),output:count(u.output_tokens)??0};
 if(g&&count(g.promptTokenCount)!==null)return {input:count(g.promptTokenCount),output:count(g.candidatesTokenCount)??0};
 return null;
}

/* one sample from a request: messages, the text sent (all of it, as the service reads it); previous, the previous lines in it;
   profile, the game profile it carried (core/game-memory.cjs forRequest, whose chars count it); reply, the translation; usage, usageOf the answer (absent for machine translation) */
function sample({messages,text,previous=[],profile=null,reply='',usage=null}){
 const sent=messages?messages.reduce((n,m)=>n+chars(m.content),0):chars(text);
 const out={chars:sent,lines:previous.length,lineChars:previous.reduce((n,h)=>n+lineChars(h),0),contextChars:previous.length?chars(JSON.stringify(previous)):0,profileChars:profile?.notes?profile.chars:0};
 if(usage){out.input=usage.input;out.output=usage.output;out.outChars=chars(reply);}
 return out;
}

/* the samples of one engine and model, summed: n requests; tokens per character sent (null for machine translation); the
   characters a previous line takes of the budget and of the request (its JSON included); what the rest of a request takes (the
   instructions, the line, the JSON); the profile when one was sent; the characters per request */
function summarize(list){
 const rows=(Array.isArray(list)?list:[]).filter(s=>s&&count(s.chars)>0);
 if(!rows.length)return null;
 const sum=k=>rows.reduce((n,s)=>n+(count(s[k])??0),0),n=rows.length;
 const metered=rows.filter(s=>count(s.input)!==null),lined=rows.filter(s=>s.lines>0),profiled=rows.filter(s=>s.profileChars>0);
 const of=(list,k)=>list.reduce((n,s)=>n+(count(s[k])??0),0);
 return {n,chars:sum('chars')/n,
  ratio:metered.length?of(metered,'input')/of(metered,'chars'):null,measured:metered.length,
  output:metered.length?of(metered,'output')/metered.length:null,
  line:lined.length?of(lined,'lineChars')/of(lined,'lines'):null,entry:lined.length?of(lined,'contextChars')/of(lined,'lines'):null,
  fixed:rows.reduce((n,s)=>n+s.chars-(s.contextChars||0)-(s.profileChars||0),0)/n,
  profile:profiled.length?of(profiled,'profileChars')/profiled.length:null};
}

/* one store per config folder, shared by every translation service of the process (the reader's, the script prefetch) */
const stores=new Map();
function open(folder){
 const file=path.join(folder,FILE);
 if(stores.has(file))return stores.get(file);
 let data=null;
 const load=()=>{if(data)return data;try{const v=JSON.parse(fs.readFileSync(file,'utf8'));data=v&&typeof v.engines==='object'&&!Array.isArray(v.engines)?{version:1,engines:v.engines}:{version:1,engines:{}};}catch{data={version:1,engines:{}};}return data;};
 const store={
  record(key,row){if(!key||!row||!(row.chars>0))return;const d=load(),list=Array.isArray(d.engines[key])?d.engines[key]:[];list.push({...row,at:Date.now()});d.engines[key]=list.slice(-KEEP);
   const tmp=file+'.'+process.pid+'.tmp';try{fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(tmp,JSON.stringify(d));fs.renameSync(tmp,file);}catch{try{fs.rmSync(tmp,{force:true});}catch{}}},
  summaries(){const d=load();return Object.fromEntries(Object.entries(d.engines).map(([k,list])=>[k,summarize(list)]).filter(([,v])=>v));},
 };
 stores.set(file,store);return store;
}
/* what the settings page needs: the assumptions and every engine's measured summary */
function forSettings(folder){let engines={};try{engines=open(folder).summaries();}catch{}return {typical:TYPICAL,range:RANGE,engines};}

module.exports={KEEP,FILE,TYPICAL,RANGE,keyOf,usageOf,sample,summarize,open,forSettings};
