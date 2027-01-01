// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The window bridge ends by itself while a game is open: the reading layer comes back without the player pressing 重新连接. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-bridge-back-'));
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;process.env.MEGULIT_RELAY_BASE='off';
for(const dir of ['logs','data/config','native'])fs.mkdirSync(path.join(root,dir),{recursive:true});
fs.writeFileSync(path.join(root,'native','GalWindowBridge.exe'),'');
const {Runtime}=require('../services/runtime.cjs');
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

function fakeBridge(){const child=new EventEmitter(),sent=[];child.exitCode=null;child.signalCode=null;child.pid=4321;child.stdout=new PassThrough();child.stderr=new PassThrough();
 child.stdin=new Writable({write(chunk,_,done){for(const line of String(chunk).split('\n'))if(line.trim())sent.push(JSON.parse(line));done();}});
 child.kill=()=>{if(child.exitCode===null)child.die(0);return true;};
 child.stdin.on('finish',()=>child.kill());
 child.die=code=>{child.exitCode=code;child.emit('exit',code,null);child.emit('close',code,null);};
 return {child,sent,say:m=>child.stdout.write(JSON.stringify(m)+'\n')};}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),tick=()=>wait(30);
const ready={type:'ready',hotkey:true,coverEnabled:true,interfaceMode:'normal'};
/* a runtime with its host: the page loads again when asked and attaches, as web/reader does through reader_connect */
function setup(t,hwnd='777'){
 const bridges=[],told=[];
 const runtime=new Runtime(root,(event,data)=>{told.push(event);if(event==='reader-reload')runtime.call({action:'reader_attach',pid:process.pid,hwnd}).catch(()=>{});});
 runtime.spawnReaderNative=(exe,args)=>{const b=fakeBridge();b.args=args;bridges.push(b);return b.child;};
 t.after(()=>runtime.stopReading().catch(()=>{}));
 return {runtime,bridges,told,count:name=>told.filter(x=>x===name).length,
  until:async n=>{for(let i=0;i<60&&bridges.length<n;i++)await wait(50);assert.equal(bridges.length,n);return bridges[n-1];}};
}
test('a bridge that ends by itself is started again, twice at most; then it is left to 重新连接',async t=>{
 const s=setup(t);await s.runtime.call({action:'reader_attach',pid:process.pid,hwnd:'777'});
 for(const n of [2,3]){s.bridges.at(-1).say(ready);await tick();s.bridges.at(-1).child.die(1);assert.equal(s.count('reader-hide'),n-1,'the game gets its clicks back at once');
  const b=await s.until(n);assert.deepEqual(b.args,[String(process.pid),'777']);b.say(ready);await tick();
  assert.equal(s.runtime.readerError,'');assert.equal(s.runtime.reader.gal.state.hotkey,true,'its keys work again');}
 s.bridges.at(-1).child.die(1);await wait(1900);
 assert.equal(s.bridges.length,3);assert.equal(s.runtime.readerError,'READER_NATIVE_EXITED','the message with its button stays');
});
test('before the reader window was ever needed the bridge comes back without one',async t=>{
 const s=setup(t);await s.runtime.call({action:'reader_standby',pid:process.pid});
 s.bridges[0].say(ready);await tick();s.bridges[0].child.die(1);
 assert.deepEqual((await s.until(2)).args,[String(process.pid),'0']);assert.equal(s.count('reader-reload'),0);
});
test('one that never came up (an antivirus program), or a reader the player closed, is not started again',async t=>{
 const never=setup(t),closed=setup(t);
 await never.runtime.call({action:'reader_attach',pid:process.pid,hwnd:'777'});never.bridges[0].child.die(1);
 await closed.runtime.call({action:'reader_attach',pid:process.pid,hwnd:'777'});closed.bridges[0].say(ready);await tick();closed.bridges[0].child.die(1);
 await closed.runtime.call({action:'reader_detach'});
 await wait(1900);
 assert.equal(never.bridges.length,1);assert.equal(closed.bridges.length,1);
});
