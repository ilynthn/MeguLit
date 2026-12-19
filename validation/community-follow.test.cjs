// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 owner, on 社区 · 关注: 「丑的没边，甚至全是 bug」. The 同好 cards inherited the old leaderboard's three-column
   row (.lb-people li: name | recent | button), so inside a 240px card the 都在读 titles were squeezed into a column one
   character wide and the 关注 button sat on top of them. Drawn in headless Edge with the real page and CSS: the shared
   titles read as lines across the card, the button covers no text, and no card is stretched tall. Service stubbed. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const local={stats:{week:{seconds:900,characters:1200}},totals:{words:3},currentStreak:2};
const LONG=['素晴らしき日々～不連続存在～','ファタモルガーナの館','ATRI -My Dear Moments-','WHITE ALBUM2','CLANNAD','千恋＊万花'];
const kindred=Array.from({length:9},(_,i)=>({pid:'k'+i,name:i%2?'読者'+(1000+i):'reader'+i,public:true,shared:LONG.slice(0,1+(i%4)),following:i===3}));
const VIEW={configured:true,joined:true,account:true,tab:'follow',local,avatars:{},social:{state:'ok',avatars:{},following:[{pid:'f1',name:'七瀬遥',public:true,recent:[{title:'ATRI -My Dear Moments-',last:Date.now()-3600e3},{title:'CLANNAD',last:Date.now()-2*864e5}]}],kindred}};
const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},forum_status:{configured:true,signedIn:true},update_required_status:null};

test('社区 · 关注: 同好 cards read across, the 关注 button covers no text, no card is stretched tall',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-community-follow-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`const STUB=${JSON.stringify(STUB)},VIEW=${JSON.stringify(VIEW)};
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};
   if(q.action==='leaderboard_view')return structuredClone(q.tab==='follow'?VIEW:{...VIEW,tab:q.tab,board:{state:'ok',entries:[]}});
   return q.action in STUB?structuredClone(STUB[q.action]):{};};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await ev("document.querySelector('[data-route=\"leaderboard\"]').click()");
 await until("!!document.querySelector('.leaderboard-page [data-lb-tab=\"follow\"]')",'community tabs');
 await ev("document.querySelector('.leaderboard-page [data-lb-tab=\"follow\"]').click()");
 await until("document.querySelectorAll('.leaderboard-page .cm-person').length===9",'同好 cards');
 const cards=JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.leaderboard-page .cm-person')].map(li=>{const box=li.getBoundingClientRect(),shared=li.querySelector('.lb-people-recent'),s=shared.getBoundingClientRect(),b=li.querySelector('[data-lb-follow],.lb-chip')?.getBoundingClientRect();
  const over=b?[...li.querySelectorAll('.lb-people-recent *, .leaderboard-name')].some(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>b.left&&r.left<b.right&&r.bottom>b.top&&r.top<b.bottom;}):false;
  return {w:Math.round(box.width),h:Math.round(box.height),sharedW:Math.round(s.width),over};}))`));
 for(const [i,c] of cards.entries()){
  assert.ok(c.sharedW>=c.w*0.6,`card ${i}: the 都在读 titles run across the card (${c.sharedW}px of ${c.w}px), not a one-character column`);
  assert.equal(c.over,false,`card ${i}: the 关注 button covers no name or title`);
  assert.ok(c.h<=200,`card ${i}: ${c.h}px tall, not stretched`);
 }
});
