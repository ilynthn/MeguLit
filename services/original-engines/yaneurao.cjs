// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),kit=require('./kit.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const engine=require('./archive-scan.cjs').ENGINES.yaneurao;
const decoder=new TextDecoder('shift-jis',{fatal:true});
const magic='SCR\0',max=64<<20;

// Itufuru .scd (format facts from lifegpc/msg-tool). Only the signed
// container identifies this dialect. A yanepk/SQDARC entry by itself
// does not establish which script language it contains.
function unpack(buf,name){
 if(buf.length<32||buf.length>max||buf.toString('latin1',0,4)!==magic)return [];
 const count=buf.readUInt32LE(4),base=buf.readUInt32LE(8);
 if(!count||count>65536||base<16+16*count||base>=buf.length)return [];
 const index=kit.xor(buf.subarray(16,16+16*count),0xa5);
 const entries=[],names=new Set();
 for(let i=0;i<count;i++){
  const p=i*16,raw=index.subarray(p,p+12),nul=raw.indexOf(0);
  const from=base+index.readUInt32LE(p+12);
  if(from>=buf.length||i&&from<=entries[i-1].from)return [];
  let label;
  try{label=decoder.decode(nul<0?raw:raw.subarray(0,nul)).trim();}catch{return [];}
  if(!label||names.has(label))return [];
  names.add(label);
  entries.push({label,from});
 }
 const scenes=[];
 for(const [i,{label,from}] of entries.entries()){
  const end=entries[i+1]?.from??buf.length;
  const model=script(kit.xor(buf.subarray(from,end),0xa5),name+'/'+label);
  if(model?.records.length)scenes.push(model);
 }
 return scenes;
}

function script(b,name){
 const model={name,records:[],choices:[]};
 let options=[],start=0,after=-1;
 function flush(){
  if(options.length)addGroup(model,after,options);
  options=[];
 }
 for(let p=0,count=0;p<b.length;){
  if(p+4>b.length||++count>200000)return null;
  const at=p,op=b.readUInt16LE(p),n=b.readUInt16LE(p+2);
  p+=4;
  // The length includes a single trailing NUL. Unknown opcodes have no
  // proven width, so never resynchronize by looking for a string.
  if(n<3||p+n>b.length||b.subarray(p,p+n).indexOf(0)!==n-1)return null;
  const raw=b.subarray(p,p+n-1);
  p+=n;
  if(op!==0x1e)flush();
  if(op===1||op===0x13||op===0x27)continue; // file, background, sound (not necessarily a voice)
  if(op!==2&&op!==0x1e)return null;
  let text;
  try{text=decoder.decode(raw).replace(/\r\n/g,'\n');}catch{return null;}
  if(op===2&&!text.endsWith('\n'))return null;
  if(!text.trim())continue;
  if(op===2){
   // Only the final LF is framing. Embedded LFs are line breaks.
   after=add(model,at,'unknown','',{text:text.slice(0,-1),role:'body'}).index;
  }else{
   // Consecutive option instructions carry no documented jump operand.
   if(!options.length)start=at;
   options.push(add(model,start+'.'+options.length,'choice','',{text}));
  }
 }
 flush();
 return model;
}

const loose=dir=>kit.files(dir,{name:/\.scd$/i,magic,subs:['','script','data']}).filter(f=>kit.size(f)<=max);
function semanticScenes(dir){
 const packs=new Map();
 for(const s of engine.scenes(dir))if(/\.scd$/i.test(s.name))packs.set(s.name.toLowerCase(),s);
 for(const file of loose(dir)){
  const name=path.basename(file),size=kit.size(file);
  if(size>0&&size<=max)packs.set(name.toLowerCase(),{name,read:()=>kit.readAt(file,0,size)});
 }
 return Array.from(packs.values()).flatMap(s=>unpack(s.read(),s.name));
}
module.exports={semanticScenes,semanticSources:dir=>[...engine.sources(dir),...loose(dir)]};
