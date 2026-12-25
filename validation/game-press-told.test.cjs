// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25, page turns in the cloud runs: the reader keeps the old sentence until the next one is there when it knows that the player has gone on.
   The bridge's poll (readerInput) told that up to 370 ms late; the mouse hook's own word (hostFrame, native/ReaderPointerGate.cs GameClick) goes to the
   reader page at once, for the left button and for a press the game got. What the page does with it: advance-no-blink.test.cjs */
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {Reader}=require('../services/reader.cjs'),{GalNative}=require('../core/gal-native.cjs');

test('a left press the game got is told to the reader page at once; no other one is',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-press-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.mkdirSync(path.join(root,'logs'));
 const told=m=>{const sent=[],reader=Object.assign(Object.create(Reader.prototype),{root,active:()=>true,gal:{hooks:{}},emit:(name,e)=>sent.push([name,e])});reader.event({type:'hostFrame',gameX:9,gameY:9,...m});return sent;};
 assert.deepEqual(told({pointer:'down',button:0,isolated:false,dismissLookup:false}),[['reader-event',{type:'gamePress'}]]);
 assert.deepEqual(told({pointer:'up',button:0,isolated:false,dismissLookup:false}),[],'the release');
 assert.deepEqual(told({pointer:'down',button:1,isolated:false,dismissLookup:false}),[],'the right button');
 assert.deepEqual(told({pointer:'down',button:0,isolated:true}),[],'a press on MeguLit\'s own text');
 assert.deepEqual(told({pointer:'down',button:0,isolated:false,dismissLookup:true}).map(s=>s[1].method),['closeLocalSelection'],'the press that closes the word card');
 assert.deepEqual(told({pointerHook:true}),[]);
 assert.deepEqual(told({type:'gamePress'}),[['reader-event',{type:'gamePress'}]],'Space, Enter, Ctrl or the wheel');
});

test('what the bridge writes for a key or the wheel goes to the reader page as it comes, not with the poll',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-press-'));fs.writeFileSync(path.join(root,'GalWindowBridge.exe'),'');fs.mkdirSync(path.join(root,'logs'));
 const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),exitCode:null}),sent=[];child.stdin.resume();
 child.stdin.on('finish',()=>{child.exitCode=0;child.emit('exit',0,null);child.emit('close',0,null);});
 const reader=Object.assign(Object.create(Reader.prototype),{root,active:()=>true,gal:{hooks:{}},emit:(name,e)=>sent.push([name,e])});
 const g=new GalNative({native:root,config:root,logs:root,hook:root,overlayHwnd:'789'},88,m=>{if(m.type==='gamePress')reader.event(m);},()=>child);clearInterval(g.hooks.timer);
 t.after(async()=>{await g.stop();fs.rmSync(root,{recursive:true,force:true});});
 child.stdout.write('{"type":"gamePress"}\n');await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(sent,[['reader-event',{type:'gamePress'}]]);
});

const csc='C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';
test('the bridge tells a key when it goes down in the game, off its own thread',{skip:!fs.existsSync(csc)&&'no csc'},()=>{
 const native=path.join(__dirname,'..','native'),s=fs.readFileSync(path.join(native,'ReaderPointerGate.cs'),'utf8');
 assert.match(s,/new Thread\(WatchKeys\)/);assert.doesNotMatch(s,/SetWindowsHookEx\(13/,'no keyboard hook');
 const body=s.match(/internal sealed class KeyPress \{[\s\S]+?\n    \}/)[0],dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-keys-'));
 try{
  fs.writeFileSync(path.join(dir,'a.cs'),'using System;class P{internal const uint HeldMs=200;'+body+`
   static void Main(){var k=new KeyPress();var o="";foreach(var q in new[]{new[]{1,1,0},new[]{1,1,10},new[]{1,1,205},new[]{0,1,210},new[]{1,1,220},new[]{0,1,230},new[]{1,0,240}})o+=k.Due(q[0]==1,q[1]==1,(uint)q[2])?"1":"0";Console.Write(o);}}`);
  execFileSync(csc,['/nologo','/out:'+path.join(dir,'a.exe'),path.join(dir,'a.cs')],{windowsHide:true});
  assert.equal(String(execFileSync(path.join(dir,'a.exe'),{windowsHide:true})),'1010100','down, held, held on, up, down again, up, down in another window');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
