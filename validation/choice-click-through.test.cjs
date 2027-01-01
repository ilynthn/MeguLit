// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 (Tokyo Pandora Gate (RPG Maker MV), 塩味の夢の中（在咸味的梦中） (TyranoScript), games nobody calibrated): the options were
   drawn in place of the game's hidden ones, with furigana and translation, and a click on one did nothing. MeguLit paints them
   through pass regions (E533: painted, never MeguLit's pointer); the window region holds them so they can be painted, Windows
   delivers the press to the overlay, and the pointer gate took every press the overlay gets as MeguLit's (#133) and relayed it to a
   page with nothing there. Live, on the hidden test desktop, WindowFromPoint at the option's centre was the reader's WebView2 and the
   option's regions were all pass:true.
   The gate (native/ReaderPointerGate.cs) is the one owner of who a press belongs to. Only the regions the reader marks as handed to
   the game (input.choicesToGame: options MeguLit draws over the game's hidden ones) give a press, and its release, to the game's
   window under that point; with the key off the gate has none and every press goes as before.
   Checked on the gate's own code, compiled here with the Windows calls it makes answered by a fake desktop: an overlay over the game,
   the reader's line, an option drawn over the game's hidden one. Who gets each press and release is what the test reads. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const csc=['Framework64','Framework'].map(d=>path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET',d,'v4.0.30319','csc.exe')).find(f=>fs.existsSync(f));

/* the Windows calls of the gate, answered by the fake desktop (Desk): no hook is installed, no window is touched */
const FAKE={
 SetWindowsHookEx:'return IntPtr.Zero;',CallNextHookEx:'return IntPtr.Zero;',UnhookWindowsHookEx:'return true;',GetMessage:'message=new Message();return 0;',
 GetModuleHandle:'return IntPtr.Zero;',GetForegroundWindow:'return Desk.Foreground;',GetAncestor:'return window;',WindowFromPoint:'return Desk.Under;',
 IsWindowVisible:'return window==Desk.Overlay||window==Desk.Game;',ScreenToClient:'return window!=IntPtr.Zero;',
 GetClientRect:'rect=new GalWindowBridge.Rect(0,0,1280,720);return window!=IntPtr.Zero;',
 PostMessage:'Desk.Posted.Add(window.ToInt64()+":"+message.ToString("x"));return true;',ChildWindowFromPointEx:'return window;',
 GetAsyncKeyState:'return 0;',GetCursorPos:'point=new Point();return true;',PostThreadMessage:'return true;',GetCurrentThreadId:'return 1;',
 GetTickCount:'return (uint)Environment.TickCount;'};
function fakeGate(){
 let src=fs.readFileSync(path.join(root,'native','ReaderPointerGate.cs'),'utf8');
 src=src.replace('internal sealed class ReaderPointerGate {','internal sealed partial class ReaderPointerGate {');
 src=src.replace(/\[DllImport\([^\]]*\)\]\s*static extern ([\w.]+) (\w+)\(([^)]*)\);/g,(all,type,name,params)=>{
  if(!FAKE[name])throw Error('the fake desktop has no answer for '+name+': add one');
  return 'static '+type+' '+name+'('+params+'){'+FAKE[name]+'}';});
 return src;
}
const PROBE=`using System;using System.Collections.Generic;using System.Collections.Concurrent;using System.Runtime.InteropServices;
static class GalWindowBridge{[StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; public Rect(int l,int t,int r,int b){Left=l;Top=t;Right=r;Bottom=b;} }
 internal static int MenuScrollPending;internal static bool PointerGateOn(bool translation,bool menuOpen,bool overlay,bool shown){return translation&&overlay&&shown;}}
static class Desk{internal static IntPtr Overlay=new IntPtr(5),Game=new IntPtr(7),Foreground=Game,Under=Overlay;internal static readonly List<string> Posted=new List<string>();}
internal sealed partial class ReaderPointerGate{
 internal bool Send(int message,int x,int y){var m=new Mouse();m.Position.X=x;m.Position.Y=y;m.Time=(uint)Environment.TickCount;return Route(message,m);}
}
static class Probe{static GalWindowBridge.Rect R(int l,int t,int r,int b){return new GalWindowBridge.Rect(l,t,r,b);}
 static int Main(string[] args){
  var page=new ConcurrentQueue<string>();
  var gate=new ReaderPointerGate(o=>{var s=o.ToString();if(s.Contains("type = readerPointer")&&!s.Contains("mouseMoved"))page.Enqueue(s.Contains("mousePressed")?"down":"up");});
  /* 1280x720 client: the line MeguLit reads (a hit region), and an option drawn over the game's hidden one: handed to the game when
     the key is on (args[0]=="on"), else the gate is given no such region (what the bridge does with the key off) */
  bool on=args.Length>0&&args[0]=="on";
  gate.Current=new ReaderPointerGate.Context(Desk.Overlay,Desk.Game,R(0,0,1280,720),false,new[]{R(250,580,1150,640)},null,null,null,null,false,
   on?new[]{R(544,338,744,393)}:null);
  var log=new List<string>();
  System.Action<string,int,int,int> step=(what,message,x,y)=>{Desk.Posted.Clear();bool kept=gate.Send(message,x,y);
   System.Threading.Thread.Sleep(60);var got=new List<string>();string e;while(page.TryDequeue(out e))got.Add(e);
   log.Add(what+" kept="+kept+" game="+string.Join("+",Desk.Posted.FindAll(p=>!p.EndsWith(":200")))+" page="+string.Join("+",got));};
  /* the scenario: args[1] */
  string scenario=args.Length>1?args[1]:"";
  if(scenario=="click"){step("option-down",0x201,640,368);step("option-up",0x202,640,368);}
  if(scenario=="hover"){foreach(var at in new[]{new[]{640,368},new[]{600,610},new[]{100,100}}){Desk.Posted.Clear();bool kept=gate.Send(0x200,at[0],at[1]);System.Threading.Thread.Sleep(30);
    log.Add("move "+at[0]+","+at[1]+" kept="+kept+" game="+string.Join("+",Desk.Posted));}}
  if(scenario=="lost"){step("option-down",0x201,640,368);/* its release never reached the hook (Windows removed it for a while) */}
  step("word-down",0x201,600,610);step("word-up",0x202,600,610);
  Console.WriteLine(string.Join("\\n",log));return 0;}}`;

let built=null;
function build(t){
 if(built)return built;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-gate-'));process.on('exit',()=>{try{fs.rmSync(dir,{recursive:true,force:true});}catch{}});
 fs.writeFileSync(path.join(dir,'gate.cs'),fakeGate());fs.writeFileSync(path.join(dir,'probe.cs'),PROBE);
 const exe=path.join(dir,'probe.exe');
 const r=spawnSync(csc,['/nologo','/target:exe','/codepage:65001','/out:'+exe,path.join(dir,'gate.cs'),path.join(dir,'probe.cs')],{encoding:'utf8',windowsHide:true});
 assert.equal(r.status,0,'the gate compiles on the fake desktop: '+String(r.stdout).split('\n').filter(l=>/error/.test(l)).slice(0,3).join(' | '));
 return built=exe;
}
const run=(exe,...args)=>{const r=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,timeout:20000});assert.equal(r.status,0,r.stderr);return r.stdout.trim().split(/\r?\n/);};
const SKIP={skip:!csc&&'no .NET Framework C# compiler'};

/* kept=False: the press is left to Windows too, or a game that asks for the button's state (WHITE ALBUM2 (白色相簿2)) sees none */
test('key on: a press on an option MeguLit drew over the game\'s hidden one, and its release, go to the game; a click on MeguLit\'s word after it is all the page\'s',SKIP,t=>{
 assert.deepEqual(run(build(t),'on','click'),[
  'option-down kept=False game=7:201 page=',
  'option-up kept=False game=7:202 page=',
  'word-down kept=True game= page=down',
  'word-up kept=True game= page=up']);
});

test('key on: a release the hook never saw does not take the next click on MeguLit\'s word from the page',SKIP,t=>{
 assert.deepEqual(run(build(t),'on','lost'),[
  'option-down kept=False game=7:201 page=',
  'word-down kept=True game= page=down',
  'word-up kept=True game= page=up']);
});

/* 哥哥と一緒！: the option did not light up under the pointer, and the first click only lit it */
/* 2026-12-26 (cloud, S59, a MED game): a click on the option's words picked it, one on the readings over them did
   nothing. The gate had handed the press on, but the game's library (DxLib) asks GetKeyboardState, which Windows keeps from the messages
   it delivers to the game itself; only RealLive games were told. native/megulithook/selftest/directmouse.cpp runs the hooks themselves. */
test('a press handed on shows in the button state the game asks Windows for, whatever its engine',()=>{
 const src=f=>fs.readFileSync(path.join(root,'native','megulithook',f),'utf8').replace(/\r\n/g,'\n');
 const detect=src('enginecontrol.cpp').split('bool checkengine()\n{\n')[1];
 assert.match(detect.slice(0,detect.indexOf('check_engines()')),/^\s*DirectMouse::ArmKeys\(\);/m,'armed before any engine is looked for');
 const mouse=src('DirectMouse.h');
 for(const name of ['GetKeyboardState','GetKeyState'])assert.ok(mouse.includes(`GetProcAddress(user, "${name}")`),name);
});
test('the pointer over an option is told to the game before the press; over MeguLit\'s word, or with the key off, it is not',SKIP,t=>{
 const moves=key=>run(build(t),key,'hover').filter(l=>l.startsWith('move'));
 assert.deepEqual(moves('on'),['move 640,368 kept=False game=7:200','move 600,610 kept=False game=','move 100,100 kept=False game=']);
 assert.deepEqual(moves('off'),['move 640,368 kept=False game=','move 600,610 kept=False game=','move 100,100 kept=False game=']);
});

test('key off: the same presses go as before the key: the option is MeguLit\'s (#133), nothing is posted to the game',SKIP,t=>{
 assert.deepEqual(run(build(t),'off','click'),[
  'option-down kept=True game= page=down',
  'option-up kept=True game= page=up',
  'word-down kept=True game= page=down',
  'word-up kept=True game= page=up']);
});

/* the reader page marks which painted regions the gate may hand to the game: only a choice's, and not where a profile says input.choicesToGame false.
   Real reader page in headless Edge (off screen). */
const http=require('node:http'),WEB=path.join(root,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`<script>window.__sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message'){window.__sent.push(r.message);return {replies:[]};}return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}

test('the reader hands only a choice\'s painted regions to the game, in every game whose profile does not say no',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const {openAppPage}=require('./helpers/edge-page-ready.cjs'),{startEdge}=require('./library-views-perf.cjs');
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-choice-to-game-'));let server,cdp;
 try{
  server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:25,readerY:432,readerWidth:1228,readerHeight:280,surfaceWidth:1280,surfaceHeight:720});
   b.galStatus({hookChoices:{sw:1280,sh:720,items:[{text:'帰る',x0:639,y0:290,x1:708,y1:313},{text:'残る',x0:639,y0:420,x1:708,y1:443}]}});})()`);
  await sleep(100);
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese,m=window.__sent.filter(x=>x.type==='choiceTranslations').at(-1);b.deliverChoiceTranslations(m.request,{target:b.translationTarget(),rows:[{text:'回去'},{text:'留下'}]});})()`);
  for(let i=0;i<40&&!(await cdp.evaluate(`!!document.querySelector('.megulit-choice-cn:not([hidden])')`));i++)await sleep(100);
  const regions=async on=>{await cdp.evaluate(`(()=>{window.MeguLitProfile=${on?'undefined':`{get:(k,f)=>k==='input.choicesToGame'?false:f}`};window.__sent.length=0;window.__megulitHitRegionsRefresh(true);})()`);
   let r=null;for(let i=0;i<30&&!r;i++){await sleep(100);r=await cdp.evaluate(`window.__sent.filter(m=>m.type==='galHitRegions').at(-1)?.regions||null`);}return r;};
  const cn=await cdp.evaluate(`(()=>{const r=document.querySelector('.megulit-choice-cn:not([hidden])').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()`);
  const at=(list,[x,y])=>list.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height);
  const off=await regions(false);
  assert.ok(at(off,cn).some(r=>r.pass),'the translation is painted through a pass region');
  assert.equal(off.some(r=>r.toGame),false,'key off: no region is handed to the game');
  const on=await regions(true);
  assert.ok(at(on,cn).some(r=>r.pass&&r.toGame),'key on: the option\'s translation is handed to the game');
  assert.equal(on.some(r=>r.toGame&&!r.pass),false,'only painted regions');

  /* 2026-12-26 点选项的字 (choiceTextToGame): the same three kinds of option in every engine: over the game's own caption, drawn in place of a
     hidden one, typed as a line of the message window */
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__looked=[];b.lookupAt=async o=>{window.__looked.push([o.text,o.position]);return null;};})()`);
  const set=async v=>{await cdp.evaluate(`window.__megulitChinese.applyGalPreferences({choiceTextToGame:${v}})`);await sleep(150);return regions(true);};
  const centre=sel=>cdp.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];})()`);
  const press=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await cdp.send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});await sleep(100);const got=await cdp.evaluate('window.__looked.splice(0)');return got;};
  const word=(list,p)=>at(list,p).some(r=>!r.pass),game=(list,p)=>at(list,p).some(r=>r.toGame)&&!word(list,p);
  const jp=await centre('.megulit-choice-jp');
  let list=await set(true);assert.equal(word(list,jp),false,'on: the caption is the game\'s');assert.ok(game(list,cn));
  list=await set(false);assert.ok(word(list,jp),'off: the words are looked up');assert.ok(game(list,cn),'off: the translation still picks');
  assert.equal(word(list,[jp[0]+120,jp[1]]),false,'off: beside the text the press is the game\'s');
  assert.deepEqual((await press(jp)).map(g=>g[0]),['帰る'],'off: the word opens the card');

  /* an option MeguLit draws in place of the game's hidden one */
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;b.galStatus({hookChoices:null});b.textPlaceMode({on:true});
   b.textPlaceExtra({client:[1280,720],items:[{id:2,kind:'o',text:'はい',rects:[[600,200,32,34],[632,200,32,34]]}]});})()`);await sleep(200);
  const placed=[616,217];
  list=await set(true);assert.ok(game(list,placed),'on: a placed option picks');
  list=await set(false);assert.ok(word(list,placed),'off: its words are looked up');
  assert.deepEqual(await press(placed),[['はい',0]]);

  /* an option the engine reports itself and MeguLit draws in place, the game's own hidden (Ren'Py games nobody calibrated: 陰キャラブコメ;
     2027-01-02, a click on it did nothing). Every other text of that layer is MeguLit's as before */
  const art=async(id,role)=>{await cdp.evaluate(`window.__megulitChinese.artText(${JSON.stringify({id,role,visible:true,source:'engine',text:'進む',translation:'前进',originalHidden:true,rows:[{text:'進む',x:.45,y:.7,w:.0625,h:.055}]})})`);await sleep(600);};
  const drawn='.megulit-art-ja .char-token';
  await art('C:1','choice');
  list=await set(true);const option=await centre(drawn),itsCn=await centre('.megulit-art-item .megulit-art-cn');
  assert.ok(game(list,option),'on: a drawn option picks');assert.ok(game(list,itsCn),'and so does its translation');
  const looked=async()=>{await cdp.evaluate('window.__sent.length=0');await press(option);
   return cdp.evaluate(`window.__sent.map(m=>typeof m==='string'?JSON.parse(m):m).filter(m=>m.type==='pointerDiagnostic'&&m.kind==='click'&&m.token).map(m=>m.token)`);};
  assert.deepEqual(await looked(),[],'on: nothing is looked up');
  list=await set(false);assert.ok(word(list,option),'off: its words are looked up');assert.ok(game(list,itsCn));
  assert.deepEqual(await looked(),['進']);
  await cdp.evaluate(`window.__megulitChinese.artText({clear:true})`);await art('T:1','text');
  list=await set(true);assert.ok(word(list,await centre(drawn)),'a text that is no option is looked up');
  await cdp.evaluate(`window.__megulitChinese.artText({clear:true})`);await sleep(600);

  /* three options typed into the message window as one line (core/hook-native.cjs hookLineChoices); the line after it is a line again */
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;b.textPlaceExtra({client:[1280,720],items:[]});b.textPlaceMode({on:false});})()`);
  const say=async(text,choice)=>{await cdp.evaluate(`window.__megulitChinese.galStatus({hookActive:true,hookSource:${JSON.stringify(text)},hookSequence:${++sequence},hookLineChoices:${choice}})`);
   for(let i=0;i<40&&!(await cdp.evaluate(`document.querySelector('.sentence-window .sentence-text')?.textContent.includes(${JSON.stringify(text)})&&!document.querySelector('.megulit-typewriter-pending')`));i++)await sleep(100);};
  let sequence=10;const token='.sentence-window .char-token';
  await say('歩いて行く',true);
  list=await set(true);assert.ok(game(list,await centre(token)),'on: a click on a typed option picks it');
  const word1=async()=>{await cdp.evaluate('window.__sent.length=0');await press(await centre(token));
   return cdp.evaluate(`window.__sent.map(m=>typeof m==='string'?JSON.parse(m):m).filter(m=>m.type==='pointerDiagnostic'&&m.kind==='click').map(m=>m.token)`);};
  assert.deepEqual(await word1(),[],'on: nothing is looked up: Windows gives the page that click too');
  /* 2026-12-26 智代アフター（智代后日谈）: just under an option's words, in the gap to the next one, the card of its nearest word opened and
     took the player's next click */
  const under=await cdp.evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(token)}).getBoundingClientRect();return [r.left+r.width/2,r.bottom+7];})()`);
  /* drawn in place, only the words take the pointer (text-place.js) */
  await cdp.evaluate(`document.head.insertAdjacentHTML('beforeend','<style id="in-place">html body .sentence-window,html body .sentence-window *:not(.char-token){pointer-events:none!important}</style>')`);
  assert.equal(await cdp.evaluate(`!!document.elementFromPoint(${under}).closest('.sentence-window')`),false);
  await cdp.evaluate('window.__sent.length=0');await press(under);
  assert.deepEqual(await cdp.evaluate(`window.__sent.map(m=>typeof m==='string'?JSON.parse(m):m).filter(m=>m.type==='pointerDiagnostic'&&m.token).map(m=>m.token)`),[],'on: nor beside them');
  await cdp.evaluate(`document.getElementById('in-place').remove()`);
  list=await set(false);assert.ok(word(list,await centre(token)),'off: a word of it is looked up');
  assert.deepEqual(await word1(),['歩']);
  await say('朝になった',false);
  list=await set(true);assert.ok(word(list,await centre(token)),'a line is never handed to the game');
 }finally{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});

/* 2026-12-26 (cloud, an FVP game: 14 of 14 runs): the quick load button of the game stands right under the translation. The words are painted with
   an edge round them, for their outline, and a press on that edge was MeguLit's: nothing of MeguLit's was there, and the game never got it. */
test('译文画得出来，但按下去是游戏的：字上、字外面那一圈描边留的边都一样',{skip:!hasEdge&&'Edge not installed',timeout:180000},async()=>{
 const {openAppPage}=require('./helpers/edge-page-ready.cjs'),{startEdge}=require('./library-views-perf.cjs');
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-edge-to-game-'));let server,cdp;
 try{
  server=await serve();cdp=await startEdge(path.join(temp,'edge'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
  await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:25,readerY:432,readerWidth:1228,readerHeight:280,surfaceWidth:1280,surfaceHeight:720});
   const n=document.createElement('div');n.className='megulit-cn-output';n.id='probe-cn';n.style.cssText='position:fixed!important;left:300px;top:200px;font:24px/30px sans-serif;white-space:nowrap;opacity:1;visibility:visible;display:block';
   n.innerHTML=[...'它原本是一个礼堂'].map(c=>'<span class="megulit-translation-char">'+c+'</span>').join('');document.querySelector('.sentence-window').append(n);
   window.__sent.length=0;window.__megulitHitRegionsRefresh(true);})()`);
  /* the window still moves while the page settles: the words and the regions are read together, once two reads in a row found the words in one place */
  const look=async()=>{await cdp.evaluate(`window.__sent.length=0;window.__megulitHitRegionsRefresh(true)`);await sleep(150);
   return cdp.evaluate(`(()=>{const c=[...document.querySelectorAll('#probe-cn span')].map(e=>e.getBoundingClientRect());return {w:{left:c[0].left,right:c.at(-1).right,top:c[0].top,bottom:c[0].bottom},list:window.__sent.filter(m=>m.type==='galHitRegions').at(-1)?.regions||null};})()`);};
  let seenAt='',w=null,list=null;for(let i=0;i<40;i++){const got=await look(),place=JSON.stringify(got.w);if(got.list&&place===seenAt){({w,list}=got);break;}seenAt=place;}
  assert.ok(list,'the words come to rest and their regions are sent');
  const at=(x,y)=>list.filter(r=>x>=r.x&&x<r.x+r.width&&y>=r.y&&y<r.y+r.height),mid=(w.left+w.right)/2,seen=JSON.stringify([w,list]);
    for(const [x,y] of [[mid,(w.top+w.bottom)/2],[mid,Math.ceil(w.bottom)+3],[mid,Math.floor(w.top)-3],[Math.ceil(w.right)+3,(w.top+w.bottom)/2]]){
   const hit=at(x,y);assert.ok(hit.length&&hit.every(r=>r.pass&&r.toGame),'painted, and the game\'s to press: '+[x,y]+' '+seen);}
 }finally{await cdp?.stop();server?.close();await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true});}catch{}}
});
