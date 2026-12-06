// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置页紧凑排版 (2026-12-06, owner on 1.4.34: 「特效 翻译 词典 查词 语音 也要优化 … 文字这边下面的设置也是太难用了 太长 全部都参考常规的」,
   个人主页「上面这里太空了」, 账号页「用户名 还没有设置 … 那个只是 id？」). The real web/ UI in headless Edge: the long pages are much
   shorter, every setting is still found by the settings search and shown when picked (also inside 高级 or behind a switch
   that is off), a segmented switch saves the same value the select did, 特效 keeps its stored values, the 个人主页 drawer
   has no empty title bar, and 账号 tells the nickname and the sign-in ID apart. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');
const {fields}=require('../services/settings-schema.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const COMPACT=['translation','dictionary','lookup','speech','text','embedding','immersion','position','panels'];

async function openSettings(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-compact-settings-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','general')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  window.__quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  window.__open=async id=>{__quiet();(await __wait(()=>id==='fx'?document.querySelector('[data-fx-panel]'):document.querySelector('.settings-nav [data-section="'+id+'"]'),'the '+id+' button')).click();
   await __wait(()=>id==='fx'?document.querySelector('.fx-panel'):document.querySelector('.settings-content form.settings-compact [data-page-panel]')&&document.querySelector('.settings-nav [data-section="'+id+'"].active'),id);await __sleep(300);__quiet();};
  await window.__megulitTest.navigate('settings');await __wait(()=>document.querySelector('.settings-nav [data-section]'),'the settings');return 1;})()`);
 return {root,service,browser};
}

test('the long settings pages fit far shorter and every setting is still found',{skip:!hasEdge,timeout:300000},async t=>{
 const {service,browser}=await openSettings(t);
 /* the height of each page's settings, summed over its tabs (1920×1080). Before: 特效 841, 翻译 1719, 查词 1271 over three tabs,
    文字 显示与排版 1101, 内嵌 736, 游戏内面板 703 per tab, 位置 334 */
 const heights=await browser.evaluate(`(async()=>{const h=el=>Math.round(el.getBoundingClientRect().height),out={};
  for(const id of ['fx','translation','lookup','text','embedding','panels','position']){await __open(id);
   if(id==='fx'){out.fx=h(document.querySelector('.fx-panel'));continue;}
   const c=document.querySelector('.settings-content'),tabs=[...c.querySelectorAll('[data-page]')];
   if(!tabs.length){out[id]=h(c.querySelector('[data-page-panel]'));continue;}
   let sum=0;for(const tab of tabs){tab.click();await __sleep(150);const v=h(c.querySelector('[data-page-panel]:not([hidden])'));if(id==='text'&&tab.dataset.page==='display')out['text:display']=v;if(id==='panels'&&tab.dataset.page==='menu')out['panels:menu']=v;if(id==='position'&&tab.dataset.page==='reader')out['position:reader']=v;sum+=v;}
   out[id]=sum;}
  return out;})()`);
 /* 翻译 2026-12-07: the engine cards and 试译 take the place of the type switch and the dropdown (865 px with 高级 folded) */
 const limits={fx:700,translation:900,lookup:800,'text:display':750,embedding:550,'panels:menu':550,'position:reader':260};
 for(const [page,limit] of Object.entries(limits))assert.ok(heights[page]<=limit,`${page} is ${heights[page]} px tall, expected at most ${limit}: ${JSON.stringify(heights)}`);

 /* every setting of the laid-out pages comes up in the search */
 const list=fields.filter(f=>COMPACT.includes(f.scope)).map(f=>f.label.zh);
 const missing=await browser.evaluate(`(async()=>{await __open('translation');const s=document.querySelector('.settings-search'),out=[];
  for(const label of ${JSON.stringify(list)}){s.value=label;s.dispatchEvent(new Event('input'));if(![...document.querySelectorAll('.settings-search-results [data-result] span')].some(x=>x.textContent===label))out.push(label);}
  s.value='';s.dispatchEvent(new Event('input'));return out;})()`);
 assert.deepEqual(missing,[]);

 /* a pick from the search shows the row: a switch tile, a slider cell on another tab, a row folded under 高级 / 英文单独样式,
    a slider whose switch is off (逐字显示 is off by default), a segmented choice */
 const label=key=>fields.find(f=>f.key===key).label.zh;
 const picks=['hideWaitMarker','panels.card.glassDim','contextTokens','aivisUrl','englishSize','typewriterSpeed','lookup_mode'];
 const shown=await browser.evaluate(`(async()=>{const out={};for(const [key,label] of ${JSON.stringify(picks.map(k=>[k,label(k)]))}){__quiet();
   const s=document.querySelector('.settings-search');s.value=label;s.dispatchEvent(new Event('input'));
   [...document.querySelectorAll('.settings-search-results [data-result]')].find(b=>b.querySelector('span').textContent===label).click();
   let row=null;for(let i=0;i<200&&!(row&&row.checkVisibility()&&row.closest('form.settings-compact'));i++){await __sleep(50);row=document.querySelector('.settings-content form.settings-compact')?.elements.namedItem(key)?.closest('.settings-row');}await __sleep(200);
   out[key]={visible:!!row?.checkVisibility(),kind:row?['sc-tile','sc-cell','sc-row'].find(c=>row.classList.contains(c))||'':'',folded:!!row?.closest('details.sc-more')};}
  return out;})()`);
 assert.deepEqual(shown,{hideWaitMarker:{visible:true,kind:'sc-tile',folded:false},'panels.card.glassDim':{visible:true,kind:'sc-cell',folded:false},
  contextTokens:{visible:true,kind:'sc-cell',folded:true},aivisUrl:{visible:true,kind:'sc-row',folded:true},englishSize:{visible:true,kind:'sc-row',folded:true},
  typewriterSpeed:{visible:true,kind:'sc-cell',folded:false},lookup_mode:{visible:true,kind:'sc-row',folded:false}});

 /* the segmented 查词触发方式 saves the same value the select did; 未掌握单词 sliders follow their switch */
 const lookup=await browser.evaluate(`(async()=>{await __open('lookup');const c=document.querySelector('.settings-content'),form=c.querySelector('form');
  const seg=c.querySelector('.sc-seg[aria-label="查词触发方式"]'),select=form.elements.namedItem('lookup_mode');
  const before={buttons:[...seg.querySelectorAll('button')].map(b=>b.textContent),checked:seg.querySelector('[aria-checked=true]').textContent,selectShown:select.closest('.select-control').checkVisibility()};
  seg.querySelector('[data-value=hover]').click();
  const count=form.elements.namedItem('unknown_words_count').closest('.settings-row'),track=form.elements.namedItem('track_unknown_words');
  const on=count.checkVisibility();track.checked=false;track.dispatchEvent(new Event('change',{bubbles:true}));const off=count.checkVisibility();
  track.checked=true;track.dispatchEvent(new Event('change',{bubbles:true}));
  return {before,after:{value:select.value,checked:seg.querySelector('[aria-checked=true]').textContent},on,off,groups:[...c.querySelectorAll('.sc-title')].map(h=>h.textContent),tabs:c.querySelectorAll('[data-page]').length};})()`);
 assert.deepEqual(lookup,{before:{buttons:['单击','悬停'],checked:'单击',selectShown:false},after:{value:'hover',checked:'悬停'},on:true,off:false,
  groups:['查词','高亮与标记','未掌握单词'],tabs:0});
 let saved;for(let i=0;i<100;i++){saved=(await service.call({action:'settings_get',profile:''})).values.lookup;if(saved.lookup_mode==='hover'&&saved.track_unknown_words===true)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(saved.lookup_mode,'hover');assert.equal(saved.track_unknown_words,true);
});

test('with 上下文翻译 off, only its own sliders hide; 游戏档案 and the price stay reachable',{skip:!hasEdge,timeout:180000},async t=>{
 /* #1943 review: 游戏档案 completion runs without context translation, so its switch and budget must not disappear with it */
 const {service,browser}=await openSettings(t);
 const off=await browser.evaluate(`(async()=>{await __open('translation');const form=document.querySelector('.settings-content form.settings-compact'),row=k=>form.elements.namedItem(k).closest('.settings-row');
  const box=form.elements.namedItem('contextEnabled');box.checked=false;box.dispatchEvent(new Event('change',{bubbles:true}));form.querySelectorAll('details.sc-more').forEach(d=>d.open=true);
  return Object.fromEntries(['contextLines','contextTokens','memoryTokens','memoryComplete','contextPrice'].map(k=>[k,row(k).checkVisibility()]));})()`);
 assert.deepEqual(off,{contextLines:false,contextTokens:false,memoryTokens:true,memoryComplete:true,contextPrice:true});
 let saved;for(let i=0;i<100;i++){saved=(await service.call({action:'settings_get',profile:''})).values.translation;if(saved.contextEnabled===false)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(saved.contextEnabled,false);
 /* the page is drawn again from the saved values: the 游戏档案 rows still come up from the search */
 const label=key=>fields.find(f=>f.key===key).label.zh;
 const found=await browser.evaluate(`(async()=>{const out={};for(const [key,label] of ${JSON.stringify(['memoryComplete','memoryTokens'].map(k=>[k,label(k)]))}){__quiet();
   const s=document.querySelector('.settings-search');s.value=label;s.dispatchEvent(new Event('input'));
   [...document.querySelectorAll('.settings-search-results [data-result]')].find(b=>b.querySelector('span').textContent===label).click();
   let row=null;for(let i=0;i<200&&!(row&&row.checkVisibility()&&row.closest('form.settings-compact'));i++){await __sleep(50);row=document.querySelector('.settings-content form.settings-compact')?.elements.namedItem(key)?.closest('.settings-row');}
   out[key]={visible:!!row?.checkVisibility(),contextOn:document.querySelector('.settings-content form').elements.namedItem('contextEnabled').checked};}
  return out;})()`);
 assert.deepEqual(found,{memoryComplete:{visible:true,contextOn:false},memoryTokens:{visible:true,contextOn:false}});
});

test('特效: two preset cards, a grid of switches, strengths only for effects that are on',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser}=await openSettings(t);
 const fx=await browser.evaluate(`(async()=>{await __open('fx');const c=document.querySelector('.settings-content'),read=()=>JSON.parse(localStorage.getItem('megulit.fx.v1')||'null');
  const state=()=>({active:[...c.querySelectorAll('[data-fx-preset].active')].map(b=>b.dataset.fxPreset),switches:c.querySelectorAll('.fx-grid .switch').length,
   enabled:c.querySelectorAll('.fx-grid .switch:not(:disabled)').length,sliders:[...c.querySelectorAll('[data-fx-k]')].map(x=>x.dataset.fxK),strength:!c.querySelector('.fx-strength').hidden,count:c.querySelector('.fx-count').textContent});
  const fresh=state();
  const tilt=c.querySelector('[data-fx="cardTilt"] .switch');tilt.checked=false;tilt.dispatchEvent(new Event('change'));
  const oneOff={...state(),stored:read().items.cardTilt};
  c.querySelector('.fx-strength').open=true;const range=c.querySelector('[data-fx-k="explosion"] input');range.value='60';range.dispatchEvent(new Event('change'));
  const strength=read().items.explosion.k;
  c.querySelector('[data-fx-preset="off"]').click();const allOff={...state(),all:read().all,tiltKept:read().items.cardTilt.on};
  c.querySelector('[data-fx-preset="all"]').click();const allOn={...state(),all:read().all,k:read().items.explosion.k};
  return {fresh,oneOff,strength,allOff,allOn};})()`);
 const ids=['dictImpact','dictField','explosion','heal','rite','wallBlur','cardTilt','aboutReel'];
 assert.deepEqual(fx,{
  fresh:{active:['all'],switches:8,enabled:8,sliders:ids,strength:true,count:'8 / 8'},
  oneOff:{active:[],switches:8,enabled:8,sliders:ids.filter(id=>id!=='cardTilt'),strength:true,count:'7 / 8',stored:{on:false,k:1}},
  strength:.6,
  allOff:{active:['off'],switches:8,enabled:0,sliders:ids.filter(id=>id!=='cardTilt'),strength:false,count:'0 / 8',all:false,tiltKept:false},
  allOn:{active:['all'],switches:8,enabled:8,sliders:ids,strength:true,count:'8 / 8',all:true,k:.6}});
});

test('个人主页 has no empty title bar; 账号 shows the nickname apart from the sign-in ID',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser}=await openSettings(t);
 const out=await browser.evaluate(`(async()=>{const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const api=async action=>{
   if(action==='account_status')return {configured:true,loggedIn:true,email:'reader@example.com',username:'',hasPassword:false,passwordKnown:true,kinds:{words:true,sentences:true,stats:true}};
   if(action==='account_me')return {email:'reader@example.com',username:'',hasPassword:false};
   if(action==='leaderboard_profile')return {configured:true,joined:true,name:'魚魚棟',shareGames:true};
   if(action==='leaderboard_profile_get')return {state:'ok',joined:true,public:true,bio:'',favorites:[]};
   if(action==='leaderboard_avatar_status'||action==='leaderboard_banner_status')return {state:'ok',status:'none',image:''};
   if(action==='leaderboard_view')return {state:'ok',local:{stats:{all:{characters:1,seconds:60,words:1,streak:1}}}};
   if(action==='profile_covers')return {covers:{}};if(action==='leaderboard_library')return [];return null;};
  const body=document.createElement('div');document.querySelector('.settings-content').append(body);
  const account=await import('/account-ui.js');await account.renderAccount({target:body,api,locale:'zh',esc,toast:()=>{}});
  await __wait(()=>body.querySelector('[data-nickname] b'),'the nickname');
  const rows=[...body.querySelectorAll('.account-identity .settings-row')].map(r=>[r.querySelector('.settings-label').textContent,...[...r.querySelectorAll('.settings-help')].map(p=>p.textContent)]);
  const set=body.querySelector('[data-username-set]')?.textContent;body.remove();
  const profile=await import('/profile-panel.js');const panel=await profile.openProfilePanel({api,locale:'zh',esc,toast:()=>{}});
  await __wait(()=>panel.querySelector('.pcard-name, .pcard'),'the card');const box=panel.getBoundingClientRect(),head=panel.querySelector('.profile-panel-head'),body2=panel.querySelector('[data-body]').getBoundingClientRect();
  const close=panel.querySelector('[data-close]');const r=close.getBoundingClientRect();
  const result={rows,set,bodyGap:Math.round(body2.top-box.top),closeVisible:close.checkVisibility()&&r.width>0,title:panel.getAttribute('aria-label'),heading:head.querySelector('h2').textContent};
  close.click();return result;})()`);
 assert.deepEqual(out.rows,[['昵称','魚魚棟 · 资料卡和排行榜上显示的名字，在「个人主页」随时可改'],['登录 ID','还没有设置（可选）','只用于登录：可以代替邮箱，配合密码登录；只能设一次，和昵称无关']]);
 assert.equal(out.set,'设置登录 ID');
 assert.ok(out.bodyGap<=4,`the card starts at the top of the drawer, not under a title bar (gap ${out.bodyGap} px)`);
 assert.equal(out.closeVisible,true);assert.equal(out.title,'个人主页');assert.equal(out.heading,'个人主页','the title stays for screen readers');
});
