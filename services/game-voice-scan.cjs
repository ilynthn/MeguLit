// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* One game's voice index, built in a process of its own (game-voice.cjs). Argument: {root, start, rest}. With rest it stops after
   every short stretch of work for as long as that took, so the disk is left to the game being played again and again. The readers
   of every engine go through node:fs, so the pauses are taken there. */
const fs=require('node:fs');
const {root,start,rest}=JSON.parse(process.argv[2]);
if(rest){
 const WORK=15,cell=new Int32Array(new SharedArrayBuffer(4));
 let since=performance.now();
 for(const name of ['openSync','readSync','readFileSync','statSync','readdirSync']){
  const run=fs[name];
  fs[name]=Object.assign(function(...args){
   const result=run.apply(this,args),busy=performance.now()-since;
   if(busy>=WORK){Atomics.wait(cell,0,0,Math.min(busy,1000));since=performance.now();}
   return result;
  },run);
 }
}
let message={};
try{
 const gv=require('./game-voice.cjs'),g=gv.gameDir(start,1);
 if(g)message={g,r:gv.scan(root,g.dir,{engine:g.engine})};
}catch(e){message={error:String(e?.message||e)};}
process.send(message,()=>process.exit(0));
