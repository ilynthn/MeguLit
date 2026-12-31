// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 引擎百科: the engine data of Galgame-Engine-Collect (CC BY-NC-SA 4.0) as core/engine-wiki.json, its source
   names matched to MeguLit engine ids by an alias table (no match, no support shown), MeguLit's support counted from its
   own data, the card opened from game detail → 技术资料 → 游戏引擎, and the list page under Tools with search and filters.
   The pages run in headless Edge against the real service module; nothing starts the app or a game. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch,findBrowser}=require('../services/cardinal/cdp.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web');
const wiki=require('../services/engine-wiki.cjs'),gen=require('../tools/gen-engine-wiki.cjs');
const data=JSON.parse(fs.readFileSync(path.join(ROOT,'core','engine-wiki.json'),'utf8'));
const CI=!!(process.env.CI||process.env.GITHUB_ACTIONS),noBrowser=!findBrowser()&&!CI&&'Edge not installed';

const rich=v=>Array.isArray(v)&&v.every(s=>typeof s==='string'&&s.trim()||s&&typeof s.t==='string'&&s.t&&/^https?:\/\//.test(s.u));

test('data file: says where it comes from and under which license, and every entry has the card fields',()=>{
 const s=data.source;
 assert.equal(s.project,'Galgame-Engine-Collect');assert.equal(s.author,'2439905184');
 assert.equal(s.url,'https://github.com/2439905184/Galgame-Engine-Collect');assert.match(s.commit,/^[0-9a-f]{40}$/);
 assert.equal(s.license,'CC BY-NC-SA 4.0');assert.equal(s.language,'zh-CN');
 assert.deepEqual(s.files,['table.md','各大引擎代表游戏.md','unpack.md','tools.md']);
 assert.ok(s.changes.length>=3,'the modifications are listed');
 assert.equal(s.commit,gen.COMMIT,'the data was built from the commit the converter pins');
 const keys=new Set();
 for(const e of data.engines){
  assert.ok(!keys.has(e.key),'one entry per engine: '+e.key);keys.add(e.key);
  assert.ok(e.name,'name: '+e.key);
  for(const k of ['open','free'])assert.ok(['yes','no','unknown'].includes(e[k].value),e.key+'.'+k);
  assert.ok(rich(e.author),e.key+'.author');
  assert.ok(e.sites.every(l=>/^https?:\/\//.test(l.u)&&l.t),e.key+'.sites');
  for(const k of ['games','unpack'])assert.ok(e[k].every(rich),e.key+'.'+k);
 }
 assert.ok(data.engines.length>=30,'every row of table.md is there');
 const third=fs.readFileSync(path.join(ROOT,'THIRD-PARTY.md'),'utf8');
 assert.match(third,/Galgame-Engine-Collect[^\n]*CC BY-NC-SA 4\.0[^\n]*core\/engine-wiki\.json/,'THIRD-PARTY.md names the source, license and file');
});

test('converter: rows merged per engine, open / free read without inventing, links split out, aliases only from the table',()=>{
 const {data:d,unknown}=gen.build({
  table:'| 引擎 | 作者 | 是否开源 | 是否免费开放使用 | 官网 |\n| --- | --- | --- | --- | --- |\n'+
   '| nscripter | 高桥直树 | 闭源 | 是 | https://www.nscripter.com |\n'+
   '| bkengine | 未知 | 闭源（底层基于cocos-2dx） | 是 | [https://bakery.moe](https://bakery.moe/) |\n'+
   '| FelineSystem2 | kokseen1 | 开源 | 是 | https://github.com/kokseen1/FelineSystem2 |\n'+
   '| FelineSystem2 | 未知 | 开源 | 是 | https://github.com/kokseen1/FelineSystem2 |\n'+
   '| Valkyria| 位置| 否 | 否 | 无|\n| musica | 未知 | 不清楚 | 不知道 | 无 |',
  games:'| 引擎 | 游戏 |\n| --- | --- |\n| krkr2 | 这里没有格林达姆 |\n| renpy | [心跳文学部](https://bgm.tv/subject/228086)、片轮少女|',
  unpack:'| 引擎 | 解包工具 |\n| ---- | -------- |\n| nscripter | crass或者 [NasOut](http://nscripter.insani.org/downloads/nsaout.zip)|\n| krkr| crass|\n| TyranoBuilder| |',
  tools:'ineditor: https://github.com/2439905184/ineditorByAmaF'});
 const by=k=>d.engines.find(e=>e.key===k);
 assert.deepEqual(by('nscripter').unpack,[['crass或者 ',{t:'NasOut',u:'http://nscripter.insani.org/downloads/nsaout.zip'}]]);
 assert.equal(by('nscripter').engine,'nscripter');assert.deepEqual(by('nscripter').open,{value:'no'});
 assert.deepEqual(by('bkengine').open,{value:'no',note:'闭源（底层基于cocos-2dx）'},'a cell that says more is kept word for word');
 assert.deepEqual(by('bkengine').sites,[{t:'bakery.moe',u:'https://bakery.moe/'}]);
 assert.equal(d.engines.filter(e=>e.key==='felinesystem2').length,1,'the two FelineSystem2 rows are one entry');
 assert.deepEqual(by('felinesystem2').author,['kokseen1'],'an unknown author does not overwrite a known one');
 assert.deepEqual(by('valkyria').author,[],'位置 (the source typo of 未知) is no author');assert.deepEqual(by('valkyria').sites,[]);
 assert.deepEqual([by('musica').open.value,by('musica').free.value],['unknown','unknown']);
 assert.equal(by('kirikiri').engine,'kirikiri');assert.deepEqual(by('kirikiri').unpack,[['crass']]);assert.deepEqual(by('kirikiri').games,[['这里没有格林达姆']]);
 assert.deepEqual(by('kirikiri').names.sort(),['krkr','krkr2'],'every source spelling is kept');
 assert.deepEqual(by('renpy').games,[[{t:'心跳文学部',u:'https://bgm.tv/subject/228086'}],['片轮少女']]);
 assert.equal(by('tyrano'),undefined,'a row without tools makes no empty card');
 assert.equal(by('musica').engine,undefined,'musica: the source gives it to minori, MeguLit\'s Musica is ぱれっと, so no match');
 assert.ok(unknown.includes('bkengine')&&unknown.includes('FelineSystem2'));
 assert.equal(by('bkengine').engine,undefined);
 assert.deepEqual(d.tools,[{name:'ineditor',links:[{t:'github.com/2439905184/ineditorByAmaF',u:'https://github.com/2439905184/ineditorByAmaF'}]}]);
});

test('alias table: matched entries are MeguLit engines, the rest show no support',()=>{
 const R=require('../services/original-engines/registry.cjs');
 const {engines}=wiki.list();
 const want={kirikiri:'kirikiri',renpy:'renpy',catsystem2:'catsystem2',nscripter:'nscripter',majiro:'majiro',artemis:'artemis',favorite:'fvp',cmvs:'cmvs'};
 for(const [key,id] of Object.entries(want))assert.equal(engines.find(e=>e.key===key)?.engine,id,key);
 for(const e of engines){
  if(!e.engine){assert.equal(e.support,null,e.key+': no MeguLit engine, no support');continue;}
  assert.ok(e.support.detected||e.support.layer,e.key+' → '+e.engine+' is an engine MeguLit knows');
  assert.ok(R.ENGINES.some(x=>wiki.engineIds(x.name).includes(e.engine)),e.key+': the library has a detector for '+e.engine);
 }
 for(const key of ['musica','bkengine','novelty','iga0','nnnconfig'])assert.equal(engines.find(e=>e.key===key).support,null,key);
});

test('support is counted from MeguLit\'s own data: engine layer, detector, reader and The Seed',()=>{
 const seeds={games:[{engine:'kirikiri',status:'verified'},{engine:'kirikiri',status:'skeleton'},{engine:'kirikiri',status:'owner-ok'},{engine:'renpy',status:'skeleton'},{engine:'nitropak',status:'verified'}]};
 const {engines}=wiki.list({seeds});
 const krkr=engines.find(e=>e.key==='kirikiri').support;
 assert.deepEqual(krkr,{engine:'kirikiri',detected:true,reader:true,layer:true,seeds:{games:3,verified:2}});
 assert.deepEqual(engines.find(e=>e.key==='renpy').support.seeds,{games:1,verified:0});
 assert.deepEqual(engines.find(e=>e.key==='lightvn').support.seeds,{games:0,verified:0});
 assert.equal(engines.find(e=>e.key==='lightvn').support.layer,true,'Light.vn has an engine layer');
 assert.equal(engines.find(e=>e.key==='monogatari').support.layer,false,'Monogatari has none');
 /* a game's engine label: the framework in brackets, then the library name */
 assert.equal(wiki.forEngine('Unity (Utage)',{seeds}).entry.key,'utage');
 assert.equal(wiki.forEngine('FVP (FAVORITE)',{seeds}).entry.key,'favorite');
 assert.equal(wiki.forEngine('KiriKiri',{seeds}).support.seeds.games,3);
 const bgi=wiki.forEngine('BGI / Ethornell',{seeds});
 assert.equal(bgi.entry,null,'the source has no BGI entry');assert.equal(bgi.support.engine,'bgi');assert.equal(bgi.support.layer,true);
 assert.deepEqual(wiki.forEngine('',{seeds}),{source:data.source,label:'',entry:null,support:null});
});

test('links open only when the data holds them',async()=>{
 const opened=[],start=(cmd,args)=>{opened.push(args);return {on(){},unref(){}};};
 await assert.rejects(wiki.open('https://example.com/',start),/INVALID_SOURCE_URL/);
 await assert.rejects(wiki.open('file:///C:/Windows/notepad.exe',start),/INVALID_SOURCE_URL/);
 assert.equal(opened.length,0);
 assert.ok(wiki.addresses().has('http://nscripter.insani.org/downloads/nsaout.zip'));
 assert.ok(wiki.addresses().has('https://github.com/2439905184/Galgame-Engine-Collect'));
 const bridge=fs.readFileSync(path.join(ROOT,'services','bridge.cjs'),'utf8');
 for(const action of ['engine_wiki','engine_wiki_open'])assert.match(bridge,new RegExp("case '"+action+"'"));
});

/* a page with every stylesheet of the app, served from web/ */
async function appPage(t){
 const origin='http://megulit-engine-wiki.test';
 const css=[...fs.readFileSync(path.join(WEB,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>`<link rel="stylesheet" href="${m[1]}">`).join('');
 const browser=await launch({viewport:{width:1280,height:900}}),{page}=browser;t.after(()=>browser.close());
 page.route(url=>{
  if(!url.startsWith(origin+'/'))return 'abort';
  const file=new URL(url).pathname.slice(1);
  if(!file)return {body:'<!doctype html><html lang="zh"><head><meta charset="utf-8">'+css+'</head><body><main class="main" data-kids="dtv-bg"></main></body></html>',headers:{'content-type':'text/html; charset=utf-8'}};
  const ext=path.extname(file),type=ext==='.js'?'text/javascript':ext==='.css'?'text/css':ext==='.json'?'application/json':'';
  if(!type)return 'abort';
  try{return {body:fs.readFileSync(path.join(WEB,decodeURIComponent(file))),headers:{'content-type':type+'; charset=utf-8'}};}catch{return {status:404};}
 });
 const asked=[];
 await page.exposeFunction('service',(action,request)=>{asked.push([action,request]);
  if(action==='engine_wiki')return typeof request?.engine==='string'?wiki.forEngine(request.engine):wiki.list();
  if(action==='engine_wiki_open')return {opened:true};
  return null;});
 await page.goto(origin+'/');
 return {page,asked};
}

test('game detail: 技术资料 → 游戏引擎 opens the engine card with the source data and MeguLit support',{skip:noBrowser,timeout:120000},async t=>{
 const {page,asked}=await appPage(t);
 await page.evaluate(async()=>{
  const {renderGamePage}=await import('/game-detail.js');const empty=()=>{};
  window.mount=async(engine,locale)=>{
   window.dispose?.();document.querySelectorAll('dialog').forEach(d=>d.remove());
   const api=async(action,request)=>{
    if(action==='game_detail')return {game:{id:'g',title:'Game',engine,available:true,readingSeconds:0,learnedWords:0,characters:0},info:{},counts:{sessions:0},sessions:[],reception:{reviews:[]},synopsis:{text:'',source:''}};
    if(action==='game_enrich')return new Promise(()=>{});
    if(action.startsWith('engine_wiki'))return window.service(action,request);
    return null;
   };
   const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
   window.dispose=await renderGamePage({main:document.querySelector('main'),locale,id:'g',api,esc,icon:()=>'',cover:()=>'',number:String,datetime:String,relativeTime:()=>'',isCurrent:()=>true,
    onBack:empty,onRemove:empty,onEdit:empty,onLaunch:empty,toast:empty});
  };
 });
 const open=async(engine,locale)=>{
  await page.evaluate(([e,l])=>window.mount(e,l),[engine,locale]);
  await page.waitForFunction(()=>document.querySelector('.detail-technical [data-engine-card]'));
  await page.evaluate(()=>document.querySelector('[data-engine-card]').click());
  await page.waitForFunction(()=>document.querySelector('dialog.ew-dialog[open] .ew-card-head h2'));
  return page.evaluate(()=>{const d=document.querySelector('dialog.ew-dialog[open]');return {
   name:d.querySelector('h2').textContent,
   facts:Object.fromEntries([...d.querySelectorAll('[data-ew-fact]')].map(f=>[f.dataset.ewFact,f.querySelector('dd').textContent.trim()])),
   blocks:[...d.querySelectorAll('[data-ew-block]')].map(b=>b.dataset.ewBlock),
   support:Object.fromEntries([...d.querySelectorAll('[data-ew-support]')].map(li=>[li.dataset.ewSupport,li.querySelector('b').textContent])),
   credit:d.querySelector('.ew-credit')?.textContent.trim()||'',lang:d.querySelector('.ew-lang')?.textContent||'',srcLang:d.querySelector('.ew-src')?.lang||'',text:d.textContent};});
 };
 const krkrSeeds=wiki.forEngine('KiriKiri').support.seeds.games;
 const zh=await open('KiriKiri','zh');
 assert.equal(zh.name,'KiriKiri (krkr)');
 assert.deepEqual(zh.blocks,['games','unpack','support']);
 assert.equal(zh.facts.open,'不明','the source does not say; nothing is invented');
 assert.match(zh.text,/这里没有格林达姆/);assert.match(zh.text,/crass/);
 assert.equal(zh.support.layer,'已支持');assert.equal(zh.support.detected,'已支持');
 assert.match(zh.support.seeds,new RegExp('^'+krkrSeeds+' 部'),'The Seed count is MeguLit\'s own');
 assert.equal(zh.credit,'资料来自 Galgame-Engine-Collect（CC BY-NC-SA 4.0）');
 assert.equal(zh.lang,'','no language note in the Chinese interface');

 const en=await open("Ren'Py",'en');
 assert.equal(en.name,"Ren'Py");assert.equal(en.facts.open,'Open source');assert.equal(en.facts.free,'Free to use');
 assert.match(en.facts.site,/www\.renpy\.org/);assert.match(en.text,/心跳文学部/,'the source text stays Chinese');
 assert.equal(en.lang,'Source text in Chinese');assert.equal(en.srcLang,'zh-CN');
 assert.match(en.credit,/Galgame-Engine-Collect \(CC BY-NC-SA 4\.0\)/);
 await page.evaluate(()=>document.querySelector('dialog.ew-dialog [data-ew-url*="renpy.org"]').click());
 await page.waitForFunction(()=>true);
 assert.ok(asked.some(([a,r])=>a==='engine_wiki_open'&&/renpy\.org/.test(r.url)),'a link asks the service to open it');

 const ja=await open('BGI / Ethornell','ja');
 assert.equal(ja.name,'BGI / Ethornell');assert.deepEqual(ja.blocks,['support'],'not in the source: only MeguLit support');
 assert.match(ja.text,/Galgame-Engine-Collect にはこのエンジンの項目がありません/);assert.equal(ja.credit,'');
 assert.equal(ja.support.layer,'対応');

 await page.evaluate(()=>window.mount('','zh'));
 await page.waitForFunction(()=>document.querySelector('.detail-technical'));
 assert.equal(await page.evaluate(()=>!!document.querySelector('[data-engine-card]')),false,'no engine, nothing to open');
});

test('tools page: 引擎百科 lists the engines, searches and filters by open source and free use, opens the same card',{skip:noBrowser,timeout:120000},async t=>{
 const {page}=await appPage(t);
 for(const locale of ['zh','en','ja']){
  await page.evaluate(async l=>{const {toolsPageHTML,mountTools}=await import('/tools-page.js');const main=document.querySelector('main');
   const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
   const api=async(action,request)=>action.startsWith('engine_wiki')?window.service(action,request):action==='tools_cache_scan'?{kinds:[],total:0,userData:0}:null;
   main.innerHTML=toolsPageHTML(l,esc);mountTools(main,{api,locale:l,esc,toast:()=>{},version:'0'});},locale);
  await page.evaluate(()=>document.querySelector('[data-tool-id="engine-wiki"] [data-run="engineWiki"]').click());
  await page.waitForFunction(()=>document.querySelectorAll('.ew-item').length>0);
  const visible=()=>page.evaluate(()=>[...document.querySelectorAll('.ew-item')].filter(i=>!i.hidden).map(i=>i.dataset.ewKey));
  const all=await visible();
  assert.equal(all.length,data.engines.length,locale+': every engine is listed');
  const set=(k,v)=>page.evaluate(([k,v])=>document.querySelector(`[data-ew-filter="${k}"][data-value="${v}"]`).click(),[k,v]);
  const type=q=>page.evaluate(q=>{const i=document.querySelector('[data-ew-search]');i.value=q;i.dispatchEvent(new Event('input'));},q);
  await set('open','yes');
  assert.deepEqual(await visible(),data.engines.filter(e=>e.open.value==='yes').map(e=>e.key),locale+': open source only');
  await set('free','no');
  assert.deepEqual(await visible(),data.engines.filter(e=>e.open.value==='yes'&&e.free.value==='no').map(e=>e.key),locale+': and not free');
  await set('open','no');
  assert.deepEqual((await visible()).sort(),data.engines.filter(e=>e.open.value==='no'&&e.free.value==='no').map(e=>e.key).sort(),locale+': closed and not free');
  assert.ok((await visible()).includes('cmvs'));
  await set('open','');await set('free','');
  await type('格林达姆');
  assert.deepEqual(await visible(),['kirikiri'],locale+': search finds an engine by its well-known game');
  await type('awemorris');
  assert.deepEqual((await visible()).sort(),['suika3','suikastudio'],locale+': and by author');
  await type('zzzz-none');
  assert.deepEqual(await visible(),[]);assert.equal(await page.evaluate(()=>document.querySelector('[data-ew-empty]').hidden),false);
  await type('cmvs');
  await page.evaluate(()=>document.querySelector('.ew-item[data-ew-key="cmvs"]').click());
  await page.waitForFunction(()=>document.querySelector('dialog.ew-dialog[open] h2'));
  const card=await page.evaluate(()=>({name:document.querySelector('dialog.ew-dialog h2').textContent,seeds:document.querySelector('[data-ew-support="seeds"] b').textContent}));
  assert.equal(card.name,'cmvs');
  assert.ok(card.seeds.includes(String(wiki.forEngine('CMVS (Purple Software)').support.seeds.games)),locale+': the card from the list is the same card');
  await page.evaluate(()=>document.querySelector('dialog.ew-dialog [data-ew-close]').click());
  await page.evaluate(()=>document.querySelector('[data-ew-back]').click());
  await page.waitForFunction(()=>document.querySelector('[data-tool-id="engine-wiki"]'));
 }
});
