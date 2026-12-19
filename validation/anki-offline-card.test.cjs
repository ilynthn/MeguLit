// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner, 学习 → 复习 with Anki not connected: 「标题巨大，框里大片空白，状态点和文字很弱，两个按钮层级混乱」.
   The real app page in headless Edge (service stubbed, nothing read from or written to a user directory), 1920×1080:
   the card is sized to its words, the title is the 22px title size in the navigation's sans, the state is one line with a
   visible dot, there is exactly one primary button and the install offer is a plain link, not a second capsule. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},anki_status:{connected:false,reason:'ANKI_OFFLINE',url:'http://127.0.0.1:8765'},
 anki_current:{done:true},update_required_status:null,vocabulary:[],unknown_words:[],learning_activity:[]};

test('复习 · 未连接 Anki: a quiet status card with one primary action',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-anki-offline-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`const STUB=${JSON.stringify(STUB)};
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};return q.action in STUB?structuredClone(STUB[q.action]):{};};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await ev("document.querySelector('[data-route=\"learning\"]').click(),1");
 await until("!!document.querySelector('#review-content [data-reconnect]')",'尚未连接 with 重新连接');
 await new Promise(r=>setTimeout(r,600));
 const card=JSON.parse(await ev(`JSON.stringify((()=>{const c=document.querySelector('#review-content>.review-card'),h=c.querySelector('h2'),hs=getComputedStyle(h),r=c.getBoundingClientRect();
  const dot=c.querySelector('[data-state="off"]'),ds=dot&&getComputedStyle(dot,'::before'),install=c.querySelector('[data-install-ask]'),is=install&&getComputedStyle(install);
  const buttons=[...c.querySelectorAll('button')].filter(b=>b.offsetWidth&&b!==install);
  const last=[...c.children].filter(e=>e.offsetHeight).map(e=>e.getBoundingClientRect().bottom).reduce((a,b)=>Math.max(a,b),0);
  return {title:parseFloat(hs.fontSize),titleFont:hs.fontFamily,width:Math.round(r.width),empty:Math.round(r.bottom-last),
   dot:ds?Math.round(parseFloat(ds.width)):0,state:dot?parseFloat(getComputedStyle(dot).fontSize):0,
   primary:c.querySelectorAll('button.primary').length,capsules:buttons.length,installCapsule:!!is&&(is.borderTopStyle!=='none'&&parseFloat(is.borderTopWidth)>0||is.backgroundImage!=='none')};})())`));
 assert.ok(card.title<=22,`the title is the 22px title size, not a poster: ${card.title}px`);
 assert.match(card.titleFont,/Segoe UI/,'the title is in the navigation sans');
 assert.ok(card.width<=640,`the card is sized to its words: ${card.width}px wide`);
 assert.ok(card.empty<=48,`no large empty space under the actions: ${card.empty}px`);
 assert.ok(card.dot>=8&&card.state>=14,`the state is a readable line with a clear dot: ${JSON.stringify(card)}`);
 assert.equal(card.primary,1,'one primary button');
 assert.equal(card.capsules,1,'no second capsule competing with it while Anki is just offline');
 assert.equal(card.installCapsule,false,'the install offer is a plain link');
});
