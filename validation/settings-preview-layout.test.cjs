'use strict';
// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 (owner, 设置 → 游戏中 → 游戏内面板: 「这里设置太难用了 全被盖住了」) in the real main window (headless Edge, the real service) at
   1920×1080 and 1366×768: scrolling 文字与注音 and 游戏内面板 from top to bottom, every setting in view stays clear of the live preview
   (getBoundingClientRect), and at 日文字号 36 the preview's Japanese line wraps inside its window instead of running past it; only
   「日文原文只占一行」 keeps it on one line, shrunk to fit. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),test=require('node:test');
const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const SHOTS=process.env.MEGULIT_SHOTS||'';

/* every visible setting row inside the scroller's view that overlaps the preview */
const OVERLAPS=`(()=>{const sc=document.querySelector('.main .settings-content'),pv=sc?.querySelector('.sp-preview');if(!sc||!pv)return ['no preview'];
 const v=sc.getBoundingClientRect(),p=pv.getBoundingClientRect(),out=[];
 for(const row of sc.querySelectorAll('#advanced-settings-form .settings-row,#advanced-settings-form .sc-pair')){if(pv.contains(row)||!row.getClientRects().length)continue;
  const r=row.getBoundingClientRect();if(r.width<4||r.height<4||r.bottom<=v.top||r.top>=v.bottom)continue;
  const w=Math.min(r.right,p.right)-Math.max(r.left,p.left),h=Math.min(r.bottom,p.bottom)-Math.max(r.top,p.top);
  if(w>1&&h>1)out.push((row.querySelector('.settings-label,b,span')?.textContent||'?').trim().slice(0,20)+' @'+Math.round(sc.scrollTop));}
 return out;})()`;

test('the live preview never covers a setting, and the Japanese line fits its window at size 36',async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-preview-layout-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,edge;
 t.after(async()=>{await edge?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 web=await startWeb(service);
 try{edge=await startEdge(path.join(temp,'edge'));}catch(error){if(error.message==='EDGE_NOT_FOUND')return t.skip('Edge unavailable');throw error;}
 const {send,evaluate}=edge;
 const until=async(what,expr,ms=60000)=>{const end=Date.now()+ms;for(;;){const v=await evaluate(expr).catch(()=>false);if(v)return v;assert.ok(Date.now()<end,what);await sleep(200);}};
 const shot=async name=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(SHOTS,name+'.png'),Buffer.from(r.data,'base64'));};
 await openAppPage(edge,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 await sleep(1200);
 const quiet=`(()=>{document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});if(!document.getElementById('t-quiet')){const st=document.createElement('style');st.id='t-quiet';st.textContent='#toast,[class*=toast],#reader-notice{display:none!important}';document.head.append(st);}return 1;})()`;
 await evaluate(quiet);
 await until('the settings tab',`(()=>{const b=[...document.querySelectorAll('button,a')].find(e=>/^(设置|Settings)$/.test(e.textContent.trim()));if(!b)return false;b.click();return true;})()`);
 const problems=[];
 for(const [w,h] of [[1920,1080],[1366,768]]){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});await evaluate(`dispatchEvent(new Event('resize')),1`);await sleep(400);
  for(const section of ['text','panels']){
   await evaluate(quiet);
   await until('the '+section+' section',`(()=>{const b=document.querySelector('.settings-nav [data-section=${section}]');if(!b)return false;b.click();return true;})()`);
   await until('its preview',`!!document.querySelector('.main .settings-content #advanced-settings-form .sp-preview .sp-stage *')`);await sleep(900);
   const tabs=await evaluate(`[...document.querySelectorAll('#advanced-settings-form .settings-page-tabs [data-page]')].map(b=>b.dataset.page)`);
   for(const tab of tabs.length?tabs:['']){
    if(tab)await evaluate(`(()=>{document.querySelector('#advanced-settings-form .settings-page-tabs [data-page="${tab}"]').click();return 1;})()`);await sleep(500);
    const max=await evaluate(`(()=>{const sc=document.querySelector('.main .settings-content');sc.scrollTop=0;return sc.scrollHeight-sc.clientHeight;})()`);
    for(let y=0;;y=Math.min(max,y+140)){await evaluate(`(()=>{document.querySelector('.main .settings-content').scrollTop=${y};return 1;})()`);await sleep(60);
     for(const hit of await evaluate(OVERLAPS))problems.push(`${w}×${h} ${section}/${tab}: ${hit}`);if(y>=max)break;}
    await shot(`${w}-${section}-${tab||'page'}`);}
  }
  assert.deepEqual(problems,[],'settings rows under the preview');
  /* 日文字号 36 on 文字与注音 */
  await until('the text section',`(()=>{const b=document.querySelector('.settings-nav [data-section=text]');if(!b)return false;b.click();return true;})()`);
  await until('its preview',`!!document.querySelector('.sp-preview .sp-ja')`);await sleep(600);
  const set=(name,value)=>evaluate(`(()=>{const e=document.querySelector('#advanced-settings-form').elements.namedItem('${name}');if(e.type==='checkbox')e.checked=${JSON.stringify(value)};else e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
  const ja=`(()=>{const j=document.querySelector('.sp-preview .sp-ja'),win=document.querySelector('.sp-preview .sp-window'),a=j.getBoundingClientRect(),b=win.getBoundingClientRect();
   return {inside:a.right<=b.right+1&&a.left>=b.left-1,overflow:j.scrollWidth-j.clientWidth,size:parseFloat(j.style.fontSize),fit:j.dataset.fit||'',lines:Math.round(a.height/(parseFloat(getComputedStyle(j).lineHeight)*(a.height/j.offsetHeight||1)))};})()`;
  await set('japaneseOneLine',false);await set('japaneseSize','36');await sleep(700);
  const wrapped=await evaluate(ja);
  assert.ok(wrapped.inside&&wrapped.overflow<=1,`${w}×${h}: at 36 the Japanese stays inside the preview window ${JSON.stringify(wrapped)}`);
  assert.equal(wrapped.fit,'','not shrunk while 只占一行 is off');
  await set('japaneseOneLine',true);await sleep(700);
  const one=await evaluate(ja);
  assert.ok(one.inside&&one.overflow<=1,`${w}×${h}: one line stays inside ${JSON.stringify(one)}`);
  assert.ok(Number(one.fit)>0&&Number(one.fit)<1&&one.size<wrapped.size,`${w}×${h}: one line is shrunk to fit ${JSON.stringify(one)}`);
  await shot(`${w}-text-36-one-line`);
  await set('japaneseOneLine',false);await sleep(300);
 }
});
