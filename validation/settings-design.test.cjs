// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置页信息架构与设计规范 (2026-12-07, docs/settings-design.md; owner: 「太乱不知道到底在哪设置什么东西 什么东西到底是管什么的根本不知道
   而且好多东西都是盲操」). The real web/ UI in headless Edge: the side nav is grouped by what the player wants to change, every page
   opens with its name, one sentence on what it changes and where that shows, the folded pages (账号, 我的书库与网盘) still open from
   their old ids, a search hit names its page path and help and lights the row it lands on, the unified pages carry no square
   1px-frame buttons, and the page head keeps fixed px sizes so the 界面尺寸 zoom scales it with everything else. */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

async function openSettings(t,section='general'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-settings-design-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 const url=`http://127.0.0.1:${server.address().port}/`;
 const load=async id=>{await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('megulit-settings-section',${JSON.stringify(id)})`});
  await openAppPage(browser,'home',url);
  await browser.evaluate(`(async()=>{const deadline=Date.now()+60000;window.__sleep=ms=>new Promise(r=>setTimeout(r,ms));
   window.__wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await __sleep(50);}return v;};
   window.__quiet=()=>document.querySelectorAll('dialog:not(.profile-panel)').forEach(d=>{try{d.close();}catch{}d.remove();});
   window.__open=async id=>{__quiet();(await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"]'),'the '+id+' button')).click();
    await __wait(()=>document.querySelector('.settings-nav [data-section="'+id+'"].active')&&document.querySelector('.settings-content [data-page-head="'+id+'"]'),id);await __sleep(400);__quiet();};
   window.__flashes=[];new MutationObserver(list=>{for(const m of list)if(m.target.classList?.contains('sc-flash'))__flashes.push(m.target.dataset.block||m.target.querySelector('[name]')?.name||m.target.className);})
    .observe(document.body,{subtree:true,attributes:true,attributeFilter:['class']});
   await window.__megulitTest.navigate('settings');await __wait(()=>document.querySelector('.settings-nav [data-section].active'),'the settings');await __sleep(600);__quiet();return 1;})()`);};
 await load(section);
 return {browser,load};
}
const layout=()=>import('../web/settings-layout.js');

test('the side nav is grouped by intent and every page says what it changes and where',{skip:!hasEdge,timeout:300000},async t=>{
 const {navigation,PAGES,WHERE}=await layout();
 const {browser}=await openSettings(t);
 const nav=await browser.evaluate(`(()=>[...document.querySelectorAll('.settings-nav .settings-category')].map(c=>({group:c.querySelector('summary').textContent.trim(),
  pages:[...c.querySelectorAll('.settings-category-items>[data-section]')].map(b=>[b.dataset.section,b.textContent.trim()])})))()`);
 assert.deepEqual(nav,navigation.map(c=>({group:c.label.zh,pages:c.ids.map(id=>[id,PAGES[id].name.zh])})));
 assert.deepEqual(nav.map(c=>c.group),['看起来','游戏里','翻译与查词','学习','书架与游戏库','账号与数据']);
 const ids=navigation.flatMap(c=>c.ids).filter(id=>id!=='personal');
 const heads=await browser.evaluate(`(async()=>{const out={};for(const id of ${JSON.stringify(ids)}){await __open(id);const h=document.querySelector('.settings-content [data-page-head="'+id+'"]');
  out[id]={title:h.querySelector('.sc-page-title').textContent,lede:h.querySelector('.sc-page-lede>span').textContent,where:[...h.querySelectorAll('.sc-where')].map(w=>w.textContent),
   /* one page title only: the module titles it replaced (52px 数据与备份, 26px 书源设置, the 11px eyebrow) are gone */visible:h.querySelector('.sc-page-title').checkVisibility(),titles:[...document.querySelectorAll('.settings-content :is(h1,h2,h3)')].filter(x=>x.checkVisibility()&&parseFloat(getComputedStyle(x).fontSize)>=18).length};}return out;})()`);
 for(const id of ids)assert.deepEqual(heads[id],{title:PAGES[id].name.zh,lede:PAGES[id].desc.zh,where:PAGES[id].where.map(w=>WHERE[w].zh),visible:true,titles:1},id);
});

test('the folded pages still open from their old ids, at the block that moved',{skip:!hasEdge,timeout:240000},async t=>{
 const {browser,load}=await openSettings(t,'account');
 const read=()=>browser.evaluate(`(async()=>{await __sleep(800);return {active:document.querySelector('.settings-nav [data-section].active')?.dataset.section,
  saved:localStorage.getItem('megulit-settings-section'),blocks:[...document.querySelectorAll('.settings-content [data-block]')].map(b=>b.dataset.block),flashes:[...new Set(__flashes)]};})()`);
 assert.deepEqual(await read(),{active:'online',saved:'online',blocks:['account'],flashes:['account']});
 await load('remote-connections');
 const books=await read();
 assert.deepEqual(books,{active:'novel-sources',saved:'novel-sources',blocks:['remote-connections'],flashes:['remote-connections']});
 const rows=await browser.evaluate(`(async()=>{const rows=()=>[...document.querySelectorAll('.settings-content .sc-nav-row b')].map(b=>b.textContent);const books=rows();
  await __open('library');await __wait(()=>document.querySelector('[data-block="remote-games"] .sc-nav-row'),'the NAS row');return {books,library:rows()};})()`);
 assert.deepEqual(rows,{books:['我的书库'],library:['我的网盘 / NAS','已隐藏游戏']});
 /* 学习目标 left 常规与外观 (it also showed under 特效) for the top of 学习 → 复习 */
 const goal=await browser.evaluate(`(async()=>{await __open('general');await __sleep(600);const general=!!document.querySelector('.settings-content .lg-settings');
  await __open('study');await __wait(()=>document.querySelector('.settings-content [data-block="learning-goal"] .lg-settings h3'),'the goal');
  return {general,study:document.querySelector('.settings-content [data-block="learning-goal"] .lg-settings h3').textContent};})()`);
 assert.deepEqual(goal,{general:false,study:'学习目标'});
});

test('a search hit names its page and help, and lights the row it lands on',{skip:!hasEdge,timeout:180000},async t=>{
 const {browser}=await openSettings(t);
 const hit=await browser.evaluate(`(async()=>{const s=document.querySelector('.settings-search');s.value='保存阅读历史';s.dispatchEvent(new Event('input'));
  const b=[...document.querySelectorAll('.settings-search-results [data-result]')].find(x=>x.querySelector('span').textContent==='保存阅读历史');
  const shown={path:b.querySelector('small').textContent,help:b.querySelector('em')?.textContent||''};b.click();
  const row=await __wait(()=>document.querySelector('.settings-content [data-page-head="reader"]')&&document.querySelector('.settings-content form')?.elements.namedItem('history_enabled')?.closest('.settings-row'),'the row');
  await __wait(()=>__flashes.includes('history_enabled'),'the flash');const r=row.getBoundingClientRect();return {...shown,inView:r.top>=0&&r.bottom<=innerHeight};})()`);
 assert.deepEqual(hit,{path:'学习 › 阅读历史',help:'把读过的每一句原文和译文存进「历史」，可以回看和统计',inView:true});
});

test('unified pages have no square 1px-frame buttons, and the page head keeps its size under the 界面尺寸 zoom',{skip:!hasEdge,timeout:300000},async t=>{
 const {UNIFIED}=await import('../web/settings-compact.js');
 const {browser}=await openSettings(t);
 const square=await browser.evaluate(`(async()=>{const out=[];for(const id of ${JSON.stringify(UNIFIED)}){await __open(id);
  for(const b of document.querySelectorAll('.settings-content :is(button,.rpk-eng-pick)')){if(!b.checkVisibility()||b.matches('.select-trigger,.switch,[role=tab],[role=radio],.sc-nav-row,.guide-head,[data-result]'))continue;
   const s=getComputedStyle(b);if(s.borderTopStyle==='solid'&&parseFloat(s.borderTopWidth)>=1&&parseFloat(s.borderTopLeftRadius)<8)out.push(id+': '+b.textContent.trim().slice(0,16));}}
  return out;})()`);
 assert.deepEqual(square,[]);
 const sizes=async()=>browser.evaluate(`(async()=>{await __open('reader');const px=sel=>getComputedStyle(document.querySelector('.settings-content '+sel)).fontSize;
  return {title:px('.sc-page-title'),lede:px('.sc-page-lede'),label:px('.settings-row.sc-row .settings-label'),help:px('.settings-row.sc-row .setting-description>.settings-help')};})()`);
 const normal=await sizes();
 /* WebView2 zoom 1.25: the page sees a viewport 1.25× narrower at 1.25 device pixels per CSS px */
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1536,height:864,deviceScaleFactor:1.25,mobile:false});
 const zoomed=await sizes();
 assert.deepEqual(zoomed,normal);
 assert.ok(parseFloat(normal.title)>parseFloat(normal.label)&&parseFloat(normal.label)>parseFloat(normal.help),JSON.stringify(normal));
});
