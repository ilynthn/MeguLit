// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MeguLitLaunch<bit>.exe opens a game with MeguLit's text DLL in place, or watches for it (core/glyph-dots.cjs, core/start-hold.cjs). 2027-01-02:
   Defender took it for a virus and removed it. A game never depends on it: without it, or where Windows refuses it or something ends it,
   the game is started the ordinary way and only its first line can show the original. */
const fs=require('node:fs'),path=require('node:path');
const PARTS=['MeguLitLaunch32.exe','MeguLitLaunch64.exe','MeguLitFont32.dll','MeguLitFont64.dll'];
/* the names of the files that are gone, never their folder */
function missing(root,bits=[32,64]){return PARTS.filter(name=>bits.includes(Number(/\d+/.exec(name)[0]))&&!fs.existsSync(path.join(root,'native',name)));}
/* How the launcher ended (native/fontprobe/Launch.cpp): 0, 2 and 3 let the game go on; 1, 4 and 5 started none. With any other code it was
   ended from outside before it let the game go on: a game it created stays suspended, without a window, for ever. */
const unfinished=exit=>!!exit&&Number.isInteger(exit.code)&&![0,2,3].includes(exit.code);
const lost=exit=>unfinished(exit)&&![1,4,5].includes(exit.code);
/* such a game is closed before the next start, or it stands in that one's way. rows: what waitForVisibleGame found of it */
function clear(rows,trace=()=>{},kill=process.kill){for(const {pid} of rows||[])try{kill(pid);trace('launch-helper-leftover-closed',{pid});}catch(error){trace('launch-helper-leftover-stays',{pid,error:error.code});}}
/* the player is told once a version */
function tell(root,version=require('../services/shared-adaptation.cjs').appVersion(root)){
 const file=path.join(root,'data','config','launch-helper-notice.json');
 try{if(JSON.parse(fs.readFileSync(file,'utf8')).version===version)return false;}catch{}
 try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify({version}));}catch{}
 return true;
}
module.exports={missing,unfinished,lost,clear,tell};
