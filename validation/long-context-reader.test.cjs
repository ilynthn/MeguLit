// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
require('./helpers/test-tmp.cjs');/* local runs keep temp files off C: (MEGULIT_TEST_TMP) */
/* 2026-11-29 long context in the reader: the reader sends its own context count with each request (bridge.options), so its
   default and its stored copy decide what the game gets. The old default 4 becomes 40 once, the user is told once next to the
   slider (Alt+T / reading settings), and a count the user chose stays. Real reader modules in headless Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const MODULES=['web/reader/modules/game-style.js','web/reader/modules/typewriter.js','web/reader/modules/inject.js','web/reader/modules/settings.js'];
const page=()=>`<!doctype html><html><head><meta charset="utf-8"><script>
const stored=new URLSearchParams(location.search).get('ls');try{localStorage.clear();if(stored)localStorage.setItem('tomoyo-chinese-settings',stored);}catch{}
window.__sent=[];window.__tomoyoTranslateRequest=raw=>window.__sent.push(JSON.parse(raw));window.__tomoyoGalPrefs={display:'bilingual',translationPrompt:''};
</script></head><body class="tomoyo-ui-translation"><div class="sentence-window"><div class="sentence-text"></div></div>
${MODULES.map((_,i)=>`<script src="/m/${i}.js"></script>`).join('')}<script>window.__ready=true;</script></body></html>`;
function serve(){const html=page(),sources=MODULES.map(read);const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://127.0.0.1').pathname;
 if(p==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html);}
 const m=/^\/m\/(\d+)\.js$/.exec(p);if(m&&sources[+m[1]]!=null){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(sources[+m[1]]);}
 res.writeHead(404);res.end();});return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('reader: 40 lines by default, the old 4 moved to 40 with a one-time notice, a chosen count kept',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-long-context-reader-'));let server,cdp;
 try{
  server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  const base=`http://127.0.0.1:${server.address().port}/`;
  const open=async stored=>{await cdp.send('Page.navigate',{url:base+(stored?'?ls='+encodeURIComponent(JSON.stringify(stored)):'')});
   for(let i=0;i<300;i++){if(await cdp.evaluate('window.__ready===true&&!!window.__tomoyoChinese?.options').catch(()=>false))return;await new Promise(r=>setTimeout(r,10));}throw Error('reader did not start');};
  const look=()=>cdp.evaluate(`(()=>{const b=window.__tomoyoChinese,before=b.options().contextLines;b.openSettings();const d=document.querySelector('.tomoyo-cn-dialog'),r=d.querySelector('[name=contextLines]'),n=d.querySelector('[data-context-notice]');
   return {before,value:+r.value,max:+r.max,notice:!!n&&!n.hidden,text:n?.textContent||'',told:window.__sent.filter(m=>m.type==='learningSettings').map(m=>m.settings),stored:JSON.parse(localStorage.getItem('tomoyo-chinese-settings')||'{}')};})()`);

  await open(null);
  let v=await look();
  assert.equal(v.before,40,'a fresh reader asks for 40 lines');assert.equal(v.value,40);assert.equal(v.max,80);assert.equal(v.notice,false);

  await open({provider:'deepseek',contextLines:4});
  v=await look();
  assert.equal(v.before,40,'the old default stored in the reader becomes 40');assert.equal(v.value,40);
  assert.equal(v.notice,true,'told once');assert.match(v.text,/40 句/);
  assert.deepEqual(v.told,[{contextNotice:false}],'the notice is marked seen in preferences.json');
  assert.equal(v.stored.contextNotice,false);assert.equal(v.stored.contextMigrated,1);
  /* the next start with what was stored: no second notice, still 40 */
  await open(v.stored);v=await look();assert.equal(v.before,40);assert.equal(v.notice,false);

  /* a fresh start writes nothing to the reader's storage */
  await open(null);assert.equal(await cdp.evaluate("localStorage.getItem('tomoyo-chinese-settings')"),null);
  /* the reader's own copy said 4, preferences.json holds the user's 6: the host's count and its (absent) notice win */
  await open({contextLines:4});await cdp.evaluate(`window.__tomoyoChinese.restoreSettings({contextLines:6})`);
  v=await look();assert.equal(v.before,6);assert.equal(v.notice,false,'no notice next to a slider at 6');
  await open({provider:'deepseek',contextLines:6});
  v=await look();assert.equal(v.before,6,'a count the user chose stays');assert.equal(v.notice,false);

  /* the host's preferences.json migrated (core/context-budget.cjs migrate) and says so through restoreSettings */
  await open({provider:'deepseek',contextLines:12,contextMigrated:1});
  v=await cdp.evaluate(`(()=>{window.__tomoyoChinese.restoreSettings({contextLines:40,contextNotice:true});return true;})()`);
  v=await look();assert.equal(v.before,40);assert.equal(v.notice,true);
 }finally{await cdp?.stop();server?.close();for(let i=0;i<5;i++){try{fs.rmSync(temp,{recursive:true,force:true});break;}catch{await new Promise(r=>setTimeout(r,30));}}}
});

/* The main settings page (web/translation-settings.js mountContextEstimate) on rows shaped like web/settings.js renders them: a
   settings row is a <label>, so anything clickable placed inside it would become what a click on the row's text acts on. */
test('settings page: the presets sit outside the row, a click on the row text changes nothing, the presets and the estimate work',{skip:!hasEdge&&'Edge not installed',timeout:60000},async()=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-long-context-page-'));let server,cdp;
 const {fields}=require('../services/settings-schema.cjs'),f=k=>fields.find(x=>x.key===k);
 const row=(key,control)=>`<label class="settings-row"><span class="setting-description"><span class="settings-label">${key}</span><small class="settings-help">help</small></span>${control}</label>`;
 const html=`<!doctype html><html><head><meta charset="utf-8"></head><body><form id="f">
  <select name="provider"><option value="deepseek" selected>DeepSeek</option><option value="google">Google</option><option value="ollama">Ollama</option></select><input name="baseUrl" value="https://api.deepseek.com">
  <input type="checkbox" name="contextEnabled" checked>
  ${row('contextLines',`<span class="setting-slider"><input type="range" name="contextLines" min="${f('contextLines').min}" max="${f('contextLines').max}" step="1" value="8"></span>`)}
  ${row('contextTokens',`<input type="number" name="contextTokens" min="${f('contextTokens').min}" max="${f('contextTokens').max}" step="${f('contextTokens').step}" value="2200">`)}
  ${row('contextPrice',`<input type="number" name="contextPrice" min="0" step="0.01" value="2">`)}
 </form><script type="module">
  import {mountContextEstimate} from '/translation-settings.js';
  const form=document.getElementById('f'),row=form.elements.namedItem('contextLines').closest('.settings-row');
  window.__m=mountContextEstimate({form,row,locale:'zh',esc:s=>s,providers:{deepseek:{context:true,local:false},google:{context:false,local:false},ollama:{context:true,local:true}},localTokens:1500});
  window.__ready=true;
 </script></body></html>`;
 try{
  server=await new Promise(r=>{const s=http.createServer((req,res)=>{const p=new URL(req.url,'http://127.0.0.1').pathname;
   if(p==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});return res.end(html);}
   if(p==='/translation-settings.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});return res.end(read('web/translation-settings.js'));}
   res.writeHead(404);res.end();});s.listen(0,'127.0.0.1',()=>r(s));});
  cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`});
  for(let i=0;i<300&&!(await cdp.evaluate('window.__ready===true').catch(()=>false));i++)await new Promise(r=>setTimeout(r,10));
  const v=await cdp.evaluate(`(()=>{const form=document.getElementById('f'),range=form.elements.namedItem('contextLines'),row=range.closest('.settings-row'),note=()=>document.querySelector('.context-estimate').textContent;
   const out={control:row.control===range,inside:!!row.querySelector('[data-preset]'),valid:form.checkValidity()};
   row.querySelector('.settings-label').click();row.querySelector('.settings-help').click();out.afterRowClick=range.value;
   out.cloud=note();
   const events=[];form.addEventListener('change',e=>events.push(e.target.name));
   document.querySelector('[data-preset=long]').click();out.long=[range.value,form.elements.namedItem('contextTokens').value];out.events=events.join(',');
   document.querySelector('[data-preset=saver]').click();out.saver=range.value;
   const p=form.elements.namedItem('provider');p.value='google';p.dispatchEvent(new Event('change',{bubbles:true}));out.google=note();
   p.value='ollama';p.dispatchEvent(new Event('change',{bubbles:true}));out.ollama=note();
   p.value='deepseek';form.elements.namedItem('baseUrl').value='http://127.0.0.1:5000/v1';p.dispatchEvent(new Event('change',{bubbles:true}));out.custom=note();
   return out;})()`);
  assert.equal(v.control,true,'a click on the row still goes to the slider');
  assert.equal(v.inside,false,'the preset buttons are not inside the row label');
  assert.equal(v.valid,true,'a budget of 2200 is a valid form value (autosave needs a valid form)');
  assert.equal(v.afterRowClick,'8','clicking the row text did not apply a preset');
  assert.match(v.cloud,/输入 token.*约 \d/);
  assert.deepEqual(v.long,['40','3000']);assert.match(v.events,/contextLines/);assert.equal(v.saver,'8');
  assert.match(v.google,/不参考前文/);assert.match(v.ollama,/不计费/);assert.match(v.custom,/不计费/,'a custom address on this computer is local');
 }finally{await cdp?.stop();server?.close();for(let i=0;i<5;i++){try{fs.rmSync(temp,{recursive:true,force:true});break;}catch{await new Promise(r=>setTimeout(r,30));}}}
});
