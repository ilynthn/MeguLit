// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (主界面复测, 1280×720): three things did not fit and gave no sign of it.
   - 设置 → 界面与常规 → 界面尺寸: beside its help text the switch shrank and hid 特大 / Extra large behind a sideways scroll.
   - the library search box cut its hint to 「Search games, novels and mar」.
   - the first 学习目标 dialog showed half of its second row of cards; the rest had to be scrolled inside the dialog.
   Each is checked whole at 1280×720, 1920×1080 and 2560×1440, in Chinese, English and Japanese, with the page's own fonts and with two
   wider fallbacks forced on every element: a user's PC (and the CI runner) may lack the fonts this desk has, so passing on one set of
   glyph widths proves nothing. */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
const SIZES=[[1280,720],[1920,1080],[2560,1440]];
const FONTS=[['page fonts',''],['Verdana + MS Gothic','Verdana,"MS Gothic",sans-serif'],['Courier New + SimSun','"Courier New",SimSun,monospace']];
const forceFont=family=>`(()=>{let s=document.getElementById('fit-font');if(!s){s=document.createElement('style');s.id='fit-font';document.head.append(s);}
 s.textContent=${JSON.stringify(family?`html:not(#a):not(#b):not(#c):not(#d) body *{font-family:${family}!important}`:'')};return 1;})()`;
const WAIT=`window.__wait=async(read,what)=>{const deadline=Date.now()+30000;let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await new Promise(r=>setTimeout(r,50));}return v;};`;
/* a rect inside another, to the pixel */
const INSIDE=`window.__inside=(a,b)=>a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1;`;

async function open(t,language){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ui-fit-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('megulit-settings-section','general')"});
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(WAIT+INSIDE+'1');
 return browser;
}
const size=(browser,[width,height])=>browser.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});

for(const language of ['zh','en','ja'])test(`${language}: the size switch, the library search hint and the goal cards show whole at every window size`,{skip:!hasEdge,timeout:600000},async t=>{
 const browser=await open(t,language);
 for(const view of SIZES)for(const [fontName,family] of FONTS){
  await size(browser,view);await browser.evaluate(forceFont(family));const at=language+' '+view.join('×')+' '+fontName;

  const scale=await browser.evaluate(`(async()=>{await window.__megulitTest.navigate('settings');
   const seg=await __wait(()=>document.querySelector('#settings-form .ui-scale-row [role=radiogroup]'),'the size switch');seg.scrollIntoView({block:'center'});
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   const box=seg.getBoundingClientRect(),view={left:0,top:0,right:innerWidth,bottom:innerHeight};
   return {count:seg.querySelectorAll('button').length,scrolls:seg.scrollWidth>seg.clientWidth+1,
    cut:[...seg.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return !__inside(r,box)||!__inside(r,view);}).map(b=>b.textContent.trim())};})()`);
  assert.equal(scale.count,4,at);
  assert.deepEqual(scale.cut,[],at+': every interface size is in sight, 特大 / Extra large too');
  assert.equal(scale.scrolls,false,at+': nothing hides behind a sideways scroll');

  const search=await browser.evaluate(`(async()=>{await window.__megulitTest.navigate('library');
   const box=await __wait(()=>{const el=document.querySelector('#game-search');return el&&el.getClientRects().length&&el.placeholder&&el;},'the library search box');
   await document.fonts.ready;const c=getComputedStyle(box),ctx=document.createElement('canvas').getContext('2d');
   ctx.font=[c.fontStyle,c.fontWeight,c.fontSize,c.fontFamily].join(' ');
   const room=()=>Math.floor(box.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight));
   /* the side column at its default width, then dragged to its narrowest (library-manage.css clamps --lm-side-w at 240px) */
   const main=document.querySelector('.main.field-manage'),wide=room();main.style.setProperty('--lm-side-px','240px');
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const narrow=room();main.style.removeProperty('--lm-side-px');
   return {hint:box.placeholder,need:Math.ceil(ctx.measureText(box.placeholder).width),wide,narrow};})()`);
  assert.ok(search.need<=search.wide,`${at}: the hint 「${search.hint}」 needs ${search.need}px, the box gives ${search.wide}px`);
  assert.ok(search.need<=search.narrow,`${at}: with the side column at its narrowest the hint 「${search.hint}」 needs ${search.need}px, the box gives ${search.narrow}px`);

  const goal=await browser.evaluate(`(async()=>{document.querySelectorAll('.lv-backdrop').forEach(e=>e.remove());
   const m=await import('/learning-goal.js');m.openGoalPicker({api:async()=>null,esc:s=>String(s),toast:()=>{},locale:${JSON.stringify(language)}});
   const form=await __wait(()=>document.querySelector('.lg-dialog .lg-form'),'the goal dialog');
   await new Promise(r=>setTimeout(r,600));
   const box=form.getBoundingClientRect(),cards=[...form.querySelectorAll('.lg-goal')];
   const out={count:cards.length,cut:cards.filter(c=>!__inside(c.getBoundingClientRect(),box)).length,scrolls:form.scrollHeight>form.clientHeight+1,
    dialog:__inside(document.querySelector('.lg-dialog').getBoundingClientRect(),{left:0,top:0,right:innerWidth,bottom:innerHeight})};
   document.querySelectorAll('.lv-backdrop').forEach(e=>e.remove());return out;})()`);
  assert.equal(goal.count,4,at);
  assert.equal(goal.cut,0,at+': both rows of goal cards are whole without scrolling the dialog');
  assert.equal(goal.scrolls,false,at+': the dialog needs no scrolling before a goal is picked');
  assert.equal(goal.dialog,true,at+': the dialog is inside the window');
 }
});
