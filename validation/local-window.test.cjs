// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 a model on this computer: the previous lines and the game profile fill the window its server reports instead of
   assuming 4k (core/local-window.cjs). The servers are fakes; what is asserted is what each request carries. */
const test=require('node:test'),assert=require('node:assert/strict');
const win=require('../core/local-window.cjs'),budget=require('../core/context-budget.cjs');
const {createTranslationService}=require('../core/providers.cjs');
const reply=v=>({ok:true,json:async()=>v});

test('the window each kind of server reports',async()=>{
 const at=(routes)=>async(url,init)=>{for(const [re,v] of routes)if(re.test(url))return typeof v==='function'?v(url,init):reply(v);return {ok:false,status:404};};
 assert.equal(await win.read(at([[/\/props$/,{default_generation_settings:{n_ctx:8192}}]]),{provider:'llamacpp',baseUrl:'http://127.0.0.1:8080/v1'}),8192,'llama-server');
 assert.equal(await win.read(at([[/\/api\/ps$/,{models:[{name:'qwen2.5:7b',model:'qwen2.5:7b',context_length:16384}]}]]),{provider:'ollama',baseUrl:'http://127.0.0.1:11434/v1',model:'qwen2.5:7b'}),16384,'Ollama: what the loaded model runs with, however it was set');
 assert.equal(await win.read(at([[/\/props$/,{default_generation_settings:{n_ctx:8192}}]]),{provider:'llamacpp',baseUrl:'http://127.0.0.1:1234/v1'}),8192,'a llama-server on LM Studio\'s port is still read');
 let asked;assert.equal(await win.read(at([[/\/api\/show$/,(url,init)=>{asked=JSON.parse(init.body).model;return reply({parameters:'temperature 0.7\nnum_ctx 8192',model_info:{'qwen2.context_length':32768}});}]]),{provider:'ollama',baseUrl:'http://127.0.0.1:11434/v1',model:'qwen2.5:7b'}),8192,'Ollama, num_ctx set');
 assert.equal(asked,'qwen2.5:7b');
 assert.equal(await win.read(at([[/\/api\/show$/,{parameters:'temperature 0.7',model_info:{'qwen2.context_length':32768}}]]),{provider:'ollama',baseUrl:'http://127.0.0.1:11434/v1',model:'m'}),win.OLLAMA_DEFAULT,'Ollama runs with its own default when num_ctx is not set, not the training length');
 assert.equal(await win.read(at([[/\/api\/show$/,{parameters:'num_ctx 8192',model_info:{'llama.context_length':2048}}]]),{provider:'ollama',baseUrl:'http://127.0.0.1:11434/v1',model:'m'}),2048,'never past the training length');
 assert.equal(await win.read(at([[/\/api\/v0\/models$/,{data:[{id:'qwen/qwen3-8b',state:'loaded',max_context_length:32768,loaded_context_length:12000},{id:'other',state:'not-loaded',max_context_length:32768}]}]]),{provider:'lmstudio',baseUrl:'http://127.0.0.1:1234/v1',model:'qwen/qwen3-8b'}),12000,'LM Studio: the loaded length, not the training one');
 assert.equal(await win.read(at([[/\/api\/v0\/models$/,{data:[{id:'m',state:'not-loaded',max_context_length:32768}]}]]),{provider:'lmstudio',baseUrl:'http://127.0.0.1:1234/v1',model:'m'}),null,'not loaded: unknown');
 assert.equal(await win.read(at([[/\/props$/,{nothing:1}]]),{provider:'llamacpp',baseUrl:'http://127.0.0.1:8080/v1'}),null,'nothing usable: unknown');
 assert.equal(await win.read(async()=>{throw Error('down');},{provider:'llamacpp',baseUrl:'http://127.0.0.1:8080/v1'}),null,'a server that does not answer: unknown');
 assert.equal(win.contextTokens(4096),1496,'4k gives about the old LOCAL_TOKENS');assert.equal(win.contextTokens(8192,300),5292);assert.equal(win.contextTokens(2048),500);
});

const KANA='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
const line=i=>{let s='',x=i*7919+13;for(let k=0;k<30;k++){s+=KANA[x%KANA.length];x=Math.floor(x/3)+i*31+k*17;}return '「'+s+'」';};
test('a local server with a 16k window: once it is read, requests carry more previous lines than the 4k assumption allows',async()=>{
 const bodies=[];let props=0;
 const service=createTranslationService(async(url,request)=>{if(/\/props$/.test(url)){props++;return reply({default_generation_settings:{n_ctx:16384}});}
  bodies.push(JSON.parse(request.body));return reply({choices:[{message:{content:'译文'+bodies.length}}]});},'k');
 const o={provider:'llamacpp',baseUrl:'http://127.0.0.1:8080/v1',model:'m',contextEnabled:true,contextLines:80,contextTokens:16000};
 const tokensOf=b=>{try{return JSON.parse(b.messages.at(-1).content).previous.reduce((n,h)=>n+budget.lineTokens(h),0);}catch{return 0;}};
 for(let i=0;i<40;i++)await service.translate(line(i),o);
 const first=tokensOf(bodies[39]);
 await new Promise(r=>setTimeout(r,20));
 for(let i=40;i<80;i++)await service.translate(line(i),o);
 const later=tokensOf(bodies.at(-1));
 assert.ok(first<=budget.LOCAL_TOKENS,'before the window is known: the 4k budget ('+first+')');
 assert.ok(later>budget.LOCAL_TOKENS,'after: the 16k window is used ('+later+')');assert.ok(later<=win.contextTokens(16384));
 assert.equal(props,1,'read once, not per line');
 /* the user's own budget still caps it */
 const capped=[];const s2=createTranslationService(async(url,request)=>{if(/\/props$/.test(url))return reply({default_generation_settings:{n_ctx:16384}});capped.push(JSON.parse(request.body));return reply({choices:[{message:{content:'译'}}]});},'k');
 for(let i=0;i<5;i++)await s2.translate(line(i),{...o,contextTokens:1000});await new Promise(r=>setTimeout(r,20));for(let i=5;i<80;i++)await s2.translate(line(i),{...o,contextTokens:1000});
 assert.ok(tokensOf(capped.at(-1))<=1000,'the token budget set by the user is never exceeded');
});

test('a hosted engine never asks for a window',async()=>{
 const urls=[];const s=createTranslationService(async url=>{urls.push(url);return reply({choices:[{message:{content:'译'}}]});},'k');
 for(let i=0;i<3;i++)await s.translate(line(i),{provider:'gpt',contextEnabled:true});await new Promise(r=>setTimeout(r,20));
 assert.ok(urls.every(u=>/chat\/completions$/.test(u)));
});

test('a server that restarts with a smaller window: the refused line makes it read again, and the next lines fit',async()=>{
 let n=16384,refused=0;const bodies=[];
 const service=createTranslationService(async(url,request)=>{if(/\/props$/.test(url))return reply({default_generation_settings:{n_ctx:n}});
  const b=JSON.parse(request.body),size=b.messages.reduce((t,m)=>t+budget.tokens(m.content),0);
  if(size>n){refused++;return {ok:false,status:400,json:async()=>({error:'too long'})};}bodies.push(b);return reply({choices:[{message:{content:'译文'+bodies.length}}]});},'k');
 const o={provider:'llamacpp',baseUrl:'http://127.0.0.1:8080/v1',model:'m',contextEnabled:true,contextLines:80,contextTokens:16000};
 const settle=()=>new Promise(r=>setTimeout(r,20));
 const long=i=>line(i)+line(i+1000)+line(i+2000);/* about 100 kana: 80 of them are far past 4k */
 for(let i=0;i<5;i++)await service.translate(long(i),o);await settle();
 for(let i=5;i<80;i++)await service.translate(long(i),o);
 n=4096;/* restarted with -c 4096 */
 let failed=0;for(let i=80;i<90;i++){try{await service.translate(long(i),o);}catch{failed++;}await settle();}
 assert.ok(refused>=1,'the first line after the restart is refused');assert.ok(failed<=1,'only that one: the window is read again at once ('+failed+' failed)');
 assert.ok(budget.tokens(JSON.stringify(bodies.at(-1).messages))<=4096,'the next lines fit the smaller window');
});
