// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Keep the small [game,ref,ext?,type?] tuple for a unique text. Only collisions
// need more than one tuple. A null reference marks conflicting takes in one game.
const many=hit=>Array.isArray(hit?.[0]);
function pick(hit,game){
 if(!hit||game===null)return;
 if(many(hit))return game?hit.find(item=>item[0]===game):null;
 return !game||hit[0]===game?hit:undefined;
}
function put(lines,key,item){
 const old=lines[key];
 if(!old){lines[key]=item;return;}
 const rest=(many(old)?old:[old]).filter(([g])=>g!==item[0]&&g!=='runtime');
 lines[key]=rest.length?[...rest,item]:item;
}
function remove(lines,key,discard){
 const old=lines[key];
 if(!old)return;
 if(!many(old)){if(discard(old))delete lines[key];return;}
 const rest=old.filter(item=>!discard(item));
 if(rest.length)lines[key]=rest.length===1?rest[0]:rest;
 else delete lines[key];
}

// Count script references before looking for files. A missing second file or a
// silent occurrence still prevents the first take being used for every line.
function collect(){
 const spoken=new Map(),parts=new Map(),silent=new Set(),estimated=new Set();
 function note(map,key,ref){
  if(key)map.set(key,map.has(key)&&map.get(key)!==ref?null:ref);
 }
 return {
  spoken,silent,parts,
  say(key,ref,estimate=false){
   note(spoken,key,ref);
   if(estimate)estimated.add(key);
  },
  piece(key,ref){note(parts,key,ref);},
  *entries(){
   for(const [key,ref] of spoken)yield [key,silent.has(key)?null:ref,estimated.has(key)?'estimated':null];
   for(const [key,ref] of parts)if(!spoken.has(key))yield [key,ref,'piece'];
  }
 };
}
module.exports={pick,put,remove,collect};
