// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner: the library's 「搜索游戏、小说和漫画」 box still drew its placeholder in 宋体, unlike the rest of the library, and
   asked for every other screen still in serif to change too (the novel reader's body text excepted). grimoire-controls.css forced
   every element onto --g-zh, a serif stack, and --t-serif / --g-serif / --mgc-serif carried serif stacks into dozens of rules; pages
   only escaped by overriding the variables one container at a time, and the search box sat outside the library's container.
   The same report said the bottom of 「最近」 looked cut off: the heading must not be clipped by its own box or anything around it.
   The real app in headless Edge on the real service with a temporary data directory. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('interface text is the navigation sans; 「最近」 is not clipped',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs');
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-sans-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,browser;
 t.after(async()=>{await browser?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 const exe=path.join(temp,'games','g','game.exe');fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
 await service.call({action:'save_game',title:'最近の作品',executable:exe});
 /* played a moment ago, so the library shows the 「最近」 shelf */
 const call=service.call.bind(service);
 service.call=async request=>{if(request?.action==='library_scan')return {added:0};const out=await call(request);if(request?.action==='home')for(const game of out?.games||[])game.lastPlayedAt=Math.floor(Date.now()/1000)-60;return out;};
 web=await startWeb(service);browser=await startEdge(path.join(temp,'edge'));
 const ev=expr=>browser.evaluate(expr);
 await browser.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:"sessionStorage.setItem('megulit.startupNoticeShown','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}))"});
 await browser.send('Page.navigate',{url:`http://127.0.0.1:${web.address().port}/#%7B%7D`});
 const until=async(expr,label)=>{for(let i=0;i<200;i++){if(await ev(expr).catch(()=>false))return;await sleep(100);}throw Error('timed out: '+label);};
 await until("!!(window.__megulitTest&&document.querySelector('#main'))",'the app');
 const serif=/^(sitka|noto serif|source han serif|yu mincho|hiragino mincho|simsun|nsimsun|stsong|songti|serif$)/i;
 const first=family=>family.split(',')[0].replace(/["']/g,'').trim();

 await ev("window.__megulitTest.navigate('library'),1");
 await until("!!document.querySelector('#game-search')&&!!document.querySelector('.lm-shelf-head h2')",'the library with its shelf');
 const search=JSON.parse(await ev("JSON.stringify({box:getComputedStyle(document.querySelector('#game-search')).fontFamily,placeholder:getComputedStyle(document.querySelector('#game-search'),'::placeholder').fontFamily,nav:getComputedStyle(document.documentElement).getPropertyValue('--nav-sans')})"));
 assert.equal(first(search.box),first(search.nav),`搜索框用导航的无衬线（${search.box}）`);
 assert.equal(first(search.placeholder),first(search.nav),`搜索框提示字用导航的无衬线（${search.placeholder}）`);

 /* the heading's ink stays inside its own box and inside every ancestor that clips, up to the library's scroll area */
 const head=JSON.parse(await ev(`(()=>{const h=document.querySelector('.lm-shelf-head h2'),cs=getComputedStyle(h),x=document.createElement('canvas').getContext('2d');
  x.font=cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;const m=x.measureText(h.textContent);
  const mark=document.createElement('span');mark.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';h.appendChild(mark);const base=mark.getBoundingClientRect().top;mark.remove();
  const ink=[base-m.actualBoundingBoxAscent,base+m.actualBoundingBoxDescent],clips=[];
  for(let el=h;el&&!el.matches('.lib-manage');el=el.parentElement){const s=getComputedStyle(el),r=el.getBoundingClientRect();if(el===h||/hidden|clip|auto|scroll/.test(s.overflowY)||s.clipPath!=='none'||s.maskImage!=='none')clips.push({who:el.className||el.tagName,top:r.top,bottom:r.bottom,clipPath:s.clipPath,mask:s.maskImage});}
  return JSON.stringify({text:h.textContent,ink,scroll:h.scrollHeight,client:h.clientHeight,clips});})()`));
 assert.equal(head.text,'最近');
 assert.ok(head.scroll<=head.client,`「最近」的文字高度 ${head.scroll} 不超过框高 ${head.client}`);
 for(const clip of head.clips){
  assert.ok(head.ink[0]>=clip.top-.5&&head.ink[1]<=clip.bottom+.5,`「最近」的字形 ${head.ink.map(Math.round)} 完整落在 ${clip.who} 里（${Math.round(clip.top)}–${Math.round(clip.bottom)}）`);
  assert.ok(clip.clipPath==='none'&&clip.mask==='none',`${clip.who} 不裁切、不遮罩「最近」`);
 }

 /* every visible piece of interface text, on the main pages */
 const sweep=`(()=>{const out=[];for(const el of document.querySelectorAll('body *')){if(el.closest('.novel-reader .nr-body'))continue;
  const own=[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||(/^(INPUT|TEXTAREA)$/.test(el.tagName)&&(el.placeholder||el.value));if(!own)continue;
  const r=el.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight)continue;const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none')continue;
  out.push([el.tagName.toLowerCase()+(el.className&&typeof el.className==='string'?'.'+el.className.trim().split(/\\s+/).join('.'):''),cs.fontFamily]);
  if(el.tagName==='INPUT'&&el.placeholder)out.push([el.tagName.toLowerCase()+'::placeholder',getComputedStyle(el,'::placeholder').fontFamily]);}return JSON.stringify(out);})()`;
 for(const route of ['home','library','learning','community','daily','settings','history','about']){
  await ev(`window.__megulitTest.navigate(${JSON.stringify(route)}),1`);await sleep(2500);
  const found=JSON.parse(await ev(sweep)).filter(([,family])=>serif.test(first(family)));
  assert.deepEqual(found.slice(0,8),[],`${route}: 界面文字都用无衬线，不再有宋体（${found.length} 处）`);
 }
});
