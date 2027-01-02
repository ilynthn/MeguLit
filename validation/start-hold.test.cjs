// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A game without a title screen draws its first line as its window opens, before the hooks are in: it stayed the game's own text, on
   every start. hide.startHold has the game wait at its first window (native/fontprobe/StartHold.h, core/start-hold.cjs). The waiting
   itself, and which windows wait, is checked by native/fontprobe/selftest/run-hold.cmd. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{EventEmitter}=require('node:events');
const learningLaunch=require('./helpers/learning-launch.cjs'),Profiles=require('../core/profiles/index.cjs');
const childProcess=require('node:child_process');
const runtime={library:()=>null,prepareGame(){},bindLaunched(){}};

/* one fixture for the file: bridge.cjs keeps the root it was loaded with */
test('starting a game',async t=>{
 const f=learningLaunch(t),game=path.join(f.dir,'Real.exe');fs.copyFileSync(f.exe,game);
 async function start(t,{playOnly=false,profile={hide:{startHold:true}},fails=false,refuse}={}){
  const order=[],child=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){order.push('watch ends');}}),others=childProcess.spawn;let watched=[];
  t.mock.method(childProcess,'spawn',(file,args,options)=>{
   if(args?.[0]!=='--hold')return others(file,args,options);
   order.push('watch');watched=args;assert.equal(file,f.launcher);assert.equal(options.windowsHide,true);
   if(refuse)throw refuse;
   setImmediate(()=>child.stdout.emit('data','ready\r\n'));return child;
  });
  t.mock.method(require('../services/self-check-live.cjs'),'launchProfile',async()=>profile);
  f.start.mock.mockImplementation(async()=>{order.push('game');if(fails)throw Error('GAME_LAUNCH_FAILED');return {pid:42};});
  let error=null,result=null;try{result=await f.run(playOnly,runtime);}catch(e){error=e;}
  return {order,error,result,programs:watched.slice(3),args:watched};
 }
 await t.test('a game nobody calibrated is watched before it is started, so its first window waits for the hooks',async t=>{
  const {order,args,error}=await start(t);
  assert.equal(error,null);assert.deepEqual(order,['watch','game']);assert.deepEqual(args,['--hold',f.dll,'90',f.exe]);
 });
 await t.test('the watch ends at once when the game does not start',async t=>{
  const {order,error}=await start(t,{fails:true});assert.ok(error);assert.deepEqual(order,['watch','game','game','watch ends'],'through the launcher, then without it');
 });
 await t.test('a watcher that cannot start leaves the launch alone',async t=>{
  const {order,error}=await start(t,{refuse:Object.assign(Error('no'),{code:'EPERM'})});assert.equal(error,null);assert.deepEqual(order,['watch','game']);
 });
 /* 2027-01-02: Defender took MeguLitLaunch32.exe for a virus and removed it. The game started, its first line was the game's own, and neither the
    log nor the page had a word of it */
 await t.test('the helper is gone (an antivirus took it): the game starts, and the player is told what is missing',async t=>{
  fs.rmSync(path.join(f.root,'data','config','launch-helper-notice.json'),{force:true});/* told once a version: the case before this one was told */
  const kept=fs.readFileSync(f.launcher);fs.rmSync(f.launcher);t.after(()=>fs.writeFileSync(f.launcher,kept));
  const {order,error,result}=await start(t);assert.equal(error,null);assert.deepEqual(order,['game']);assert.equal(result.notice,'LAUNCH_HELPER_MISSING');
  const {launchReason}=await import('../web/launch-feedback.js');
  const said=['zh','en','ja'].map(l=>launchReason(result.notice,l));assert.equal(new Set(said).size,3);for(const text of said)assert.match(text,/MeguLitLaunch/);
  assert.equal((await start(t,{playOnly:true})).result.notice,undefined,'nothing is hidden in 只玩, so nothing is missing');
 });
 await t.test('a launcher in front of the game is not held: nothing joins it, so nothing would let it go on',async t=>{
  t.mock.method(require('../services/original-engines/krkr-lang.cjs'),'gameProgram',()=>game);
  assert.deepEqual((await start(t)).programs,[game]);
 });
 await t.test('a program that only starts the game: the game it started last time is watched too',async t=>{
  t.mock.method(require('../core/game-handoff.cjs'),'programsOf',()=>[game]);
  assert.deepEqual((await start(t)).programs,[f.exe,game]);
 });
 for(const [name,options,files] of [['学习模式 off',{playOnly:true}],['a calibrated game',{profile:{hide:{startHold:false}}}],['a web game',{},['nw.pak','icudtl.dat','nw.dll','package.json']],['a Unity game',{},['UnityPlayer.dll']]])
  await t.test(name+' starts as before',async t=>{
   for(const file of files||[])fs.writeFileSync(path.join(f.dir,file),'fixture');
   t.after(()=>{for(const file of files||[])fs.rmSync(path.join(f.dir,file));});
   assert.deepEqual((await start(t,options)).order,['game']);
  });
});

test('the wait is on for a game nobody calibrated only',()=>{
 assert.equal(Profiles.DEFAULTS.hide.startHold,false);
 assert.equal(Profiles.profileFor({engine:'nscripter'}).hide.startHold,true);
});
/* cloud runs: 2 of some 40 first starts were not held, and the log had no word of it. native/fontprobe/selftest/holdwatch.cpp has the rule */
test('what the watch says of a game it could not read at once is in the launch log',async t=>{
 const os=require('node:os'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-hold-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.mkdirSync(path.join(root,'native'));
 for(const bits of [32,64])for(const f of [`MeguLitLaunch${bits}.exe`,`MeguLitFont${bits}.dll`])fs.writeFileSync(path.join(root,'native',f),'');
 const exe=path.join(root,'game.exe'),said=[],child=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){}});fs.writeFileSync(exe,'');
 await require('../core/start-hold.cjs').arm({root,exes:[exe],trace:(stage,x)=>said.push([stage,x]),spawn:()=>{setImmediate(()=>child.stdout.emit('data','ready\r\n'));return child;}});
 child.stdout.emit('data','note 44 unread 5 for 31 ms\r\n44\r\n');
 child.emit('exit',1);
 assert.deepEqual(said,[['start-hold-note',{note:'44 unread 5 for 31 ms'}],['start-hold',{pid:44,held:true}],['start-hold-over',{code:1}]]);
});
