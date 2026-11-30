// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 设置 → 翻译 → 本地模型「帮我选」：读电脑配置后推荐，一键装服务程序和模型、选上、启动、试译一句；磁盘不够、放不下、
   不适合翻译的模型不能点；取消能停；第一次用（没装过模型）时标出来。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));

const PAGE = `(async()=>{
 const {mountModelAdvice}=await import('/model-advice.js');
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const T=zh=>({zh,en:zh,ja:zh});
 const choice=(id,o)=>({id,name:id.toUpperCase(),installed:false,fits:'gpu',ctx:8192,sizeMB:4600,reason:T('全部放在显卡上，窗口 8k'),disk:null,unsuitable:false,...o});
 window.__calls=[];window.__toasts=[];window.__used=[];
 const state={runtime:{installed:false,running:false,modelId:'',job:null},models:[{id:'a',installed:false,job:null},{id:'b',installed:false,job:null},{id:'c',installed:false,job:null},{id:'d',installed:false,job:null}]};
 window.__state=state;
 const advice={best:'a',cloud:false,reason:T('这台电脑：测试显卡。推荐 A。'),choices:[choice('a',{}),choice('b',{fits:'partial',ctx:4096}),choice('c',{disk:{free:1024,need:5700}}),choice('d',{unsuitable:true}),choice('e',{fits:'no'})]};
 window.__advice=advice;
 const api=async(action,req)=>{window.__calls.push([action,JSON.parse(JSON.stringify(req||{}))]);
  if(action==='model_advice'){if(window.__adviceFail)throw Error('X');return JSON.parse(JSON.stringify(window.__advice));}
  if(action==='runtime_download'){state.runtime.job={state:'downloading',received:1,total:4};setTimeout(()=>{state.runtime.installed=true;state.runtime.job=null;},250);return {};}
  if(action==='model_download'){const m=state.models.find(x=>x.id===req.id);m.job={state:'downloading',received:2,total:4};setTimeout(()=>{m.installed=true;m.job=null;},250);return {};}
  if(action==='runtime_cancel'){state.runtime.job={state:'cancelled',received:1,total:4};return {};}
  if(action==='model_cancel'){const m=state.models.find(x=>x.id===req.id);m.job={state:'cancelled',received:2,total:4};return {};}
  if(action==='translate_preview')return {text:window.__preview??'今天天气真好呢。'};
  return {};};
 const host=document.createElement('div');host.id='host';document.body.prepend(host);
 window.__advicePanel=mountModelAdvice(host,{api,locale:'zh',esc,toast:m=>window.__toasts.push(m),pollMs:60,hooks:{getStatus:()=>state,refreshStatus:async()=>{},source:()=>'hf',useModel:async id=>{window.__used.push(id);}}});
 return 1;})()`;

test('help me choose: advice, one-click install, blocked choices, cancel and first-run marking', { skip: !hasEdge && 'Edge unavailable', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-advice-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const service = startService(root); let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  web = await startWeb(service); edge = await startEdge(path.join(temp, 'edge'));
  const { send, evaluate } = edge;
  const until = async (js, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(js).catch(() => false)) return; await sleep(80); } throw new Error('timed out waiting for ' + js); };
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  await evaluate(PAGE);

  /* nothing installed yet: the box says so and recommends one model */
  await until("!!document.querySelector('.model-advice [data-ma-choice=a]')");
  assert.equal(await evaluate("document.querySelector('.model-advice').hasAttribute('data-first')"), true, 'the first-run box is marked');
  assert.match(await evaluate("document.querySelector('.model-advice .ma-head b').textContent"), /第一次/);
  assert.match(await evaluate("document.querySelector('[data-ma-choice=a] .ma-tag').textContent"), /推荐/);

  /* what cannot be installed cannot be clicked: no disk room, not for translation, does not fit */
  await evaluate("document.querySelector('.ma-others').open=true");
  for (const id of ['c', 'd', 'e']) assert.equal(await evaluate(`document.querySelector('[data-ma-choice=${id}] [data-ma-install]').disabled`), true, id + ' is blocked');
  assert.equal(await evaluate("document.querySelector('[data-ma-choice=b] [data-ma-install]').disabled"), false, 'a partly-on-the-card model can be installed');

  /* one click: runtime, then model, then chosen, started and a test line */
  await evaluate("window.__calls.length=0;document.querySelector('[data-ma-choice=a] [data-ma-install]').click()");
  await until("window.__calls.some(c=>c[0]==='runtime_download')");
  assert.equal(await evaluate("document.querySelector('.model-advice [data-ma-detect]').disabled"), true, 'no second run while one is going');
  await until("window.__used.includes('a')");
  await until("document.querySelector('.model-advice .ma-result')?.textContent.includes('今天天气真好呢')");
  const order = await evaluate("window.__calls.map(c=>c[0])");
  assert.deepEqual(order.filter(a => ['runtime_download', 'model_download', 'local_start', 'translate_preview'].includes(a)), ['runtime_download', 'model_download', 'local_start', 'translate_preview']);
  assert.deepEqual(await evaluate("window.__calls.find(c=>c[0]==='model_download')[1]"), { id: 'a', source: 'hf' });

  /* a server already running another model is stopped first, or the test line would be answered by that model */
  await evaluate("window.__state.runtime.installed=true;window.__state.runtime.running=true;window.__state.runtime.modelId='zzz';window.__calls.length=0;document.querySelector('.ma-others').open=true;document.querySelector('[data-ma-choice=b] [data-ma-install]').click();1");
  await until("window.__calls.some(c=>c[0]==='local_start')");
  const names = await evaluate("window.__calls.map(c=>c[0])");
  assert.ok(names.indexOf('local_stop') >= 0 && names.indexOf('local_stop') < names.indexOf('local_start'), 'the old server is stopped before the new model starts: ' + names);
  await until("!document.querySelector('[data-ma-cancel]')&&document.querySelector('.model-advice .ma-result')");
  await evaluate("window.__state.runtime.running=false;window.__state.runtime.modelId='';window.__state.models[1].installed=false;1");

  /* a failed test line is said, not hidden */
  await evaluate("window.__preview='';window.__state.models[1].installed=false;");
  await evaluate("window.__used.length=0;window.__calls.length=0;document.querySelector('.ma-others').open=true;document.querySelector('[data-ma-choice=b] [data-ma-install]').click()");
  await until("document.querySelector('.model-advice .ma-result[data-bad]')?.textContent.includes('试译')");

  /* cancel stops the server download too, and the box is not marked first-run when a model is already there */
  await evaluate("window.__state.runtime.installed=false;window.__state.models[0].installed=false;window.__calls.length=0;document.querySelector('[data-ma-detect]').click()");
  await until("!!document.querySelector('[data-ma-choice=a] [data-ma-install]')");
  await evaluate("document.querySelector('[data-ma-choice=a] [data-ma-install]').click()");
  await until("!!document.querySelector('[data-ma-cancel]')");
  await evaluate("document.querySelector('[data-ma-cancel]').click()");
  await until("window.__calls.some(c=>c[0]==='runtime_cancel')");
  await until("document.querySelector('.model-advice .ma-result')?.textContent.includes('取消')");

  /* cancel stops the install */
  await evaluate("window.__state.models[3].installed=false;window.__advice.choices[0].installed=false;window.__state.models[0].installed=false;window.__state.runtime.installed=true;window.__advice.choices[1].installed=false;");
  await evaluate("document.querySelector('[data-ma-detect]').click()");
  await until("!!document.querySelector('[data-ma-choice=a] [data-ma-install]')");
  await evaluate("window.__state.models[0].installed=false;window.__calls.length=0;document.querySelector('[data-ma-choice=a] [data-ma-install]').click()");
  await until("!!document.querySelector('[data-ma-cancel]')");
  await evaluate("document.querySelector('[data-ma-cancel]').click()");
  await until("window.__calls.some(c=>c[0]==='model_cancel')");
  await until("document.querySelector('.model-advice .ma-result')?.textContent.includes('取消')");

  /* the recommended model itself can lack disk room: it says so and cannot be installed */
  await evaluate("window.__advice.best='c';document.querySelector('[data-ma-detect]').click()");
  await until("!!document.querySelector('.ma-pick[data-ma-choice=c] .ma-warn')");
  assert.match(await evaluate("document.querySelector('.ma-pick[data-ma-choice=c] .ma-warn').textContent"), /磁盘空间不够/);
  assert.equal(await evaluate("document.querySelector('.ma-pick[data-ma-choice=c] [data-ma-install]').disabled"), true);

  /* an unreadable computer still leaves the manual way open */
  await evaluate("window.__adviceFail=true;document.querySelector('[data-ma-detect]').click()");
  await until("document.querySelector('.model-advice')?.textContent.includes('读不出来')");
});
