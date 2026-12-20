// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner, the 学习模式 switch at the top right: its hint said 「默认带学习启动 / 已记住的作品按各自的设置启动」 in a square
   box with a gold corner, and he could not tell what the switch does. The real app in headless Edge (the real service on a temporary
   data directory, nothing read from or written to a user directory): hovering it shows, in plain words, what on and what off do,
   says that games with their own launch setting follow it, and the hint is the rounded glass hint in the navigation's sans. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

test('学习模式: the hint says what on and off do, in the glass hint',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {startService,startWeb,startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs');
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-learning-hint-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 const service=startService(root);let web,browser;
 t.after(async()=>{await browser?.stop();web?.close();await service.stop();await sleep(300);fs.rmSync(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200});});
 web=await startWeb(service);browser=await startEdge(path.join(temp,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await openAppPage(browser,'home',`http://127.0.0.1:${web.address().port}/#%7B%7D`);
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<200;i++){if(await ev(expr).catch(()=>false))return;await sleep(100);}throw Error('timed out: '+label);};
 await until("!!document.querySelector('.titlebar .learning-mode [data-learning-mode]')",'the 学习模式 switch');
 /* the first-run dialogs open a moment after start; keep them out of the way so the pointer reaches the switch */
 await ev("(()=>{const drop=()=>document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});drop();new MutationObserver(drop).observe(document.body,{childList:true,subtree:true});return 1;})()");await sleep(1500);
 const b=JSON.parse(await ev("JSON.stringify((r=>({x:r.left+r.width/3,y:r.top+r.height/2}))(document.querySelector('.titlebar .learning-mode').getBoundingClientRect()))"));
 for(let k=0;k<=6;k++){await browser.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:b.x-30+k*5,y:b.y+k,button:'none',buttons:0,pointerType:'mouse'});await sleep(40);}
 await until("document.querySelector('.megu-tip.on')",'the hint');
 const tip=JSON.parse(await ev(`JSON.stringify((()=>{const e=document.querySelector('.megu-tip'),s=getComputedStyle(e),c=getComputedStyle(e,'::before');
  return {text:e.innerText,radius:parseFloat(s.borderTopLeftRadius),corner:c.content!=='none'&&c.content!=='normal',font:s.fontFamily,blur:s.backdropFilter};})())`));
 assert.match(tip.text,/开着：启动游戏时读取台词，在原文旁显示注音和译文/,'what on does');
 assert.match(tip.text,/单独设置过启动方式的作品按它自己的设置/,'games with their own setting follow it');
 assert.match(tip.text,/关着：所有游戏按原样启动/,'what off does');
 assert.ok(tip.radius>=8,`the hint has the glass corners: ${tip.radius}px`);
 assert.equal(tip.corner,false,'no gold corner mark');
 assert.match(tip.font,/Segoe UI/,'nav sans');
 assert.match(tip.blur,/blur/,'frosted');
});
