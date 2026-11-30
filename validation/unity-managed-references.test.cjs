// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,readValue}=require('../services/original-engines/unity-serialized.cjs');
const cat=(...b)=>Buffer.concat(b);
const int=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const long=n=>{const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(n));return b;};
const z=s=>Buffer.from(s+'\0');
const aligned=b=>cat(b,Buffer.alloc((4-b.length%4)%4));
const string=s=>aligned(cat(int(Buffer.byteLength(s)),Buffer.from(s)));
function tree(fields){
 const names=[],nodes=[];let offset=0;
 function add(s){const pos=offset,b=z(s);names.push(b);offset+=b.length;return pos;}
 for(const [level,type,name,size=-1] of fields){
  const b=Buffer.alloc(32);b[2]=level;b.writeInt32LE(add(type),4);b.writeInt32LE(add(name),8);b.writeInt32LE(size,12);nodes.push(b);
 }
 return cat(int(nodes.length),int(offset),...nodes,...names);
}
function fixture(){
 const registry=[[1,'ManagedReferencesRegistry','references'],[2,'int','version',4],[2,'vector','RefIds'],[3,'Array','Array'],[4,'int','size',4],[4,'ReferencedObject','data'],[5,'SInt64','rid',8],[5,'ReferencedManagedType','type'],[6,'string','class'],[6,'string','ns'],[6,'string','asm'],[5,'ReferencedObjectData','data']];
 const header=Buffer.alloc(48);header.writeUInt32BE(22,8);
 const type=(id,script,hash,body)=>cat(int(id),Buffer.from([0,script&255,(script>>8)&255]),Buffer.alloc(hash),tree(body));
 const host=type(114,-1,32,[[0,'MonoBehaviour','Base'],...registry]);
 const ref=(cls,body)=>cat(type(-1,0,32,[[0,cls,'Base'],...body]),z(cls),z('Scenario'),z('Game'));
 const line=ref('CommandLine',[[1,'managedReference','command'],[2,'SInt64','rid',8],...registry]);
 const print=ref('Print',[[1,'string','text']]);
 const entry=(rid,cls,data)=>cat(long(rid),string(cls),string('Scenario'),string('Game'),data);
 const data=cat(int(2),int(2),entry(10,'CommandLine',long(12)),entry(12,'Print',string('選ぶ')));
 const meta=cat(aligned(cat(z('2022.3'),int(19),Buffer.from([1]),int(1),host,int(0),int(1))),long(1),long(0),int(data.length),int(0),int(0),int(0),int(2),line,print,z(''));
 header.writeUInt32BE(meta.length,20);
 const start=48+aligned(meta).length;header.writeBigUInt64BE(BigInt(start),32);header.writeBigUInt64BE(BigInt(start+data.length),24);
 return cat(header,aligned(meta),data);
}
test('a command line and its print command share the host registry and retain their own types',()=>{
 const buf=fixture(),file=parse(buf,{references:true}),obj=file.objects[0];
 const value=readValue(buf,obj,obj.offset,file.little,file.references);
 const refs=new Map(value.references.RefIds.map(r=>[r.rid,r.data]));
 assert.equal(refs.get(refs.get(10).command.rid).text,'選ぶ');
});
