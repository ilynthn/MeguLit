// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 隐藏游戏原文 switched off (CLANNAD（CLANNAD） on Siglus, 智代アフター（智代After） on RealLive): the engine layer went on leaving
   the dialogue undrawn while the reader, told not to hide, did not draw it either: the text stood in neither. The control file of the
   engine (srcHide, core/hook-native.cjs sourceHideWanted) follows the same answer as the reader. Only the hide probe of the calibration
   still asks for a hidden line of its own.
   The settings go through configure(), as the window sends them; what is read is the control file the engine reads. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs');
const STATE={gameProcessId:424242,gameHwnd:'1',gameStarted:'1234567890123',bound:true};
const GAMES=[
 ['CLANNAD（CLANNAD）, Siglus, its own seed',()=>Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'})],
 ['智代アフター（智代After）, RealLive, its own seed, with the engine layer\'s hide turned on',()=>Profiles.profileFor({engine:'reallive',exeSha256:'0075c027058b0c2f68d486e730fb5fe7948f979452518cc13d28b2b860364f9a',user:{draw:{sourceHide:3}}})],
 /* the engine side has found this build's text layout; before that the original stays in sight (engine-body-ready.test.cjs) */
 ['Majiro, nobody calibrated it',()=>Profiles.profileFor({engine:'majiro',exe:'D:/g/Unknown.exe',layoutReady:'majiro',user:{draw:{sourceHide:3}}})]
];
function hookIn(t,profile){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-hide-switch-')),keep={TEMP:process.env.TEMP,TMP:process.env.TMP};
 process.env.TEMP=process.env.TMP=dir;
 const {HookNative}=require('../core/hook-native.cjs'),h=new HookNative({native:dir,hook:dir,logs:dir},()=>{},()=>{throw Error('native helper forbidden in replay');});
 clearInterval(h.timer);
 Object.assign(h,{profile,pid:424242,started:STATE.gameStarted,drawPid:424242,process:{},target:{pid:424242,started:STATE.gameStarted},trace(){},send(){},ownTextFn:()=>true});
 t.after(()=>{h.disposed=true;try{h.engineDraw?.stop();}catch{}for(const k of ['TEMP','TMP'])if(keep[k]===undefined)delete process.env[k];else process.env[k]=keep[k];fs.rmSync(dir,{recursive:true,force:true});});
 const file=path.join(dir,'MeguLit','draw','424242.txt');
 const mask=()=>{const d=h.engineDraw;if(d?.active)d.transport.flush(d.cfg);const text=fs.existsSync(file)?fs.readFileSync(file).subarray(2).toString('utf16le'):'';return Number(/srcHide=(\d+)/.exec(text)?.[1]||0);};
 const configure=(prefs={},extra={})=>h.configure({textRenderer:'compositor',hookProfile:'embed',hookHide:true,hookHideNames:true,bindEnabled:true,hookAutoStart:true,...prefs},{...STATE,...extra});
 return {h,mask,configure};
}
for(const [name,profile] of GAMES)test(name+': 隐藏游戏原文 off gives the game its dialogue and names back, on hides them again',t=>{
 const {h,mask,configure}=hookIn(t,profile());
 configure();const hidden=mask()&3;
 assert.equal(h.enabled,true);assert.ok(hidden&1,'the engine leaves the dialogue undrawn while MeguLit draws it');
 configure({hookHide:false});
 assert.equal(h.hidingWanted,false,'the reader is told not to hide');
 assert.equal(mask()&3,0,'so the engine draws its own dialogue and names');
 configure();
 assert.equal(mask()&3,hidden,'on again: hidden as before');
 configure({hookProfile:'read'});assert.equal(mask()&3,hidden,'the stream is still being found, the switch is on: hidden as before');
 configure({hookProfile:'read',hookHide:false});assert.equal(mask()&3,0,'read mode: the switch is off');
});
