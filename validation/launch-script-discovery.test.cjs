// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('a discovered game keeps its own folder and signature, refocuses and follows a changed script target',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'launch-discovery-'));
 const before=process.env.MEGULIT_ROOT,relay=process.env.MEGULIT_RELAY_BASE;
 let db;
 process.env.MEGULIT_ROOT=root;process.env.MEGULIT_RELAY_BASE='off';
 t.after(()=>{
  if(before===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=before;
  if(relay===undefined)delete process.env.MEGULIT_RELAY_BASE;else process.env.MEGULIT_RELAY_BASE=relay;
  db?.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5});
 });
 const script=path.join(root,'play.bat'),dir=path.join(root,'bin'),exe=path.join(dir,'game.exe'),other=path.join(dir,'other.exe');
 fs.mkdirSync(dir);fs.writeFileSync(script,'@echo off\r\nstart "" ".\\bin\\!GAME!.exe"\r\n');
 fs.writeFileSync(exe,'game');fs.writeFileSync(other,'another game');
 const bridge=require('../services/bridge.cjs');db=require('../services/store.cjs').openStore(root);
 const {id}=await bridge.dispatch({action:'save_game',title:'Game',executable:script});
 const LS=require('../services/launch-script.cjs'),processes=require('../services/game-process.cjs');
 const ready=require('../services/game-readiness.cjs'),signature=require('../services/library.cjs').signature;
 t.mock.method(require('../core/library-mode.cjs'),'libraryOnly',()=>false);
 t.mock.method(require('../core/windows-features.cjs'),'watch',()=>({stop(){},found:[]}));
 t.mock.method(require('../services/background-games.cjs'),'unmute',async()=>{});
 let target=exe,running='',starts=0,scans=0;
 const child={pid:101,exit:null},game={pid:202,ppid:101,visible:true};
 t.mock.method(ready,'startProcess',async file=>{assert.equal(file,script);starts++;running=target;return child;});
 t.mock.method(processes,'gameProcess',async(_,file)=>running===file?'focused':'absent');
 t.mock.method(processes,'gameProcesses',async(_,file)=>running===file?[game]:[]);
 const discover=LS.discover;
 t.mock.method(LS,'discover',(plan,opts)=>discover(plan,{...opts,list:async()=>{scans++;return [{...game,exe:running}];}}));
 const read=()=>JSON.parse(db.prepare('SELECT original FROM games WHERE id=?').get(id).original).library;
 assert.equal(read().exe,script);
 assert.equal((await bridge.launch(db,id)).action,'launched');
 assert.equal(read().exe,exe);assert.equal(read().launchScript,script);
 await t.test('game identity after discovery',()=>{
  assert.equal(read().dir,dir);assert.deepEqual(read().executableSignature,signature(exe));
 });
 await t.test('the next click focuses the open game without starting the script twice',async()=>{
  assert.equal((await bridge.launch(db,id)).action,'focused');assert.equal(starts,1);
 });
 running='';
 assert.equal((await bridge.launch(db,id)).action,'launched');
 assert.equal(starts,2);assert.equal(scans,1,'the same program is recognized directly');
 running='';target=other;
 // Only the process which the script actually starts identifies the new edition.
 const runtime={launchChoice:{mode:'learn',languages:['en','fr'],id,inventory:{current:'ja'}},prepareGame(){}};
 t.mock.method(require('../services/launch-language.cjs'),'query',async ctx=>{
  assert.equal(read().exe,other);
  return {current:'en',languages:[],scriptLanguages:['en'],edition:'rpgmaker:'+'1'.repeat(64)};
 });
 assert.equal((await bridge.launch(db,id,runtime)).action,'launched');
 assert.equal(runtime.launchChoice.inventory.current,'en');
 assert.equal(read().exe,other);assert.deepEqual(read().executableSignature,signature(other));
 assert.equal(starts,3,'a changed target is discovered without rerunning the script');
});
