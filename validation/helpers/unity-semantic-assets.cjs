// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Minimal format-22 SerializedFile. Build type trees and records in different
// orders so consumers must follow references rather than object proximity.
const i32=v=>{const b=Buffer.alloc(4);b.writeInt32LE(v);return b;};
const i64=v=>{const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(v));return b;};
const pad=(size,n=4)=>Buffer.alloc((n-size%n)%n);
const fields={int:[4,i32],SInt64:[8,i64],UInt8:[1,v=>Buffer.from([v])],ReferencedObjectData:[-1,v=>v],string:[-1,s=>{
 const b=Buffer.from(s);
 return Buffer.concat([i32(b.length),b,pad(b.length)]);
}]};
const ptr={m_FileID:'int',m_PathID:'SInt64'};
const ref=(id,file=0)=>({m_FileID:file,m_PathID:id});

function encode(type,value){
 if(typeof type==='string')return fields[type][1](value);
 if(Array.isArray(type)){
  if(type[0]==='UInt8')return Buffer.concat([i32(value.length),Buffer.from(value),pad(value.length)]);
  return Buffer.concat([i32(value.length),...value.map(v=>encode(type[0],v))]);
 }
 return Buffer.concat(Object.entries(type).map(([key,t])=>encode(t,value[key])));
}
function typeTree(id,schema,managed){
 const strings=[],nodes=[];
 function intern(s){
  const start=strings.reduce((n,b)=>n+b.length,0);
  strings.push(Buffer.from(s+'\0'));
  return start;
 }
 function node(level,type,name,size=-1){
  const b=Buffer.alloc(32);
  b[2]=level;
  b[3]=Number(type==='Array');
  b.writeUInt32LE(intern(type),4);
  b.writeUInt32LE(intern(name),8);
  b.writeInt32LE(size,12);
  if(type==='vector')b.writeInt32LE(0x4000,20);
  nodes.push(b);
 }
 function walk(level,name,type){
  if(typeof type==='string')node(level,type,name,fields[type][0]);
  else if(Array.isArray(type)){
   node(level,'vector',name);
   node(level+1,'Array','Array');
   node(level+2,'int','size',4);
   walk(level+2,'data',type[0]);
  }else{
   node(level,type===ptr?'PPtr<Object>':name==='references'&&type.RefIds?'ManagedReferencesRegistry':'Record',name);
   for(const [key,t] of Object.entries(type))walk(level+1,key,t);
  }
 }
 walk(0,'Base',schema);
 const names=Buffer.concat(strings);
 const trailer=managed?[managed.class,managed.ns,managed.asm].map(s=>Buffer.from(s+'\0')):[i32(0)];
 return Buffer.concat([i32(id),Buffer.from([0,255,255]),Buffer.alloc(id===114?32:16),
  i32(nodes.length),i32(names.length),...nodes,names,...trailer]);
}
function serialized(types,objects,{stripped=false,references=[]}={}){
 const meta=Buffer.concat([Buffer.from('2022.3.17f1\0'),i32(19),Buffer.from([stripped?0:1]),i32(types.length),
  ...types.map(([id,s])=>stripped?Buffer.concat([i32(id),Buffer.from([0,255,255]),Buffer.alloc(id===114?32:16)]):typeTree(id,s)),
  i32(objects.length)]);
 const data=[],records=[];
 let offset=0;
 for(const [id,type,value] of objects){
  const body=encode(types[type][1],value);
  records.push(i64(id),i64(offset),i32(body.length),i32(type));
  data.push(body);
  offset+=body.length;
 }
 const registry=references.length&&!stripped?[i32(0),i32(0),i32(references.length),
  ...references.map(([type,schema])=>typeTree(-1,schema,type)),Buffer.from([0])]:[];
 const table=Buffer.concat([meta,pad(meta.length),...records,...registry]);
 const head=Buffer.alloc(48),start=48+table.length+pad(table.length,16).length;
 head.writeUInt32BE(22,8);
 head.writeUInt32BE(table.length,20);
 head.writeBigUInt64BE(BigInt(start+offset),24);
 head.writeBigUInt64BE(BigInt(start),32);
 return Buffer.concat([head,table,pad(table.length,16),...data]);
}
module.exports={ptr,ref,serialized,encode};
