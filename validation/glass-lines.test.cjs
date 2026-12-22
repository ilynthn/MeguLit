// SPDX-License-Identifier: GPL-3.0-or-later
/* 背景细线 is one setting for every page (2026-12-08, owner: 「为什么社区、历史这边还是有黑线在背景啊 到底咋设置」). The slider in
   设置 → 主页背景 used to change the home page's own stripe only, so 社区 and 历史 kept the lines of the global 页面玻璃 look
   (浓郁 or 自定义). Now the slider writes glassLines and every page draws it; the glass presets no longer carry stripes. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const store=require('../services/store.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const prefsAt=(root,value)=>{fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify(value));};
const PAGES=['home','detail','leaderboard','history','page'];

test('older preferences become one line strength for every page',async()=>{
 const veils=await import('../web/page-veils.js');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-glass-lines-'));
 const lines=prefs=>{prefsAt(root,prefs);const p=store.publicPreferences(root);return {glassLines:p.glassLines,pages:PAGES.map(k=>veils.veilOf(p,k)?.s??null)};};
 try{
  assert.deepEqual(lines({}).glassLines,0,'a new user has no lines');
  /* the owner's case: 浓郁 for every page, the home lines turned off with #1962's slider → no page has lines */
  assert.deepEqual(lines({pageVeilPreset:'rich',pageVeilOwn:['home'],pageVeils:{home:{a:.35,s:0,b:14}}}),{glassLines:0,pages:[0,0,0,0,0]});
  /* home set on its own with lines: that strength now covers every page that follows */
  assert.deepEqual(lines({pageVeilPreset:'standard',pageVeilOwn:['home','history'],pageVeils:{home:{a:.35,s:.3,b:14},history:{a:.3,s:.6,b:10}}}).glassLines,.3);
  /* home following the global look: what that look gave (浓郁 .12, 自定义 its own value, 标准 none) */
  assert.equal(lines({pageVeilPreset:'rich'}).glassLines,.12);
  assert.equal(lines({pageVeilPreset:'custom',pageVeilCustom:{a:.3,s:.25,b:10}}).glassLines,.25);
  assert.equal(lines({pageVeilPreset:'standard',pageVeils:{history:{a:.3,s:.4,b:10}}}).glassLines,0);
  /* once saved, glassLines is kept as is */
  assert.deepEqual(lines({pageVeilPreset:'rich',glassLines:.5}),{glassLines:.5,pages:[.5,.5,.5,.5,.5]});
  assert.equal(lines({glassLines:7}).glassLines,1);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

/* a service call that takes 2 s on a desk took 40-90 s on a loaded CI runner (library-views-perf.cjs): the waits below only end a hung
   call, so they are long there */
const SLOW_RUNNER=!!process.env.CI||!!process.env.GITHUB_ACTIONS,WAIT_MS=SLOW_RUNNER?120000:30000;
test('主页背景 → 背景细线 at 0 takes the lines off 社区 and 历史 too',{skip:!hasEdge,timeout:SLOW_RUNNER?900000:180000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-glass-lines-page-'));process.env.MEGULIT_WORK=root;
 /* the owner's settings before the fix: 页面玻璃 浓郁, and the home lines raised once in 主页背景 */
 prefsAt(root,{language:'zh',pageVeilPreset:'rich',pageVeilOwn:['home'],pageVeils:{home:{a:.35,s:.3,b:14}}});
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','background')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  /* the saved value reaches the app once the save's refresh (web/app.js onSaved → api('home')) has replaced model.preferences, which can
     land after the preferences file is written; wait for the page's own --glass-s to show it */
  window.__lines=async(route,want)=>{await __megulitTest.navigate(route);const read=()=>getComputedStyle(document.documentElement).getPropertyValue('--glass-s').trim();
   const end=Date.now()+${WAIT_MS};while(read()!==want){if(Date.now()>end)throw Error('Timed out waiting for --glass-s '+want+' on '+route+', still '+read());await __sleep(50);}return read();};return 1;})()`);
 const file=path.join(root,'data','preferences.json');
 const setLines=async value=>{await browser.evaluate(`(async()=>{await __megulitTest.navigate('settings');document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
   (await __wait(()=>document.querySelector('.settings-nav [data-section="background"]'),'主页背景')).click();
   const range=await __wait(()=>document.querySelector('[data-search-key="homeLines"] input[type=range]'),'the line slider');await __sleep(400);
   range.value='${value}';range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
  const want=value/100;let stored;for(const end=Date.now()+WAIT_MS;(stored=JSON.parse(fs.readFileSync(file,'utf8')).glassLines)!==want;await new Promise(r=>setTimeout(r,100)))
   if(Date.now()>end)throw Error(`Timed out waiting for preferences.json glassLines ${want}, still ${stored}`);
  const seen={};for(const route of ['home','leaderboard','history'])seen[route]=await browser.evaluate(`__lines('${route}','${want}')`);return seen;};
 assert.deepEqual(await setLines(0),{home:'0',leaderboard:'0',history:'0'},'背景细线 0: no page has lines');
 assert.deepEqual(await setLines(50),{home:'0.5',leaderboard:'0.5',history:'0.5'},'背景细线 50: every page has the same lines');
});
