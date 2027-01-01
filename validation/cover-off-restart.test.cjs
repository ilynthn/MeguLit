// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）: MeguLit's layer put away with Alt+H, the game closed and started again. The window
   bridge outlives the game and still had the layer away; the hook bridge of the new run was not told, and the graphics layer left the game's
   sentences out: nobody showed them. What HookNative starts the bridge with and sends it goes through the bridge's own message loop
   (validation/helpers/CoverOffReplay.cs compiled with native/HookBridge.cs). */
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs');
const skip=process.platform!=='win32';

let exe,root;
const tmp=name=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),name));
test.after(()=>{if(root)fs.rmSync(root,{recursive:true,force:true});});
function bridge(){
 if(exe)return exe;
 root=tmp('cover-off-');const out=path.join(root,'replay.exe');
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/main:CoverOffReplay','/out:'+out,
  ...['System','System.Core','System.Drawing','System.Web.Extensions','System.Windows.Forms'].map(name=>'/reference:'+name+'.dll'),
  path.join(__dirname,'helpers/CoverOffReplay.cs'),...['HookBridge','CaptureSchedule','EmbedTextPolicy','HookSourceFrames','WaitRenderHook','HookTarget','HookSignature',
   'TextPathCanary','GpuHideLayer'].map(name=>path.join(__dirname,'../native',name+'.cs'))]);
 return exe=out;
}
/* the game's runs: each gets a bridge of its own, and its sentences are the game's ('game') or left out for MeguLit to draw ('hidden') */
function player(t,profile,window={}){
 const dir=tmp('cover-off-run-');for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 const runs=[],state={bound:true,coverEnabled:true,gameHwnd:'456',processName:'Game.exe',...window};let pageUp=true,pid=100;
 const hook=new HookNative({native:dir,hook:dir,logs:dir},()=>{},(_file,_args,options)=>{
  const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.kill=()=>{};child.stdin.resume();
  runs.push({env:options.env,steps:[]});return child;},()=>1000);
 clearInterval(hook.timer);hook.trace=()=>{};hook.drawSync=()=>{};hook.profile=profile;hook.readerPageReady=()=>pageUp;
 hook.send=m=>{if(['cover','enable','disable'].includes(m.type))runs.at(-1)?.steps.push(m);};
 t.mock.method(HookNative,'syncShippedHook',()=>{});t.mock.method(HookNative,'fetchRuntimeDump',()=>{});
 t.after(async()=>{hook.process=null;await hook.stop();fs.rmSync(dir,{recursive:true,force:true});});
 const preferences={hookAutoStart:true,bindEnabled:true,maskMode:'hook',hookProfile:'embed',hookHide:true};
 const tell=()=>hook.configure(preferences,{...state});
 return {
  start(){hook.process=null;hook.enabled=false;pid++;Object.assign(state,{gameProcessId:pid,gameStarted:'17952800000'+pid});hook.preferences=preferences;hook.windowState={...state};
   hook.start({pid,hwnd:'456',name:'Game.exe',started:state.gameStarted});hook.target={pid,hwnd:'456',name:'Game.exe',started:state.gameStarted};},
  cover(on){state.coverEnabled=on;tell();},page(up){pageUp=up;tell();},pageGone(){pageUp=false;},
  say(text){runs.at(-1).steps.push({say:text});},
  seen(){const {env,steps}=runs.at(-1),cwd=tmp('cover-off-cwd-');
   try{const run=spawnSync(bridge(),[],{cwd,input:steps.map(s=>JSON.stringify(s)).join('\n'),encoding:'utf8',windowsHide:true,timeout:30000,env:{...env,MEGULIT_ROOT:cwd,MEGULIT_WORK:cwd}});
    assert.ifError(run.error);assert.equal(run.status,0,run.stdout+run.stderr);
    const hidden=JSON.parse(run.stdout.trim());return steps.flatMap((s,i)=>s.say?[[s.say,hidden[i]?'hidden':'game']]:i===steps.length-1?[['now',hidden[i]?'hidden':'game']]:[]);
   }finally{fs.rmSync(cwd,{recursive:true,force:true});}}
 };
}
const unknown=()=>Profiles.profileFor({engine:'unknown',exe:'C:/g/Game.exe'}),calibrated=()=>Profiles.profileFor({});

for(const [name,profile] of [['a game nobody calibrated',unknown],['a calibrated game',calibrated]]){
 test(name+': the layer away with Alt+H stays away over two restarts, and the game shows every sentence',{skip},t=>{
  const p=player(t,profile());p.start();p.say('一つ目。');assert.deepEqual(p.seen(),[['一つ目。','hidden']],'the layer is up: MeguLit draws it');
  p.cover(false);p.say('二つ目。');assert.deepEqual(p.seen().at(-1),['二つ目。','game'],'Alt+H');
  for(const again of ['三つ目。','四つ目。']){p.start();p.say(again);p.say('次の台詞。');assert.deepEqual(p.seen(),[[again,'game'],['次の台詞。','game']]);}
  p.cover(true);assert.deepEqual(p.seen().at(-1),['now','hidden'],'Alt+H back: the sentence on the screen is MeguLit\'s again');
  p.say('五つ目。');assert.deepEqual(p.seen().at(-1),['五つ目。','hidden']);
 });
}
test('a run that starts with the layer already away: the first sentence is the game\'s, and Alt+H brings MeguLit\'s back',{skip},t=>{
 const p=player(t,unknown(),{coverEnabled:false});p.start();p.say('一つ目。');assert.deepEqual(p.seen(),[['一つ目。','game']]);
 p.cover(true);assert.deepEqual(p.seen().at(-1),['now','hidden']);
});
test('the reader page is not up when the game starts: the game shows its sentences until it is',{skip},t=>{
 const p=player(t,unknown());p.pageGone();p.start();p.say('一つ目。');assert.deepEqual(p.seen(),[['一つ目。','game']]);
 p.page(true);p.say('二つ目。');assert.deepEqual(p.seen().at(-1),['二つ目。','hidden']);
});
test('no window bound (the normal MeguLit window is open): the game shows its sentences',{skip},t=>{
 const p=player(t,unknown(),{bound:false});p.start();p.say('一つ目。');assert.deepEqual(p.seen(),[['一つ目。','game']]);
});
