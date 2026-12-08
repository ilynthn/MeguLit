// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Page cases (--edge): the real web/ UI in headless Edge (own profile, off-screen) on a real service process over a temp
   root seeded with 2000 games, through the test transport of validation/library-views-perf.cjs. A page counts as open
   when no service request is in flight and the page's DOM has not changed for 150 ms; the time reported is click -> last change. */
const path=require('node:path');
const F=require('./fixture.cjs');
const repo=path.resolve(__dirname,'..','..');
const req=rel=>require(path.join(repo,rel));

/* counts the page's service requests (the test transport posts to /svc) */
const PENDING=`(()=>{window.__pending=0;const f=window.fetch;window.fetch=function(u,o){const svc=String(u).includes('/svc');if(svc)window.__pending++;const p=f.apply(this,arguments);if(svc)p.finally(()=>{window.__pending--;}).catch(()=>{});return p;};})()`;
/* run an action, then wait until the page settles; returns ms from the action to the last DOM change */
/* ready: an expression that must hold before the quiet period counts (the route's tab is current: navigate() first plays the
   tab animation, with no DOM change, and only then renders) */
const settle=(action,ready='true')=>`(async()=>{const main=document.body;let last=performance.now();const t0=last;
 const mo=new MutationObserver(()=>{last=performance.now();});mo.observe(main,{subtree:true,childList:true,characterData:true});
 ${action};let seen=false;
 for(;;){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();if(!seen&&(${ready})){seen=true;last=Math.max(last,now);}
  if(seen&&!window.__pending&&now-last>=150){mo.disconnect();return last-t0;}if(now-t0>120000){mo.disconnect();return -1;}}})()`;
const click=sel=>`document.querySelector(${JSON.stringify(sel)}).click()`;
const go=target=>settle(click(`[data-route="${target}"]`),`!!document.querySelector('[data-route="${target}"][aria-current="page"]')`);

async function open(label,{games=2000}={}){
 const root=F.makeRoot(label);process.env.MEGULIT_ROOT=root;
 const store=req('services/store.cjs'),db=store.openStore(root);F.seedLibrary(db,{games,exeRoot:path.join(root,'games')});db.close();
 const {startService,startWeb,startEdge}=req('validation/library-views-perf.cjs');const {openAppPage}=req('validation/helpers/edge-page-ready.cjs');
 const service=startService(root);const web=await startWeb(service);const edge=await startEdge(path.join(root,'edge'));
 await edge.send('Page.addScriptToEvaluateOnNewDocument',{source:PENDING});
 const s={root,service,web,edge,extra:{}};
 s.boot=async()=>{const t=performance.now();await openAppPage(edge,'home',`http://127.0.0.1:${s.web.address().port}/#%7B%7D`);const ready=performance.now()-t;const rest=await edge.evaluate(settle(''));return {ready,settled:ready+Math.max(0,rest)};};
 return s;
}
async function close(s){try{await s.edge?.stop();}catch{}try{s.web?.close();}catch{}try{await s.service?.stop();}catch{}await new Promise(r=>setTimeout(r,500));F.removeRoot(s.root);}

/* one route: every round leaves for the light 关于 page first, then times the click on the route's tab */
const route=(name,title,target)=>({name,title,needs:'edge',rounds:6,
 async setup(){const s=await open(name);await s.boot();return s;},
 async run(s){await s.edge.evaluate(go('about'));const ms=await s.edge.evaluate(go(target));
  return {ms,note:'click to settled'};},
 teardown:close});

const CASES=[
 {name:'web.boot',title:'主界面冷启动：打开页面到首页可交互（2000 部游戏，含服务冷启动）',needs:'edge',rounds:3,
  async setup(){return await open('boot');},
  async run(s,round){if(round){await s.service.stop();s.service=req('validation/library-views-perf.cjs').startService(s.root);s.web.close();s.web=await req('validation/library-views-perf.cjs').startWeb(s.service);}
   /* startWeb asks ui_state and home first (the service's own cold start); the page then boots on a warm service */
   const t=await s.boot();return {ms:t.settled,note:'ready '+Math.round(t.ready)+' ms, settled '+Math.round(t.settled)+' ms'};}, teardown:close},
 route('web.library','游戏库页打开（2000 部游戏）','library'),
 route('web.home','首页打开（2000 部游戏）','home'),
 route('web.history','历史页打开','history'),
 route('web.community','社区（排行榜）页打开','leaderboard'),
 route('web.settings','设置页打开','settings'),
 {name:'web.settings-search',title:'设置搜索：输入「字体」到结果画完',needs:'edge',rounds:10,
  async setup(){const s=await open('search',{games:50});await s.boot();await s.edge.evaluate(go('settings'));return s;},
  async run(s,round){const word=['字体','翻译','注音','快捷键','背景'][round%5];
   return await s.edge.evaluate(`(async()=>{const box=document.querySelector('.settings-search');box.value='';box.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,50));
    const results=document.querySelector('.settings-search-results');let last=performance.now();const t0=last;const mo=new MutationObserver(()=>{last=performance.now();});mo.observe(results.parentElement,{subtree:true,childList:true,attributes:true,characterData:true});
    box.value=${JSON.stringify(word)};box.dispatchEvent(new Event('input',{bubbles:true}));
    for(;;){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();if(now-last>=150){mo.disconnect();return {ms:last-t0,note:results.children.length+' results'};}}})()`);},
  teardown:close},
];
module.exports=CASES;
