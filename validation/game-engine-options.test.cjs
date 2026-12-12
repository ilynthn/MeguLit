// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-11 游戏详情 → 引擎开关 (1.4.38 notes: 「这些都默认关闭，在游戏设置里打开」, there was no switch to open): the detail page shows the
   switches of the game's engine only, a switch is stored as this exe's user layer and the running profile takes it; an engine
   without switches shows nothing. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const options=require('../services/engine-options.cjs'),Profiles=require('../core/profiles/index.cjs'),auto=require('../core/auto-profile.cjs');
const {launch}=require('../services/cardinal/cdp.cjs');

const {cs2,legacy}=require('./helpers/message-window-fixtures.cjs');
function library(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-engine-options-'));
 const exe=name=>{const dir=path.join(root,'games',name);fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,name+'.exe');fs.writeFileSync(file,'MZ '+name);return file;};
 const games={kirikiri:{id:'kirikiri',title:'KiriKiri game',engine:'KiriKiri',executable:exe('krkr')},
  siglus:{id:'siglus',title:'Siglus game',engine:'SiglusEngine',executable:exe('siglus')},
  advhd:{id:'advhd',title:'Will',engine:'AdvHD / WillPlus',executable:exe('will')},
  bgi:{id:'bgi',title:'BGI game',engine:'BGI',executable:exe('bgi')}};
 legacy(path.dirname(games.advhd.executable));
 return {root,games};
}

test('untested in-place options start off and can be enabled per game',async t=>{
 const {root}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const cases=[
  ['catsystem2','CS2 fixture','cs2',['text']],
  ['advhd','WillPlus fixture','advhd',['text']],
  ['unity','制服カノジョ3','SEIFUKU3',['choice','log']],
  ['unity','魔法少女ノ魔女裁判','manosaba',['choice','log']],
  ['artemis','ピオフィオーレの晩鐘 -Ricordo-','Ricordo',['log']],
  ['tyrano','V4 fixture','Tyrano',['log']],
 ];
 for(const [engine,title,name,ids] of cases){
  const executable=path.join(root,name+'.exe');fs.writeFileSync(executable,name);
  const game={engine,title,executable};
  if(engine==='catsystem2')cs2(root);
  if(engine==='advhd')legacy(root);
  const read=async()=>Object.fromEntries((await options.read(root,game)).options.filter(o=>ids.includes(o.id)).map(o=>[o.id,o.on]));
  const values=on=>Object.fromEntries(ids.map(id=>[id,on]));
  assert.deepEqual(await read(),values(false),title+' before opting in');
  await options.save(root,game,values(true));assert.deepEqual(await read(),values(true),title+' after opting in');
  await options.save(root,game,values(false));assert.deepEqual(await read(),values(false),title+' after switching off');
 }
});

test('a switch is stored for this exe only and the running profile takes it',async t=>{
 const {root,games}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 assert.deepEqual(await options.read(root,games.kirikiri),{engine:'kirikiri',options:[{id:'name',on:false,name:true},{id:'log',on:false,name:false}]});
 assert.deepEqual(await options.read(root,games.bgi),{engine:'bgi',options:[]});
 await assert.rejects(options.save(root,games.bgi,{name:true}),/ENGINE_OPTIONS_UNSUPPORTED/);

 const saved=await options.save(root,games.kirikiri,{name:true});
 assert.deepEqual(saved.options.map(o=>[o.id,o.on]),[['name',true],['log',false]]);
 const key=await auto.exeKey(root,games.kirikiri.executable);
 assert.deepEqual(options.load(root,key),{schema:1,engine:'kirikiri',settings:{draw:{hideNames:true}}});
 const p=Profiles.profileFor({engine:'KiriKiri',exe:games.kirikiri.executable,exeSha256:key,user:options.layer(root,key)});
 assert.equal(p.draw.hideNames,true);
 assert.ok(p.layers.split('+').includes('user'));
 assert.ok(p.application.personal.includes('draw.hideNames'));
 /* the other engine games and the engine layer are untouched */
 assert.equal(Profiles.profileFor({engine:'KiriKiri',exe:games.kirikiri.executable}).draw.hideNames,false);
 assert.equal(options.layer(root,await auto.exeKey(root,games.siglus.executable)),null);

 /* a game session of this exe runs with it: the reader's profile is profileFor(live.inputOf(session)) (services/reader.cjs; relay and samples stubbed) */
 {const Module=require('node:module'),full=require.resolve('../services/self-check-live.cjs'),m=new Module(full,module);m.filename=full;m.paths=Module._nodeModulePaths(path.dirname(full));const real=m.require.bind(m);
  const overrides={'./auto-profile-feed.cjs':{forExe:()=>null,cached:()=>null,layer:()=>null,rejected:()=>false},'./runtime-sample.cjs':{enabled:()=>false,RuntimeSample:class{}},'./hook-verdict.cjs':{appVersion:()=>'test'}};
  m.require=id=>Object.hasOwn(overrides,id)?overrides[id]:real(id);m._compile(fs.readFileSync(full,'utf8'),full);const live=m.exports;
  const reader={root,gal:{hooks:{trace:()=>{}},textEffects:()=>null},logVisibility:()=>null},exe=games.kirikiri.executable;
  const s=live.start(reader,exe,Profiles.profileFor({engine:'KiriKiri',exe}),{exe,engine:'KiriKiri'},{key,skipFeed:true});
  try{assert.deepEqual(live.inputOf(s).user,{draw:{hideNames:true}});assert.equal(Profiles.profileFor(live.inputOf(s)).draw.hideNames,true);}finally{live.stop();}}

 /* SiglusEngine: one switch per bit of draw.sourceHide */
 await options.save(root,games.siglus,{text:true,choice:true});
 const sk=await auto.exeKey(root,games.siglus.executable);
 assert.equal(options.load(root,sk).settings.draw.sourceHide,5);
 await options.save(root,games.siglus,{text:false});
 assert.equal(options.load(root,sk).settings.draw.sourceHide,4);
});

async function detailPage(t,check){
 const {root,games}=library();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const web=path.resolve(__dirname,'../web'),origin='http://megulit-engine-options.test';
 const css=[...fs.readFileSync(path.join(web,'index.html'),'utf8').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>`<link rel="stylesheet" href="${m[1]}">`).join('');
 const browser=await launch({viewport:{width:1280,height:900}}),{page}=browser;
 const shots=process.env.MEGULIT_ENGINE_OPTIONS_SCREENSHOTS;
 const shot=async name=>{if(shots)fs.writeFileSync(path.join(shots,name),Buffer.from((await page.c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));};
 try{
  await page.exposeFunction('engineOptions',(action,request)=>{const game=games[request.id];
   return action==='game_engine_options'?options.read(root,game):options.save(root,game,request.values);});
  page.route(url=>{
   if(!url.startsWith(origin+'/'))return 'abort';
   const file=new URL(url).pathname.slice(1);
   if(!file)return {body:css+'<main class="main" data-kids="dtv-bg"></main>',headers:{'content-type':'text/html; charset=utf-8'}};
   const ext=path.extname(file),type=ext==='.js'?'text/javascript':ext==='.css'?'text/css':'';
   if(!type)return 'abort';
   try{return {body:fs.readFileSync(path.join(web,file)),headers:{'content-type':type+'; charset=utf-8'}};}
   catch{return {status:404};}
  });
  await page.goto(origin+'/');
  await page.evaluate(async()=>{
   const {renderGamePage}=await import('/game-detail.js');
   const empty=()=>{};
   const other={first_player:{state:'off'},cn_version_guide:null,game_reviews_summary:{platforms:[]}};
   window.mount=async(id,engine,locale)=>{
    window.dispose?.();
    const api=async(action,request)=>{
     if(action==='game_detail')return {game:{id,title:engine+' game',engine,available:true,readingSeconds:0,learnedWords:0,characters:0},info:{},counts:{sessions:0},sessions:[],reception:{reviews:[]},synopsis:{text:'',source:''}};
     if(action==='cn_version_guide'&&id==='bgi')return window.wadResult;
     if(action==='game_enrich')return new Promise(()=>{});
     if(action.startsWith('game_engine_options'))return window.engineOptions(action,request);
     return other[action]??null;
    };
    window.dispose=await renderGamePage({main:document.querySelector('main'),locale,id,api,esc:String,icon:()=>'',cover:()=>'',number:String,datetime:String,relativeTime:()=>'',isCurrent:()=>!window.stale,
     onBack:empty,onRemove:empty,onEdit:empty,onLaunch:empty,toast:empty});
   };
   window.state=()=>[...document.querySelectorAll('[data-engine-option]')].map(input=>[input.dataset.engineOption,input.checked]);
  });
  const ready=()=>page.waitForFunction(()=>document.querySelector('.detail-aside .detail-technical'));
  const scroll=()=>page.evaluate(()=>(document.querySelector('.detail-engine-options')||document.querySelector('.detail-aside')).scrollIntoView({block:'center'}));

  await check({page,games,root,ready,scroll,shot});
 }finally{await browser.close();}
}

test('the detail page shows the engine switches and keeps them after reopening; other engines show none',t=>
 detailPage(t,async({page,games,root,ready,scroll,shot})=>{
  await page.evaluate(()=>window.mount('kirikiri','KiriKiri','zh'));await ready();
  await page.waitForFunction(()=>document.querySelector('[data-engine-option]'),undefined,{timeout:5000}).catch(()=>{});
  await scroll();await shot('engine-options-before.png');
  assert.deepEqual(await page.evaluate(()=>window.state()),[['name',false],['log',false]]);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.detail-engine-options .settings-label')].map(n=>n.textContent)),['名字牌','回想']);
  assert.equal(await page.evaluate(()=>!!document.querySelector('[data-engine-option-names]')),true);

  await page.evaluate(()=>document.querySelector('[data-engine-option="name"]').click());
  await page.waitForFunction(()=>window.state()[0][1]===true&&!document.querySelector('[data-engine-option="name"]').disabled);
  await scroll();await shot('engine-options-after.png');
  assert.equal(options.load(root,await auto.exeKey(root,games.kirikiri.executable)).settings.draw.hideNames,true);

  /* reopened (another tab and back, then the page again): the switch is still on */
  await page.evaluate(()=>window.mount('kirikiri','KiriKiri','en'));await ready();
  await page.waitForFunction(()=>document.querySelector('[data-engine-option]'));
  assert.deepEqual(await page.evaluate(()=>window.state()),[['name',true],['log',false]]);
  assert.equal(await page.evaluate(()=>document.querySelector('.detail-engine-options summary').textContent),'Game settings · Drawn in place');

  await page.evaluate(()=>window.mount('advhd','AdvHD / WillPlus','zh'));await ready();
  await page.waitForFunction(()=>document.querySelector('[data-engine-option="text"]'));
  await scroll();
  await page.waitForFunction(()=>{const r=document.querySelector('[data-engine-option="text"]').getBoundingClientRect();return r.top>0&&r.bottom<innerHeight;});
  await shot('message-window-on-off.png');
  const hint=await page.evaluate(()=>document.querySelector('.detail-engine-options').innerText);
  assert.match(hint,/只对这部游戏生效/);assert.match(hint,/默认消息窗口/);
  assert.deepEqual(await page.evaluate(()=>window.state()),[['text',false]]);

  fs.unlinkSync(path.join(path.dirname(games.advhd.executable),'Script.arc'));
  await page.evaluate(()=>window.mount('advhd','AdvHD / WillPlus','zh'));await ready();
  await page.waitForFunction(()=>document.querySelector('.detail-engine-options'));
  assert.deepEqual(await page.evaluate(()=>window.state()),[]);
  assert.match(await page.evaluate(()=>document.querySelector('.detail-engine-options').innerText),/未识别到默认消息窗口/);

  /* an engine without switches: no block */
  await page.evaluate(()=>window.mount('bgi','BGI','ja'));await ready();
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.equal(await page.evaluate(()=>document.querySelector('.detail-engine-options')),null);
 }));

test('the detail page explains missing WAD text for each edition and language',t=>
 detailPage(t,async({page,shot})=>{
  for(const [locale,word] of [['zh','配音'],['en','audio'],['ja','音声'],['xx','配音']]){
   await page.evaluate(async lang=>{
    window.wadResult={chinese:true,japaneseData:{status:'missing',languages:['en','zh'],remedies:['japanese-edition','japanese-text-patch']}};
    if(lang==='xx'){
     window.dispose?.();const host=document.querySelector('main');host.replaceChildren();document.querySelector('.cn-guide')?.remove();
     const {mountCnGuide}=await import('/cn-version-guide.js');
     return mountCnGuide({host,id:'bgi',locale:lang,esc:String,api:async()=>window.wadResult,isCurrent:()=>!window.stale});
    }
    return window.mount('bgi','Spike Chunsoft',lang);
   },locale);
   await page.waitForFunction(()=>document.querySelector('.cn-guide:not([hidden]) [data-cn-recheck]'));
   const text=await page.evaluate(()=>document.querySelector('.cn-guide').innerText);
   assert.ok(text.includes(word),text);
   assert.equal(await page.evaluate(()=>!!document.querySelector('.cn-guide-steps')),false);
   if(locale==='zh')await shot('wad-missing-text.png');
   await page.evaluate(()=>{window.wadResult={chinese:false,japaneseData:{status:'missing',languages:['en'],remedies:['steam-language']}};
    document.querySelector('[data-cn-recheck]').click();});
   await page.waitForFunction(()=>document.querySelector('.cn-guide').innerText.includes('Steam'));
   const steam=await page.evaluate(()=>document.querySelector('.cn-guide').innerText);
   assert.match(steam,/\*_jp\.wad/);assert.ok(steam.includes(({en:'Properties',ja:'プロパティ'})[locale]||'游戏属性'));assert.doesNotMatch(steam,/声音的选择|audio|音声/);
   await page.evaluate(()=>{window.wadResult.japaneseData.remedies=[];document.querySelector('[data-cn-recheck]').click();});
   await page.waitForFunction(()=>!document.querySelector('.cn-guide').innerText.includes('Steam'));
   assert.doesNotMatch(await page.evaluate(()=>document.querySelector('.cn-guide').innerText),/声音的选择|audio|音声/);
   await page.evaluate(lang=>{if(lang==='xx'){window.stale=true;}else window.wadResult={chinese:false,japaneseData:{status:'available'}};document.querySelector('[data-cn-recheck]').click();},locale);
   await page.waitForFunction(()=>document.querySelector('.cn-guide').hidden);
  }
 }));
