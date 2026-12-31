// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203c): 魔法少女ノ魔女裁判 was played and closed, then 星空鉄道とシロの旅 was started in the same
   MeguLit session; the 新游戏提示 that came up was titled 「manosaba」, the window caption of the game that had been closed.
   reader-host.log of that run: 10:42:15 sessionEnd of the first game, 10:42:30.262 a dialog is on the reader layer, 10:42:30.608
   the second game is bound. The bridge's gameClosed message clears the game process (gameProcessId 0) and leaves the executable hash
   of the closed game in the state; the style sync took the cleared process for a new launch and announced the closed game's profile
   again. The reader page showed the tip for it, unseen while no game was open, and with that box up the tip of the game started
   next was not shown at all.
   The real GameStyleSync is driven with the bridge messages of such a session, merged the way GalNative.notify merges them; what it
   sends goes to the real reader page in headless Edge, and the tip is read from the page. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {GameStyleSync}=require('../core/game-style-sync.cjs');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const ROOT=path.join(__dirname,'..'),WEB=path.join(ROOT,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const A={key:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be',pid:28596,started:'639318910702784287',hwnd:'12193420',title:'manosaba',process:'manosaba'};
const B={key:'515f47e498f7094c1345612b7d0d8e152a1b6d6e5cef59ba8589a8a2cdc3c1c9',pid:48808,started:'639318913493010440',hwnd:'5245892',title:'星空列车与白的旅行',process:'星空列车与白的旅行'};
/* the bridge's messages (native/GalWindowBridge.cs): Bind, the game process gone, 解除绑定 (services/reader.cjs selectGame sends unbind
   before another game is started) */
const bound=g=>({type:'bound',activateGame:false,coverEnabled:true,bound:true,gameProcessId:g.pid,gameStarted:g.started,gameHwnd:g.hwnd,gameStyleKey:g.key,gameTitle:g.title,hookExact474:false,interfaceMode:'translation',processName:g.process,gameExecutable:'X:\\games\\'+g.process+'.exe',message:''});
const closed=()=>({type:'gameClosed',interfaceMode:'normal',bound:false,gameAttached:false,gameProcessId:0,gameStarted:'',gameHwnd:''});
const unbound=()=>({type:'bound',bound:false,message:''});

function session(t){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tip-title-'));t.after(()=>{try{fs.rmSync(dir,{recursive:true,force:true});}catch{}});
 const sent=[],style=new GameStyleSync({native:dir,config:dir},m=>sent.push(m),()=>{throw new Error('no probe is started here');});
 let state={},preferences={autoGameStyle:true,bindEnabled:true,gameProcess:A.process};
 t.after(()=>style.stop?.());
 return {sent,style,notify(message){state={...state,...message};if(message.type==='bound'&&message.processName)preferences={...preferences,gameProcess:message.processName};style.configure(preferences,state);return sent.splice(0);}};
}

test('a game that closed is not announced as a new launch of its work',t=>{
 const s=session(t);
 const first=s.notify(bound(A)).filter(m=>m.gameStyleState==='profile');
 assert.equal(first.length,1);assert.equal(first[0].gameStyleKey,A.key);assert.equal(first[0].gameStyleGameName,'manosaba');
 assert.deepEqual(s.notify(closed()).filter(m=>m.gameStyleState==='profile'),[],'nothing is announced when the game closes');
 assert.deepEqual(s.notify(unbound()).filter(m=>m.gameStyleState==='profile'),[]);
 const second=s.notify(bound(B)).filter(m=>m.gameStyleState==='profile');
 assert.equal(second.length,1);assert.equal(second[0].gameStyleKey,B.key);assert.equal(second[0].gameStyleGameName,B.title);
 /* the same work started again is a new launch */
 s.notify(closed());
 const again=s.notify(bound({...B,pid:50000,started:'639318920000000000'})).filter(m=>m.gameStyleState==='profile');
 assert.equal(again.length,1);assert.equal(again[0].gameStyleKey,B.key);
});

/* 2026-12-31 a BGI game that opens on its serial number box: the window that is bound carries the engine's name */
const ENGINE={key:'c'.repeat(64),pid:61000,started:'639320000000000000',hwnd:'778899',title:'Ethornell - BURIKO General Interpreter',process:'BGI'},WORK='素晴らしき日々';
test('the settings of a work are kept under its library title, not the caption of the window that was bound',t=>{
 const {Reader}=require('../services/reader.cjs'),s=session(t);
 assert.equal(s.notify(bound(ENGINE))[0].gameStyleGameName,ENGINE.title,'no library title yet');
 const reader={gal:{styleSync:s.style},emit(){}};
 Reader.prototype.sendWorkTitle.call(reader,WORK);
 s.style.replay();assert.equal(s.sent.splice(0).at(-1).gameStyleGameName,WORK);
 assert.ok(s.style.saveProfile({fontSize:30},'text',ENGINE.key));assert.equal(s.style.profiles[ENGINE.key].name,WORK);
 Reader.prototype.sendWorkTitle.call(reader,'');s.sent.length=0;
 assert.equal(s.notify(bound(B))[0].gameStyleGameName,B.title,'a program that is not in the library keeps its window title');
});

const STUB=`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('one session, game A then game B: the 新游戏提示 that comes up for B is titled with B',{skip:!hasEdge&&'Edge not installed',timeout:180000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-tip-title-page-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 await cdp.evaluate(`(()=>{const O=window.MeguLitOnboarding;if(O)localStorage.setItem(O.KEY,JSON.stringify(O.stop(O.clean(null))));localStorage.removeItem('megulit-new-game-tip');})()`);
 const s=session(t);
 /* each bridge message reaches the page as GalNative sends it on, followed by what the style sync sent because of it; the tip on
    screen is read after each (web/reader/bootstrap.js hands gameStyleStatus to gameStyleStatus and the bridge's messages to galStatus), and 「知道了」 is pressed when the player would press it */
 const step=async(message,press)=>cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese;
  for(const m of ${JSON.stringify([message,...s.notify(message)])}){(m.type==='gameStyleStatus'?b.gameStyleStatus:b.galStatus)(m);await w(60);}await w(250);
  const box=document.querySelector('.megulit-first-run'),title=box?box.querySelector('b').textContent:null;
  if(box&&${press?'true':'false'})box.querySelector('button').click();return title;})()`);
 assert.equal(await step(bound(A),true),'「manosaba」新游戏提示','game A started: its tip');
 assert.equal(await step(closed(),false),null,'game A closed: no tip while no game is open');
 assert.equal(await step(unbound(),false),null);
 assert.equal(await step(bound(B),false),'「星空列车与白的旅行」新游戏提示','game B started: the tip names game B');
 await cdp.evaluate("document.querySelector('.megulit-first-run button').click()");await step(closed(),false);await step(unbound(),false);
 /* the caption is the engine's, and the library title comes a moment after the profile (services/reader.cjs bindLibraryGame) */
 await step(bound(ENGINE),false);
 assert.equal(await cdp.evaluate(`__megulitChinese.galWorkTitle('${WORK}');document.querySelector('.megulit-first-run b').textContent`),'「'+WORK+'」新游戏提示','the tip names the work');
 await cdp.evaluate("document.querySelector('.megulit-first-run button').click();__megulitChinese.galWorkTitle('')");
 const counts=await cdp.evaluate(`JSON.parse(localStorage.getItem('megulit-new-game-tip')||'{}')`);
 assert.equal(counts[A.key].count,1,'game A was started once and its tip counted once');assert.equal(counts[B.key].count,1);
});
