// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-04 (v1.4.29, ひぐらしのなく頃に奉): scrolling a long Weblio entry in the lookup card also advanced the game.
   Unity reads the wheel from Raw Input, and Windows gives WM_INPUT to the game even when MeguLit's low-level mouse hook
   swallowed the wheel. The whole chain runs here: the installed reader page (interaction.js) gets pointer events, its
   messages go through the reader service to the Unity plugin's control socket, and a stand-in game on that socket, running
   the plugin's own wheel code, says whether it read the wheel. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),{spawn,spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');

/* the installed interaction module on a small stand-in page */
function page(send){
 const listeners={},state={cards:[],at:null,log:''};let scheduled=null,mutated=()=>{};
 const document={documentElement:{},body:{classList:{contains:()=>false},append(){},appendChild(){}},
  querySelector:()=>null,querySelectorAll:selector=>state.cards.filter(node=>selector.split(',').includes(node.cls)),elementFromPoint:()=>state.at,
  createElement:()=>({setAttribute(){},style:{},remove(){}}),addEventListener:(type,fn)=>{(listeners[type]??=[]).push(fn);}};
 const window={__megulitTranslateRequest:payload=>send(JSON.parse(payload)),__megulitChinese:{backlogWheelTarget:()=>state.log}};
 vm.runInNewContext(fs.readFileSync(path.join(root,'web/reader/modules/interaction.js'),'utf8'),{window,document,devicePixelRatio:1,innerWidth:1000,innerHeight:700,
  queueMicrotask:fn=>{scheduled=fn;},ResizeObserver:class{observe(){}},MutationObserver:class{constructor(fn){mutated=fn;}observe(){}},addEventListener(){},requestAnimationFrame:()=>1,
  getComputedStyle:node=>node?.style||{visibility:'visible',display:'block',position:'fixed'},setTimeout,clearTimeout});
 const flush=()=>{const run=scheduled;scheduled=null;run?.();};flush();
 return {state,
  pointer:(x,y)=>{for(const fn of listeners.pointermove||[])fn({clientX:x,clientY:y,target:state.at});},
  leave:()=>{for(const fn of listeners.pointerout||[])fn({relatedTarget:null,target:state.at});},
  changed:()=>{mutated([]);flush();}};
}
const el=(cls,box,parents=[],more={})=>({cls,getBoundingClientRect:()=>box,closest:selector=>[cls,...parents].some(c=>selector.split(',').includes(c))?{}:null,...more});

async function scenario(t,live,sourceOnly=false){
 const {UnityTextPath}=require('../core/text-paths-unity.cjs'),{HookNative}=require('../core/hook-native.cjs'),{Reader}=require('../services/reader.cjs');
 const session=new UnityTextPath({sourceOnly}),port=await session.listen();
 session.canSource=owner=>owner.pid===game.pid;
 // C# 5 is enough: the Windows .NET Framework compiler, as validation/unity-kemco-snapshot.test.cjs
 const compiler=path.join(process.env.SystemRoot||'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-wheel-hold-')),exe=path.join(dir,'game.exe');
 const plugin=path.join(root,'native/unitytext/WheelHold.cs');
 const built=spawnSync(compiler,['/nologo','/codepage:65001','/out:'+exe,path.join(__dirname,'helpers/WheelHoldCheck.cs'),path.join(root,'native/unitytext/UnityIl2CppWire.cs'),...(fs.existsSync(plugin)?[plugin]:[])],{windowsHide:true,encoding:'utf8',timeout:240000});
 assert.ifError(built.error);assert.equal(built.status,0,built.stdout+built.stderr);
 const game=spawn(exe,[String(port),live?'live':'replay',...(sourceOnly?[session.il2cpp.scope]:[])],{windowsHide:true,stdio:['pipe','pipe','inherit']});
 t.after(async()=>{game.stdin.end('quit\n');await new Promise(r=>game.exitCode===null?game.once('exit',r):r());await session.stop().catch(()=>{});session.server?.close();fs.rmSync(dir,{recursive:true,force:true});});
 let text='';const waiting=[];game.stdout.setEncoding('utf8');
 game.stdout.on('data',d=>{text+=d;let i;while((i=text.indexOf('\n'))>=0){const line=text.slice(0,i).trim();text=text.slice(i+1);waiting.shift()?.(line);}});
 const answer=()=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('the game stand-in did not answer')),20000);waiting.push(line=>{clearTimeout(timer);resolve(line);});});
 assert.match(await answer(),/^ready /);
 const request=command=>{const reply=answer();game.stdin.write(command+'\n');return reply;};
 const waitForMode=async mode=>{
  assert.equal(await request('wait-mode '+mode),'mode '+mode,'the plugin must apply the wheel owner before input');
 };
 // Pointer moves publish their mode synchronously. For a deferred DOM update or a session release, wait for its target mode explicitly.
 let pointerMode=0;
 const input=async(command,mode=pointerMode)=>{
  await waitForMode(mode);
  return Number((await request(command)).replace('read ',''));
 };
 /* the game's side of one wheel notch: 1 = the game read it (and would advance), 0 = it never saw it */
 const wheel=(delta,mode)=>input('wheel '+delta,mode);
 /* one key press: 2 = the game got it (its Raw Input packet and its WM_KEYDOWN), 0 = it never saw it */
 const key=()=>input('key');

 const hooks=Object.create(HookNative.prototype);hooks.textPath=session;
 const reader={active:()=>true,gal:{hooks}};
 const p=page(message=>{
  if(message.type==='galWheelHold')pointerMode=message.mode;
  if(message.type!=='galHitRegions')Reader.prototype.message.call(reader,message).catch(()=>{});
 });
 // the card of the report: its Weblio entry is taller than the card and already scrolled to the bottom
 const box={left:50,top:50,right:200,bottom:200,width:150,height:150},far={left:500,top:500,right:600,bottom:600,width:100,height:100};
 const card=el('.megulit-selection-card',box,[],{scrollHeight:900,clientHeight:150,scrollTop:750}),line=el('.char-token',far,['.sentence-window']);

 p.state.cards=[card];p.state.at=card;p.pointer(100,190);
 const first=await wheel(-1);
 if(first===-1){t.diagnostic('not run: this desktop let no injected wheel through (a window of higher integrity has the focus, or an isolated test desktop)');return;}
 assert.equal(first,0,'the pointer is on the lookup card: a wheel down must not reach the game (it advanced the dialogue)');
 assert.equal(await wheel(1),0,'nor a wheel up');
 assert.equal(await key(),0,'nor a key pressed while the pointer rests on the card (the game keeps the keyboard focus)');
 p.state.at=line;p.pointer(550,550);
 assert.equal(await wheel(-1),1,'beside the card the game reads its wheel');
 assert.equal(await key(),2,'and its keys');
 p.state.cards=[];p.state.log='up';p.pointer(551,551);
 assert.equal(await wheel(1),0,'on the line a wheel up opens MeguLit\'s log, not the game\'s');
 assert.equal(await wheel(-1),1,'a wheel down there still advances the game');
 assert.equal(await key(),2,'and keys are the game\'s there');
 p.state.log='all';p.pointer(552,552);
 assert.equal(await wheel(-1),0,'an open log takes every wheel');
 p.state.log='';p.state.at=el('.mg-cap-brand',far,['.mg-cap']);p.pointer(553,553);
 assert.equal(await wheel(-1),0,'the capsule is a MeguLit panel: no wheel reaches the game over it');
 assert.equal(await key(),0,'nor a key');
 p.state.log='';p.state.cards=[card];p.state.at=card;p.pointer(100,100);
 assert.equal(await wheel(-1),0);
 p.leave();
 assert.equal(await wheel(-1),1,'the pointer left the reader: the game reads the wheel again');
 p.pointer(100,100);
 assert.equal(await wheel(-1),0);
 p.state.cards=[];p.state.at=line;p.changed();
 assert.equal(await wheel(-1,0),1,'the card closed under a resting pointer: the game reads the wheel again');
 p.state.cards=[card];p.state.at=card;p.changed();
 assert.equal(await wheel(-1,1),0,'a card that opens under a resting pointer holds the wheel');
 for(const [label,selector] of [['backlog','.megulit-backlog'],['Alt+T menu','.megulit-cn-dialog'],['settings dropdown','.mg-select-pop'],['capsule button','.mg-cap'],['onboarding card','.mg-tour']]){
  p.state.cards=[];p.state.at=el('button',box,[selector]);p.pointer(100,100);
  assert.equal(await wheel(-1),0,label+': the game must not receive the wheel');
 }
 for(const selector of ['.lookup-tooltip','.mg-tip','.megulit-learning-notice','.megulit-hook-permission-notice']){
  p.state.cards=[el(selector,box)];p.state.at=line;p.pointer(100,100);
  assert.equal(await wheel(1),0,selector+': the visible pointer-transparent notice owns its box');
  p.pointer(550,550);assert.equal(await wheel(1),1,selector+': the game owns the wheel beside the notice');
 }
 p.state.cards=[card];p.state.at=card;p.pointer(100,100);
 await waitForMode(1);
 if(sourceOnly){
  session.canSource=()=>false;session.push();
  assert.equal(await wheel(-1,0),1,'revoking the bound IL2CPP session releases the wheel');
  session.canSource=owner=>owner.pid===game.pid;session.push();
  assert.equal(await wheel(-1),0,'the same authorized game resumes with the current pointer owner');
 }
 await session.stop();
 assert.equal(await wheel(-1,0),1,'the reader stopped: the wheel is the game\'s');
}

test('a wheel over the lookup card does not reach a Unity game that reads Raw Input',{skip:process.platform!=='win32'},t=>scenario(t,false));
test('a private IL2CPP game reads only wheels that belong to the game',{skip:process.platform!=='win32'},t=>scenario(t,false,true));

/* The same with a real wheel: injected, swallowed by a low-level mouse hook as MeguLit's ReaderPointerGate does, and read by the
   stand-in game from Raw Input behind the plugin's real message hook. A foreground program that reads Raw Input would see the
   injected wheels too, so this never runs on a developer's desktop unless asked for. */
const native=process.platform==='win32'&&(!!process.env.CI||process.env.MEGULIT_NATIVE_INPUT_TESTS==='1');
test('the same with real wheel input (CI, or MEGULIT_NATIVE_INPUT_TESTS=1)',{skip:!native},t=>scenario(t,true));
