// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 (a RealLive game with 日文区域 on stopped at 「This Game is Japan Only」): its program compares the locale, the language of
   Windows' kernel32.dll and the name of the time zone with Japanese. Locale Emulator answers the first; the other two need the early
   launcher with MEGULIT_JAPANESE_WINDOWS (what that does to a real program: native/fontprobe/selftest/run-japan.cmd).
   Here a made-up Windows starts the programs: `shown` is what the player sees, in order. Nothing is launched. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const readiness=require('../services/game-readiness.cjs'),paths=require('../core/text-paths-launch.cjs');
const {LocaleEmulator}=require('../core/locale-emulator.cjs');
const cp932=Buffer.from('93fa967b8cea94c557696e646f777394bb92e8','hex'),utf16=Buffer.from('日本語版Windows判定','utf16le');
const BOX='This Game is Japan Only',PROFILE='b56f4ea1-f9ac-418a-add7-653dc2302e91';

function setup(t,{says=Buffer.alloc(0),checks=true,launcher=true,starts=null,launcherExit=0}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-japan-only-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const pe=Buffer.alloc(0x100);pe.write('MZ',0,'latin1');pe.writeUInt32LE(0x80,60);pe.writeUInt32LE(0x4550,0x80);pe.writeUInt16LE(0x14c,0x84);
 const game=path.join(root,'game.exe'),exe=starts?path.join(root,'start.exe'):game;fs.writeFileSync(game,Buffer.concat([pe,says]));if(starts)fs.writeFileSync(exe,pe);
 const dir=path.join(root,'runtime','locale-emulator');fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(path.join(root,'native'));
 for(const n of ['LEProc.exe','LECommonLibrary.dll','LoaderDll.dll','LocaleEmulator.dll'])fs.writeFileSync(path.join(dir,n),'x');
 fs.writeFileSync(path.join(dir,'LEConfig.xml'),`<?xml version="1.0"?><LEConfig><Profiles><Profile Name="j" Guid="${PROFILE}" MainMenu="false"><Location>ja-JP</Location></Profile></Profiles></LEConfig>`);
 if(launcher)for(const n of ['MeguLitLaunch32.exe','MeguLitFont32.dll'])fs.writeFileSync(path.join(root,'native',n),'x');
 const mode=process.env.MEGULIT_GLYPH_MODE;delete process.env.MEGULIT_GLYPH_MODE;
 const saved={start:readiness.startProcess,font:paths.fontDot};t.after(()=>{readiness.startProcess=saved.start;paths.fontDot=saved.font;if(mode!==undefined)process.env.MEGULIT_GLYPH_MODE=mode;});
 const shown=[],helpers=[],running=new Map();let next=100;
 readiness.startProcess=async(file,args,cwd,code,spawn,env)=>{
  const early=path.basename(file)==='MeguLitLaunch32.exe',wanted=early?args[1]:args[2],answers=early&&env?.MEGULIT_JAPANESE_WINDOWS;helpers.push({file:path.basename(file),args,env});
  if(early&&launcherExit)return {pid:9,exit:{code:launcherExit,signal:null}};
  if(answers&&env.MEGULIT_LAUNCH_REPLACE)running.delete(Number(env.MEGULIT_LAUNCH_REPLACE));
  const program=wanted===exe?game:wanted,refused=checks&&!answers;shown.push(refused?BOX:'game');
  const pid=next++;running.set(pid,{pid,exe:program,visible:true,japaneseOnly:refused,started:String(pid)});return {pid:9,exit:{code:0,signal:null}};};
 paths.fontDot=()=>null;
 const le=new LocaleEmulator(root);le.processes=async wanted=>[...running.values()].filter(p=>p.exe===wanted);
 return {le,exe,game,shown,helpers,running,root};
}
for(const [name,says] of [['cp932',cp932],['UTF-16',utf16]])test(`a program made for Japanese Windows only starts without its message (${name})`,async t=>{
 const s=setup(t,{says});const result=await s.le.launch(s.exe);
 assert.deepEqual(s.shown,['game']);assert.ok(s.running.has(result.gamePid));
 assert.equal(s.helpers[0].env.MEGULIT_GLYPH_MODE,undefined,'文字显示 is not changed by it');
});
test('in 只玩 mode it starts too, and nothing but the two answers goes into the program',async t=>{
 const s=setup(t,{says:cp932});await s.le.launch(s.exe,{playOnly:true});
 assert.deepEqual(s.shown,['game']);assert.equal(s.helpers[0].env.MEGULIT_JAPANESE_WINDOWS,'only');
});
test('a packed program shows the message once; it is closed, the game starts, and later starts go straight to the game',async t=>{
 const s=setup(t);const result=await s.le.launch(s.exe);
 assert.deepEqual(s.shown,[BOX,'game']);assert.deepEqual([...s.running.keys()],[result.gamePid],'only the game is left running');
 s.running.clear();await s.le.launch(s.exe);assert.deepEqual(s.shown,[BOX,'game','game']);
});
test("the message of a game its own start program opened is answered the same way",async t=>{
 const s=setup(t,{starts:true});const result=await s.le.launch(s.exe,{alsoExe:s.game});
 assert.deepEqual(s.shown,[BOX,'game']);assert.equal(s.running.get(result.gamePid).exe,s.game);
});
test('the player says no to the administrator question: that is said, and nothing asks again',async t=>{
 const s=setup(t,{says:cp932,launcherExit:4});await assert.rejects(s.le.launch(s.exe),/GAME_ELEVATION_CANCELLED/);assert.equal(s.helpers.length,1);
});
test('a message that cannot be closed stays with the player; no second copy joins it',async t=>{
 const s=setup(t,{launcherExit:5});const result=await s.le.launch(s.exe);
 assert.deepEqual(s.shown,[BOX]);assert.deepEqual([...s.running.keys()],[result.gamePid]);
});
test('without the launcher files the game is still started once through the helper',async t=>{
 const s=setup(t,{says:cp932,launcher:false});const result=await s.le.launch(s.exe);assert.ok(s.running.has(result.gamePid));assert.ok(s.shown.length<=1);
});
test('every other game starts exactly as before',async t=>{
 const s=setup(t,{checks:false});await s.le.launch(s.exe);
 assert.deepEqual(s.helpers.map(h=>[h.file,h.args]),[['LEProc.exe',['-runas',PROFILE,s.exe]]]);assert.equal(fs.existsSync(path.join(s.root,'data')),false);
});
for(const shell of [false,true])test(`with 日文区域 off the message is answered too, for this launch (${shell?'Windows start':'plain start'})`,async t=>{
 const s=require('./helpers/learning-launch.cjs')(t,{library:{localeMode:'off'}});s.wait.mock.restore();const box={pid:42,visible:true,japaneseOnly:true,started:'1'};let table=[box];
 s.mock('services/game-process','gameProcesses',async()=>table);s.mock('services/game-process','shellOpen',async()=>{});if(shell)s.mock('services/locale-launch','requiresAdministrator',()=>true);
 const calls=[],bound=[],runtime={bindGeneration:0,prepareGame(){this.bindGeneration++;},bindLaunched(pid){bound.push(pid);},reader:null,
  library:()=>({locale:{async launch(exe,options){calls.push([exe,options.replace]);table=[{pid:43,visible:true,japaneseOnly:false,started:'2'}];return {gamePid:43,started:'2'};}}})};
 const result=await s.run(false,runtime);assert.equal(result.action,'launched');assert.deepEqual(calls,[[s.exe,42]]);assert.deepEqual(bound,[43]);
});
