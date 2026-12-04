// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-04 (v1.4.29, ひぐらしのなく頃に奉): scrolling a long Weblio entry in the lookup card also advanced the game.
   Unity reads the wheel from Raw Input, and Windows gives WM_INPUT to the game even when MeguLit's low-level mouse hook
   swallowed the wheel (the first phase of the native check below measures exactly that). The page therefore says ahead of
   the wheel whose it is where the pointer rests (galWheelHold), and the Unity plugin drops it inside the game (WheelHold.cs). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');

test('the page holds the wheel while the pointer rests on the lookup card, a long entry scrolled to its end included',()=>{
 const web=read('web/reader/modules/interaction.js');
 const menus=web.match(/const MENUS='([^']+)'/)[1],lookups=web.match(/const LOOKUPS='([^']+)'/)[1];
 const body=name=>web.match(new RegExp('function '+name+'\\((\\w+(?:,\\w+)*)\\) \\{([\\s\\S]+?)\\r?\\n \\}'));
 const scroll=body('movedTranslationScroll'),owner=body('wheelOwner'),mode=body('wheelHoldMode');
 const hold=({nodes,at,backlog,pointer})=>{
  const document={querySelectorAll:sel=>nodes.filter(n=>sel.split(',').includes(n.cls)),elementFromPoint:()=>at};
  const window={__megulitChinese:{backlogWheelTarget:backlog}},getComputedStyle=n=>n.style||{visibility:'visible',display:'block'};
  const wheelOwner=(x,y)=>new Function('document','window','getComputedStyle','MENUS','LOOKUPS','movedTranslationScroll','x','y',owner[2])(document,window,getComputedStyle,menus,lookups,new Function('node',scroll[2]),x,y);
  return new Function('wheelOwner','at',mode[2])(wheelOwner,pointer);};
 const el=(cls,box,parents=[],more={})=>({cls,getBoundingClientRect:()=>box,closest:sel=>[cls,...parents].some(c=>sel.split(',').includes(c))||null,...more});
 const box={left:50,top:50,right:200,bottom:200,width:150,height:150},far={left:500,top:500,right:600,bottom:600,width:100,height:100};
 // the card of the report: its Weblio entry is taller than the card and already scrolled to the bottom
 const card=el('.megulit-selection-card',box,[],{scrollHeight:900,clientHeight:150,scrollTop:750}),line=el('.char-token',far,['.sentence-window']);
 assert.equal(hold({nodes:[card],at:card,backlog:()=>'',pointer:{x:100,y:190}}),1,'every wheel over the card is MeguLit\'s');
 assert.equal(hold({nodes:[card],at:line,backlog:()=>'',pointer:{x:550,y:550}}),0,'beside the card the game keeps its wheel');
 assert.equal(hold({nodes:[],at:line,backlog:()=>'up',pointer:{x:550,y:550}}),2,'on the line only the upward wheel opens the log');
 assert.equal(hold({nodes:[],at:line,backlog:()=>'all',pointer:{x:550,y:550}}),1,'an open log takes every wheel');
 assert.equal(hold({nodes:[card],at:card,backlog:()=>'',pointer:null}),0,'the pointer left the reader: the game reads the wheel again');
 assert.match(web,/type:'galWheelHold',mode/);
 assert.match(web,/report\(\);\/\*[^*]+\*\/wheelHold\(\);/,'a card that opens or closes under a resting pointer changes the state without a pointer event');
});

test('the hold reaches the Unity plugin over its control socket and is cleared when the reader stops',async t=>{
 const {UnityTextPath}=require('../core/text-paths-unity.cjs'),{HookNative}=require('../core/hook-native.cjs');
 const session=new UnityTextPath({}),port=await session.listen(),sockets=[];
 t.after(()=>{for(const s of sockets)s.destroy();session.server?.close();});
 const plugin=()=>new Promise(resolve=>{const s=net.connect(port,'127.0.0.1'),got=[];sockets.push(s);s.setEncoding('utf8');s.on('data',d=>got.push(d));s.on('error',()=>{});s.on('connect',()=>resolve({s,lines:()=>got.join('').split('\n').filter(l=>l.startsWith('WHEEL '))}));});
 const settle=()=>new Promise(r=>setTimeout(r,80));
 let game=await plugin();await settle();
 assert.deepEqual(game.lines(),['WHEEL 0'],'a plugin that connects starts with the game owning the wheel');
 const hook={textPath:session};
 HookNative.prototype.wheelHold.call(hook,1);HookNative.prototype.wheelHold.call(hook,1);await settle();
 assert.deepEqual(game.lines(),['WHEEL 0','WHEEL 1'],'sent once per change');
 HookNative.prototype.wheelHold.call(hook,2);HookNative.prototype.wheelHold.call(hook,0);await settle();
 assert.deepEqual(game.lines(),['WHEEL 0','WHEEL 1','WHEEL 2','WHEEL 0']);
 HookNative.prototype.wheelHold.call(hook,1);await settle();game.s.destroy();await settle();
 game=await plugin();await settle();
 assert.deepEqual(game.lines(),['WHEEL 1'],'a plugin that reconnects learns the current state');
 const closed=new Promise(r=>game.s.on('close',r));game.s.on('end',()=>game.s.end());
 await session.stop();await closed;
 assert.equal(game.lines().at(-1),'WHEEL 0','stopping the reader gives the wheel back to the game');
 assert.doesNotThrow(()=>HookNative.prototype.wheelHold.call({textPath:{}},1),'a text path of another engine has no wheel hold');
 assert.match(read('services/reader.cjs'),/case 'galWheelHold':g\?\.hooks\?\.wheelHold\?\.\(r\.mode===1\|\|r\.mode===2\?r\.mode:0\);break;/);
});

test('the Unity plugin takes WHEEL from the socket and drops the wheel only while held',{skip:process.platform!=='win32'},t=>{
 const plugin=read('native/unitytext/MeguLitUnityText.cs');
 assert.match(plugin,/line\.StartsWith\("WHEEL "\)\) WheelHold\.Mode = line\.EndsWith\("1"\) \? WheelHold\.All : line\.EndsWith\("2"\) \? WheelHold\.Up : WheelHold\.Off;/);
 assert.match(plugin,/connected = false; hideAsked = false; WheelHold\.Mode = WheelHold\.Off;/,'MeguLit gone: the game reads the wheel again');
 assert.match(plugin,/WheelHold\.Mode != WheelHold\.Off && !wheelHook\) \{ wheelHook = true; if \(!WheelHold\.Install\(\)\)/,'the hook goes on Unity\'s main thread, and only once a hold was asked for');
 assert.match(read('native/unitytext/Build-UnityText.ps1'),/'WheelHold\.cs'/);
 // C# 5 is enough: the Windows .NET Framework compiler, as validation/unity-kemco-snapshot.test.cjs
 const compiler=path.join(process.env.SystemRoot||'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wheel-hold-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=path.join(dir,'check.exe');
 const c=spawnSync(compiler,['/nologo','/codepage:65001','/out:'+exe,path.join(root,'native/unitytext/WheelHold.cs'),path.join(__dirname,'helpers/WheelHoldCheck.cs')],{windowsHide:true,encoding:'utf8',timeout:240000});
 assert.ifError(c.error);assert.equal(c.status,0,c.stdout+c.stderr);
 const r=spawnSync(exe,[],{windowsHide:true,encoding:'utf8',timeout:60000});assert.ifError(r.error);
 const out=JSON.parse(r.stdout.trim());t.diagnostic('WheelHoldCheck '+r.stdout.trim());
 assert.equal(out.logic,true,'which raw mouse packets each state drops');
 if(r.status===3){t.diagnostic('live phases not run: this desktop lets no injected wheel through (a window of higher integrity has the focus)');return;}
 assert.equal(r.status,0,r.stdout+r.stderr);
 /* swallowed: wheels MeguLit's kind of mouse hook swallowed; down / up: wheels the Raw Input reader still received */
 assert.deepEqual(out.phases,[
  {mode:0,swallowed:4,down:2,up:2},// the defect: the hook swallowed all four, Raw Input still read all four
  {mode:1,swallowed:4,down:0,up:0},// held: none reaches the game
  {mode:2,swallowed:4,down:2,up:0},// only the upward wheel is MeguLit's
  {mode:0,swallowed:4,down:2,up:2}]);// released: the game's wheel is as before
});
