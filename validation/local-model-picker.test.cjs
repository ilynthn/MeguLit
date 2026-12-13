// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 2026-11-29 the 模型名 field for a model on this computer. Owner: 「这里不用改模型名吗」. MeguLit's own llama-server (Sakura,
   llama.cpp) needs no name: the field is locked and says which file runs. Ollama / LM Studio: their models to pick from, the loaded
   one filled in; a server that does not answer is named with how to start it. Settings page and Alt+T alike. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {list}=require('../core/local-models.cjs');
const reply=v=>({ok:true,json:async()=>v});

test('what each kind of server offers, asked only on this computer',async()=>{
 const asked=[];const at=routes=>async url=>{asked.push(url);for(const [re,v] of routes)if(re.test(url))return reply(v);return {ok:false,status:404};};
 assert.deepEqual(await list(at([[/\/api\/tags$/,{models:[{name:'qwen2.5:7b'},{name:'llama3:8b'}]}],[/\/api\/ps$/,{models:[{name:'qwen2.5:7b'}]}]]),{provider:'ollama',baseUrl:'http://127.0.0.1:11434/v1'}),
  {local:true,reachable:true,origin:'http://127.0.0.1:11434',models:['qwen2.5:7b','llama3:8b'],loaded:'qwen2.5:7b'});
 assert.deepEqual(await list(at([[/\/api\/v0\/models$/,{data:[{id:'qwen/qwen3-8b',type:'llm',state:'loaded'},{id:'text-embedding',type:'embeddings',state:'not-loaded'},{id:'gemma',type:'llm',state:'not-loaded'}]}]]),{provider:'lmstudio',baseUrl:'http://localhost:1234/v1'}),
  {local:true,reachable:true,origin:'http://localhost:1234',models:['qwen/qwen3-8b','gemma'],loaded:'qwen/qwen3-8b'},'LM Studio: language models only, the loaded one');
 assert.deepEqual((await list(at([[/\/v1\/models$/,{data:[{id:'D:\\Users\\someone\\models\\Galtransl-v4-4B-2601-Q5_K_S.gguf'}]}]]),{provider:'llamacpp',baseUrl:'http://127.0.0.1:8081/v1'})).loaded,'Galtransl-v4-4B-2601-Q5_K_S.gguf','llama-server: the file it runs, without the folder (which can name the Windows user)');
 assert.deepEqual(await list(async()=>{throw Error('refused');},{provider:'ollama',baseUrl:'http://127.0.0.1:11434/v1'}),{local:true,reachable:false,origin:'http://127.0.0.1:11434',models:[],loaded:''});
 asked.length=0;assert.equal((await list(at([]),{provider:'ollama',baseUrl:'http://192.168.1.5:11434/v1'})).local,false);assert.equal(asked.length,0,'another computer is not asked');
});

test('the service: MeguLit\'s own server is managed; Ollama is listed through local_models',async t=>{
 const {startService}=require('./library-views-perf.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-picker-'));require('../services/store.cjs').openStore(root).close();
 const fake=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(req.url==='/api/tags'?{models:[{name:'qwen2.5:7b'}]}:req.url==='/api/ps'?{models:[{name:'qwen2.5:7b'}]}:{}));});
 await new Promise(r=>fake.listen(0,'127.0.0.1',r));
 const service=startService(root);
 t.after(async()=>{fake.close();await service.stop();await new Promise(r=>setTimeout(r,300));fs.rmSync(root,{recursive:true,force:true,maxRetries:8,retryDelay:300});});
 const ollama=await service.call({action:'local_models',provider:'ollama',baseUrl:`http://127.0.0.1:${fake.address().port}/v1`});
 assert.deepEqual([ollama.managed,ollama.reachable,ollama.models,ollama.loaded],[false,true,['qwen2.5:7b'],'qwen2.5:7b']);
 const own=await service.call({action:'local_models',provider:'sakura',baseUrl:'http://127.0.0.1:59173/v1'});
 assert.deepEqual([own.managed,own.running],[true,false],'MeguLit would start its own server there: nothing to enter');
 const theirs=await service.call({action:'local_models',provider:'sakura',baseUrl:'http://127.0.0.1:'+fake.address().port+'/v1'});
 assert.equal(theirs.managed,false,'a server of the user\'s own on a Sakura address: not locked, used as it is');
});

/* Alt+T, in the real reader page in headless Edge; the host's answers are stubbed */
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
/* the engines the service gives the reader (services/runtime.cjs reader_bootstrap) */
const ENGINE_LIST=(()=>{const e=require('../core/engines.cjs');return Object.fromEntries(Object.entries(e.ENGINES).map(([name,engine])=>[name,{label:engine.label,hidden:!!engine.hidden,group:engine.group,kind:engine.kind,keyless:!!engine.keyless,editable:!!engine.editable,pair:!!engine.pair,baseUrl:engine.baseUrl,model:engine.model||'',models:e.modelsFor(name),hint:engine.hint||''}]));})();
const STUB=`(()=>{window.__sent=[];window.__local={};localStorage.clear();
 window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{if(cmd!=='service')return null;const r=args&&args.request||{};
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:${JSON.stringify(ENGINE_LIST)},native:{}};
  if(r.action==='reader_message'){const m=r.message||{};window.__sent.push(m);if(m.type==='v4'&&m.action==='localModels')return {replies:[{method:'v4Deliver',args:[m.id,window.__local[m.args.provider]||null,'']}]};return {replies:[]};}return {};}};})();`;
test('Alt+T: locked with the running file for Sakura, the Ollama models to pick from, a hint when nothing answers',{skip:!hasEdge&&'Edge unavailable',timeout:120000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-picker-edge-')),root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:8,retryDelay:300});}catch{}});
 web=await startWeb(service);edge=await startEdge(path.join(temp,'edge'));const {send,evaluate}=edge;
 const until=async(js,ms=60000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await evaluate(js).catch(()=>false))return;await sleep(200);}throw new Error('timed out waiting for '+js);};
 await send('Page.addScriptToEvaluateOnNewDocument',{source:STUB});
 await openAppPage(edge, 'reader', `http://127.0.0.1:${web.address().port}/reader/index.html`);
 await evaluate(`window.__local={sakura:{managed:true,running:true,loaded:'Galtransl-v4-4B-2601-Q5_K_S.gguf',models:[],reachable:true},ollama:{managed:false,reachable:true,models:['llama3:8b','gemma2:9b'],loaded:'llama3:8b'},lmstudio:{managed:false,reachable:false,models:[],loaded:''}}`);
 await evaluate('window.__megulitChinese.galStatus({bound:true,interfaceMode:"translation"})');
 await evaluate('window.__megulitChinese.toggleGalMenu()');
 await until("!!document.querySelector('.megulit-cn-dialog[open] [data-menu-key=translate]')");
 await evaluate('document.querySelector(".megulit-cn-dialog[open] [data-menu-key=translate]").click()');
 await until("!!document.querySelector('.megulit-cn-dialog[open] [name=provider]')");
 const pick=async p=>{await evaluate(`(()=>{const s=document.querySelector('.megulit-cn-dialog[open] [name=provider]');s.value=${JSON.stringify(p)};s.dispatchEvent(new Event('change',{bubbles:true}));s.dispatchEvent(new Event('input',{bubbles:true}));})()`);await sleep(700);};
 const state=()=>evaluate("(()=>{const f=document.querySelector('.megulit-cn-dialog[open] [name=model]'),n=f.closest('label').querySelector('small.model-note');return {readOnly:f.readOnly,value:f.value,note:n?.textContent||'',options:[...document.querySelectorAll('#megulit-reader-model-list option')].map(o=>o.value),hidden:f.closest('label').hidden}})()");
 await pick('sakura');let s=await state();
 assert.equal(s.readOnly,true);assert.match(s.note,/由 MeguLit 管理，无需填写/);assert.match(s.note,/Galtransl-v4-4B-2601-Q5_K_S\.gguf/);
 await evaluate("document.querySelector('.megulit-cn-dialog[open] [name=model]').scrollIntoView({block:'center'})");await sleep(300);
 if(process.env.MEGULIT_SHOT_DIR){const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(process.env.MEGULIT_SHOT_DIR,'altt-sakura.png'),Buffer.from(shot.data,'base64'));}
 await pick('ollama');s=await state();
 assert.equal(s.readOnly,false);assert.deepEqual(s.options,['llama3:8b','gemma2:9b']);assert.equal(s.value,'llama3:8b','the engine default qwen2.5:7b is not on this server: the loaded model replaces it');assert.match(s.note,/当前加载：llama3:8b/);
 if(process.env.MEGULIT_SHOT_DIR){const shot=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(process.env.MEGULIT_SHOT_DIR,'altt-ollama.png'),Buffer.from(shot.data,'base64'));}
 await pick('lmstudio');s=await state();
 assert.equal(s.readOnly,false);assert.match(s.note,/连不上本地服务（http:\/\/127\.0\.0\.1:1234）.*LM Studio/);
 await pick('deepseek');s=await state();assert.equal(s.readOnly,false,'a hosted engine: free text');assert.equal(s.note,'');
});

/* the settings page, real web UI on a demo root; local_models answered by fixtures */
test('settings page: the model field has labels meant for a model; a local model is picked in its own step, unless the address is another computer\'s',{skip:!hasEdge&&'Edge unavailable',timeout:180000},async()=>{
 const {openDemo,sleep}=require('../tools/readme-shots/lib.cjs');
 const fixtures={local_models:req=>/192\.168\./.test(req.baseUrl||'')?{managed:false,local:false,reachable:false,models:[],loaded:''}:req.provider==='ollama'?{managed:false,local:true,reachable:true,models:['llama3:8b','gemma2:9b'],loaded:'llama3:8b'}:req.provider==='lmstudio'?{managed:false,local:true,reachable:false,models:[],loaded:''}:req.provider==='llamacpp'?{managed:false,local:false,reachable:false,models:[],loaded:''}:{managed:true,running:true,loaded:'Galtransl-v4-4B-2601-Q5_K_S.gguf',models:[],reachable:true}};
 const d=await openDemo({fixtures});
 try{
  /* the 翻译 button once the settings page has drawn it, and the page once it shows the model field (not clicked by text after fixed
     pauses: a slow settings_get left the page a spinner and both clicks found nothing, as in local-model-two-step.test.cjs) */
  const until=async(js,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await d.evaluate(js).catch(()=>false))return;await sleep(150);}throw new Error('timed out waiting for '+js);};
  await d.go('settings','',0);
  await until("!!document.querySelector('.settings-nav [data-section=translation]')");
  await d.evaluate("document.querySelector('.settings-nav [data-section=translation]').click()");
  await until("!!document.querySelector('.settings-nav [data-section=translation].active')&&!!document.querySelector('[name=model]')?.closest('.font-control')?.querySelector('select')");
  const first=await d.evaluate("[...(document.querySelector('[name=model]').closest('.font-control')?.querySelector('select')?.options||[])].map(o=>o.textContent)");
  assert.equal(first[0],'引擎默认','labels meant for a model from the first time the page opens, not the font picker\'s');assert.ok(!first.includes('系统默认'));
  const pick=(p,base)=>d.evaluate(`(async()=>{document.querySelector('[data-kind=local]')?.click();await new Promise(r=>setTimeout(r,300));const s=document.querySelector('[name=provider]');s.value=${JSON.stringify(p)};s.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,600));
   if(${JSON.stringify(base||'')}){const b=document.querySelector('[name=baseUrl]');b.value=${JSON.stringify(base||'')};b.dispatchEvent(new Event('input',{bubbles:true}));b.dispatchEvent(new Event('change',{bubbles:true}));}await new Promise(r=>setTimeout(r,900));const lm=document.querySelector('.lm-panel'),row=document.querySelector('[name=model]').closest('.settings-row');
   const m=document.querySelector('[name=model]'),n=document.querySelector('.model-note'),sel=m.closest('.font-control')?.querySelector('select');return {readOnly:m.readOnly,value:m.value,note:n?.textContent||'',row:!row.hidden,picker:!!lm&&!lm.hidden&&lm.dataset.runtime,options:[...(sel?.options||[])].map(o=>o.textContent),disabled:!!sel?.disabled}})()`);
  /* 2026-12-12 a model on this computer is picked in the runtime's own step (validation/local-model-two-step.test.cjs), not typed here */
  for(const [p,runtime] of [['sakura','builtin'],['ollama','ollama'],['lmstudio','lmstudio']]){const s=await pick(p);assert.equal(s.row,false,p);assert.equal(s.picker,runtime,p);}
  let s=await pick('sakura','http://192.168.1.20:8080/v1');
  assert.equal(s.row,true,'a Sakura server on another computer: its model is typed as before');assert.equal(s.note,'','an address on another computer: nothing said about it');assert.equal(s.readOnly,false);assert.equal(s.disabled,false);
 }finally{await d.close();}
});
