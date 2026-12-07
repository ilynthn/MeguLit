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
