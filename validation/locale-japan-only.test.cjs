// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 (a RealLive game with 日文区域 on stopped at 「This Game is Japan Only」): its program compares the locale, the time zone and
   the language of kernel32.dll with Japanese, and the last one follows Windows' UI language. Measured with Locale Emulator 2.5.0.1 and
   a program that prints the three: a profile without advanced redirection gives 0411 / Tokyo / 0409, with it 0411 / Tokyo / 0411.
   The helper below applies exactly that to the profile it is asked for; nothing is launched. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const readiness=require('../services/game-readiness.cjs'),dots=require('../core/glyph-dots.cjs'),paths=require('../core/text-paths-launch.cjs');
const {LocaleEmulator}=require('../core/locale-emulator.cjs');
const cp932=Buffer.from('93fa967b8cea94c557696e646f777394bb92e8','hex'),utf16=Buffer.from('日本語版Windows判定','utf16le');
const OLD='<?xml version="1.0" encoding="utf-8"?><LEConfig><Profiles><Profile Name="Run in Japanese" Guid="b56f4ea1-f9ac-418a-add7-653dc2302e91" MainMenu="false"><Parameter></Parameter><Location>ja-JP</Location><Timezone>Tokyo Standard Time</Timezone><RunAsAdmin>false</RunAsAdmin><RedirectRegistry>true</RedirectRegistry><IsAdvancedRedirection>false</IsAdvancedRedirection><RunWithSuspend>false</RunWithSuspend></Profile></Profiles></LEConfig>';
const helper=(dir,xml)=>{fs.mkdirSync(dir,{recursive:true});for(const n of ['LEProc.exe','LECommonLibrary.dll','LoaderDll.dll','LocaleEmulator.dll'])fs.writeFileSync(path.join(dir,n),'x');fs.writeFileSync(path.join(dir,'LEConfig.xml'),xml);};

function setup(t,says){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-japan-only-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const exe=path.join(root,'game.exe'),pe=Buffer.alloc(0x100);pe.write('MZ',0,'latin1');pe.writeUInt32LE(0x80,60);pe.writeUInt32LE(0x4550,0x80);pe.writeUInt16LE(0x14c,0x84);fs.writeFileSync(exe,Buffer.concat([pe,says]));
 const saved={start:readiness.startProcess,wait:readiness.waitForVisibleGame,early:dots.earlyLocale,font:paths.fontDot};
 t.after(()=>{readiness.startProcess=saved.start;readiness.waitForVisibleGame=saved.wait;dots.earlyLocale=saved.early;paths.fontDot=saved.font;});
 const own=path.join(root,'runtime','locale-emulator'),shown=[],profiles=[];let used=own;
 readiness.startProcess=async(file,args)=>{
  used=path.dirname(file);const xml=fs.readFileSync(path.join(used,'LEConfig.xml'),'utf8'),body=xml.split('<Profile ').find(p=>p.includes(`Guid="${args[1]}"`));
  assert.ok(body,'the profile exists in the helper that is started');const windowsJapanese=/<IsAdvancedRedirection>true</.test(body);profiles.push(windowsJapanese);
  shown.push(says.length&&!windowsJapanese?'This Game is Japan Only':'game');return {pid:9,exit:null};};
 readiness.waitForVisibleGame=async()=>({pid:7});dots.earlyLocale=()=>null;paths.fontDot=()=>null;
 const le=new LocaleEmulator(root);let dir=own;le.processes=async()=>[];
 le.status=async()=>({installed:true,dir,path:path.join(dir,'LEProc.exe'),profile:'b56f4ea1-f9ac-418a-add7-653dc2302e91'});
 return {le,exe,own,shown,profiles,root,use:d=>{dir=d;},used:()=>used};
}
for(const [name,says] of [['cp932',cp932],['UTF-16',utf16]])test(`a game that runs on Japanese Windows only starts with 日文区域 on (${name}, helper set up by an earlier version)`,async t=>{
 const s=setup(t,says);helper(s.own,OLD);
 await s.le.launch(s.exe);await s.le.launch(s.exe);assert.deepEqual(s.shown,['game','game']);
 assert.equal(fs.readFileSync(path.join(s.own,'LEConfig.xml'),'utf8').split('<Profile ').length-1,2,'the profile is added once, the first one stays');
});
test("the player's own Locale Emulator is left as it is; MeguLit's copy serves such a game",async t=>{
 const s=setup(t,cp932),theirs=path.join(s.root,'Locale Emulator');helper(theirs,OLD);helper(s.own,OLD);s.use(theirs);
 await s.le.launch(s.exe);assert.deepEqual(s.shown,['game']);assert.equal(s.used(),s.own);assert.equal(fs.readFileSync(path.join(theirs,'LEConfig.xml'),'utf8'),OLD);
});
test('every other game keeps the profile it has always had',async t=>{
 const s=setup(t,Buffer.alloc(0));helper(s.own,OLD);await s.le.launch(s.exe);
 assert.deepEqual(s.profiles,[false]);assert.equal(fs.readFileSync(path.join(s.own,'LEConfig.xml'),'utf8'),OLD);
});
