// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-16 owner, on the 社区 page: 「都进交流了左上角还放个交流」, and the 我的主页 / 注册 / 登录 chip above 发帖 went
   because the top bar already has 个人主页. Every community tab is drawn in headless Edge: nothing on the page repeats the open
   tab's name, there is no profile or sign-in chip, and signed out, 发帖 and 我的帖子 open the email login popup in place
   (the page stays on the list). The service is a stub; nothing is read from or written to a user directory or the network. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const local={stats:{week:{seconds:900,characters:1200}},totals:{words:3},currentStreak:2};
const VIEWS={
 board:{configured:true,joined:false,account:false,tab:'board',local,avatars:{},board:{state:'ok',entries:[{rank:1,name:'読者A',value:3600,pid:'p1'},{rank:2,name:'読者B',value:1800,pid:'p2'}]}},
 hot:{configured:true,joined:false,account:false,tab:'hot',local,hot:{state:'ok',settled:true,week:'2026-W50',weeks:['2026-W50','2026-W49'],participants:3,awards:[{rank:1,term:'それに',users:3,lookups:7},{rank:2,term:'悪い',users:2,lookups:3},...[11,12,49,50].map(rank=>({rank,term:'日本語'+rank,users:2,lookups:3}))]}},
 follow:{configured:true,joined:false,account:false,tab:'follow',local,social:{state:'login'}},
};
const CHART={state:'ok',updatedAt:'2026-12-14T00:00:00.000Z',items:[{rank:1,id:'v1',title:'作品一',zh:'作品一',score:9,votes:100,year:2020,cover:'',url:'https://vndb.org/v1'}]};
const STUB={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'zh',accent:'#ad1539'}},
 forum_status:{configured:true,signedIn:false},forum_list:{state:'ok',posts:[],more:false,avatars:{}},update_required_status:null};

test('社区: no tab name repeated on its page, no profile chip, and signed out 发帖 / 我的帖子 open the login popup',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const {startEdge}=require('./library-views-perf.cjs'),{openAppPage}=require('./helpers/edge-page-ready.cjs'),WEB=path.join(__dirname,'..','web');
 const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png'};
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(new URL(q.url,'http://x').pathname);const file=path.resolve(WEB,p==='/'?'index.html':p.replace(/^\/+/,''));if(!file.startsWith(WEB+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(r);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-community-page-'));let browser;
 t.after(async()=>{await browser?.stop();server.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1600,height:900,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:`const STUB=${JSON.stringify(STUB)},VIEWS=${JSON.stringify(VIEWS)},CHART=${JSON.stringify(CHART)};window.__calls=[];
  window.__MEGULIT_TEST_TRANSPORT__=async(c,a)=>{if(c!=='service')return {};const q=a?.request||{};window.__calls.push(q.action);
   if(q.action==='forum_status'&&window.delayForum)return new Promise(resolve=>{window.finishForum=resolve;});
   if(q.action==='leaderboard_view')return structuredClone(VIEWS[q.tab]||VIEWS.board);if(q.action==='charts_view')return {...structuredClone(CHART),board:q.board,source:q.source||CHART.source,items:q.board==='manga'?[{rank:1,id:'bgm:5',sid:'5',title:'漫画一',zh:'',score:8,votes:9,year:2020,cover:'',url:'https://bgm.tv/subject/5'}]:structuredClone(CHART.items)};
   if(q.action==='home_subject')return {title:'漫画一'};if(q.action==='novel_wish_add'){window.wish=q;return {bookId:'b9'};}
   return q.action in STUB?structuredClone(STUB[q.action]):{};};`});
 await openAppPage(browser,'home','http://127.0.0.1:'+server.address().port+'/');
 const ev=expr=>browser.evaluate(expr);
 const until=async(expr,label)=>{for(let i=0;i<300;i++){if(await ev(expr).catch(()=>false))return;await new Promise(r=>setTimeout(r,50));}throw Error('timed out: '+label);};
 await ev("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()}),1");
 await ev("document.querySelector('[data-route=\"leaderboard\"]').click()");
 await until("!!document.querySelector('.leaderboard-page [data-lb-tab=\"board\"]')",'the community tabs');

 /* every tab: the label only in the tab capsule; no title, eyebrow or plain text that is just the tab name; no profile chip */
 let hotWidths;
 for(const tab of ['front','forum','follow','board','works','hot']){
  await ev(`document.querySelector('.leaderboard-page [data-lb-tab="${tab}"]').click()`);
  await until(`document.querySelector('#main')?.dataset.lbTab===${JSON.stringify(tab==='works'?'gal':tab)}&&(b=>b&&b.children.length&&!b.querySelector('.lb-loading,.spinner')&&!b.classList.contains('is-loading'))(document.querySelector('.leaderboard-page .lb-body'))`,tab);
  const r=JSON.parse(await ev(`JSON.stringify((()=>{const page=document.querySelector('.leaderboard-page'),track=page.querySelector('[data-lb-group="tab"]');
   const label=track.querySelector('[data-lb-tab="${tab}"]').textContent.trim();const pressed=track.querySelector('[aria-pressed="true"]')?.dataset.lbTab;
   const repeats=[...page.querySelectorAll('*')].filter(e=>!track.contains(e)&&e.tagName!=='BUTTON'&&!e.closest('button')&&e.offsetParent!==null&&e.textContent.trim().replace(/\\s*·.*$/,'')===label).map(e=>e.tagName+'.'+e.className);
   const chip=[...page.querySelectorAll('.lb-mychip,[data-lb-me],[data-lb-login]')].length+(/我的主页|注册 \\/ 登录/.test(page.innerText)?1:0);
   return {label,pressed,repeats,chip,end:page.querySelector('.lb-toprow-end')?.innerText.trim()||''};})())`));
  if(tab==='hot'){
   /* 热词 opens on 今日 (the words of the day); the weekly list is a click away */
   assert.equal(await ev("document.querySelector('[data-lb-category][aria-pressed=\"true\"]').dataset.lbCategory"),'today');
   await ev("document.querySelector('[data-lb-category=\"word\"]').click()");await until("!!document.querySelector('.cm-trend-mini')",'the weekly list');
   const widths=JSON.parse(await ev("JSON.stringify([...document.querySelectorAll('.cm-trend-mini')].map(b=>[b.clientWidth,b.parentElement.clientWidth,b.scrollWidth]))"));
   assert.equal(widths.length,4);
   hotWidths=widths;
  }
  assert.equal(r.pressed,tab,tab+' is the open tab');
  assert.deepEqual(r.repeats,[],`${tab}: nothing on the page repeats the tab name ${r.label}`);
  assert.equal(r.chip,0,`${tab}: no 我的主页 / 注册 / 登录 chip`);
  if(tab==='forum')assert.match(r.end,/发帖/,'交流: 发帖 sits at the right of the tab row');
  else assert.equal(r.end,'',`${tab}: the 交流 tools do not stay on other tabs`);
 }

 /* 作品榜: the kind and the list you picked are remembered; 加入库 adds the book and the row then says so */
 await ev("document.querySelector('[data-lb-tab=works]').click()");await until("!!document.querySelector('[data-lb-chart=manga]')",'作品榜');
 await ev("document.querySelector('[data-lb-chart=manga]').click()");await until("!!document.querySelector('[data-lb-add]')",'漫画榜');
 await ev("document.querySelector('[data-lb-add]').click()");await until("!document.querySelector('[data-lb-add]')&&!!document.querySelector('[data-lb-own=\"book:b9\"]')",'加入库');
 assert.deepEqual(await ev('[window.wish.id,window.wish.bookKind]'),['5','comic']);
 await ev("document.querySelector('[data-lb-source=anilist]').click()");await until("document.querySelector('[data-lb-source=anilist]')?.getAttribute('aria-pressed')==='true'",'换成 AniList');
 await ev("document.querySelector('[data-lb-tab=follow]').click()");await until("document.querySelector('#main').dataset.lbTab==='follow'",'离开');
 await ev("document.querySelector('[data-lb-tab=works]').click()");await until("document.querySelector('[data-lb-chart=manga]')?.getAttribute('aria-pressed')==='true'&&document.querySelector('[data-lb-source=anilist]')?.getAttribute('aria-pressed')==='true'",'回来还是上次选的');

 /* signed out, 发帖 and 我的帖子 open the login popup on top of the list */
 await ev(`document.querySelector('.leaderboard-page [data-lb-tab="forum"]').click()`);
 await until("!!document.querySelector('.leaderboard-page .lb-body .forum-list,.leaderboard-page .lb-body .lb-empty-state')&&!!document.querySelector('[data-forum-new]')",'交流 list');
 for(const [button,name] of [['[data-forum-new]','发帖'],['[data-forum-mine]','我的帖子']]){
  await ev(`document.querySelector('.leaderboard-page ${button}').click()`);
  await until("!!document.querySelector('dialog.mg-account-dialog[open] [data-ac]')",name+' opens the login popup');
  const s=JSON.parse(await ev(`JSON.stringify({compose:!!document.querySelector('.leaderboard-page .cm-compose'),mine:document.querySelector('[data-forum-mine]').getAttribute('aria-pressed'),title:document.querySelector('dialog.mg-account-dialog .ac-tabs').textContent})`));
  assert.equal(s.compose,false,name+': still on the list behind the popup');assert.equal(s.mine,'false',name+': my posts not switched on while signed out');
  assert.match(s.title,/登录/,name+': the popup is the login');
  await ev("document.querySelector('dialog.mg-account-dialog [data-ac-close]').click()");
  await until("!document.querySelector('dialog.mg-account-dialog')",name+' popup closes');
 }
 const stale=[];
 for(const signedIn of [true,false]){
  await ev("document.querySelector('[data-lb-tab=forum]').click()");
  await until("!!document.querySelector('[data-forum-new]')&&!document.querySelector('.lb-body .spinner')",'forum ready');
  await ev("window.delayForum=true;window.finishForum=null;document.querySelector('[data-forum-new]').click()");
  await until("!!window.finishForum",'pending sign in check');
  await ev("document.querySelector('[data-lb-tab=hot]').click()");
  await until("!!document.querySelector('.cm-trend-mini')",'back to the weekly list');
  await ev("window.delayForum=false;window.finishForum({signedIn:"+signedIn+"});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))");
  stale.push(await ev("!!document.querySelector('dialog.mg-account-dialog,.cm-compose,[data-forum-new]')||!document.querySelector('.cm-trend-mini')"));
  await ev("document.querySelector('dialog.mg-account-dialog [data-ac-close]')?.click()");
 }
 assert.deepEqual({stale,fullWidth:hotWidths.every(([w,p,s])=>w>150&&p-w<=16&&s<=w+1)},{stale:[false,false],fullWidth:true},JSON.stringify({stale,hotWidths}));
 assert.ok(!(await ev('window.__calls.includes("forum_post")')),'nothing is posted');
});
