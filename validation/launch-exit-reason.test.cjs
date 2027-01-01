// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 (Fate/stay night REMASTERED, game-launch.log): the program quit by itself (no 3D acceleration), and the player was told to log in to Steam, for
   a .bind section in the program alone. The real launch of the bridge, the real plan of core/drm-wrap.cjs, program files made here */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const drm=require('../core/drm-wrap.cjs'),owned=require('../core/steam-owned.cjs'),plan=drm.plan,learningLaunch=require('./helpers/learning-launch.cjs');
/* two sections, .text at 1000h and .bind at 2000h; `entry` is where the program starts */
function program(entry){
 const b=Buffer.alloc(300000),opt=240,at=0x40+24+opt;b.write('MZ',0,'latin1');b.writeUInt32LE(0x40,0x3c);b.write('PE\0\0',0x40,'latin1');
 b.writeUInt16LE(0x8664,0x44);b.writeUInt16LE(2,0x46);b.writeUInt16LE(opt,0x54);b.writeUInt16LE(0x20b,0x58);b.writeUInt32LE(entry,0x40+40);
 ['.text','.bind'].forEach((name,i)=>{const o=at+i*40;b.write(name,o,'latin1');b.writeUInt32LE(0x1000,o+8);b.writeUInt32LE(0x1000*(i+1),o+12);b.writeUInt32LE(0x1000,o+16);});
 return b;
}
async function quits(t,{entry,files={},steam=null}){
 const f=learningLaunch(t);f.mock('core/drm-wrap','plan',plan);fs.writeFileSync(f.exe,program(entry));for(const [n,v] of Object.entries(files))fs.writeFileSync(path.join(f.dir,n),v);
 if(steam)f.mock('core/steam-owned','steamOf',()=>steam);else owned._internal.cache.clear();
 f.wait.mock.mockImplementation(async()=>{throw Error('GAME_PROCESS_EXITED');});
 assert.equal(drm.plan(f.exe)?.kind,'steam','the .bind section is seen');
 return f.run(false).then(()=>'',e=>e.message);
}
test('a game that quits by itself, with nothing of Steam but a leftover section: the plain reason',async t=>{
 assert.equal(await quits(t,{entry:0x1100}),'GAME_PROCESS_EXITED');
});
test('the wrapper is there and a stand-in for Steam beside it: the plain reason',async t=>{
 assert.equal(await quits(t,{entry:0x2100,files:{'steam_emu.ini':'[Settings]\n'}}),'GAME_PROCESS_EXITED');
});
test('a program behind the Steam wrapper, or a game Steam installed: still sent to Steam',async t=>{
 assert.equal(await quits(t,{entry:0x2100}),'GAME_STEAM_REQUIRED');
 t.mock.restoreAll();
 assert.equal(await quits(t,{entry:0x1100,steam:{appid:'1',installed:true,steamapps:''}}),'GAME_STEAM_REQUIRED');
});
test('the plain reason is worded in Chinese, English and Japanese',()=>{
 const words=fs.readFileSync(path.join(__dirname,'..','web','launch-feedback.js'),'utf8').match(/GAME_PROCESS_EXITED:\[([^\]]*)\]/)?.[1]||'';
 assert.equal(words.match(/'[^']+'|"[^"]+"|`[^`]+`/g)?.length,3,words);assert.doesNotMatch(words,/Steam/);
});
