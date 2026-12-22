// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 a web game nobody calibrated reads its line from the page (source.textPath, core/profiles/engines/rpgmaker.cjs and
   tyrano.cjs `uncalibrated`) whether the library row names its engine or not. With the engine field empty, the game's profile took
   the engine the folder shows (services/reader.cjs applyGameProfile), but the launch (core/text-paths-launch.cjs prepare) looked only
   at the library's name: no web path was prepared, the page never reported, and the game was left to the picture reader. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-web-unnamed-'));
process.env.MEGULIT_WORK=process.env.MEGULIT_ROOT=root;
process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const L=require('../core/text-paths-launch.cjs'),{Reader}=require('../services/reader.cjs'),{HookNative}=require('../core/hook-native.cjs');

/* the files that make a folder an RPG Maker MV game / an NW.js TyranoScript game (services/original-engines/registry.cjs) */
const GAMES={
 rpgmaker:{exe:'Game.exe',files:['Game.exe','nw.dll','icudtl.dat','package.json','www/index.html','www/js/rpg_core.js','www/js/main.js','www/data/System.json']},
 tyrano:{exe:'shioyume.exe',files:['shioyume.exe','nw.dll','icudtl.dat','package.json','index.html','data/scenario/first.ks','tyrano/tyrano.base.js','tyrano/libs.js']}};
function game(engine){const dir=fs.mkdtempSync(path.join(root,engine+'-'));for(const f of GAMES[engine].files){fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.writeFileSync(path.join(dir,f),'');}return path.join(dir,GAMES[engine].exe);}
/* the profile the game runs with: services/reader.cjs applyGameProfile, as the library launch calls it */
function profileOf(exe,library){
 const hook=Object.assign(Object.create(HookNative.prototype),{profile:null,target:{pid:21,started:'22'},state:{},emit:()=>{},trace:()=>{},notify:()=>{},drawSync:()=>{}});
 const fake={root,gamePid:21,gameExe:exe,gal:{state:{gameStarted:'22'},hooks:hook,setGameProfile:(p,input)=>{hook.profile=p;hook.profileInput=input;}}};
 Reader.prototype.applyGameProfile.call(fake,exe,{original:JSON.stringify({library})});return hook.profile;
}

for(const engine of Object.keys(GAMES))for(const [named,library] of [['no engine in the library',{engine:''}],['the engine named, no seed',{engine:engine==='rpgmaker'?'RPG Maker MV/MZ':'TyranoScript'}]])
 test(`${engine}, ${named}: the game runs on the uncalibrated layer and its launch takes the web path`,async t=>{
  const exe=game(engine),profile=profileOf(exe,library);
  assert.equal(profile?.engine,engine);
  assert.match(profile.layers,/engine-uncalibrated/,'the layer for a game nobody calibrated');
  assert.equal(profile.source?.textPath,true,'the page reads the line');
  const prepared=await L.prepare({root:fs.mkdtempSync(path.join(root,'app-')),exe,profile:library,title:'',enabled:false});
  t.after(()=>prepared?.session.stop());
  assert.equal(prepared?.path,'web','the web path is prepared without the owner switch');
  assert.ok(prepared.args.every(a=>/^--remote-(?:debugging-port=\d+|debugging-address=127\.0\.0\.1|allow-origins=http:\/\/127\.0\.0\.1:\d+)$/.test(a)),'only Chromium\'s loopback debugging switches');
 });

test('an NW.js game of no engine MeguLit knows is not given the web path by this',async t=>{
 const dir=fs.mkdtempSync(path.join(root,'other-'));for(const f of ['game.exe','nw.dll','icudtl.dat','package.json','index.html'])fs.writeFileSync(path.join(dir,f),'');
 assert.equal(await L.prepare({root:fs.mkdtempSync(path.join(root,'app-')),exe:path.join(dir,'game.exe'),profile:{engine:''},title:'',enabled:false}),null);
});
