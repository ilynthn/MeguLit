// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (perf, docs/perf-baseline.md): the parsed entries of jmdict.json (68 MB). Two indexes are built from it, the
   lookup index of core/learning-native.cjs and the reading index of core/reading.cjs, both during the first tokenize; each
   parsed the whole file on its own (about 1.3 s and 300 MB of heap each, on the service's main thread). The file is now
   parsed once and the entries are handed to both; they are kept a minute after a load (while the file's size and time stay
   the same) so the second index built right after the first finds them, then only the indexes hold what they need. Callers
   read the entries and never change them. */
const fs=require('node:fs');
const KEEP_MS=60000;
const recent=new Map();
function kept(file){
 const st=fs.statSync(file),stamp=st.size+'|'+st.mtimeMs,hit=recent.get(file);
 return {size:st.size,stamp,entries:hit?.stamp===stamp?hit.entries:null};
}
function keep(file,stamp,list){
 clearTimeout(recent.get(file)?.timer);
 const timer=setTimeout(()=>recent.delete(file),KEEP_MS);timer.unref?.();
 recent.set(file,{entries:list,stamp,timer});return list;
}
function entries(file){const at=kept(file);return at.entries||keep(file,at.stamp,JSON.parse(fs.readFileSync(file,'utf8')));}

/* 2026-12-26 (a game's first start: the service thread was busy with the dictionary for seconds and a line shown meanwhile waited): the
   same list, made a piece at a time. breath() lets the thread do its other work once SLICE_MS have gone by; a small file never waits */
const SLICE_MS=12,PIECE=200000,SMALL=4<<20,NEXT='},{"id":';/* a quote inside a JSON string is escaped: NEXT is never part of one */
function breather(){let since=performance.now();return ()=>performance.now()-since<SLICE_MS?null:new Promise(r=>setImmediate(()=>{since=performance.now();r();}));}
async function entriesInPieces(file,breath=breather()){
 const at=kept(file);if(at.entries)return at.entries;if(at.size<SMALL)return entries(file);
 const text=await fs.promises.readFile(file,'utf8');let list=[];
 try{
  if(!text.startsWith('['))throw Error('not a list');
  for(let from=1;;){
   const cut=text.indexOf(NEXT,from+PIECE),last=cut<0;
   for(const entry of JSON.parse(last?'['+text.slice(from):'['+text.slice(from,cut+1)+']'))list.push(entry);
   if(last)break;from=cut+2;const wait=breath();if(wait)await wait;
  }
 }catch{list=JSON.parse(text);}
 return kept(file).entries||keep(file,at.stamp,list);
}
module.exports={entries,entriesInPieces,breather};
