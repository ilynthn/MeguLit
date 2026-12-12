// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const ser=require('./unity-serialized.cjs');
const {clean}=require('./voice-ref.cjs');
const fs=require('node:fs'),path=require('node:path');

// Two Unity players can share an install folder. Script records and object
// references belong to a specific player, even if the file names coincide.
function dataDirs(dir,exe){
 let names;try{names=fs.readdirSync(dir,{withFileTypes:true});}catch{return [];}
 const dirs=names.filter(e=>e.isDirectory()&&/_Data$/i.test(e.name)).map(e=>path.join(dir,e.name));
 if(!exe||dirs.length<2)return dirs;
 const own=path.parse(exe).name.toLowerCase()+'_data';
 return dirs.filter(d=>path.basename(d).toLowerCase()===own);
}

// A PPtr's path ID is scoped to its SerializedFile. Never resolve another
// file's object, an imprecise int64 or a duplicate ID as a nearby local one.
function localObjects(buf,parsed){
 const byId=new Map(),values=new Map();
 for(const obj of parsed.objects){
  if(!obj.id||!Number.isSafeInteger(obj.id))continue;
  byId.set(obj.id,byId.has(obj.id)?null:obj);
 }
 function object(ref,type){
  if(ref?.m_FileID!==0)return;
  const obj=byId.get(ref.m_PathID);
  if(obj?.type===type&&obj.offset>=0&&obj.offset+obj.size<=buf.length)return obj;
 }
 function read(ref,type=114){
  const obj=object(ref,type);
  if(!obj?.tree)return;
  if(!values.has(obj)){
   let value;
   try{value=ser.readValue(buf,obj,obj.offset,parsed.little);}catch{}
   values.set(obj,value);
  }
  return values.get(obj);
 }
 function clip(ref){
  // AudioClip (class 83) starts with a length-prefixed m_Name. No samples or
  // sound bank need to be decoded to associate an authored voice reference.
  const obj=object(ref,83);
  if(!obj||obj.size<4)return null;
  const len=parsed.little?buf.readUInt32LE(obj.offset):buf.readUInt32BE(obj.offset);
  if(!len||len>4096||len+4>obj.size)return null;
  return clean(buf.toString('utf8',obj.offset+4,obj.offset+4+len));
 }
 return {object,read,clip};
}
module.exports={localObjects,dataDirs};
