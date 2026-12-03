// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (test pack combined-1203c, a new user's first game: 星空鉄道とシロの旅 and 魔法少女ノ魔女裁判 on fresh data): the 新手引导
   and the 新游戏提示 were on screen together; the tour dims the page, so the tip was dimmed and its 「知道了」 could not be pressed.
   Recorded on the reader page of such a start (ms since the page loaded):
     4252 gameStyleStatus profile, gameStyleIdentity "|", no key      (the page asks for the profile when it starts: no game yet)
     5221 the tour is on screen
     5838 gameStyleStatus profile, gameStyleIdentity "49432|639318947516012508", the game's key
     5842 the tip is on screen, under the tour
   The page counts a game launch per status that names a game process, and "|" (no process id, no start time) was taken for one:
   the tour started 0.9 s after a launch that was none, and the game's tip came 1.6 s later.
   The real GameStyleSync answers the page's request and the bridge's bound message here, in that order and with that gap; what it
   sends goes to the real reader page in headless Edge. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {GameStyleSync}=require('../core/game-style-sync.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const GAME={key:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9',pid:49432,started:'639318947516012508',hwnd:'5245892',title:'星空列车与白的旅行',process:'星空列车与白的旅行'};
const bound=g=>({type:'bound',activateGame:false,coverEnabled:true,bound:true,gameProcessId:g.pid,gameStarted:g.started,gameHwnd:g.hwnd,gameStyleKey:g.key,gameTitle:g.title,hookExact474:false,interfaceMode:'translation',processName:g.process,gameExecutable:'X:\\games\\'+g.process+'.exe',message:''});
const closed=()=>({type:'gameClosed',interfaceMode:'normal',bound:false,gameAttached:false,gameProcessId:0,gameStarted:'',gameHwnd:''});

function session(t){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tour-tip-'));t.after(()=>{try{fs.rmSync(dir,{recursive:true,force:true});}catch{}});
 const sent=[],style=new GameStyleSync({native:dir,config:dir},m=>sent.push(m),()=>{throw new Error('no probe is started here');});
 let state={};const preferences={autoGameStyle:true,bindEnabled:true};t.after(()=>style.stop?.());
 style.configure(preferences,state); // GalNative configures it when the reader starts, before any game
 return {
  /* services/reader.cjs gameStyleProfileRequest: the page asks for the profile when it starts */
  request(){style.replay();return sent.splice(0);},
  /* GalNative.notify: a bridge message is merged into the state and the style sync is configured with it */
  notify(message){state={...state,...message};style.configure(preferences,state);return sent.splice(0);},
 };
}

test('a status without a game process names no game',t=>{
 const s=session(t);
 assert.deepEqual(s.request().map(m=>m.gameStyleIdentity),[''],'the reader started, no game yet');
 const first=s.notify(bound(GAME)).filter(m=>m.gameStyleState==='profile');
 assert.deepEqual(first.map(m=>m.gameStyleIdentity),[GAME.pid+'|'+GAME.started],'the game process is named once it is bound');
 assert.deepEqual(s.request().map(m=>m.gameStyleIdentity),[GAME.pid+'|'+GAME.started]);
 s.notify(closed());
 assert.deepEqual(s.request().map(m=>m.gameStyleIdentity),[''],'the game closed');
});

const STUB=`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json','.webp':'image/webp'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('a new user\'s first game: the 新游戏提示 comes first and can be pressed, the 新手引导 starts after it is closed',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tour-tip-page-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 /* a new user: nothing remembered about the tour or the tip */
 await cdp.evaluate(`(()=>{const O=window.MeguLitOnboarding;localStorage.removeItem(O.KEY);localStorage.removeItem('megulit-new-game-tip');})()`);
 const s=session(t);
 /* messages reach the page as web/reader/bootstrap.js hands them on (gameStyleStatus to gameStyleStatus, the bridge's to galStatus);
    then the page is looked at after the given wait */
 const step=(messages,wait,press)=>cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese;
  for(const m of ${JSON.stringify(messages)})(m.type==='gameStyleStatus'?b.gameStyleStatus:b.galStatus)(m);await w(${wait});
  const shown=el=>!!el&&el.getClientRects().length>0,box=document.querySelector('.megulit-first-run'),ok=box&&box.querySelector('button'),r=ok&&ok.getBoundingClientRect();
  /* what a press on 「知道了」 would reach: the button itself, or whatever lies over it */
  const top=r?document.elementFromPoint(r.left+r.width/2,r.top+r.height/2):null;
  const out={tip:box?box.querySelector('b').textContent:null,tour:shown(document.querySelector('.mg-tour-card')),pressReaches:top?(top===ok?'知道了':top.className||top.tagName):null,
   launchesCounted:window.MeguLitOnboarding.clean(JSON.parse(localStorage.getItem(window.MeguLitOnboarding.KEY)||'null')).shown};
  if(${press?'true':'false'}&&ok)top.click();return out;})()`);
 /* 1.6 s pass between the page's request and the game being bound, as recorded */
 assert.deepEqual(await step(s.request(),1600,false),{tip:null,tour:false,pressReaches:null,launchesCounted:0},'the reader started, no game yet: no tour, no launch counted');
 const message=bound(GAME);
 assert.deepEqual(await step([message,...s.notify(message)],1500,true),{tip:'「星空列车与白的旅行」新游戏提示',tour:false,pressReaches:'知道了',launchesCounted:1},
  'the game is bound: its tip is up alone, 1.5 s later still, and a press reaches 「知道了」');
 assert.deepEqual(await step([],1500,false),{tip:null,tour:true,pressReaches:null,launchesCounted:1},'the tip was closed: the tour starts');
});
