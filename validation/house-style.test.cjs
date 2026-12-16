// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 (owner, on 1.4.44: 「不少界面都有问题，好好学习我们的作品库设计风格和 steam 的优秀设计」) the pages around the library speak
   its language (web/house-style.css). In the real main window (headless Edge, the real service on a temp root):
   - Settings is the library's two columns: the side list flush with the window's left edge and the content right after it, no
     floating panels with a gap between; the current entry is the library's gold, not a red bar;
   - every Settings page keeps the type scale: page title 22, row label 14, the line under it 12, group heads 12;
   - captions (row help, tool facts, About's labels) read at 4.5:1 on the page ground over the default-dimmed wallpaper;
   - buttons in Settings and Tools are one glass pill: 32 high, 14px words, a solid line (disabled too, never dashed);
   - a chosen segment uses the translucent minor navigation pill or the regular glass gradient;
   - Tools and Settings scroll with the wheel. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const lin=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4;};
const lum=([r,g,b])=>.2126*lin(r)+.7152*lin(g)+.0722*lin(b);
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const rgb=s=>{const m=String(s).match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?/);if(m)return {c:[+m[1],+m[2],+m[3]],a:m[4]===undefined?1:+m[4]};
 const c=String(s).match(/color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)/);return c?{c:[+c[1]*255,+c[2]*255,+c[3]*255],a:c[4]===undefined?1:+c[4]}:null;};
const over=(top,a,under)=>top.map((v,i)=>v*a+under[i]*(1-a));
/* the brightest the wallpaper gets under the default dimming (backgroundDim .78): 22% white */
const WALL=[56,56,56];

test('settings, tools and about follow the library: two flush columns, one type scale, readable captions, one pill, scrolling',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-house-style-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 await service.call({action:'settings_save',scope:'anki',values:{ankiUrl:'http://127.0.0.1:9/',ankiAutoStart:false,ankiPath:''}});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 const until=async(what,expr,ms=30000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);await sleep(800);
 const go=async(route,ready)=>{await evaluate(`(async()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});await window.__megulitTest.navigate(${JSON.stringify(route)},'');return 1;})()`);await until(route+' renders',ready);await sleep(600);};
 const ground=async()=>{const g=rgb(await evaluate(`getComputedStyle(document.querySelector('#main')).backgroundColor`));assert.ok(g&&g.a>=.8,`the page stands on the library ground: ${JSON.stringify(g)}`);return over(g.c,g.a,WALL);};
 const wheel=async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});for(let i=0;i<4;i++){await send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:240});await sleep(80);}await sleep(500);};
 /* visible pill buttons inside a root, with their geometry */
 const PILLS=`button.secondary,.text-button,.guide-chip,.tk-go,.tk-faq`;
 const pills=root=>evaluate(`[...document.querySelectorAll(${JSON.stringify(root)})].flatMap(r=>[...r.querySelectorAll(${JSON.stringify(PILLS)})]).filter(b=>b.getClientRects().length&&b.offsetWidth&&!b.closest('.sp-preview,.sc-stage,.ap-preview,.hb-preview,.guide-body,details:not([open])')).map(b=>{const s=getComputedStyle(b);return {t:b.textContent.trim().slice(0,16),h:Math.round(b.getBoundingClientRect().height),fs:s.fontSize,line:s.borderTopStyle,r:s.borderTopLeftRadius};})`);
 const checkPills=(list,where)=>{for(const b of list){assert.ok(b.h>=32&&b.h<=33,`${where} 「${b.t}」 is 32 high: ${b.h}`);assert.equal(b.fs,'14px',`${where} 「${b.t}」 words are 14px`);assert.equal(b.line,'solid',`${where} 「${b.t}」 has a solid line`);assert.ok(parseFloat(b.r)>=16,`${where} 「${b.t}」 is a pill`);}};

 /* ---------- Settings ---------- */
 await go('settings',`!!document.querySelector('.settings-layout .settings-nav [data-section=general]')`);
 await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=general]').click();return 1;})()`);await sleep(700);
 const layout=await evaluate(`(()=>{const m=document.querySelector('#main').getBoundingClientRect(),n=document.querySelector('.settings-nav'),c=document.querySelector('.settings-content'),a=n.querySelector('[data-section].active');
  const nr=n.getBoundingClientRect(),cr=c.getBoundingClientRect(),cs=getComputedStyle(c);return {main:m.left,nav:[nr.left,nr.right],content:cr.left,radius:cs.borderTopLeftRadius,ring:cs.boxShadow,active:getComputedStyle(a).color,activeBar:getComputedStyle(a,'::before').content,gold:getComputedStyle(document.documentElement).getPropertyValue('--mgc-gold').trim()};})()`);
 assert.ok(Math.abs(layout.nav[0]-layout.main)<=1,`the side list starts at the window's left edge: ${JSON.stringify(layout)}`);
 assert.ok(Math.abs(layout.content-layout.nav[1])<=1,`the content starts where the side list ends, no gap: ${JSON.stringify(layout)}`);
 assert.equal(layout.radius,'0px','the content is the page, not a floating card');
 const gold=rgb(layout.active).c;assert.ok(gold[0]>gold[2]+60&&gold[1]>gold[2]+30,`the current entry is the library's gold: ${layout.active}`);
 const sections=await evaluate(`[...document.querySelectorAll('.settings-nav [data-section]')].filter(b=>!b.classList.contains('settings-nav-out')).map(b=>b.dataset.section)`);
 assert.ok(sections.length>=15,`every settings page is listed: ${sections}`);
 const settingsBg=await ground();
 const type={},captions=[],buttons=[],segments=[];
 for(const section of sections){
  await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=${JSON.stringify(section).slice(1,-1)}]').click();return 1;})()`);await sleep(700);
  const page=await evaluate(`(()=>{for(const a of document.getAnimations()){try{a.finish();}catch{}}const vis=e=>e.getClientRects().length&&e.offsetWidth&&!e.closest('.sp-preview,.sc-stage,.ap-preview,.hb-preview,.guide-body,details:not([open])');const c=document.querySelector('.settings-content');
   const sizes=sel=>[...new Set([...c.querySelectorAll(sel)].filter(vis).map(e=>getComputedStyle(e).fontSize))];
   const help=[...c.querySelectorAll('.settings-help,.sc-sub')].filter(vis).filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).slice(0,6).map(e=>({t:e.textContent.trim().slice(0,12),c:getComputedStyle(e).color,o:(()=>{let o=1;for(let n=e;n;n=n.parentElement)o*=+getComputedStyle(n).opacity;return o;})()}));
   const seg=[...c.querySelectorAll('.segmented')].filter(vis).map(s=>{const on=[...s.children].find(k=>k.matches('.active,.on,[aria-pressed=true],[aria-checked=true]')||k.querySelector?.('input:checked'));if(!on)return null;
    const style=getComputedStyle(on);
    return {t:on.textContent.trim(),minor:s.matches('.mg-subnav-track.is-minor'),scale:s.closest('.ui-scale-row')!==null,
     img:style.backgroundImage,bg:style.backgroundColor,radius:style.borderRadius,weight:style.fontWeight};}).filter(Boolean);
   return {title:sizes('.sc-page-title'),label:sizes('.settings-label'),help:sizes('.settings-help'),head:sizes('h3.panel-title,.sc-title'),help2:help,seg};})()`);
  type[section]=page;captions.push(...page.help2.map(h=>({...h,section})));segments.push(...page.seg.map(s=>({...s,section})));
  buttons.push(...(await pills('.settings-content')).map(b=>({...b,t:section+' '+b.t})));
 }
 for(const [section,page] of Object.entries(type)){
  for(const size of page.title)assert.equal(size,'22px',`${section}: the page title is 22`);
  for(const size of page.label)assert.equal(size,'14px',`${section}: row labels are 14`);
  for(const size of page.help)assert.equal(size,'12px',`${section}: the line under a row is 12`);
  for(const size of page.head)assert.equal(size,'12px',`${section}: group heads are 12`);
 }
 assert.ok(Object.values(type).some(p=>p.label.length)&&Object.values(type).some(p=>p.help.length),'rows were measured');
 for(const h of captions){const c=rgb(h.c);const r=ratio(over(c.c,c.a*h.o,settingsBg),settingsBg);assert.ok(r>=4.5,`${h.section} 「${h.t}」 reads: ${r.toFixed(2)} (${h.c})`);}
 assert.ok(captions.length>=10,'captions were measured');
 checkPills(buttons,'settings');assert.ok(buttons.length>=8,'settings buttons were measured');
 assert.ok(segments.some(s=>s.scale&&s.minor),'the interface size selector uses the shared minor navigation');
 for(const s of segments){
  const label=`${s.section} 「${s.t}」`;
  if(!s.minor){assert.match(s.img,/gradient/,`${label} uses the glass gradient`);continue;}
  assert.equal(s.img,'none',`${label} has no gradient overlay`);
  const color=rgb(s.bg);
  assert.ok(color&&Math.abs(color.a-.11)<.005,`${label} has the selected navigation tint: ${s.bg}`);
  assert.equal(s.radius,'999px',`${label} keeps the pill shape`);
  assert.equal(s.weight,'600',`${label} emphasizes the selection`);
 }
 /* the local model list's 推荐 tag sits after the model's name in its own row (it used to float to the top edge of the row, cut off) */
 await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=translation]').click();return 1;})()`);await sleep(700);
 const tag=await evaluate(`(()=>{const host=document.querySelector('.settings-content .lm-row')?.parentElement||document.querySelector('.settings-content');const row=document.createElement('div');row.className='lm-row';
  row.innerHTML='<div class="lm-main"><b class="lm-name">GalTransl v4 4B</b><span class="lm-badge" data-kind="gold">推荐</span></div>';host.prepend(row);
  const r=row.getBoundingClientRect(),n=row.querySelector('.lm-name').getBoundingClientRect(),b=row.querySelector('.lm-badge').getBoundingClientRect(),fs=getComputedStyle(row.querySelector('.lm-badge')).fontSize;row.remove();
  return {row:[r.top,r.bottom],name:n.right,tag:[b.left,b.top,b.bottom],fs};})()`);
 assert.ok(tag.tag[1]>=tag.row[0]&&tag.tag[2]<=tag.row[1]&&tag.tag[0]>=tag.name,`推荐 sits inside its row after the name: ${JSON.stringify(tag)}`);
 assert.equal(tag.fs,'12px','the model tags are the 12px note size');
 /* a 高级 fold's title is one line (文字透明度与模糊 broke into three beside its long note) */
 await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=text]').click();return 1;})()`);await sleep(700);
 const folds=await evaluate(`[...document.querySelectorAll('.settings-content .settings-more>summary>.settings-label')].filter(e=>e.offsetWidth).map(e=>({t:e.textContent.trim(),lines:Math.round(e.getBoundingClientRect().height/parseFloat(getComputedStyle(e).lineHeight))}))`);
 assert.ok(folds.length,'a 高级 fold was measured');for(const f of folds)assert.equal(f.lines,1,`「${f.t}」 is one line`);
 /* the settings content scrolls under the wheel */
 await evaluate(`(()=>{document.querySelector('.settings-nav [data-section=general]').click();return 1;})()`);await sleep(700);
 await wheel(900,600);
 assert.ok(await evaluate(`document.querySelector('.settings-content').scrollTop>0`),'the settings page scrolls');

 /* ---------- Tools ---------- */
 await go('tools',`!!document.querySelector('.tk-page .tk-card')`);
 const toolsBg=await ground();
 const tools=await evaluate(`(()=>{const pick=sel=>[...document.querySelectorAll(sel)].filter(e=>e.offsetWidth).slice(0,4).map(e=>({t:e.textContent.trim().slice(0,12),c:getComputedStyle(e).color,fs:getComputedStyle(e).fontSize}));
  const faq=document.querySelector('.tk-faqs'),fs=getComputedStyle(faq);return {caps:[...pick('.tk-group-head p'),...pick('.tk-facts dt'),...pick('.tk-facts dd'),...pick('.tk-lede')],title:getComputedStyle(document.querySelector('.tk-head h1')).fontSize,card:getComputedStyle(document.querySelector('.tk-card h3')).fontSize,tray:fs.backgroundImage+' '+fs.backgroundColor};})()`);
 assert.equal(tools.title,'22px','the tools title is the page title size');
 assert.equal(tools.card,'17px','a tool card title is a subhead');
 assert.match(tools.tray,/^none rgba\(0, 0, 0, 0\)$/,`遇到问题 is a row of pills, not a dark tray: ${tools.tray}`);
 for(const h of tools.caps){const r=ratio(rgb(h.c).c,toolsBg);assert.ok(r>=4.5,`tools 「${h.t}」 reads: ${r.toFixed(2)}`);}
 checkPills(await pills('.tk-page'),'tools');
 await wheel(720,600);
 assert.ok(await evaluate(`document.querySelector('#main').scrollTop>0||document.querySelector('.tk-page').scrollTop>0`),'the tools page scrolls');

 /* ---------- About ---------- */
 await go('about',`!!document.querySelector('#main dt')`);
 const aboutBg=await ground();
 const labels=await evaluate(`[...document.querySelectorAll('#main dt')].filter(e=>e.offsetWidth).slice(0,8).map(e=>({t:e.textContent.trim().slice(0,8),c:getComputedStyle(e).color}))`);
 for(const l of labels){const r=ratio(rgb(l.c).c,aboutBg);assert.ok(r>=4.5,`about 「${l.t}」 reads: ${r.toFixed(2)}`);}

});
