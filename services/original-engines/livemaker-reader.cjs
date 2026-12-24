// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const vf=require('./livemaker.cjs'),{readAt}=require('./file-key.cjs');
const script=n=>/\.lsb$/i.test(n);
function isArchive(file){
 const exe=/\.exe$/i.test(file),size=fs.statSync(file).size;
 if(size<6)return false;
 let offset=0;
 if(exe){
  const footer=readAt(file,size-6,6);
  if(footer.toString('latin1',4)!=='lv'||readAt(file,0,2).toString('latin1')!=='MZ')return false;
  offset=footer.readUInt32LE();
  if(offset<2||offset>size-12)return false;
 }
 const head=readAt(file,offset,6);
 return head.toString('latin1',0,2)==='vf'&&head.readUInt32LE(2)<256;
}
// A VF archive is a script source only when its directory lists a script. The game's own save (save.dat beside the exe) is a VF
// archive of screenshots and state, never read for text; taking it as a source refused the whole game over its entry names. An
// archive whose directory cannot be listed stays a source, so a broken game archive is still reported, not skipped.
function holdsScripts(file){
 try{return vf.archive(file,undefined,{names:true}).some(script);}catch{return true;}
}
function sources(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&/\.(lsb|dat|ext|exe)$/i.test(e.name))
  .map(e=>path.join(dir,e.name)).filter(f=>{
   if(script(f))return true;
   try{return isArchive(f)&&holdsScripts(f);}catch{return false;}
  }).sort();
}
function parse(bytes){
 const {lines,anchors,blocks}=vf.parse(bytes);
 const who=blocks.map(b=>b.nameLabel||'');
 return who.some(Boolean)?{lines,anchors,who}:{lines,anchors};
}
// Validate the entire set before exposing any scene. The common reader otherwise
// accepts one good scene and silently skips later failures. Never keep a VF fd open.
function entries(dir,deadline,decode){
 const out=[],names=new Set(),files=sources(dir);
 let left=vf.LIMITS.totalExpanded;
 function add(name,bytes){
  const key=name.normalize('NFC').toLowerCase();
  if(names.has(key))throw Error('LIVEMAKER_DUPLICATE_PATH');
  names.add(key);
  if((left-=bytes.length)<0||out.length>=vf.LIMITS.entries)throw Error('LIVEMAKER_SCRIPT_BUDGET');
  if(Date.now()>deadline)throw Error('BUDGET');
  out.push(decode(bytes,name));
 }
 for(const file of files){
  if(script(file)){
   const size=fs.statSync(file).size;
   if(size>vf.LIMITS.script||size>left)throw Error('LIVEMAKER_SCRIPT_BUDGET');
   add(path.basename(file),readAt(file,0,size));
  }else{
   const archive=vf.archive(file);
   try{for(const e of archive.entries)if(script(e.name))add(e.name,e.read());}
   finally{archive.close();}
  }
 }
 return out;
}
function scenes(dir,{deadline=Infinity}={}){
 return entries(dir,deadline,(bytes,name)=>{
  const parsed=parse(bytes);
  return {name,read:()=>bytes,parse:()=>parsed};
 });
}
function semanticScript(bytes,name){
 return require('./livemaker-rows.cjs').model(vf.parse(bytes,undefined,true),name);
}
function semanticScenes(dir){
 return entries(dir,Infinity,semanticScript).filter(m=>m.records.length);
}
function unsupported(dir){
 try{scenes(dir);}catch(e){return /^LIVEMAKER_[A-Z0-9_]+$/.test(e.message)?e.message:'';}
 return '';
}
module.exports={id:'livemaker',hint:'VF / LSB',sources,scenes,parse,unsupported,isArchive,
 semanticSources:sources,semanticScenes,semanticScript,semanticVersion:'lsb117-1',
 // External overlays are intentionally disabled until their precedence is known.
 archives:()=>[],test:()=>false};
