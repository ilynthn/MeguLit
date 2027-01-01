// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner, 学习 → 复习 with Anki not connected: 「标题巨大，框里大片空白，状态点和文字很弱，两个按钮层级混乱」.
   2027-01-01 owner (「我需要可以来了就直接点啊」): one page; offline it still shows the recommended decks.
   2027-01-02: the three Anki switches are only in Settings → Anki (anki-settings-plain.test.cjs); this page keeps one AnkiWeb line,
   and with no Anki there is nothing to log in to, so nothing of it is drawn.
   The real app page in headless Edge (service stubbed, nothing read from or written to a user directory), 1920×1080. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},anki_status:{connected:false,reason:'ANKI_OFFLINE',url:'http://127.0.0.1:8765'},
 anki_account:{connected:false},anki_decks:{connected:false,groups:[{id:'start',zh:'入门',en:'Start',ja:'入門'}],languages:[{language:'ja',decks:[{id:'a',name:'Deck A',by:'x',group:'start',page:'https://github.com/x/a',words:10,meanings:['zh'],bytes:2e6}]}]},
 settings_get:{fields:[{scope:'anki',key:'ankiAutoStart',label:{zh:'随 MeguLit 启动 Anki',en:'a',ja:'a'}}],values:{anki:{ankiAutoStart:true}}},
 anki_current:{done:true},update_required_status:null,vocabulary:[],unknown_words:[],learning_activity:[]};

test('复习 · 未连接 Anki: one button connects, and the rest of the page still works',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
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
 await until("!!document.querySelector('#review-content [data-reconnect]')&&!!document.querySelector('[data-recommended] .ad-deck')",'the offline page');
 await new Promise(r=>setTimeout(r,600));
 const page=JSON.parse(await ev(`JSON.stringify((()=>{const c=document.querySelector('#review-content .ad-off'),hs=getComputedStyle(c.querySelector('h2')),seen=[...c.querySelectorAll('button')].filter(b=>b.offsetWidth);
  return {title:parseFloat(hs.fontSize),font:hs.fontFamily,capsules:seen.filter(b=>b.matches('.ad-button')).map(b=>b.textContent),links:seen.filter(b=>!b.matches('.ad-button')).map(b=>[b.textContent,getComputedStyle(b).borderTopWidth,getComputedStyle(b).backgroundImage]),
   decks:[...document.querySelectorAll('[data-recommended] .ad-deck .ad-name')].map(b=>b.textContent),account:document.querySelector('[data-account]').textContent,play:document.querySelectorAll('[data-play] [data-auto]').length,dialogs:document.querySelectorAll('dialog[open]').length};})())`));
 assert.ok(page.title<=22,`the title is the 22px title size, not a poster: ${page.title}px`);
 assert.match(page.font,/Segoe UI/,'the title is in the navigation sans');
 assert.deepEqual(page.capsules,['连接 Anki'],'one button: press it and Anki connects');
 assert.deepEqual(page.links,[['还没装 Anki？一键安装','0px','none']],'the install offer is a plain link');
 assert.deepEqual(page.decks,['Deck A'],'the recommended decks are on the page without Anki');
 assert.equal(page.account,'','no AnkiWeb line while Anki is not there');
 assert.ok(page.play>=2,'what plays by itself can still be set');
 assert.equal(page.dialogs,0);
});
