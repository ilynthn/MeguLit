// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (owner: 把开屏公告尺寸缩小点再做好看点; then 稍微再大点) the start-up notice (正在开发中 → The Seed → tutorial) is a small frosted sheet,
   not a 1040px board over the home page: it is about 860 x 640 in a 1280 x 720 window and never more than 920 x 680, keeps one size and one button row across its three steps,
   no text runs out of its box in any language or theme, the last paragraph (where to report a problem) shows without scrolling, the request note is not a red plate, and the sheet paints at full
   opacity on its first frame (the startup timing waits for that). The notice is mounted for real (feedback-ui.js) in headless
   Edge with every stylesheet of web/index.html. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launch}=require('../services/cardinal/cdp.cjs');
const web=path.join(__dirname,'../web'),ORIGIN='https://notice-compact.invalid';
const read=f=>fs.readFileSync(path.join(web,f),'utf8');

test('startup-notice.css loads after every other stylesheet that styles the notice',()=>{
 /* settings-dict.css keeps the very last slot (settings-dict-redesign.test.cjs) and has no notice rules */
 const links=[...read('index.html').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>m[1]);
 assert.deepEqual(links.slice(-2),['startup-notice.css','settings-dict.css']);
 assert.doesNotMatch(read('settings-dict.css'),/dev-notice|startup-notice/);
 const css=read('startup-notice.css');
 for(const m of css.matchAll(/@keyframes sn-settle\{([^}]*\{[^}]*\}|[^}]*)\}/g))assert.ok(!/opacity/.test(m[1]),'the sheet itself never fades in');
});

test('start-up notice: small, one size for its three steps, nothing cut, in every language and theme',async()=>{
 const links=[...read('index.html').matchAll(/<link[^>]+href="([^"]+\.css)"/g)].map(m=>`<link rel="stylesheet" href="${ORIGIN}/${m[1]}">`).join('');
 const page=theme=>`<!doctype html><html lang="zh-CN" data-theme="${theme}"><head><meta charset="utf-8">${links}</head><body><main class="main" id="main"></main></body></html>`;
 const browser=await launch({viewport:{width:1280,height:720}}),p=browser.page;
 const problems=[];
 try{
  let theme='dark';
  p.route(url=>{const u=new URL(url);if(u.origin!==ORIGIN)return 'abort';if(u.pathname==='/__notice.html')return {body:Buffer.from(page(theme)),headers:{'content-type':'text/html; charset=utf-8'}};
   const f=path.resolve(web,'.'+decodeURIComponent(u.pathname));if(!f.startsWith(web+path.sep)||!fs.existsSync(f))return {status:404,body:''};
   return {body:fs.readFileSync(f),headers:{'content-type':f.endsWith('.css')?'text/css':f.endsWith('.js')?'text/javascript':f.endsWith('.json')?'application/json':'application/octet-stream'}};});
  const rows=Array.from({length:12},(_,i)=>({date:`2026-12-${String(14-i).padStart(2,'0')}`,text:`1.4.${43-i}: `+'修复和改进若干问题，详细内容见更新日志。'.repeat(3)}));
  for(theme of ['dark','light']){
   await p.goto(ORIGIN+'/__notice.html');
   for(const [w,h] of [[1280,720],[1920,1080]]){
    await p.c.send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
    for(const locale of ['zh','en','ja']){
     const seen=await p.evaluate(async ({locale,rows})=>{
      try{localStorage.clear();sessionStorage.clear();}catch{}
      document.querySelector('.startup-notice')?.remove();
      const {mountDevNotice}=await import('/feedback-ui.js');
      mountDevNotice({api:async()=>rows,locale,esc:s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),toast:()=>{},version:'test',force:true});
      const d=document.querySelector('.startup-notice'),first=getComputedStyle(d).opacity;
      await new Promise(r=>setTimeout(r,600));
      const box=el=>{const r=el.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)];};
      /* text that runs past its own box sideways (a cut title, a placeholder, a button label) */
      const cut=root=>[...root.querySelectorAll('h2,p,li,dt,dd,button,label,span,input')].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).overflowX!=='visible').map(e=>e.className||e.tagName);
      const out={first,steps:{}};
      const look=name=>{const pg=[...d.querySelectorAll('.dev-notice-page')].find(x=>!x.hidden),fwd=[...pg.querySelectorAll('.dev-notice-actions>button')].pop();
       const title=pg.querySelector('h2'),tr=title.getBoundingClientRect(),dr=d.getBoundingClientRect();
       out.steps[name]={dialog:box(d),forward:box(fwd),cut:cut(pg),titleInside:tr.right<=dr.right+1&&tr.left>=dr.left-1};};
      look('notice');
      /* blocks of the notice that run into each other (a tall card over the line under it) */
      const blocks=[...d.querySelectorAll('[data-page="1"]>:is(h2,.dev-notice-text,.dev-notice-form,.dev-notice-rule,.guide-success,.dev-notice-more,.dev-notice-updates,.dev-notice-updates-note)')].filter(e=>e.getClientRects().length);
      const more=d.querySelector('[data-page="1"]>.dev-notice-more').getBoundingClientRect(),foot=d.querySelector('[data-page="1"]>.dev-notice-actions').getBoundingClientRect();out.moreShown=more.bottom<=foot.top+1;
      out.overlaps=[];for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++){const a=blocks[i].getBoundingClientRect(),b=blocks[j].getBoundingClientRect();if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)out.overlaps.push(`${blocks[i].className||blocks[i].tagName} overlaps ${blocks[j].className||blocks[j].tagName}`);}
      const rule=getComputedStyle(d.querySelector('.dev-notice-rule')),card=getComputedStyle(d.querySelector('.guide-success'));
      out.rule={border:rule.borderLeftWidth,bg:rule.backgroundColor};out.cardRadius=parseFloat(card.borderTopLeftRadius);
      const input=d.querySelector('.dev-notice-game'),probe=document.createElement('span');probe.textContent=input.placeholder;
      const is=getComputedStyle(input,'::placeholder');probe.style.cssText=`position:fixed;visibility:hidden;white-space:nowrap;font:${is.font};letter-spacing:${is.letterSpacing}`;document.body.append(probe);
      const ics=getComputedStyle(input),W=e=>Math.round(e.getBoundingClientRect().width);out.placeholder={need:probe.getBoundingClientRect().width,room:input.clientWidth-parseFloat(ics.paddingLeft)-parseFloat(ics.paddingRight),
       where:`columns ${getComputedStyle(input.closest('.dev-notice-page')).gridTemplateColumns}, form ${W(input.parentElement)}, field ${W(input)}, button ${W(input.parentElement.querySelector('button'))}`};probe.remove();
      d.querySelector('[data-next]').click();await new Promise(r=>setTimeout(r,300));look('seed');
      d.querySelector('[data-next-guide]').click();await new Promise(r=>setTimeout(r,300));look('guide');
      d.close();return out;
     },{locale,rows});
     const tag=`[${theme} ${w}x${h} ${locale}]`;
     if(seen.first!=='1')problems.push(`${tag} the sheet opens at opacity ${seen.first}`);
     const n=seen.steps.notice;
     const [maxW,maxH,minW,minH]=w<=1280?[860,640,840,620]:[920,680,860,640];
     if(n.dialog[2]>maxW||n.dialog[3]>maxH)problems.push(`${tag} the notice is ${n.dialog[2]}x${n.dialog[3]}, larger than ${maxW}x${maxH}`);
     if(n.dialog[2]<minW||n.dialog[3]<minH)problems.push(`${tag} the notice is ${n.dialog[2]}x${n.dialog[3]}, smaller than ${minW}x${minH}`);
     if(!seen.moreShown)problems.push(`${tag} the last paragraph of the notice (where to report a problem) needs scrolling to be seen`);
     for(const o of seen.overlaps)problems.push(`${tag} ${o}`);
     for(const [name,s] of Object.entries(seen.steps)){
      if(s.dialog.join()!==n.dialog.join())problems.push(`${tag} ${name} sheet ${s.dialog} differs from the notice ${n.dialog}`);
      if(s.forward.join()!==n.forward.join())problems.push(`${tag} ${name} forward button ${s.forward} moved from ${n.forward}`);
      if(s.cut.length)problems.push(`${tag} ${name}: text cut in ${s.cut.join(', ')}`);
      if(!s.titleInside)problems.push(`${tag} ${name}: title runs out of the sheet`);
     }
     if(parseFloat(seen.rule.border)>0||!/rgba\(0, 0, 0, 0\)|transparent/.test(seen.rule.bg))problems.push(`${tag} the request note is still a plate (${seen.rule.border} ${seen.rule.bg})`);
     if(!(seen.cardRadius>=12))problems.push(`${tag} the success card has square corners (${seen.cardRadius}px)`);
     /* 12% spare: a CI runner falls back to other fonts and drew these a few px wider than a desktop (#2408 shard 8) */
     if(seen.placeholder.need*1.12>seen.placeholder.room)problems.push(`${tag} the game-name placeholder has no room to spare (${Math.round(seen.placeholder.need)} needed, ${Math.round(seen.placeholder.room)} available; keep 12% spare for font fallback; ${seen.placeholder.where})`);
    }
   }
  }
  assert.deepEqual(problems,[]);
 }finally{await browser.close();}
});
