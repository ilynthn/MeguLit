// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (owner, on 1.4.44: the tabs and switches of every page look different) the main window's own tab rows and switches
   use the one sub-navigation of web/subtabs.css (.mg-subnav-track; .is-minor for the level below), like the learning and
   community pages. In the real main window (headless Edge, the real service on a temp root):
   - Settings → 文字与注音's page tabs are the capsule track, the current tab the warm glass pill (36 high);
   - Settings → 界面尺寸 and the preview's 未读 / 已读 are the minor pills (32 high, current one a neutral fill, no crimson block);
   - the tutorial sheet's tabs are the capsule, its topic filter the minor pills;
   - About's 支付宝 / 微信赞赏 / GitHub Sponsors switch is the minor pills, without the old 「·」 separators. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* a track and its current item, as drawn */
const READ=`(sel=>{document.getAnimations().forEach(a=>{try{a.finish();}catch{}});const t=document.querySelector(sel);if(!t||!t.offsetWidth)return null;const s=getComputedStyle(t);
 const on=[...t.children].find(b=>b.matches('.active,.on,[aria-pressed=true],[aria-selected=true],[aria-checked=true]'));const o=on&&getComputedStyle(on);
 return {track:t.className,clipped:t.scrollWidth-t.clientWidth,radius:s.borderTopLeftRadius,frame:s.borderTopStyle+' '+s.borderTopWidth,
  items:[...t.children].filter(b=>b.tagName==='BUTTON').map(b=>Math.round(b.getBoundingClientRect().height)),
  on:on&&{t:on.textContent.trim(),img:o.backgroundImage,bg:o.backgroundColor,r:o.borderTopLeftRadius},
  text:t.textContent.replace(/\\s+/g,' ').trim()};})`;

test('the main window\'s tab rows and switches are the shared sub-navigation',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-main-subnav-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 const until=async(what,expr,ms=30000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(800);
 const read=sel=>evaluate(`(${READ})(${JSON.stringify(sel)})`);
 const major=(r,what)=>{assert.ok(r,`${what} is shown`);assert.match(r.track,/\bmg-subnav-track\b/,`${what} is the shared track`);assert.doesNotMatch(r.track,/\bis-minor\b/,`${what} is the upper level`);
  assert.equal(r.radius,'999px',`${what} sits in one capsule`);for(const h of r.items)assert.equal(h,36,`${what}: tabs are 36 high`);assert.ok(r.clipped<=1,`${what}: every tab shows whole, none cut off at the track's end: ${r.clipped}px hidden`);
  assert.ok(r.on,`${what} marks its current tab`);assert.match(r.on.img,/gradient/,`${what}: the current tab is the warm glass pill: ${JSON.stringify(r.on)}`);};
 const minor=(r,what)=>{assert.ok(r,`${what} is shown`);assert.match(r.track,/\bmg-subnav-track\b.*\bis-minor\b|\bis-minor\b.*\bmg-subnav-track\b/,`${what} is the shared minor switch`);
  assert.match(r.frame,/^none|0px$/,`${what} has no capsule frame: ${r.frame}`);for(const h of r.items)assert.equal(h,32,`${what}: pills are 32 high`);
  if(r.on){const bg=r.on.bg.match(/[\d.]+/g).map(Number);assert.ok(!(bg[0]>120&&bg[1]<60&&(bg[3]??1)>.5),`${what}: the current pill is not a solid crimson block: ${r.on.bg}`);assert.equal(r.on.r,'999px',`${what}: the current item is a pill`);}};

 /* Settings → 界面与常规: 界面尺寸 */
 await evaluate(`(async()=>{await window.__megulitTest.navigate('settings','');return 1;})()`);
 await until('settings',`!!document.querySelector('.settings-nav [data-section=general]')`);
 await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=general]').click();return 1;})()`);
 await until('界面尺寸',`!!document.querySelector('.ui-scale-row .segmented')`);await sleep(500);
 minor(await read('.ui-scale-row .segmented'),'界面尺寸');
 /* Settings → 文字与注音: the page tabs and the preview's 未读 / 已读 */
 await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=text]').click();return 1;})()`);
 await until('文字与注音',`!!document.querySelector('.settings-page-tabs')&&!!document.querySelector('.sp-read')`);await sleep(600);
 major(await read('.settings-page-tabs'),'文字与注音 page tabs');
 minor(await read('.sp-read'),'未读 / 已读');

 /* the tutorial sheet */
 await evaluate(`(async()=>{(await import('/feedback-ui.js')).openGuide({api:async()=>({}),locale:'zh',esc:s=>String(s),toast:()=>{}});return 1;})()`);
 await until('tutorial',`!!document.querySelector('dialog.guide-panel[open] .tut-chips')`);await sleep(500);
 major(await read('dialog.guide-panel .guide-tabs'),'tutorial tabs');
 minor(await read('dialog.guide-panel .tut-chips'),'tutorial topics');
 await evaluate(`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});return 1;})()`);

 /* About: the ways to support */
 await evaluate(`(async()=>{await window.__megulitTest.navigate('about','');return 1;})()`);
 await until('about',`!!document.querySelector('.ab-tabs')`);await sleep(600);
 const ways=await read('.ab-tabs');minor(ways,'支持开发');
 assert.doesNotMatch(ways.text,/·/,`支持开发 has no 「·」 separators between pills: ${ways.text}`);
});
