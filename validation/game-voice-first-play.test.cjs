// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// A game added a moment ago had none of its own voices: its index waited for five minutes without input, which never came while the
// game was played (a mouse that reports input untouched is enough to never get them at all).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events'),cp=require('node:child_process');
const cold=require('../services/cold-test.cjs'),games=require('../services/background-games.cjs');
const {ogg}=require('./helpers/recordings.cjs');
const SPOKEN='「おはよう、よく眠れた？」',NARRATION='窓の外は雨だった。';
const until=async(check,ms=20000)=>{for(const end=Date.now()+ms;Date.now()<end;){const v=check();if(v)return v;await new Promise(r=>setTimeout(r,20));}return null;};
const pause=ms=>new Promise(r=>setTimeout(r,ms));

/* In use: the last input is 0.1 s old. playing: a game is being read. */
function pc(t,{playing=false,fullscreen=false}={}){
 const was=cold.reading,state={playing,idleMs:100,ac:true,fullscreen,cpu:.05};
 cold.reading=async()=>state;games.configure(()=>state.playing);
 t.after(()=>{cold.reading=was;games.configure(()=>false);});
 return state;
}
function library(t,...names){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-first-play-'));
 delete require.cache[require.resolve('../services/game-voice.cjs')];
 const gv=require('../services/game-voice.cjs');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
 const exes=names.map(name=>{const dir=path.join(root,name);fs.mkdirSync(dir);const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'');return exe;});
 return {root,gv,exes,index:()=>{try{return JSON.parse(fs.readFileSync(path.join(root,'data','voice-cache','lines.json'),'utf8'));}catch{return {games:{},lines:{}};}}};
}
/* Scans that end when the test says so */
function scans(t){
 const fork=cp.fork,list=[];
 cp.fork=(file,[argument])=>{
  const child=new EventEmitter(),{start}=JSON.parse(argument);
  Object.assign(child,{pid:undefined,start,name:path.basename(start),unref(){},ref(){},kill(){child.killed=true;setImmediate(()=>child.emit('exit',null));}});
  list.push(child);return child;
 };
 t.after(()=>{cp.fork=fork;});
 return list;
}

test('the game being played gets its voices while the PC is in use, and the running session has them at once',async t=>{
 const state=pc(t,{playing:true,fullscreen:true}),{root,gv,exes:[exe],index}=library(t,'game'),dir=path.dirname(exe);
 const put=(name,data)=>{const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);};
 put('data/scenario/first.ks',`*start\n@voice storage="a001"\n${SPOKEN}[p]\n${NARRATION}[p]\n`);
 put('data/sound/a001.ogg',ogg({fill:3}));
 assert.equal(gv.find(root,SPOKEN),null);
 const fork=cp.fork;let runs=0;cp.fork=(...a)=>{runs++;return fork(...a);};t.after(()=>{cp.fork=fork;});
 gv.scanLater(root,exe,1,{playing:true});
 // what the running game's sound gives meanwhile is not lost to the scan
 await until(()=>runs);assert.equal(gv.remember(root,'録音だけの台詞です',ogg({fill:9})),true);
 const entry=await until(()=>Object.values(index().games).find(g=>g.from));
 assert.ok(entry,'scanned while playing');
 assert.equal(entry.found,1);
 const hit=gv.find(root,SPOKEN);
 assert.equal(hit?.source,'scan');assert.deepEqual(hit.data,ogg({fill:3}));
 assert.equal(gv.verdict(root,NARRATION),'quiet');
 assert.equal(gv.find(root,'録音だけの台詞です')?.source,'runtime');
 gv.scanLater(root,exe,1,{playing:true});gv.scanLater(root,exe,1);
 await pause(150);
 assert.equal(runs,1,'scanned once');
 assert.equal(state.playing,true);
});

test('a library game is scanned in an ordinary session, waits for a game being played, and makes way for one that starts',async t=>{
 const state=pc(t),{root,gv,exes:[a,b]}=library(t,'a','b'),runs=scans(t);
 gv.scanLater(root,a,1);
 assert.ok(await until(()=>runs.length===1,2000),'no need to leave the PC alone');
 state.playing=true;
 gv.scanLater(root,b,1,{playing:true});
 assert.ok(await until(()=>runs.length===2,2000));
 assert.equal(runs[0].killed,true);assert.equal(runs[1].name,'b');
 runs[1].emit('message',{});
 await pause(100);
 assert.equal(runs.length,2,'the other game waits');
});

test('a folder no reader knows is not scanned at every start',async t=>{
 pc(t);const {root,gv,exes:[exe],index}=library(t,'unknown'),runs=scans(t);
 gv.scanLater(root,exe,1);
 await until(()=>runs.length,2000);runs[0]?.emit('message',{});
 assert.ok(await until(()=>index().missed,2000));
 gv._reset();gv.scanLater(root,exe,1);
 await pause(100);
 assert.equal(runs.length,1);
});

test('someone who waits for the scan under way gets its answer, without a second one',async t=>{
 pc(t,{playing:true});const {root,gv,exes:[exe]}=library(t,'game'),runs=scans(t);
 gv.scanLater(root,exe,1,{playing:true});
 await until(()=>runs.length,2000);
 const asked=gv.ensureScanned(root,exe);
 runs[0].emit('message',{g:{dir:path.dirname(exe)},r:{}});
 assert.equal(await asked,true);
 await pause(50);
 assert.equal(runs.length,1);
});
