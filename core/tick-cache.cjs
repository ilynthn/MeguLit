// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (perf, docs/perf-baseline.md): answers that hold for the rest of the current task of the event loop. One home
   request judges every library game's work two or three times (store.games, game-metadata wanted/pending) and stats the same
   program, steam_appid.txt and exe-hashes.json for each: on Windows a stat costs ~70 µs, so a 2000-game library paid
   seconds. Within one synchronous run nothing of ours changes those files, and the next task (the next request) asks the
   disk again, so the answers are the same as before, only asked once. A caller that writes one of the files in the same task
   forgets it (forget). */
const fs=require('node:fs');
let buckets=null;
function bucket(name){
 if(!buckets){buckets=new Map();setImmediate(()=>{buckets=null;});}
 let map=buckets.get(name);if(!map){map=new Map();buckets.set(name,map);}return map;
}
function once(name,key,make){const map=bucket(name);if(map.has(key))return map.get(key);const value=make();map.set(key,value);return value;}
/* fs.Stats of a path, or null when it is missing or cannot be read (existsSync is false exactly then) */
function stat(file){file=String(file||'');if(!file)return null;return once('stat',file,()=>{try{return fs.statSync(file,{throwIfNoEntry:false})||null;}catch{return null;}});}
function forget(name,key){buckets?.get(name)?.delete(key);}
module.exports={once,stat,forget};
