// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-27 the tester's one double-click (owner: 测试版打开就要能测：不弹引导、游戏已经在库里、热键不被正式版占着).
   开始测试.cmd beside test-start.json runs this with the test build's own node:
     node test-start.cjs <folder with test-start.json> [--prepare] [--shot <png>] [--close]
   test-start.json: {root: <test MeguLit folder>, exe: <the game copy's exe>, title: <the work's name>, port: <debug port>}
   1. every other MeguLit running on this PC (the installed one, other test builds) is asked to exit through its own command file
      (<its folder>\cache\desktop-command.json {"command":"exit"}: the same thing `MeguLit.exe --stop-instance` sends), so Alt+T / H / M
      are free (READER_HOTKEY_IN_USE otherwise); nothing is killed
   2. the test build starts side by side (MEGULIT_SIDE_BY_SIDE=1, its own MEGULIT_ROOT) with WebView2's debugging port on 127.0.0.1
      (MEGULIT_WEBVIEW_ARGS), the page's own service call adds the game when it is not in the library yet (title = the work's name,
      not the copy's folder name), and the game's own 「开始」 button is clicked: the launch is the app's, with its reader
   --prepare adds the game and leaves the app open without starting the game; --shot saves the page (main UI) as PNG and prints what
   the page shows (first-run dialog, games, the hotkey notice); --close asks the test build to exit at the end. */
const fs=require('node:fs'),path=require('node:path'),{spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pathKey=file=>path.resolve(file).toLowerCase();
const same=(a,b)=>pathKey(a)===pathKey(b);

function running(){const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter \"Name='MeguLit.exe'\" -ErrorAction Stop | ForEach-Object { \"$($_.ProcessId)|$($_.ExecutablePath)\" }"],{encoding:'utf8',windowsHide:true,timeout:60000});
 if(r.status!==0)throw Error('查不出正在运行的 MeguLit：'+commandFailure(r));
 return String(r.stdout||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const [pid,...p]=l.split('|');return {pid:Number(pid),exe:p.join('|')};}).filter(x=>x.pid&&x.exe);}
const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}};
function askExit(root){fs.mkdirSync(path.join(root,'cache'),{recursive:true});const f=path.join(root,'cache','desktop-command.json'),tmp=f+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify({command:'exit',nonce:String(Date.now())+String(process.pid)}));fs.renameSync(tmp,f);}
async function closeOthers(own,log){const others=running().filter(p=>!same(path.dirname(p.exe),own));
 for(const p of others){log('# 关掉 '+p.exe+'（pid '+p.pid+'）');try{askExit(path.dirname(p.exe));}catch(e){log('#   没写进命令文件：'+e.message);}}
 const until=Date.now()+20000;while(others.some(p=>alive(p.pid))&&Date.now()<until)await sleep(300);
 const left=others.filter(p=>alive(p.pid));for(const p of left)log('#   '+p.exe+' 20 秒内没退出：请手动关掉它，否则 Alt+T 会被它占着');return {closed:others.length-left.length,left:left.length};}

/* ---- a small DevTools client (WebSocket is global in the test build's node) ---------------------------------------------- */
async function page(port,child,ms=90000){const until=Date.now()+ms;while(Date.now()<until){
 if(child&&(child.exitCode!==null||child.signalCode!==null))throw Error('测试版在界面打开前退出（'+(child.exitCode??child.signalCode)+'）');
 try{const list=await (await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(2000)})).json();
  const main=list.find(x=>x.type==='page'&&x.webSocketDebuggerUrl&&
   /^(?:https?:\/\/tauri\.localhost|tauri:\/\/localhost)(?:\/(?:index\.html)?)?(?:[?#].*)?$/i.test(x.url));
  if(main)return main;}catch{}await sleep(500);}
 throw Error('测试版 90 秒内没打开界面（调试端口 '+port+'）');}
function connect(url){return new Promise((resolve,reject)=>{const ws=new WebSocket(url);let n=0;const wait=new Map();
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&wait.has(m.id)){wait.get(m.id)(m);wait.delete(m.id);}};ws.onerror=()=>reject(Error('连不上调试端口'));
 ws.onopen=()=>resolve({send:(method,params={})=>new Promise(r=>{const id=++n;wait.set(id,r);ws.send(JSON.stringify({id,method,params}));}),close:()=>ws.close()});});}
async function evaluate(c,expr){const r=await c.send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description||r.result.exceptionDetails.text);return r.result?.result?.value;}
const service=(c,action,params={})=>evaluate(c,'window.__TAURI_INTERNALS__.invoke("service",{request:'+JSON.stringify({action,...params})+'})');

/* 开始测试.cmd always opens the newest: the builder (test-build-all.cjs) is asked whether main or a PR moved (--check, exit 10) and run
   again when so (a new app-<main>-<prs> folder; the running one is not touched); a failed check or build starts the current one */
function commandFailure(result){
 return [result.error?.message,result.signal,result.status===null?null:'退出码 '+result.status,
  String(result.stderr||result.stdout||'').trim()].filter(Boolean).join('；');
}
async function refresh(dir,cfg,log){const r=cfg.refresh;if(!r?.builder)return {cfg};
 const fallback=why=>{log('# '+why+'，照旧打开现在这一版');return {cfg,failed:true};};
 if(!fs.existsSync(r.builder))return fallback('找不到集成脚本 '+r.builder);
 const c=spawnSync(process.execPath,[r.builder,'--dir',dir,'--check'],{encoding:'utf8',windowsHide:true,timeout:120000});
 if(c.status!==0&&c.status!==10)return fallback('查不到 main / PR 有没有新提交：'+commandFailure(c));
 if(c.status===0)return {cfg};
 let why='';try{why=JSON.parse(String(c.stdout).trim().split('\n').pop()).why||'';}catch{}
 const buildLog=path.join(dir,'test-build.log');
 log('# '+(why||'有新提交')+'，重新集成测试版（几分钟）… 日志：'+buildLog);
 const fd=fs.openSync(buildLog,'w');let b;
 try{
  const builder=spawn(process.execPath,[r.builder,'--dir',dir],{stdio:['ignore','pipe','pipe'],windowsHide:true,timeout:3600000});
  for(const [input,output] of [[builder.stdout,process.stdout],[builder.stderr,process.stderr]]){
   input.on('data',chunk=>fs.writeSync(fd,chunk));
   input.pipe(output,{end:false});
  }
  const [status,signal]=await once(builder,'close');
  b={status,signal};
 }catch(error){b={status:null,error};}
 finally{fs.closeSync(fd);}
 if(b.status!==0){
  const lastLine=fs.readFileSync(buildLog,'utf8').trim().split(/\r?\n/).pop();
  return fallback('新版没做出来：'+[commandFailure(b),lastLine,'日志 '+buildLog].filter(Boolean).join('；'));
 }
 return {cfg:JSON.parse(fs.readFileSync(path.join(dir,'test-start.json'),'utf8'))};}
/* the games of a build: {<PR>: {exe, title}}; an older single-game test-start.json had exe/title/pr */
const gamesOf=cfg=>cfg.games||(cfg.exe?{[cfg.pr||'game']:{exe:cfg.exe,title:cfg.title}}:{});

async function main(argv){const dir=path.resolve(argv[0]||__dirname);let cfg=JSON.parse(fs.readFileSync(path.join(dir,'test-start.json'),'utf8'));
 const log=m=>console.log(m);
 const update=argv.includes('--no-refresh')?{cfg}:await refresh(dir,cfg,log);
 cfg=update.cfg;
 const prepare=argv.includes('--prepare'),shotAt=argv.indexOf('--shot'),shot=shotAt>=0?argv[shotAt+1]:'',closeAtEnd=argv.includes('--close');
 /* the card's game: 开始测试.cmd 1312 (a PR number, or a key of games); none -> the build opens on its home page */
 const games=gamesOf(cfg),key=argv.slice(1).find((a,i)=>!a.startsWith('--')&&argv[i]!=='--shot')||'';
 const want=key?games[String(key).replace(/^#/,'')]:null;if(key&&!want)throw Error('这个测试版里没有 '+key+'（有：'+Object.keys(games).join('、')+'）');
 const root=path.resolve(dir,cfg.root),exe=path.join(root,'MeguLit.exe');if(!fs.existsSync(exe))throw Error('找不到测试版 '+exe);
 if(want&&!fs.existsSync(want.exe))throw Error('找不到游戏 '+want.exe);
 if(!argv.includes('--keep-others')){log('# 1/3 先正常退出正式版和别的测试版（释放 Alt+T）');await closeOthers(root,log);}
 /* the test build itself: restarted when it runs without the debugging port */
 const existing=running().filter(p=>same(path.dirname(p.exe),root));
 if(existing.length){let up=false;try{await (await fetch('http://127.0.0.1:'+cfg.port+'/json/version',{signal:AbortSignal.timeout(2000)})).json();up=true;}catch{}
  if(!up){log('# 测试版已经开着（没有调试端口），先关掉重开');askExit(root);const until=Date.now()+20000;
   while(existing.some(p=>alive(p.pid))&&Date.now()<until)await sleep(300);
   if(existing.some(p=>alive(p.pid)))throw Error('测试版 20 秒内没退出，请手动关掉再重试');}}
 log('# 2/3 打开测试版 '+root);
 let child;
 if(!running().some(p=>same(path.dirname(p.exe),root))){const env={...process.env,MEGULIT_SIDE_BY_SIDE:'1',MEGULIT_ROOT:root,MEGULIT_TEST_BUILD:cfg.label||'测试版',MEGULIT_WEBVIEW_ARGS:'--remote-debugging-port='+cfg.port+' --remote-allow-origins=http://127.0.0.1:'+cfg.port};
  child=spawn(exe,[],{cwd:root,env,detached:true,stdio:'ignore'});await once(child,'spawn');child.unref();}
 const p=await page(cfg.port,child),c=await connect(p.webSocketDebuggerUrl);
 try{let home=null;const until=Date.now()+60000;while(Date.now()<until){try{home=await service(c,'home');if(home)break;}catch{}await sleep(1000);}
  if(!home)throw Error('测试版的服务 60 秒内没起来');
  /* every card's game is in the library under the work's name (never the copy's folder name) */
  let changed=false;const find=g=>(home.games||[]).find(x=>x.executable&&same(x.executable,g.exe));
  const prepared=new Set();
  for(const g of Object.values(games)){
   if(g.preAdd===false||!fs.existsSync(g.exe))continue;
   const key=pathKey(g.exe);
   if(prepared.has(key))continue;
   prepared.add(key);
   const have=find(g);
   if(!have){log('# 游戏库加上「'+g.title+'」');await service(c,'save_game',{title:g.title,executable:g.exe});changed=true;}
   else if(have.title!==g.title){await service(c,'save_game',{id:have.id,title:g.title,executable:g.exe});changed=true;}}
  if(changed){home=await service(c,'home');await evaluate(c,'location.reload(),true');await sleep(3000);}
  const target=want||(prepare?Object.values(games).find(g=>g.preAdd!==false):null),game=target&&find(target);
  /* the game's detail page (web/app.js: a click on [data-blank-go="game:<id>"] opens it, the same as the library card) and its
     「开始」 ([data-play] -> startGame, the app's own launch with its reader) */
  const openDetail=()=>evaluate(c,'(()=>{const a=document.createElement("button");a.dataset.blankGo='+JSON.stringify('game:'+game.id)+';a.hidden=true;document.body.append(a);a.click();a.remove();return true;})()');
  const playButton=async(click,ms=30000)=>{const t=Date.now()+ms;while(Date.now()<t){const ok=await evaluate(c,'(()=>{const b=document.querySelector(".detail-launch[data-play]");if(!b||b.disabled||b.dataset.play!=='+JSON.stringify(game.id)+')return false;'+(click?'b.click();':'')+'return true;})()');if(ok)return true;await sleep(700);}return false;};
  if(argv.includes('--check-button')&&game){await openDetail();const ok=await playButton(false);
   log(JSON.stringify({playButton:ok,detail:await evaluate(c,'(()=>{const b=document.querySelector("[data-play]");const r=b&&b.getBoundingClientRect();return b?{text:b.innerText.trim(),visible:!!(r&&r.width&&r.height),heading:(document.querySelector("main h1,main h2")||{}).innerText||""}:null;})()')}));
   await evaluate(c,'history.back(),true');await sleep(1500);}
  if(!prepare&&want&&!game&&want.preAdd===false)log('# 测试版已打开；这张卡要你自己把游戏加进库（'+want.exe+'），按卡片的步骤来');
  else if(!prepare&&want){log('# 3/3 从测试版启动「'+want.title+'」');if(!game)throw Error('游戏没加进库');await openDetail();const clicked=await playButton(true);
   if(!clicked)throw Error('没找到这部游戏的「启动游戏」按钮：'+want.title);
   log('# 已点「启动游戏」，游戏会自己打开；测完关掉测试版就行');}
  else if(!prepare)log('# 测试版已打开，按卡片的步骤去点；测完关掉测试版就行');
  if(shot){await sleep(1500);const state=await evaluate(c,`(()=>{const t=document.body.innerText;return {firstRun:!!document.querySelector('dialog.first-run[open]'),hotkeyNotice:/游戏内功能未就绪|READER_HOTKEY_IN_USE/.test(t),label:document.querySelector('.test-build-label')?.textContent||'',updateNotice:!!document.querySelector('.update-notice,[data-update-notice]')}})()`);
   const list=(await service(c,'home')).games||[];
   const r=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(shot,Buffer.from(r.result.data,'base64'));
   log(JSON.stringify({...state,games:list.map(g=>g.title),missing:Object.values(games).filter(g=>!list.some(x=>x.executable&&same(x.executable,g.exe))).map(g=>g.title),shot}));}}
 finally{c.close();}
 if(closeAtEnd){askExit(root);log('# 已让测试版退出');}
 return update.failed?1:0;}
if(require.main===module)main(process.argv.slice(2)).then(c=>{process.exitCode=c;},e=>{console.error('开始测试失败：'+(e.message||e));process.exitCode=1;});
module.exports={main,askExit,closeOthers,running};
