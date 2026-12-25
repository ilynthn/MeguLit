// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A game without a title screen draws its first line as its window opens, before the hooks are in: it stayed the game's own text, on
   every start. hide.startHold has the game wait at its first window (native/fontprobe/StartHold.h, core/start-hold.cjs). The waiting
   itself is checked by native/fontprobe/selftest/run-hold.cmd. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{EventEmitter}=require('node:events');
const learningLaunch=require('./helpers/learning-launch.cjs'),Profiles=require('../core/profiles/index.cjs');
const childProcess=require('node:child_process');

function watched(t,f,{profile={hide:{startHold:true}}}={}){
 const order=[],child=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){order.push('watch ends');}});
 const others=childProcess.spawn;
 t.mock.method(childProcess,'spawn',(file,args,options)=>{
  if(args?.[0]!=='--hold')return others(file,args,options);
  order.push('watch');child.call={file,args,options};setImmediate(()=>child.stdout.emit('data','ready'));return child;
 });
 f.mock('services/self-check-live','launchProfile',async()=>profile);
 f.start.mock.mockImplementation(async()=>{order.push('game');return {pid:42};});
 return {order,child};
}
const runtime={library:()=>null,prepareGame(){},bindLaunched(){}};

test('a game nobody calibrated is watched before it is started, so its first window waits for the hooks',async t=>{
 const f=learningLaunch(t),{order,child}=watched(t,f);
 await f.run(false,runtime);
 assert.deepEqual(order,['watch','game','watch ends']);
 assert.equal(child.call.file,f.launcher);
 assert.deepEqual(child.call.args,['--hold',f.dll,'90',f.exe]);
 assert.equal(child.call.options.windowsHide,true);
});

test('学习模式 off, a calibrated game, a web game and a Unity game start as before',async t=>{
 for(const [name,playOnly,profile,files] of [['play only',true],['calibrated',false,{hide:{startHold:false}}],['web',false,undefined,['nw.pak','icudtl.dat','nw.dll','package.json']],['unity',false,undefined,['UnityPlayer.dll']]])
  await t.test(name,async t=>{
   const f=learningLaunch(t);for(const file of files||[])fs.writeFileSync(path.join(f.dir,file),'fixture');
   const {order}=watched(t,f,{profile});await f.run(playOnly,runtime);assert.deepEqual(order,['game']);
  });
});

test('the wait is on for a game nobody calibrated only',()=>{
 assert.equal(Profiles.DEFAULTS.hide.startHold,false);
 assert.equal(Profiles.profileFor({engine:'nscripter'}).hide.startHold,true);
});

test('a watcher that cannot start leaves the launch alone',async t=>{
 const f=learningLaunch(t),{order}=watched(t,f);
 t.mock.method(childProcess,'spawn',()=>{throw Object.assign(Error('no'),{code:'EPERM'});});
 await f.run(false,runtime);assert.deepEqual(order,['game']);
});
