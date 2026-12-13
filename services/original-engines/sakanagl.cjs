// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// SakanaGL SSXXDEFL v1. The SX file holds a string pool, 16-byte block
// addresses in independent storage volumes and a preorder directory tree.
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');
const utf8=new TextDecoder('utf8',{fatal:true});
const MASK=0x2e62e76034bn,MAX_INDEX=8<<20,MAX_SCRIPT=4<<20,MAX_TOTAL=32<<20;

// Two xorshift128 draws per little-endian word, after four warm-up draws.
// The last one to three bytes are stored unchanged.
function unmask(buf,seed){
 let x=123456789^Number((seed>>32n)&0xffffffffn),y=362436069^Number(seed&0xffffffffn);
 let z=521288629,w=88675123;
 function next(){
  const t=x^(x<<11);
  x=y;y=z;z=w;
  return w=w^(w>>>19)^t^(t>>>8);
 }
 for(let i=0;i<4;i++)next();
 for(let i=0;i+4<=buf.length;i+=4)buf.writeInt32LE(buf.readInt32LE(i)^(next()>>>4)^(next()<<12),i);
 return buf;
}
function expand(buf,max){
 const length=buf.readUInt32BE();
 if(!length||length>max)throw Error('Invalid SX length');
 const out=kit.zstd(buf.subarray(4),length);
 if(out?.length!==length)throw Error('Invalid SX frame');
 return out;
}
function packages(dir){
 const pkg=path.join(dir,'pkg');
 if(!fs.existsSync(pkg)||!fs.lstatSync(pkg).isDirectory())return [];
 return fs.readdirSync(pkg,{withFileTypes:true}).filter(e=>e.isFile()&&/\.(?:sx|sxstorage)$/i.test(e.name))
  .map(e=>path.join(pkg,e.name));
}
function directory(files,index){
 const length=kit.size(index);
 if(length<24||length>MAX_INDEX)return [];
 const sx=kit.readAt(index,0,length);
 if(sx.length!==length||sx.toString('latin1',0,8)!=='SSXXDEFL')return [];
 const stamp=BigInt(sx.readInt32BE(8));
 const seed=MASK^stamp^((stamp+BigInt(length-16))*961n-0x1e775n);
 const b=expand(unmask(sx.subarray(16),seed),MAX_INDEX);
 if(b.readUInt32BE()!==1)return [];
 const count=b.readUInt32BE(8),names=[];
 if(!count||count>65536)return [];
 let p=12;
 for(let i=0;i<count;i++){
  const size=b.readUInt8(p++);
  if(p+size>b.length)return [];
  names.push(utf8.decode(b.subarray(p,p+size)));p+=size;
 }
 const members=b.readUInt32BE(p),table=p+4;
 if(!members||members>65536)return [];
 p=table+12*members;
 const stores=b.readUInt16BE(p),volumes=[],prefix=index.replace(/\(00\)\.sx$/i,'-');
 if(!stores||stores>64)return [];
 p+=2;
 for(let i=0;i<stores;i++,p+=40){
  const id=names[b.readUInt32BE(p)],blocks=b.readUInt32BE(p+12);
  if(!id||!/^[\w-]+$/.test(id))return [];
  // Only use regular files actually present beside the manifest.
  const name=(prefix+id+'.sxstorage').toLowerCase();
  const matches=files.filter(f=>f.toLowerCase()===name);
  volumes.push(matches.length===1&&kit.size(matches[0])===blocks*16?matches[0]:null);
 }
 p+=2;
 const scenes=[],seen=new Set();
 let packed=0,total=0;
 function visit(parent,depth){
  const children=b.readUInt16BE(p),part=names[b.readUInt32BE(p+2)],id=b.readInt32BE(p+6);p+=10;
  if(depth>16||part==null||/[:/\\\0]/.test(part)||part==='.'||part==='..'||(!depth?part!=='':!part))throw Error('Invalid SX path');
  const name=parent?parent+'/'+part:part;
  if(id===-1){
   for(let i=0;i<children;i++)visit(name,depth+1);
   return;
  }
  if(children||id<0||id>=members)throw Error('Invalid SX member');
  if(!/^scenario\/.+\.ks$/i.test(name)||/\/(?:system|ui|menu|config|macros?)\//i.test(name))return;
  const at=table+12*id,file=volumes[b.readUInt16BE(at)],flags=b.readUInt16BE(at+2);
  const block=b.readUInt32BE(at+4),size=b.readUInt32BE(at+8),offset=block*16;
  if(!file||flags&~0x11||seen.has(name.toLowerCase())||seen.size>=4096||size>MAX_SCRIPT||
     (packed+=size)>MAX_TOTAL||offset+size>kit.size(file))throw Error('Invalid SX script');
  seen.add(name.toLowerCase());
  let data=kit.readAt(file,offset,size);
  if(data.length!==size)throw Error('Short SX script');
  if(!(flags&16))unmask(data,MASK^BigInt(block)^(BigInt(size)<<16n));
  if(flags&1)data=expand(data,MAX_SCRIPT);
  if((total+=data.length)>MAX_TOTAL)throw Error('SX script budget exceeded');
  scenes.push({name,read:()=>data});
 }
 visit('',0);
 return p===b.length?scenes:[];
}
function scenes(dir){
 try{
  const files=packages(dir),indexes=files.filter(f=>/\.sx$/i.test(f));
  // A second index may supersede the base. Do not guess patch priority.
  return indexes.length===1&&/\(00\)\.sx$/i.test(indexes[0])?directory(files,indexes[0]):[];
 }catch{return [];}
}
function parse(buf){
 // SakanaGL adds standalone Squirrel blocks and expressions such as
 // [jump storage={args["ks"]}]. Their array brackets are not KAG tags.
 const input=utf8.decode(buf),rows=[];
 if(input.includes('\0'))return {lines:[],anchors:[]};
 let macro=false,depth=0;
 for(const line of input.split(/\r?\n/)){
  const t=line.trim();
  if(!t||/^(?:;|\/\/)/.test(t))continue;
  if(/^\[macro\b/i.test(t))macro=true;
  if(macro){if(/^\[endmacro\]/i.test(t))macro=false;continue;}
  if(depth||t.startsWith('{')){
   // Braces inside string literals and line comments do not end code.
   let quote='';
   for(let i=0;i<t.length;i++){
    const c=t[i];
    if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
    if(c==='/'&&t[i+1]==='/')break;
    if(c==='"'||c==="'")quote=c;
    if(c==='{')depth++;
    if(c==='}'&&depth)depth--;
   }
   continue;
  }
  if(t.startsWith('[')&&t.endsWith(']')&&t.includes('{'))continue;
  rows.push(t);
 }
 return require('./scenes.cjs').parseKs(Buffer.from(rows.join('\n')));
}
module.exports={id:'sakanagl',hint:'pkg/*.sx / *.sxstorage',sources:packages,scenes,archives:scenes,parse,test:()=>false};
