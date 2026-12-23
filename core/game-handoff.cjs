// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A game whose program on record only starts the real one and ends (2026-12-23, a 32-bit Ren'Py game: the root program ends with
   code 0 within 0.1 s, the game is lib\windows-i686\<name>.exe). The program it started is the game's process; the work stays the
   library record's. Any engine: decided from the process list, never from a name or an engine.
   data/config/game-handoffs.json keeps {started program: program on record}, so the process is still that work's when MeguLit is
   opened again while the game runs, or when the game was started by a double click later. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const fold=file=>path.resolve(String(file||'')).toLowerCase();
const inside=(file,dir)=>fold(file).startsWith(fold(dir).replace(/[\\/]+$/,'')+path.sep);
/* the clocks behind Date.now() and a process's start time differ by up to one timer tick */
const TICK=50;

/* The programs this start led to, among all processes (services/game-process.cjs processList): in the game's folder, started
   after `since`, and descended from `lineage` (the pid MeguLit started, and every descendant seen so far). Where the parent is
   gone, nobody can say who started it: such a process is returned with sure:false and counts only once it shows a window. A
   process whose parent is another living program was started by that one. */
function candidates(list,{dir,since,lineage,skip=()=>false}){
 const alive=new Set(list.map(p=>p.pid)),fresh=list.filter(p=>p.started>=since-TICK);
 for(let grew=true;grew;){grew=false;for(const p of fresh)if(lineage.has(p.ppid)&&!lineage.has(p.pid)){lineage.add(p.pid);grew=true;}}
 return fresh.filter(p=>p.image&&inside(p.image,dir)&&!skip(path.basename(p.image))&&(lineage.has(p.pid)||!alive.has(p.ppid)))
  .map(p=>({pid:p.pid,image:p.image,sure:lineage.has(p.pid)}));
}
/* The launch wait's second question. `own` are the processes of the program on record; while there are any, or the start did not
   end cleanly without a window, the answer is theirs unchanged. list() = all processes, query(exe) = one program's processes with
   their windows, found(exe) is called when the program that is the game becomes known or changes. */
function follower({exe,dir=path.dirname(exe),pid,exit,since,list,query,skip,found=()=>{},trace=()=>{}}){
 const lineage=new Set([pid]);let windowSeen=false,program='';
 const follow=async own=>{
  for(const p of own){lineage.add(p.pid);if(p.visible)windowSeen=true;}
  const ended=exit();
  if(own.length||windowSeen||!ended||ended.code!==0||ended.signal)return own;
  let all;try{all=await list();}catch(error){trace('handoff-list-failed',{error:error.message});return own;}
  const wanted=candidates(all,{dir,since,lineage,skip}),rows=[];
  for(const image of new Set(wanted.map(p=>p.image)))for(const row of await query(image)){
   const p=wanted.find(p=>p.pid===row.pid);if(p&&(p.sure||row.visible))rows.push({...row,image});}
  if(!rows.length)return own;
  const game=rows.find(p=>p.visible&&p.image===program)||rows.find(p=>p.visible)||rows.find(p=>p.image===program)||rows[0];
  if(game.image!==program){program=game.image;trace('game-handoff',{exe:path.basename(program),pid:game.pid});found(program);}
  return [game,...rows.filter(p=>p!==game)].map(({image,...row})=>row);
 };
 follow.followed=()=>program;
 return follow;
}

const store=root=>path.join(root||require('./layout.cjs').root,'data','config','game-handoffs.json');
const cache=new Map();
function records(root){const file=store(root);let stamp='';try{const s=fs.statSync(file);stamp=s.mtimeMs+'|'+s.size;}catch{return {};}
 const kept=cache.get(file);if(kept?.stamp===stamp)return kept.value;let value={};try{value=JSON.parse(fs.readFileSync(file,'utf8'))||{};}catch{}
 cache.set(file,{stamp,value});return value;}
function write(root,value){const file=store(root),temporary=file+'.'+process.pid+'.tmp';cache.delete(file);
 fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(temporary,JSON.stringify(value,null,1));fs.renameSync(temporary,file);}
function remember(root,program,record){const all=records(root),key=fold(program);if(all[key]&&fold(all[key].record)===fold(record))return;
 const next={};for(const [k,v] of Object.entries(all))if(k!==key&&fs.existsSync(v.program)&&fs.existsSync(v.record))next[k]=v;
 next[key]={program,record};write(root,next);}
/* the program is a library entry of its own now: started by itself, it is itself */
function forget(root,program){const all=records(root),key=fold(program);if(!all[key])return;const {[key]:_,...rest}=all;write(root,rest);}
/* the program on record a running program belongs to, '' when it is nobody's */
function recordOf(root,program){if(!program)return '';const hit=records(root)[fold(program)];return hit&&fs.existsSync(hit.record)?hit.record:'';}
/* the programs a program on record was seen to start */
function programsOf(root,record){return Object.values(records(root)).filter(v=>fold(v.record)===fold(record)&&fs.existsSync(v.program)).map(v=>v.program);}
/* per-game settings are kept by the SHA-256 of the program: the started one can be the same file in every game of an engine */
const hashes=new Map();
function recordHash(root,program){const record=recordOf(root,program);if(!record)return '';
 try{const s=fs.statSync(record),key=fold(record)+'|'+s.mtimeMs+'|'+s.size;if(!hashes.has(key))hashes.set(key,crypto.createHash('sha256').update(fs.readFileSync(record)).digest('hex'));return hashes.get(key);}catch{return '';}}
module.exports={candidates,follower,remember,forget,recordOf,programsOf,recordHash};
