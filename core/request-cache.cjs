// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (perf, docs/perf-baseline.md): answers shared within one synchronous computation that asks for many games at once.
   One home request judges every library game's work two or three times (store.games, game-metadata wanted/pending) and stats
   the same program, steam_appid.txt and exe-hashes.json for each: on Windows a stat costs ~70 µs, so a 2000-game library paid
   seconds. within(fn) runs fn with a scope in which stat() and once() keep their answers; the scope ends when fn returns, and
   outside a scope nothing is kept (every other caller, sync or async, asks the disk each time, as before). fn is synchronous:
   nothing else can run, and so nothing can change the files, while it computes. Scopes nest: an inner within() uses the
   outer one. A caller that writes one of the files inside a scope forgets it (forget). */
const fs=require('node:fs');
let scope=null;
function within(fn){
 if(scope)return fn();
 scope=new Map();
 try{return fn();}finally{scope=null;}
}
function bucket(name){let map=scope.get(name);if(!map){map=new Map();scope.set(name,map);}return map;}
function once(name,key,make){if(!scope)return make();const map=bucket(name);if(map.has(key))return map.get(key);const value=make();map.set(key,value);return value;}
/* fs.Stats of a path, or null when it is missing or cannot be read (existsSync is false exactly then) */
function statNow(file){if(!file)return null;try{return fs.statSync(file,{throwIfNoEntry:false})||null;}catch{return null;}}
function stat(file){file=String(file||'');return once('stat',file,()=>statNow(file));}
function forget(name,key){scope?.get(name)?.delete(key);}
module.exports={within,once,stat,forget};
