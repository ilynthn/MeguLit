// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The AudioClips of an unpacked Unity player (<game>_Data), for the voice catalog (services/game-voice.cjs).
   Resources.Load names a clip by its path, so the name comes from the ResourceManager in globalgamemanagers (path -> object),
   never from the clip's own m_Name, which several folders can share. An AudioClip is its name, format fields, then m_Resource
   {file, u64 offset, u64 size}: an FSB5 bank in a .resource file beside the assets.
   Only the object tables and the AudioClip headers are read. Clips in AssetBundles or in one packed data.unity3d are not listed. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const serialized=require('./unity-serialized.cjs'),fsb5=require('./fsb5.cjs'),kit=require('./kit.cjs');
const RESOURCE_MANAGER=147,AUDIO_CLIP=83;

function table(file,options){
 const head=serialized.parseHeader(kit.head(file,4096));
 if(!head||head.dataOffset<=0||head.dataOffset>512<<20)return null;
 return serialized.parse(kit.head(file,head.dataOffset),options);
}
// An aligned length-prefixed string at p: {value, next}, or null.
function text(b,p,max=1024){
 if(p+4>b.length)return null;
 const n=b.readUInt32LE(p);
 if(n>max||p+4+n>b.length)return null;
 return {value:b.toString('utf8',p+4,p+4+n),next:(p+4+n+3)&~3};
}
/* path -> {file, id} of everything Resources.Load can name */
function resources(data){
 const file=path.join(data,'globalgamemanagers'),t=table(file,{externals:true}),o=t?.objects.find(x=>x.type===RESOURCE_MANAGER);
 if(!o||!t.little||t.version<14)return null;
 const b=kit.readAt(file,o.offset,o.size),out=[];
 let p=4;
 for(let n=b.readUInt32LE(0);n>0;n--){
  const name=text(b,p);
  if(!name||name.next+12>b.length)return null;
  const from=b.readInt32LE(name.next),external=from>0?t.externals?.[from-1]:null;
  if(external)out.push({path:name.value,file:external,id:Number(b.readBigInt64LE(name.next+4))});
  p=name.next+12;
 }
 return out;
}
function clip(b){
 const name=text(b,0,512);
 if(!name)return null;
 // The fields between the name and m_Resource differ by Unity version; the .resource path is found by its own length prefix.
 for(let p=name.next+16;p<=name.next+48&&p+4<b.length;p+=4){
  const source=text(b,p,512);
  if(!source||!/\.resource$/i.test(source.value)||source.next+16>b.length)continue;
  return {source:path.posix.basename(source.value),offset:Number(b.readBigUInt64LE(source.next)),size:Number(b.readBigUInt64LE(source.next+8))};
 }
 return null;
}
function index(data){
 const wanted=new Map();
 for(const r of resources(data)||[]){
  const file=path.join(data,path.basename(r.file));
  if(!wanted.has(file))wanted.set(file,new Map());
  // One object can be reached by more than one path.
  const ids=wanted.get(file);
  ids.set(r.id,[...ids.get(r.id)||[],r.path]);
 }
 const out=[];
 for(const [file,ids] of wanted){
  const t=kit.isFile(file)&&table(file);
  if(!t||!t.little)continue;
  const fd=fs.openSync(file,'r'),b=Buffer.alloc(1024);
  try{
   for(const o of t.objects){
    if(o.type!==AUDIO_CLIP||!ids.has(o.id))continue;
    const c=clip(b.subarray(0,fs.readSync(fd,b,0,Math.min(o.size,b.length),o.offset)));
    if(c?.size>0)for(const name of ids.get(o.id))out.push({name,...c});
   }
  }finally{fs.closeSync(fd);}
 }
 return out;
}
/* The index is kept with MeguLit's other Unity voice indexes (naninovel-voice.cjs) until one of its files changes. */
function cached(data){
 const stamp=['globalgamemanagers','resources.assets'].map(n=>{try{const s=fs.statSync(path.join(data,n));return s.size+':'+s.mtimeMs;}catch{return '-';}});
 const key=crypto.createHash('sha256').update(path.resolve(data).toLowerCase()+'|'+stamp.join('|')+'|resources-1').digest('hex').slice(0,24);
 const file=path.join(os.tmpdir(),'megulit-unity-voice',key+'.json');
 try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
 const list=index(data);
 if(list.length)try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(list));}catch{}
 return list;
}
function audioDir(dir){
 const out=[];
 for(const n of kit.names(dir)){
  const data=path.join(dir,n);
  if(!/_Data$/i.test(n)||!kit.isFile(path.join(data,'globalgamemanagers')))continue;
  let list=[];
  try{list=cached(data);}catch{}
  for(const c of list)out.push({name:c.name+'.ogg',read:()=>{
   const bank=kit.readAt(path.join(data,c.source),c.offset,c.size);
   return bank.toString('latin1',0,4)==='FSB5'?fsb5.playable(bank,0):bank;
  }});
 }
 return out;
}
module.exports={audioDir,index,clip,resources};
