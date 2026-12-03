// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203b, 魔法少女ノ魔女裁判): the first line of a new game, 「――ここは牢獄だ。」, stayed in the original under
   the reader's line until the player advanced. hook-diagnostics of that run: the printer hook is inserted at 08:03:38.530; its first
   SetTextValue call creates the stream at 08:06:22.195, the stream is selected at 22.212, the line arrives at 22.411. The call that
   set the text had gone before anything could be switched on, and a write-back hide acts only on a call that asks.
   HookBridge now announces the story stream when the hook is inserted, from the call site this game's Seed names (StoryAnnounceSelfTest
   in --self-test replays that order against the real bridge code). Here the bridge's messages of both orders, as recorded on the
   running game, go through the real GalNative, HookNative and HookControl to what the bridge is told back: replacement has to be
   on before the first line arrives. Only the bridge process is a stand-in. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {HookNative}=require('../core/hook-native.cjs'),{GalNative}=require('../core/gal-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const SHA='8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be';
const CODE='EHMXF2@Elringus.Naninovel.Runtime:Naninovel.UI:RevealableText:SetTextValue:1:JIT:UNITY',NAME='Naninovel:RevealableText.SetTextValue',ID='7ffbbdea7510:49d036:0';
const FIRST='――ここは牢獄だ。';
const stream=selected=>({id:ID,name:NAME,code:CODE,sample:'',embeddable:true,textTarget:false,hideTrying:false,hideOnly:false,selected,drawSkipped:0});

async function rig(t){
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-story-first-line-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,name),'synthetic component, never executed');
 fs.writeFileSync(path.join(root,'gal-preferences.json'),JSON.stringify({hookProfile:'embed',hookHide:true,hookAutoStart:true,hookFast:true,bindEnabled:true,maskMode:'hook',autoGameStyle:true}));
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.pid=undefined;child.kill=()=>{};
 const told=[];child.stdin.on('data',d=>{for(const l of String(d).split('\n'))if(l.trim())try{told.push(JSON.parse(l));}catch{}});
 const events=[],gal=new GalNative({native:root,hook:root,config:root,logs:root},0,m=>events.push(m));
 clearInterval(gal.hooks.timer);clearInterval(gal.artScanTimer);gal.hooks.trace=()=>{};gal.hooks.drawSync=()=>{};gal.hooks.spawn=()=>child;gal.send=()=>{};
 gal.hooks.setProfile(Profiles.profileFor({exeSha256:SHA}));assert.equal(gal.hooks.profile.gameKey,'magical-girl-witch-trials');
 gal.state={...gal.state,bound:true,coverEnabled:true,gameProcessId:123,gameStarted:'1796289433000',gameHwnd:'123',processName:'manosaba'};
 gal.hooks.preferences=gal.preferences;gal.hooks.windowState=gal.state;gal.hooks.wanted=true;
 gal.hooks.start({pid:123,hwnd:'123',name:'manosaba.exe',started:'1796289433000'});
 t.after(async()=>{child.stdout.end();gal.hooks.process=null;await gal.stop();});
 const send=async m=>{child.stdout.write(JSON.stringify(m)+'\n');await new Promise(r=>setTimeout(r,120));};
 /* what decides whether the first line is hidden: the last switch the bridge was told is 'enable', and the reader knows a selected
    stream that can be written back (without one the switch has nothing to act on) */
 const switchedOn=()=>told.filter(m=>m.type==='enable'||m.type==='disable').at(-1)?.type==='enable';
 const selected=()=>(gal.hooks.state.hookThreads||[]).find(x=>x.selected&&x.embeddable)||null;
 const hiding=()=>switchedOn()&&!!selected();
 const status=()=>events.filter(m=>m.type==='hookCheck'&&m.hookCheckMessage).at(-1)?.hookCheckMessage||'';
 return {gal,send,told,events,hiding,selected,status};
}

test('魔法少女ノ魔女裁判, new game: the story stream announced at its hook is switched on before the first line arrives',async t=>{
 const r=await rig(t);
 /* title screen (recorded 09:18:00.7): the hook is in, the bridge announces the stream from the Seed's call site and selects it */
 await r.send({type:'hookEngineFeature',framework:'naninovel'});
 await r.send({type:'hookThreads',hookThreads:[stream(false)]});
 await r.send({type:'hookMemory',name:NAME,code:CODE,origin:'seed'});
 await r.send({type:'hookThreads',hookThreads:[stream(true)]});
 assert.equal(r.selected()?.id,ID,'the reader knows the selected story stream at the title screen');
 assert.equal(r.hiding(),true,'replacement is on at the title screen, before any line: '+JSON.stringify(r.told.map(m=>m.type)));
 assert.equal(r.events.some(m=>m.type==='hookCheck'&&/等待剧情台词流/.test(m.hookCheckMessage||'')&&r.events.indexOf(m)>r.events.findIndex(x=>x.hookRemembered===true)),false,'it no longer waits for the story stream');
 assert.match(r.status(),/作品配置已给出剧情台词流，从第一句开始替换/);
 assert.equal(r.gal.hooks.preflight,false,'no line is shown in the original first');
 /* 49 s later the player starts the game: the first line */
 await r.send({type:'hookSource',text:FIRST,sourceName:NAME,sourceCode:CODE,hookActive:true});
 assert.equal(r.hiding(),true,'still on when the first line arrives');
 assert.deepEqual(r.told.filter(m=>m.type==='disable'&&r.told.indexOf(m)>r.told.findIndex(x=>x.type==='enable')),[],'never switched off in between');
 assert.equal(r.events.filter(m=>typeof m.hookSource==='string').at(-1)?.hookSource,FIRST,'the reader draws the first line');
});
test('a stream this PC remembered keeps its own wording (as before)',async t=>{
 const r=await rig(t);
 await r.send({type:'hookEngineFeature',framework:'naninovel'});
 await r.send({type:'hookMemory',name:NAME,code:CODE});
 await r.send({type:'hookThreads',hookThreads:[stream(true)]});
 assert.equal(r.hiding(),true);assert.match(r.status(),/上次内嵌成功的设置已恢复，从第一句开始替换/);
});
test('the order before the fix, as recorded 08:06:22: nothing is known until the first line made the stream',async t=>{
 const r=await rig(t);
 await r.send({type:'hookEngineFeature',framework:'naninovel'});
 await r.send({type:'hookThreads',hookThreads:[]});
 assert.equal(r.selected(),null,'no dialogue stream yet');assert.equal(r.hiding(),false,'nothing to switch on');
 /* the first line makes the stream; by then its text is already in the game */
 await r.send({type:'hookThreads',hookThreads:[stream(false)]});
 await r.send({type:'hookSource',text:FIRST,sourceName:NAME,sourceCode:CODE,hookActive:true});
 assert.ok(r.events.some(m=>m.type==='hookCheck'&&/已识别 Naninovel，等待剧情台词流/.test(m.hookCheckMessage||'')),'the reader waited for the story stream');
});
test('HookBridge announces the story stream at its hook, checked by --self-test',()=>{
 const cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(cs,/if\(Printer\(code\)\)\{lock\(Gate\)\{NaninovelPrinterAddress=address;NaninovelPrinterCode=code;\}AnnounceNaninovelStory\(\);\}/);
 assert.match(cs,/if\(!StoryAnnounceSelfTest\(\)\)return 3;/);
});
