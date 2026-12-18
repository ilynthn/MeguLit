// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'adapt-launch-'));
process.env.MEGULIT_ROOT=root;process.env.MEGULIT_WORK=root;process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const {launch}=require('../services/bridge.cjs');
const components=require('../services/adapt-components.cjs');
const readiness=require('../services/game-readiness.cjs'),processes=require('../services/game-process.cjs');

// A game with an adapt component session, launched with everything outside the component wiring stubbed.
function setup(t,{steam=false}={}){
  const dir=fs.mkdtempSync(path.join(root,'game-')),exe=path.join(dir,'Novel.exe');
  fs.writeFileSync(exe,'MZ');
  const game={id:'novel',title:'Novel',executable:exe,original:JSON.stringify({vndbManual:'v123',library:{engine:'Unity (Higurashi)',localeMode:'off'}})};
  const db={prepare(sql){
    if(sql.startsWith('SELECT * FROM games'))return {get:()=>({...game})};
    return {get:()=>undefined,run(){},all:()=>[]};
  }};
  const mock=(module,name,fn)=>t.mock.method(require(module),name,fn);
  mock('../services/import-source.cjs','backfill',()=>{});
  mock('../services/import-source.cjs','targetOf',()=>null);
  mock('../services/background-games.cjs','foreground',async()=>{});
  mock('../services/background-games.cjs','unmute',async()=>{});
  mock('../core/steam-owned.cjs','launchAppid',()=>steam?'123':'');
  mock('../core/steam-owned.cjs','partOf',()=>null);
  mock('../services/steam-companion.cjs','launchArgs',()=>null);
  mock('../services/game-language.cjs','originalExecutable',()=>({blocked:false}));
  mock('../core/drm-wrap.cjs','plan',()=>null);
  mock('../services/shared-adaptation.cjs','importFor',()=>{});
  mock('../core/japanese-restore.cjs','repairNameColumns',()=>({}));
  mock('../core/japanese-restore.cjs','repairShared',()=>({}));
  mock('../services/japanese-auto-run.cjs','beforeLaunch',()=>{});
  mock('../core/directplay.cjs','prepare',()=>({copied:[],declined:[],missing:[]}));
  mock('../core/windows-features.cjs','prepareDotnet',()=>[]);
  mock('../core/windows-features.cjs','watch',()=>({stop(){},found:[]}));
  mock('../core/locale-emulator.cjs','x86',()=>false);
  mock('../core/glyph-dots.cjs','wanted',()=>steam);
  mock('../core/glyph-dots.cjs','earlyStart',()=>null);
  t.mock.method(processes,'gameProcess',async()=>'absent');
  t.mock.method(processes,'gameProcesses',async()=>[]);
  const stages=[],started=[];
  const component={snapshot:{engine:'higurashi',version:'1',digest:'d',sources:new Map()},finish:stage=>stages.push(stage)};
  mock('../services/adapt-components.cjs','start',(...args)=>{started.push(args);components.bindAlias(exe,component);return component;});
  t.after(()=>components.end(component));
  const runtime={prepareGame(){},bindLaunched(){},trackTextPath(){},forgetTextPath(){},reader:null};
  return {dir,exe,game,db,mock,component,stages,started,runtime};
}

test('a Unity shadow start binds the session to the shadow program and reports an exit before the plugin answered',async t=>{
  const s=setup(t),shadow=path.join(root,'shadow','Novel.exe');
  const session={pluginResponded:false,stop:async()=>{},exited(){}};
  s.mock('../core/text-paths-launch.cjs','prepare',async()=>({path:'unity',exe:shadow,args:[],cwd:s.dir,env:{},session}));
  const bound=[];
  t.mock.method(readiness,'startProcess',async exe=>{bound.push([exe,components.forGame(exe)===s.component]);return {pid:41,exit:{code:1,signal:null}};});
  t.mock.method(readiness,'waitForVisibleGame',async()=>{throw Object.assign(Error('GAME_PROCESS_EXITED'),{exitedAt:Date.now()});});
  await assert.rejects(launch(s.db,s.game.id,s.runtime),/GAME_PROCESS_EXITED/);
  assert.deepEqual(s.started.map(([,exe,engine,options])=>[exe,engine,options.resolveWork()]),[[s.exe,'Unity (Higurashi)','v123']]);
  assert.deepEqual(bound,[[shadow,true]]);
  assert.deepEqual(s.stages,['plugin-start']);
  assert.equal(components.forGame(shadow),undefined);
});

test('a Unity start whose plugin already answered does not report a plugin start failure',async t=>{
  const s=setup(t),shadow=path.join(root,'shadow','Novel.exe');
  const session={pluginResponded:true,stop:async()=>{},exited(){}};
  s.mock('../core/text-paths-launch.cjs','prepare',async()=>({path:'unity',exe:shadow,args:[],cwd:s.dir,env:{},session}));
  t.mock.method(readiness,'startProcess',async()=>({pid:41,exit:{code:1,signal:null}}));
  t.mock.method(readiness,'waitForVisibleGame',async()=>{throw Object.assign(Error('GAME_PROCESS_EXITED'),{exitedAt:Date.now()});});
  await assert.rejects(launch(s.db,s.game.id,s.runtime),/GAME_PROCESS_EXITED/);
  assert.deepEqual(s.stages,[]);
});

test('a Steam direct start binds the session to the program it really starts',async t=>{
  const s=setup(t,{steam:true}),direct=path.join(root,'steam-shadow','Novel.exe');
  s.mock('../core/text-paths-launch.cjs','prepare',async()=>null);
  s.mock('../core/text-paths-launch.cjs','steamDirect',()=>({exe:direct,cwd:s.dir,env:{}}));
  const bound=[];
  t.mock.method(readiness,'startProcess',async exe=>{bound.push([exe,components.forGame(exe)===s.component]);throw Error('GAME_LAUNCH_FAILED');});
  await assert.rejects(launch(s.db,s.game.id,s.runtime),/GAME_LAUNCH_FAILED/);
  assert.deepEqual(bound,[[direct,true]]);
  assert.deepEqual(s.stages,[]);
});

test('a Unity start copies the adapt component plugin of this launch, and only then counts plugin failures against it',async t=>{
  const s=setup(t),shadow=path.join(root,'shadow','Novel.exe'),plugin='runtime/unity-text/MeguLitUnityText.dll';
  const packPlugin=path.join(root,'adapt-native','higurashi','all','1-d','runtime','unity-text','MeguLitUnityText.dll');
  s.component.snapshot.native=new Map([[plugin,packPlugin]]);s.component.used=new Set();
  const session={pluginResponded:false,stop:async()=>{},exited(){}};
  let chosen;
  s.mock('../core/text-paths-launch.cjs','prepare',async options=>{chosen=options.unityPlugin('MeguLitUnityText.dll');return {path:'unity',exe:shadow,args:[],cwd:s.dir,env:{},session};});
  t.mock.method(readiness,'startProcess',async()=>({pid:41,exit:{code:1,signal:null}}));
  t.mock.method(readiness,'waitForVisibleGame',async()=>{throw Object.assign(Error('GAME_PROCESS_EXITED'),{exitedAt:Date.now()});});
  await assert.rejects(launch(s.db,s.game.id,s.runtime),/GAME_PROCESS_EXITED/);
  assert.equal(chosen,packPlugin);
  assert.deepEqual([...s.component.used],[plugin]);
});
