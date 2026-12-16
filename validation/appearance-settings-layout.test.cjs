// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 常规与外观 (2026-12-06, owner: 「外观设置太杂太乱了」). The page glass is one global look (清透 / 标准 / 浓郁 / 自定义) that
   every page follows, with a folded per-page table instead of twelve sliders; common appearance items come first and
   rarely used colours fold away. Preferences saved before this keep every page looking exactly as it did. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const store=require('../services/store.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const prefsAt=(root,value)=>{fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify(value));};
/* what the page glass looked like before 2026-12-06: each page drew its own stored values */
const OLD_DEFAULTS={home:{a:.35,s:0,b:14},detail:{a:.25,s:0,b:8},leaderboard:{a:.3,s:0,b:10},history:{a:.3,s:0,b:10}};
const oldVeil=(prefs,key)=>({...OLD_DEFAULTS[key],...(prefs.pageVeils||{})[key]});

test('preferences saved before the global page glass keep every page as it was',async()=>{
 const veils=await import('../web/page-veils.js');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-veil-migrate-'));
 try{
  /* a new user: everything follows 标准, which is each page's old default */
  let p=store.publicPreferences(root);
  assert.equal(p.pageVeilPreset,'standard');assert.deepEqual(p.pageVeilOwn,[]);assert.deepEqual(p.pageVeilCustom,{a:.3,s:0,b:10});
  for(const key of Object.keys(OLD_DEFAULTS))assert.deepEqual(veils.veilOf(p,key),OLD_DEFAULTS[key]);
  assert.equal(veils.veilOf(p,'page'),null,'the other pages keep the stylesheet default');
  /* the old settings page saved all four pages on every edit; the two the user changed become their own, the rest follow */
  const old={pageVeils:{home:{a:.35,s:0,b:14},detail:{a:.6,s:.2,b:3},leaderboard:{a:.3,s:0,b:10},history:{a:.3,s:.4,b:10}}};
  prefsAt(root,old);p=store.publicPreferences(root);
  assert.deepEqual(p.pageVeilOwn,['detail','history']);assert.equal(p.pageVeilPreset,'standard');
  assert.deepEqual(p.pageVeils.detail,{a:.6,s:.2,b:3});assert.deepEqual(p.pageVeils.history,{a:.3,s:.4,b:10});
  /* opacity and blur stay; the stripes are one value for every page since 2026-12-08 (validation/glass-lines.test.cjs) */
  for(const key of Object.keys(OLD_DEFAULTS))assert.deepEqual(veils.veilOf(p,key),{...oldVeil(old,key),s:p.glassLines},key+' looks the same after the update');
  /* once saved, the list is the user's own choice and is kept as is */
  prefsAt(root,{...old,pageVeilOwn:['home','nope'],pageVeilPreset:'rich'});p=store.publicPreferences(root);
  assert.deepEqual(p.pageVeilOwn,['home']);assert.equal(p.pageVeilPreset,'rich');
  assert.deepEqual(veils.veilOf(p,'home'),{a:.35,s:0,b:14});
  assert.deepEqual(veils.veilOf(p,'detail'),{...veils.VEIL_PRESETS.rich,s:p.glassLines},'a page that follows takes the preset');
  assert.deepEqual(veils.veilOf(p,'page'),{...veils.VEIL_PRESETS.rich,s:p.glassLines},'and so do the other pages');
  prefsAt(root,{pageVeilPreset:'custom',pageVeilCustom:{a:2,s:.1,b:-4},pageVeilOwn:[]});p=store.publicPreferences(root);
  assert.deepEqual(p.pageVeilCustom,{a:1,s:.1,b:0});assert.deepEqual(veils.veilOf(p,'history'),{a:1,s:.1,b:0});
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('the settings form saves the preset, the custom values and which pages keep their own',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-veil-save-'));
 prefsAt(root,{pageVeils:{history:{a:.3,s:.4,b:10}}});
 const service=startService(root);
 try{
  let saved=await service.call({action:'save_preferences',values:{language:'zh'}});
  assert.deepEqual(saved.pageVeilOwn,['history'],'the first save after the update writes the migrated list');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'data','preferences.json'),'utf8')).pageVeilOwn,['history']);
  saved=await service.call({action:'save_preferences',values:{pageVeilPreset:'custom',pageVeilCustom_a:.55,pageVeilCustom_s:.1,pageVeilCustom_b:60,
   veilFollow_home:false,veil_home_a:.5,veil_home_s:0,veil_home_b:12,veilFollow_detail:true,veilFollow_leaderboard:true,veilFollow_history:true}});
  assert.equal(saved.pageVeilPreset,'custom');assert.deepEqual(saved.pageVeilCustom,{a:.55,s:.1,b:40});
  assert.deepEqual(saved.pageVeilOwn,['home']);assert.deepEqual(saved.pageVeils.home,{a:.5,s:0,b:12});
  assert.deepEqual(saved.pageVeils.history,{a:.3,s:.4,b:10},'a page set back to follow keeps its numbers for later');
  saved=await service.call({action:'save_preferences',values:{pageVeilPreset:'loud'}});assert.equal(saved.pageVeilPreset,'custom');
 }finally{await service.stop();fs.rmSync(root,{recursive:true,force:true});}
});

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const PAGE=`(async()=>{const deadline=Date.now()+30000;window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await new Promise(r=>setTimeout(r,50));}return v;};
 await window.__megulitTest.navigate('settings');await __wait(()=>document.querySelector('#settings-form [data-veil-settings]'),'the general settings');return 1;})()`;
async function openSettings(t,prefs){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-appearance-page-'));process.env.MEGULIT_WORK=root;prefsAt(root,prefs);
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','general')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);await browser.evaluate(PAGE);
 return {root,browser};
}

test('常规与外观 puts the common items first and folds the page glass into one global choice',{skip:!hasEdge,timeout:120000},async t=>{
 const {browser}=await openSettings(t,{language:'zh'});
 const page=await browser.evaluate(`(()=>{const form=document.querySelector('#settings-form'),panels=[...form.querySelectorAll(':scope>.panel')];
  const visible=el=>!!el&&el.checkVisibility();const block=form.querySelector('[data-veil-settings]');
  const rows=[...panels[0].children].filter(el=>el.matches('.settings-row')).map(el=>el.querySelector('.settings-label')?.textContent.trim());
  return {panels:panels.map(p=>p.querySelector('.panel-title').textContent.trim()),rows,
   presets:[...block.querySelectorAll('[data-veil-preset]')].map(b=>[b.dataset.veilPreset,b.querySelector('.veil-preset-name').textContent,b.getAttribute('aria-pressed')]),
   visibleSliders:[...block.querySelectorAll('input[type=range]')].filter(visible).length,
   perPageOpen:block.querySelector('.veil-pages').open,moreOpen:form.querySelector('[data-more-appearance]').open,
   folded:[...form.querySelectorAll('[data-more-appearance] [name]')].filter(el=>el.form===form).map(el=>el.name),
   scale:[...form.querySelectorAll('[data-ui-scale]')].map(b=>b.textContent+(b.getAttribute('aria-checked')==='true'?'*':''))};})()`);
 /* 内容过滤 (全年龄例句, 卡背过滤 R18) moved here from 复习 on 2026-12-08 (web/settings-moved.js) */
 assert.deepEqual(page.panels,['外观','通用','内容过滤']);
 assert.deepEqual(page.rows,['明暗模式','强调色','界面尺寸','界面字体','页面玻璃']);
 assert.deepEqual(page.presets,[['clear','清透','false'],['standard','标准','true'],['rich','浓郁','false'],['custom','自定义','false']]);
 assert.equal(page.visibleSliders,0,'no page-glass slider shows until 自定义 or a page of its own is chosen');
 assert.equal(page.perPageOpen,false);assert.equal(page.moreOpen,false);
 /* 首页光效 and its speed moved to 主页背景 (2026-12-07, validation/settings-visual.test.cjs) */
 assert.deepEqual(page.folded,['barColor','glassColor','goldColor']);
 assert.deepEqual(page.scale,['小','标准*','大','特大']);
});

test('a migrated page shows as set on its own, and typing in a value pill saves it',{skip:!hasEdge,timeout:120000},async t=>{
 const {root,browser}=await openSettings(t,{language:'zh',pageVeils:{history:{a:.3,s:.4,b:10}}});
 const shown=await browser.evaluate(`(()=>{const block=document.querySelector('[data-veil-settings]');
  return {open:block.querySelector('.veil-pages').open,count:block.querySelector('[data-veil-own-count]').textContent,
   own:[...block.querySelectorAll('[data-veil-page].is-own')].map(b=>b.dataset.veilPage),
   follow:document.querySelector('[name=veilFollow_history]').checked,
   pills:[...block.querySelectorAll('[data-veil-page-panel=history] .value-pill')].map(p=>[p.value,p.disabled])};})()`);
 assert.deepEqual(shown,{open:true,count:'1 个页面单独调整',own:['history'],follow:false,pills:[['30%',false],['10 px',false]]});
 const typed=await browser.evaluate(`(async()=>{document.querySelector('[data-veil-preset=custom]').click();const pill=document.querySelector('[data-veil-custom] [data-part=a] .value-pill');
  const visible=document.querySelector('[data-veil-custom]').getClientRects().length>0;pill.focus();pill.value='55';pill.dispatchEvent(new Event('input',{bubbles:true}));pill.dispatchEvent(new Event('change',{bubbles:true}));
  return {visible,pill:pill.value,range:document.querySelector('[data-veil-custom] [data-part=a] input[type=range]').value};})()`);
 assert.deepEqual(typed,{visible:true,pill:'55%',range:'55'});
 const file=path.join(root,'data','preferences.json');let saved;
 for(const until=Date.now()+15000;Date.now()<until;await new Promise(r=>setTimeout(r,100))){saved=JSON.parse(fs.readFileSync(file,'utf8'));if(saved.pageVeilCustom?.a===.55)break;}
 assert.equal(saved.pageVeilPreset,'custom');assert.deepEqual(saved.pageVeilCustom,{a:.55,s:0,b:10});
 assert.deepEqual(saved.pageVeilOwn,['history']);assert.deepEqual(saved.pageVeils.history,{a:.3,s:.4,b:10});
});

test('settings search finds the background lines by pinyin and opens the detail colour',{skip:!hasEdge,timeout:120000},async t=>{
 const {browser}=await openSettings(t,{language:'zh'});
 const found=await browser.evaluate(`(async()=>{const search=document.querySelector('.settings-search');search.value='tiaowen';search.dispatchEvent(new Event('input'));
  const hit=[...document.querySelectorAll('.settings-search-results [data-result]')].map(b=>b.querySelector('span').textContent);
  search.value='dianzhuise';search.dispatchEvent(new Event('input'));const gold=document.querySelector('.settings-search-results [data-result]');const goldLabel=gold?.querySelector('span').textContent;gold.click();
  const row=await __wait(()=>{const field=document.querySelector('#settings-form [name=goldColor]');return field?.closest('details').open&&field;},'the detail colour row to open');
  return {hit,goldLabel,opened:row.closest('details').open,shown:row.getClientRects().length>0};})()`);
 /* 条纹 finds 主页背景 → 所有页面的背景细线, the one place the lines are set since 2026-12-08 */
 assert.deepEqual(found.hit.map(h=>h.split(' ')[0]),['所有页面的背景细线']);
 assert.equal(found.goldLabel,'点缀色');assert.equal(found.opened,true);assert.equal(found.shown,true);
});

test('a custom value typed into its pill also moves every page that follows the global look',{skip:!hasEdge,timeout:120000},async t=>{
 const {browser}=await openSettings(t,{language:'zh',pageVeils:{history:{a:.3,s:.4,b:10}}});
 const pages=await browser.evaluate(`(async()=>{document.querySelector('[data-veil-preset=custom]').click();
  const pill=document.querySelector('[data-veil-custom] [data-part=b] .value-pill');pill.focus();pill.value='22';pill.dispatchEvent(new Event('change',{bubbles:true}));
  const read=key=>{const el=document.querySelector('[data-veil-page-panel='+key+'] [data-part=b]');return [el.querySelector('.value-pill').value,el.querySelector('input[type=number]').value];};
  return {home:read('home'),detail:!!document.querySelector('[data-veil-page-panel=detail]'),history:read('history')};})()`);
 /* 2026-12-16 the work detail page stands on the home glass (web/page-veils.js stageFor), so it has no tab of its own */
 assert.deepEqual(pages,{home:['22 px','22'],detail:false,history:['10 px','10']},'followers take the typed value, the page set on its own keeps its own');
});
