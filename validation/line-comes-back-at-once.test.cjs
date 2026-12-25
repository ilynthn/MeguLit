// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (cloud runs): the reader's window had been put away with the game's text window, both came back with the next line, and that
   line stood 0.1 to 0.2 s in an empty box: the reader waited out a blink of the window first, and its window was put up a round later. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs'),{Immersion}=require('../core/immersion.cjs');
const LINE='今日はいい天気だ。',NEXT='明日もきっと晴れる。';

function reader(){
 let now=1e6;const shown=[],im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')shown.push([now-1e6,m.dialogVisible]);},()=>now);
 im.configure({immersion:true,dialogDetection:'hook'});im.source(LINE,'hook','live');im.engine(true,'cs2');
 const to=ms=>{for(;now<1e6+ms;now+=20)im.tick();now=1e6+ms;};
 to(3000);im.engine(false,'cs2');to(6000);
 assert.equal(im.visible,false,'the window is away');shown.length=0;
 return {im,shown,to};
}
test('the engine put its text window up and the next line is in it: the line shows at once',()=>{
 const {im,shown,to}=reader();
 im.engine(true,'cs2');to(6030);im.source(NEXT,'hook','live');
 assert.deepEqual(shown,[[6030,true]]);to(6500);assert.deepEqual(shown,[[6030,true]]);
});
test('a window that only blinks, or comes back with nothing new in it, is still waited out',()=>{
 {const {im,shown,to}=reader();im.engine(true,'cs2');to(6060);im.engine(false,'cs2');to(7000);assert.deepEqual(shown,[]);}
 {const {im,shown,to}=reader();im.engine(true,'cs2');to(6100);assert.deepEqual(shown,[]);to(6400);assert.equal(shown.length,1);assert.ok(shown[0][0]>=6150);}
 {const {im,shown,to}=reader();im.source(NEXT,'hook','live');to(6300);assert.deepEqual(shown,[],'the line is ahead of the window');im.engine(true,'cs2');assert.deepEqual(shown,[[6300,true]]);}
});

test('a line on show again ends the bridge\'s rest between two rounds; nothing else does',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'line-prompt-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.writeFileSync(path.join(dir,'Replay.cs'),`using System;using System.Diagnostics;using System.Threading;
static class Replay{
 static long Rest(int ms,params object[] orders){var told=new Thread(()=>{Thread.Sleep(60);for(int i=0;i<orders.Length;i+=2)LinePrompt.Heard((string)orders[i],(bool)orders[i+1]);});
  told.Start();var clock=Stopwatch.StartNew();LinePrompt.Rest(ms);long took=clock.ElapsedMilliseconds;told.Join();return took;}
 static void Main(){Console.WriteLine(String.Join(",",
  Rest(1200,"menu",true,"dialogVisibility",true),Rest(1200,"dialogVisibility",false),Rest(1200,"dialogVisibility",true),Rest(1200,"dialogVisibility",true)));}
}`);
 const exe=path.join(dir,'Replay.exe');
 compileRoslyn(['/nologo','/codepage:65001','/langversion:5','/out:'+exe,path.join(dir,'Replay.cs'),path.join(__dirname,'../native/ReaderLayerPolicy.cs')]);
 const [shown,away,back,same]=execFileSync(exe,[],{windowsHide:true,encoding:'utf8',timeout:30000}).trim().split(',').map(Number);
 assert.ok(shown>=1100,'already on show: '+shown);assert.ok(away>=1100,'put away: '+away);assert.ok(back<700,'back: '+back);assert.ok(same>=1100,'said again: '+same);
 const bridge=fs.readFileSync(path.join(__dirname,'../native/GalWindowBridge.cs'),'utf8');
 assert.match(bridge,/Commands\.Enqueue\(command\);LinePrompt\.Heard\(/);assert.match(bridge,/LinePrompt\.Rest\(Dragging\?8:Target==IntPtr\.Zero\?250:16\)/);
});
