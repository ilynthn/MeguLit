// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 主页背景's preview is the real home page (2026-12-08, owner: 「这个地方预览图也是假的 根本不真实预览」). It used to be a
   hand-drawn home (grey bars for the top bar, empty frames for the shelf) with its own copies of the background rules. In
   headless Edge on the real web/ UI: the preview holds the home page's own document (index.html's stylesheets in the same
   order, the top bar, background layer and page glass of the window, home-discover.js's .hd in #main.home-page), shows the
   user's games or sample games, and each control changes the same variables the home page reads. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

async function openPreview(t,games=[],{deferPreferences=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-home-preview-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh',homeBackground:true}));
 const service=startService(root);let server,browser,release,allowBackgroundSave,refreshed,pendingPreferenceRefresh=false;
 const gate=new Promise(resolve=>{release=resolve;}),formGate=new Promise(resolve=>{allowBackgroundSave=resolve;}),
  refresh=new Promise(resolve=>{refreshed=resolve;});
 if(deferPreferences){const call=service.call;service.call=(r,ms)=>{
  if(r.action==='settings_save'&&r.scope==='background')return formGate.then(()=>call(r,ms));
  const answer=call(r,ms);
  if(r.action==='preferences')return answer.then(p=>gate.then(()=>p));
  if(r.action==='save_preferences'&&Object.hasOwn(r.values||{},'glassLines'))return answer.then(p=>{pendingPreferenceRefresh=true;return p;});
  if(r.action==='home'&&pendingPreferenceRefresh)return answer.then(p=>{refreshed();return p;});
  return answer;
 };}
 t.after(async()=>{release();allowBackgroundSave();await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 for(const [i,title] of games.entries()){const exe=path.join(root,'games','g'+i,'game.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
  await service.call({action:'save_game',title,executable:exe});}
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 /* a headless page counts as an unfocused window, which MeguLit draws dimmed */
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('megulit-settings-section','background')`});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+45000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
  window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
  document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
  await __megulitTest.navigate('settings');
  (await __wait(()=>document.querySelector('.settings-nav [data-section="background"]'),'主页背景')).click();
  await __wait(()=>document.querySelector('[data-hb-preview]')?.dataset.ready,'the home in the preview');
  window.__frame=()=>document.querySelector('[data-hb-preview] iframe').contentDocument;
  await __wait(()=>__frame().querySelector('.hd [data-hd-search]'),'the home search');return 1;})()`);
 if(deferPreferences){browser.releasePreferences=release;browser.preferenceRefresh=refresh;browser.allowBackgroundSave=allowBackgroundSave;}
 return browser;
}

test('主页背景: the preview is the home page itself, from the same stylesheets and markup',{skip:!hasEdge,timeout:180000},async t=>{
 const browser=await openPreview(t);
 const seen=await browser.evaluate(`(async()=>{const d=__frame(),own=[...document.querySelectorAll('head link[rel=stylesheet]')].map(l=>l.href);
  return {sheets:JSON.stringify([...d.querySelectorAll('head link[rel=stylesheet]')].map(l=>l.href))===JSON.stringify(own),count:own.length,
   home:!!d.querySelector('.app-frame>.workspace>#main.main.home-page>.hd'),stage:d.querySelector('.workspace>.stage-cover')?.dataset.stage,
   backdrop:!!d.querySelector('#app>.app-backdrop'),tab:d.querySelector('.titlebar .top-tab[aria-current="page"]')?.dataset.route,
   tabs:JSON.stringify([...d.querySelectorAll('.titlebar .top-tab')].map(b=>b.textContent))===JSON.stringify([...document.querySelectorAll('.titlebar .top-tab')].map(b=>b.textContent)),
   search:d.querySelector('[data-hd-search]')?.placeholder||'',drawn:[...document.querySelectorAll('[data-hb-preview] :is(.hb-bar,.hb-shelf,.hb-hello,.hb-img,.hb-glass)')].length,
   inert:document.querySelector('[data-hb-preview] iframe').inert};})()`);
 assert.deepEqual(seen,{sheets:true,count:seen.count,home:true,stage:'home',backdrop:true,tab:'home',tabs:true,search:'搜游戏',drawn:0,inert:true});
 assert.ok(seen.count>20,'the frame has index.html\'s stylesheets');
 /* 明暗模式 reaches the preview (its colour scheme too), and the preview sleeps like a hidden window when nobody sees it */
 const life=await browser.evaluate(`(async()=>{const d=__frame(),p=document.querySelector('[data-hb-preview]'),frame=()=>({hidden:d.hidden,ui:d.documentElement.dataset.ui});
  document.documentElement.dataset.theme='light';await __wait(()=>d.documentElement.dataset.theme==='light','the light theme');const light={theme:d.documentElement.dataset.theme,scheme:getComputedStyle(d.documentElement).colorScheme};
  document.documentElement.dataset.theme='dark';await __wait(()=>d.documentElement.dataset.theme==='dark','the dark theme');const dark=getComputedStyle(d.documentElement).colorScheme;
  document.dispatchEvent(new PointerEvent('pointermove'));await __sleep(200);const shown=frame();
  p.style.transform='translateY(5000px)';await __wait(()=>d.hidden,'the preview asleep');await __sleep(100);const away=frame();
  p.style.transform='';document.dispatchEvent(new PointerEvent('pointermove'));await __wait(()=>!d.hidden,'the preview awake');await __sleep(100);return {light,dark,shown,away,back:frame()};})()`);
 assert.deepEqual({light:life.light,dark:life.dark,shown:life.shown.hidden,away:life.away,back:life.back.hidden},
  {light:{theme:'light',scheme:'light'},dark:'dark',shown:false,away:{hidden:true,ui:'hidden'},back:false});
 assert.notEqual(life.shown.ui,'hidden');assert.notEqual(life.back.ui,'hidden');
});

test('主页背景: every control changes the home page in the preview',{skip:!hasEdge,timeout:180000},async t=>{
 const browser=await openPreview(t,['千恋＊万花'],{deferPreferences:true});
 await browser.evaluate(`(()=>{const d=__frame(),root=d.documentElement,form=document.querySelector('#advanced-settings-form');
  const read=()=>{const back=d.querySelector('.app-backdrop'),cover=d.querySelector('.stage-cover');return {dim:getComputedStyle(back,'::after').backgroundColor,
   filter:getComputedStyle(back,'::before').filter,lines:getComputedStyle(cover,'::before').backgroundImage,
   vars:['--background-dim','--background-blur','--background-saturation','--glass-s','--glow-speed'].map(k=>root.style.getPropertyValue(k).trim()),glow:root.dataset.glow};};
  const before=read(),set=(el,v,type='input')=>{el.value=String(v);el.dispatchEvent(new Event(type,{bubbles:true}));};
  set(form.elements.dim,80);set(form.elements.blur,20);set(form.elements.saturate,40);set(document.querySelector('[data-search-key="homeLines"] input'),40);
  set(document.querySelector('[data-search-key="glowSpeed"] input'),2);
  window.__readHomePreview=read;window.__beforeHomePreview=before;return 1;})()`);
 browser.releasePreferences();
 await browser.preferenceRefresh;
 const result=await browser.evaluate(`(async()=>{const d=__frame(),root=d.documentElement;
  await __wait(()=>!document.querySelector('.hb-enabled input').disabled,'the delayed settings request');
  await __sleep(300);const before=__beforeHomePreview,after=__readHomePreview();
  const glow=document.querySelector('[data-search-key="glow"] input');glow.checked=false;glow.dispatchEvent(new Event('change',{bubbles:true}));await __sleep(300);after.glow=root.dataset.glow;
  const values=key=>[...document.querySelectorAll('[data-search-key="'+key+'"] input')].map(e=>e.value);
  return {before,after,samples:d.body.textContent.includes('示例作品'),glowShown:getComputedStyle(d.querySelector('.grimoire-glow')).display,controls:[values('homeLines'),values('glowSpeed')]};})()`);
 browser.allowBackgroundSave();
 assert.equal(result.samples,false,'the preview shows the user\'s own games, not the samples');
 assert.deepEqual(result.after.vars,['0.8','20px','40%','0.4','2']);
 assert.deepEqual(result.controls,[['40','40'],['2','2']],'late initial preferences cannot reset edited controls');
 assert.notEqual(result.after.dim,result.before.dim,'背景变暗 changes the home background in the preview');
 assert.notEqual(result.after.filter,result.before.filter,'背景模糊 / 饱和度 change the home background in the preview');
 assert.notEqual(result.after.lines,result.before.lines,'背景细线 changes the home glass in the preview');
 assert.deepEqual({before:result.before.glow,after:result.after.glow,shown:result.glowShown},{before:'on',after:'off',shown:'none'});
});

/* A library refresh (a cover downloaded, a game's data filled in) used to put the picture controls' preview back to the saved
   values while they were still being adjusted; the next preference save then kept it there. */
test('主页背景: a library refresh while adjusting keeps the unsaved picture values in the preview',{skip:!hasEdge,timeout:180000},async t=>{
 const browser=await openPreview(t,['千恋＊万花'],{deferPreferences:true});
 const vars=`['--background-dim','--background-blur','--background-saturation'].map(k=>__frame().documentElement.style.getPropertyValue(k).trim())`;
 const during=await browser.evaluate(`(async()=>{const form=document.querySelector('#advanced-settings-form'),
   set=(el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));};
  set(form.elements.dim,80);set(form.elements.blur,20);set(form.elements.saturate,40);
  dispatchEvent(new Event('megulit-covers-changed'));await __sleep(800);
  set(document.querySelector('[data-search-key="homeLines"] input'),40);return 1;})()`);
 assert.equal(during,1);
 browser.releasePreferences();
 await browser.preferenceRefresh;
 assert.deepEqual(await browser.evaluate(`(async()=>{await __sleep(500);return ${vars};})()`),['0.8','20px','40%'],'before the values are saved');
 browser.allowBackgroundSave();
 assert.deepEqual(await browser.evaluate(`(async()=>{await __sleep(1500);return ${vars};})()`),['0.8','20px','40%'],'after the values are saved');
});
