// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 恶性 (Fate/stay night REMASTERED, a fan-translated copy): switching it to Japanese copied the translation
   group's backup of the Steam program and steam_api64.dll over the ones the player ran. From then on the game, and the
   game's own launcher, only started through Steam, where the player does not own it, so the game and its saves were out
   of reach. A MeguLit file switch (patch-swap, importing a Japanese release) never brings a program file (.exe / .dll)
   into the game folder that needs a licence the player's own program did not need: Steam's client library, Steam's DRM
   wrapper (SteamStub), SoftDenchi, DMM or DLsite (core/drm-wrap.cjs reads which). A translation that only patched a
   runnable program (WHITE ALBUM2, #1534) still switches. */
const fs=require('node:fs'),path=require('node:path');
const PROGRAM=/\.(?:exe|dll)$/i,STEAM_API=/^steam_api(?:64)?\.dll$/i;
const isProgram=file=>PROGRAM.test(String(file||''));
/* Valve's steam_api talks to the Steam client; a Steam emulator in its place has no Valve name in it and needs no Steam */
function steamClientLibrary(file){try{const b=fs.readFileSync(file);return b.includes(Buffer.from('Valve','latin1'))||b.includes(Buffer.from('Valve','utf16le'));}catch{return false;}}
/* the licence this program file needs to start: 'steam', 'softdenchi', 'dmm', 'dlsite', or '' for none */
function licence(file){
 const name=path.basename(String(file||''));
 if(STEAM_API.test(name))return steamClientLibrary(file)?'steam':'';
 if(!/\.exe$/i.test(name))return '';
 return require('./drm-wrap.cjs')._internal.contents(file)?.kind||'';
}
/* would putting `source` at `target` make the game need a licence it did not need? (target may not exist yet)
   A folder Steam itself installed (core/steam-owned.cjs) already starts through Steam: Steam's files belong there. */
function addsLicence(source,target){
 if(!isProgram(source))return false;
 const incoming=licence(source);if(!incoming)return false;
 let current='';try{if(fs.statSync(target).isFile())current=licence(target);}catch{}
 if(incoming===current)return false;
 return !(incoming==='steam'&&require('./steam-owned.cjs').steamOf(target)?.installed);
}
module.exports={isProgram,licence,addsLicence,steamClientLibrary};
