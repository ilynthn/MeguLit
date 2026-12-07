// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-08 (owner: 「DeepL 的密钥是啥 有这玩意？」「优化这里的教程 不能只有 DeepSeek」). Every engine that needs a key says what
   the key is called, links to the page that makes it and has tutorial steps, in three languages; the 「翻译怎么选？」 tutorial shows
   the steps of the engine chosen on the page instead of always DeepSeek. */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const root=path.join(__dirname,'..'),web=path.join(root,'web'),load=f=>import(pathToFileURL(path.join(web,f)).href),read=f=>fs.readFileSync(path.join(web,f),'utf8');
const {fields}=require('../services/settings-schema.cjs'),{ENGINES}=require('../core/engines.cjs');
const keyEngines=async()=>{const {translationKind}=await load('translation-settings.js');
 return fields.find(f=>f.scope==='translation'&&f.key==='provider').options.map(o=>o.value).filter(v=>translationKind(v)==='api'&&ENGINES[v]?.keyless!==true);};

test('every engine that needs a key: what it is called, an allowed official link, steps, in zh, en and ja',async()=>{
 const k=await load('translation-keys.js'),bridge=fs.readFileSync(path.join(root,'services','bridge.cjs'),'utf8'),need=await keyEngines();
 assert.ok(need.length>=20,'the engine list was read: '+need.join(','));
 for(const id of need){
  const g=k.keyGuide(id);assert.ok(g,id+' has key help');
  const url=new URL(g.url);assert.equal(url.protocol,'https:',id);assert.ok(bridge.includes(`'${url.hostname}'`),'open_source allows '+url.hostname+' ('+id+')');
  for(const locale of ['zh','en','ja']){
   assert.ok(k.keyLine(id,locale).length>4,id+' '+locale+' key line');
   const steps=k.keySteps(id,locale);assert.ok(steps.length>=3,id+' '+locale+' steps');for(const s of steps)assert.ok(s.trim(),id+' '+locale+' step text');
   assert.ok(k.keyName(id,locale),id+' '+locale+' name');
  }
 }
 assert.deepEqual(k.keyEngines().filter(id=>!need.includes(id)),[],'no help for an engine the page does not offer');
});

test('the key line names the real credential of each service',async()=>{
 const k=await load('translation-keys.js');
 assert.match(k.keyLine('deepl'),/Authentication Key/);assert.match(k.keyLine('deepl'),/:fx/);assert.match(k.keyLine('deepl','en'),/:fx/);
 assert.match(k.keyLine('baiduapi'),/APP ID:密钥/);assert.match(k.keyLine('tencentapi'),/SecretId:SecretKey/);assert.match(k.keyLine('aliyunapi'),/AccessKey ID/);
 assert.match(k.keyLine('bing'),/Azure 区域/);assert.match(k.keyLine('youdaoapi'),/应用ID:应用密钥/);
 /* free use only where the provider says so: Tencent's text translation has no free quota any more */
 assert.ok(!k.keyFacts('tencentapi').some(f=>f.kind==='free'));assert.ok(k.keyFacts('bing').some(f=>f.kind==='free'));
 assert.deepEqual(k.keyFacts('qwen')[0],{kind:'cn',text:'国内服务'});assert.equal(k.keyFacts('claude')[0].kind,'blocked');
});

test('the tutorial follows the chosen engine and is no longer about DeepSeek alone',async()=>{
 const g=await load('settings-guides.js');
 for(const locale of ['zh','en','ja'])assert.doesNotMatch(g.guideText('translation',locale),/DeepSeek/,'tutorial text names no single vendor '+locale);
 assert.equal(g.guideEngine('deepl'),'deepl');assert.equal(g.guideEngine('baiduapi'),'baiduapi');
 const fallback=g.guideEngine('google');assert.ok(fallback&&fallback!=='google','a free engine shows the first service of the list');
 const deepl=g.engineBlockMarkup('deepl'),qwen=g.engineBlockMarkup('qwen'),baidu=g.engineBlockMarkup('baiduapi',{locale:'en'});
 assert.match(deepl,/接入 DeepL/);assert.match(deepl,/:fx/);assert.match(deepl,/data-key-page="deepl"/);
 assert.match(qwen,/接入 通义千问/);assert.match(qwen,/data-key-page="qwen"/);assert.doesNotMatch(qwen,/DeepL/);
 for(const html of [deepl,qwen,baidu]){assert.doesNotMatch(html,/<li>[^]*?<button[^]*?<\/li>/,'the key button is not inside a step');assert.match(html,/<div class="guide-engine-head"><h3>[^<]*<\/h3><button[^>]*data-key-page=/,'the key button ends the title row');}
 assert.match(baidu,/Set up Baidu Translate/);assert.match(baidu,/Developer info/);
 const src=read('settings-guides.js');assert.match(src,/provider\.addEventListener\('change', follow\)/);assert.match(src,/data-guide-engine/);
 const settings=read('settings.js');
 assert.match(settings,/mountGuide\(\{[^)]*provider:section==='translation'\?form\.elements\.namedItem\('provider'\):null/,'the guide is given the page engine');
 assert.match(settings,/mountKeyHelp\(\{conn,provider:form\.elements\.namedItem\('provider'\)/,'the API key row gets its help line');
 assert.match(read('index.html'),/href="settings-keys\.css"/);
 assert.match(read('translation-keys.js'),/class="secondary tr-key-get"/,'the key row uses the same capsule secondary button as 保存密钥');
});

/* 2026-12-08 验收（「获取密钥 ↗」是直角方框按钮，紧挨着胶囊样式的「保存密钥」）：在真实设置页里，API 密钥行和教程「接入 X」标题行的
   两个「获取密钥」都是胶囊（圆角 ≥ 高度一半），和「保存密钥」同一套 */
test('both 获取密钥 buttons on the real translation page are capsules like 保存密钥',{skip:![process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(f=>f&&fs.existsSync(f)),timeout:180000},async t=>{
 const os=require('node:os');const {openAppPage}=require('./helpers/edge-page-ready.cjs');const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-key-pill-'));process.env.MEGULIT_WORK=work;
 fs.mkdirSync(path.join(work,'data'),{recursive:true});fs.writeFileSync(path.join(work,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(work);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(work,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(work,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('megulit-settings-section','translation');localStorage.setItem('megulit-guide-open',JSON.stringify({translation:true}))`});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 const seen=await browser.evaluate(`(async()=>{const sleep=ms=>new Promise(r=>setTimeout(r,ms));const until=Date.now()+60000;
  await window.__megulitTest.navigate('settings');
  const provider=()=>document.querySelector('.settings-content [name=provider]');
  while(!provider()&&Date.now()<until)await sleep(50);
  const p=provider();p.value='deepl';p.dispatchEvent(new Event('change',{bubbles:true}));
  while(!(document.querySelector('.tr-key-get')&&document.querySelector('.guide-key-get'))&&Date.now()<until)await sleep(50);await sleep(400);
  const pill=e=>{if(!e)return null;const s=getComputedStyle(e),h=e.getBoundingClientRect().height;return {radius:parseFloat(s.borderTopLeftRadius),height:Math.round(h),pill:h>0&&parseFloat(s.borderTopLeftRadius)>=h/2-0.5};};
  const anc=e=>{const a=[];for(let n=e;n&&a.length<9;n=n.parentElement)a.push(n.tagName+"."+String(n.className).split(" ").slice(0,3).join("."));return a.join(" < ");};return {row:pill(document.querySelector(".tr-key-get")),guide:pill(document.querySelector('.guide-key-get')),save:pill([...document.querySelectorAll('.settings-content button')].find(b=>/保存密钥/.test(b.textContent)))};})()`);
 assert.equal(seen.save?.pill,true,'保存密钥 is a capsule: '+JSON.stringify(seen));
 assert.equal(seen.row?.pill,true,'the API key row\'s 获取密钥 is a capsule: '+JSON.stringify(seen));
 assert.equal(seen.guide?.pill,true,'the tutorial\'s 获取密钥 is a capsule: '+JSON.stringify(seen));
});
