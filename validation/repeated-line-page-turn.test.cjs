// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (Majiro, cloud run): 「……………………」 came again eight lines later. The game cleared its box and had written the line at once, but an
   earlier line waits 0.4 s in case it is the first row of a backlog, and the page stood empty for that long. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../core/gal-native.cjs'),Profiles=require('../core/profiles/index.cjs');
const LINES=['「……………………」','トウゴは黙って工具を握り直した。','「それでさ、あんなヘタレ野郎だったなんてな」'];
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-repeat-')),native=new GalNative({native:dir,hook:dir,config:dir,logs:dir},0,()=>{});
 clearInterval(native.hooks.timer);clearInterval(native.artScanTimer);t.after(()=>{native.placement.stop();native.hooks.stop();fs.rmSync(dir,{recursive:true,force:true});});
 t.mock.timers.enable({apis:['setTimeout']});let now=1000,seq=0;const hook=native.hooks,read=[],logs=[];hook.now=()=>now;hook.trace=()=>{};
 const post=hook.notify;hook.notify=m=>{if(typeof m.hookSource==='string'&&m.hookSource)read.push(m.hookSource);if(typeof m.hookNativeLog==='boolean')logs.push(m.hookNativeLog);};assert.equal(typeof post,'function');
 const P=native.placement;P.profile=Profiles.profileFor({engine:'majiro',exe:'game.exe'});P.configure({hookProfile:'embed',hookHide:true},{bound:true,gameProcessId:7,layout:{clientWidth:1920,clientHeight:1080}});
 const at=(text,line,x,y,more)=>P.hook({type:'hookCharRects',engine:'majiro',line,hidden:true,sw:1920,sh:1080,text,rects:[...text].map((_,i)=>[x+i*36,y,30,30]),...more});
 return {read,logs,tick(ms){now+=ms;t.mock.timers.tick(ms);},
  /* the game clears its box and writes the line `text` at x, y; then its text is read */
  /* one more sentence under the last one, on the same page */
  under(text,x,y){seq++;at(text,seq,x,y);now+=40;hook.source({text,sourceName:'Majiro3',origin:'live'},'');},
  late(text,x=312,y=908){P.hook({type:'hookCharRects',engine:'majiro',line:seq,hidden:false,retire:true,sw:1920,sh:1080,text:'',rects:[]});seq++;now+=40;hook.source({text,sourceName:'Majiro3',origin:'live'},'');at(text,seq,x,y);},
  turn(text,x=312,y=908){if(seq)P.hook({type:'hookCharRects',engine:'majiro',line:seq,hidden:false,retire:true,sw:1920,sh:1080,text:'',rects:[]});seq++;at(text,seq,x,y);now+=40;hook.source({text,sourceName:'Majiro3',origin:'live'},'');},
  /* the same with the text first, and its place a moment later */
  textFirst(text,wait,x=312,y=908){P.hook({type:'hookCharRects',engine:'majiro',line:seq,hidden:false,retire:true,sw:1920,sh:1080,text:'',rects:[]});seq++;now+=1500;hook.source({text,sourceName:'Majiro3',origin:'live'},'');now+=wait;t.mock.timers.tick(wait);
   native.hookEvent({type:'hookCharRects',engine:'majiro',line:seq,hidden:true,sw:1920,sh:1080,text,rects:[...text].map((_,i)=>[x+i*36,y,30,30])});}};
}
test('a line said again is read at once when the message box turned to it',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.turn(LINES[0]);assert.deepEqual(f.read,[...LINES,LINES[0]],'no wait: the page is not left empty');
 f.tick(2500);f.turn('新しい台詞。');assert.equal(f.read.at(-1),'新しい台詞。');assert.deepEqual(f.logs,[]);
});
test('the line before last said again in the message box is read, not taken for its page drawn again',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.turn(LINES[1]);f.tick(600);assert.deepEqual(f.read,[...LINES,LINES[1]]);assert.deepEqual(f.logs,[]);
});
/* 2026-12-25 (KiriKiri, cloud run): a save of the line before last, loaded. Its text came 1 ms before its place, was taken for the page drawn
   again and never shown: the original hidden, the box empty */
for(const wait of [40,450])test('a loaded save goes back to the line before last: read as soon as the message box holds it, '+wait+' ms after its text',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.textFirst(LINES[1],wait);assert.deepEqual(f.read,[...LINES,LINES[1]]);
 f.tick(2500);f.turn('新しい台詞。');assert.deepEqual(f.read,[...LINES,LINES[1],'新しい台詞。'],'once');assert.deepEqual(f.logs,[]);
});
test('an earlier line whose place turns out to be elsewhere stays unread',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.textFirst(LINES[1],450,200,120);f.tick(600);assert.deepEqual(f.read,LINES);
});
/* the next cloud run: the page cleared before the repeated line held two sentences, and the last of them began a row lower */
test('a line said again is read at once after a page of two sentences too',t=>{
 const f=fixture(t);f.turn(LINES[0]);f.tick(2500);f.turn(LINES[2]);f.tick(2500);f.under(LINES[1],330,1002);f.tick(2500);
 f.turn(LINES[0]);assert.deepEqual(f.read,[LINES[0],LINES[2],LINES[1],LINES[0]]);assert.deepEqual(f.logs,[]);
});
/* KiriKiri: the text comes a millisecond before its boxes */
for(const [name,again] of [['the line before last',1],['an earlier line',0]])test(name+' said again is read as soon as its boxes come, when they come after its text',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.late(LINES[again]);assert.deepEqual(f.read,[...LINES,LINES[again]]);f.tick(600);assert.equal(f.read.length,4,'once');assert.deepEqual(f.logs,[]);
});
test('an earlier line whose boxes come elsewhere is not read for them',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.late(LINES[1],200,120);f.tick(100);assert.deepEqual(f.read,LINES);
});
test('the rows of a backlog stand elsewhere: nothing of it is read',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.turn(LINES[0],200,120);f.turn(LINES[1],200,180);f.tick(100);assert.deepEqual(f.read,LINES);assert.deepEqual(f.logs,[true]);
});
test('earlier lines shown one after another in the message box itself still open the backlog',t=>{
 const f=fixture(t);for(const s of LINES){f.turn(s);f.tick(2500);}
 f.turn(LINES[1]);f.tick(100);f.turn(LINES[0]);f.tick(600);assert.deepEqual(f.logs,[true]);assert.equal(f.read.length,LINES.length+1);
});
