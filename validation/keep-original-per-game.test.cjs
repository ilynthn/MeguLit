// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31 (#2893): 隐藏游戏原文 switched off by hand came back on at the next start. It is kept for that game, and only for that game. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../core/gal-native.cjs'),{Settings}=require('../services/settings.cjs');
const A='a'.repeat(64),B='b'.repeat(64);
const line=(over={})=>({id:'1',name:'EmbedKrkrZ',code:'E',embeddable:true,selected:true,sample:'「雨が降りそうだね」',...over});

function folder(t,{global={},entries}={}){
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-keep-original-')),config=path.join(root,'data','config');
 fs.mkdirSync(config,{recursive:true});t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(config,'gal-preferences.json'),JSON.stringify({hookProfile:'embed',...global}));
 if(entries)fs.writeFileSync(path.join(config,'game-style-profiles.json'),JSON.stringify({version:3,entries}));
 const read=name=>JSON.parse(fs.readFileSync(path.join(config,name),'utf8'));
 return {root,config,read};
}
/* one run of MeguLit; `seen` is every state the hooks were configured with while a game was bound: was its original to be hidden */
function open(t,f){
 const native=new GalNative({native:f.config,hook:f.config,config:f.config,logs:f.config},0,()=>{});
 clearInterval(native.hooks.timer);clearInterval(native.artScanTimer);
 const seen=[],configure=native.hooks.configure.bind(native.hooks);
 native.hooks.configure=(p,s)=>{if(s.bound)seen.push(p.hookHide!==false||p.hookProfile!=='read');return configure(p,s);};
 const stop=()=>{native.placement.stop();native.hooks.stop();};t.after(stop);
 let pid=100;
 const start=key=>{seen.length=0;pid++;native.hooks.state.hookThreads=[];native.notify({type:'bound',bound:true,coverEnabled:true,gameProcessId:pid,gameStarted:String(pid*1000),gameStyleKey:key,processName:'game',interfaceMode:'translation'});
  native.hooks.state.hookThreads=[line()];native.controller.apply();return [...seen];};
 const close=()=>native.notify({type:'gameClosed',interfaceMode:'normal',bound:false,gameAttached:false,gameProcessId:0,gameStarted:'',gameHwnd:''});
 return {native,start,close,stop};
}
const never=seen=>seen.length>0&&seen.every(hidden=>hidden===false),always=seen=>seen.length>0&&seen.every(hidden=>hidden===true);

test('亲手关掉隐藏后重启这部游戏：第一句就是原文，不先藏再放；另一部照旧藏',t=>{
 const f=folder(t);let m=open(t,f);
 assert.ok(always(m.start(A)));m.native.setHookPrefs({hookHide:false});
 m.close();assert.ok(never(m.start(A)),'the game started again under the same MeguLit');
 m.stop();m=open(t,f);
 assert.ok(never(m.start(A)),'MeguLit started again');assert.equal(m.native.controller.plan,'read');
 m.close();assert.ok(always(m.start(B)),'another game hides as before');assert.equal(m.native.controller.plan,'embed');
 m.close();assert.ok(never(m.start(A)));
 m.stop();m=open(t,f);assert.ok(always(m.start(B)));assert.equal(m.native.controller.plan,'embed','the other game keeps its route after a restart');
});

test('自动启动开着：旧设置里的全局「关」和旧作品设置里抄来的「关」都不算',t=>{
 const f=folder(t,{global:{hookHide:false,hookAutoStart:true},entries:{[A]:{name:'A',prefs:{hookHide:false,x:10},savedAt:5}}}),m=open(t,f);
 for(const key of [A,B]){m.start(key);assert.equal(m.native.preferences.hookHide,true);m.close();}
});

/* #2920 took the global off away from these players too: after the update their games began to hide */
const manual={hookAutoStart:false,hookHide:false};
test('升级：关了自动启动、全局不隐藏的老用户，第一句原文照常显示，重启也一样',t=>{
 const f=folder(t,{global:manual,entries:{[A]:{name:'A',prefs:{hookHide:true,x:10},savedAt:5}}});
 for(let run=0;run<2;run++){
  const m=open(t,f);assert.equal(m.native.preferences.hookHide,false);
  for(const key of [A,B]){m.start(key);assert.equal(m.native.preferences.hookHide,false);assert.equal(m.native.styleSync.effective(m.native.styleSync.profile).hookHide,false);m.native.save(m.native.preferences);m.close();}
  assert.equal(new Settings(f.root).read('embedding',A).hookHide,false);assert.equal(f.read('gal-preferences.json').hookHide,false);m.stop();
 }
});

test('关了自动启动、全局不隐藏：亲手打开隐藏的那部藏，别的照旧显示',t=>{
 const f=folder(t,{global:manual});let m=open(t,f);
 m.start(A);m.native.setHookPrefs({hookHide:true});m.stop();m=open(t,f);
 m.start(A);assert.equal(m.native.preferences.hookHide,true);assert.equal(new Settings(f.root).read('embedding',A).hookHide,true);m.close();
 m.start(B);assert.equal(m.native.preferences.hookHide,false);assert.equal(f.read('gal-preferences.json').hookHide,false);m.close();
 m.start(A);m.native.setHookPrefs({hookHide:false});m.close();m.start(A);assert.equal(m.native.preferences.hookHide,false);
});

test('关了自动启动、全局隐藏：在一部里亲手关只算这一部；没开游戏时关的是全局',t=>{
 const f=folder(t,{global:{hookAutoStart:false,hookHide:true}});let m=open(t,f);
 m.start(A);m.native.setHookPrefs({hookHide:false});m.close();m.start(B);assert.equal(m.native.preferences.hookHide,true);
 m.close();m.start(A);assert.equal(m.native.preferences.hookHide,false);m.stop();
 assert.equal(f.read('gal-preferences.json').hookHide,true);
 m=open(t,f);m.native.setHookPrefs({hookHide:false});assert.equal(f.read('gal-preferences.json').hookHide,false);m.start(B);assert.equal(m.native.preferences.hookHide,false);
});

test('亲手再打开就恢复，作品的其他设置不动',t=>{
 const f=folder(t,{entries:{[A]:{name:'A',prefs:{x:10},savedAt:5,sizes:1}}});let m=open(t,f);
 m.start(A);m.native.setHookPrefs({hookHide:false});assert.equal(f.read('game-style-profiles.json').entries[A].originalShown,true);
 m.native.setHookPrefs({hookHide:true});m.stop();
 const entry=f.read('game-style-profiles.json').entries[A];assert.equal('originalShown' in entry,false);assert.deepEqual(entry.prefs,{x:10});assert.equal(entry.savedAt,5);
 m=open(t,f);assert.ok(always(m.start(A)));
});

test('程序自己改的、和别的开关，都不记成亲手关',t=>{
 const f=folder(t);let m=open(t,f);m.start(A);
 m.native.userStart('read',true);m.native.textEffects(true,'self-check');m.native.setHookPrefs({hookFast:false});m.stop();
 m=open(t,f);assert.equal(m.native.preferences.hookHide,true);m.start(A);assert.equal(m.native.preferences.hookHide,true);
});

test('没有设置过的作品只多这一个键：摆放仍按新作品算',t=>{
 const f=folder(t),m=open(t,f);m.start(A);const before=m.native.styleSync.effective(m.native.styleSync.profile);
 m.native.setHookPrefs({hookHide:false});const entry=m.native.styleSync.profile;
 assert.deepEqual(entry.prefs,{});assert.equal(entry.savedAt,0);
 assert.deepEqual(m.native.styleSync.effective(entry),{...before,hookHide:false});
});

test('设置页的作品设置和面板是同一个开关',t=>{
 const f=folder(t),m=open(t,f);m.start(A);m.native.setHookPrefs({hookHide:false});m.stop();
 const settings=new Settings(f.root);assert.equal(settings.read('embedding',A).hookHide,false);assert.equal(settings.read('embedding').hookHide,true,'not the global value');
 settings.save({scope:'embedding',profile:A,values:{hookFast:false,hookHide:false}});assert.equal(f.read('game-style-profiles.json').entries[A].originalShown,true);
 settings.save({scope:'embedding',profile:A,values:{hookHide:true}});assert.equal('originalShown' in f.read('game-style-profiles.json').entries[A],false);
 settings.save({scope:'embedding',profile:A,values:{hookHide:false}});assert.equal(settings.read('embedding',A).hookHide,false);
 assert.ok(never(open(t,f).start(A)));
});

test('保持原文的游戏开着时改别的设置，原文不会被藏掉',async t=>{
 const f=folder(t),m=open(t,f);m.start(A);m.native.setHookPrefs({hookHide:false});
 const {Runtime}=require('../services/runtime.cjs'),host=Object.assign(Object.create(Runtime.prototype),{root:f.root,folder:f.config,emit(){},config:()=>({}),reader:{gal:m.native,prefs:()=>({}),refreshTextSource(){}}});
 new Settings(f.root).save({scope:'text',values:{japaneseSize:41}});
 await host.settingsSaved({scope:'text',values:{japaneseSize:41}});
 assert.equal(m.native.preferences.hookHide,false);assert.equal(m.native.preferences.hookProfile,'read');
});

/* live, 吉原彼岸花 trial: the switches went off in the settings page and were back on once the game was started: the work's saved style holds the
   hookAutoStart of the day it was saved */
test('设置页关掉自动启动和隐藏：开过的游戏再开，原文照常显示，全局的「关」不被作品里抄来的值改回去',async t=>{
 const f=folder(t,{entries:{[A]:{name:'A',prefs:{hookAutoStart:true,hookHide:true,x:10},savedAt:5}}}),m=open(t,f);m.start(A);m.close();
 const {Runtime}=require('../services/runtime.cjs'),host=Object.assign(Object.create(Runtime.prototype),{root:f.root,folder:f.config,emit(){},config:()=>({}),reader:{gal:m.native,prefs:()=>({}),refreshTextSource(){}}});
 const values={hookAutoStart:false,hookHide:false},settings=new Settings(f.root),hideBefore=settings.read('embedding').hookHide;
 settings.save({scope:'embedding',values});await host.settingsSaved({scope:'embedding',values,hideBefore});
 m.native.save(m.native.preferences);/* the reader page hands its settings back when a game is bound */
 const kept=f.read('gal-preferences.json');assert.deepEqual([kept.hookAutoStart,kept.hookHide],[false,false]);
 m.start(A);assert.equal(m.native.preferences.hookHide,false);assert.equal(m.native.preferences.hookAutoStart,false);
 assert.equal(settings.get(A).fields.some(x=>x.key==='hookAutoStart'),false,'one switch for every game');
});
