// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Index layouts documented by GARbro (see THIRD-PARTY.md). Only delegate real
// script entries. A readable index does not imply support for compiled bytecode.
const path=require('node:path'),zlib=require('node:zlib');
const kit=require('./kit.cjs'),{engine,eligible}=require('./inner-scripts.cjs');
const MAX_INDEX=16<<20,MAX_FILES=65536;
function index(file,offset,count,stride){
 if(!count||count>MAX_FILES||count*stride>MAX_INDEX||offset+count*stride>kit.size(file))throw Error('Invalid index');
 return kit.readAt(file,offset,count*stride);
}
function checked(entries,start,end){
 return entries.every(e=>Number.isSafeInteger(e.offset)&&e.offset>=start&&e.size>=0&&e.size<=end-e.offset)?entries:null;
}
const a98sys=engine({id:'a98sys',hint:'ADPACK32',name:/\.pak$/i,magic:'ADPACK32',list(file){
 const count=kit.head(file,16).readUInt32LE(12),b=index(file,16,count,32),out=[];
 for(let i=0;i<count-1;i++){
  const p=i*32,offset=b.readUInt32LE(p+28);
  out.push({name:kit.cname(b,p,p+24),offset,size:b.readUInt32LE(p+60)-offset});
 }
 return checked(out,16+b.length,kit.size(file));
}});
const fc01=engine({id:'fc01',hint:'mrg0',name:/\.mrg$/i,magic:'mrg0',list(file){
 const h=kit.head(file,16),b=index(file,16,h.readUInt32LE(4),76),out=[];
 let offset=h.readUInt32LE(8);
 for(let p=0;p<b.length;p+=76){
  const size=b.readUInt32LE(p+64);
  out.push({name:kit.cname(b,p,p+64),offset,size});
  offset+=size;
 }
 return checked(out,16+b.length,kit.size(file));
}});
const fweditor=engine({id:'fweditor',hint:'LIB_PACKDATA0000',name:/\.(dat|bin|pak|lib|flt|arc)$/i,magic:'LIB_PACKDATA0000',list(file){
 const h=kit.head(file,32);
 if(h.readUInt32LE(28))return null;
 const b=index(file,256,h.readUInt32LE(20),256),out=[];
 for(let p=0;p<b.length;p+=256){
  const name=b.toString('utf16le',p,p+232).split('\0',1)[0];
  const offset=Number(b.readBigUInt64LE(p+248)),size=b.readUInt32LE(p+240),extract=b.readUInt32LE(p+244);
  if(b[p+234]>1||b[p+235]>1)continue;
  const key=b[p+235]?b.subarray(p+248,p+256).reduce((a,x)=>a^x,0):0;
  out.push({name,offset,size,extract,key,packed:b[p+234]});
 }
 return checked(out,256+b.length,kit.size(file));
},read(file,e){
 const b=kit.entryRead(file,e);
 if(e.key)for(let i=0;i<b.length;i++)b[i]^=e.key;
 if(!e.packed)return b;
 const decoded=zlib.inflateSync(b,{maxOutputLength:e.extract||1});
 if(decoded.length!==e.extract)throw Error('Invalid FLT size');
 return decoded;
}});
// Only explicit semantic readers consume these native bytecode entries. Keep
// the original inner-scripts filter and all detection/fingerprinting intact.
function typedScripts(def,extension,magic,companion){
 return dir=>{
  const sources=[],entries=[];
  for(const file of kit.files(dir,def)){
   try{
    const rows=def.list(file,true)?.filter(e=>extension.test(e.name)&&eligible(e));
    if(!rows?.length||rows.length>4096||rows.reduce((n,e)=>n+Math.max(e.size,e.extract||0),0)>64<<20)continue;
    sources.push(file);
    if(companion){const data=companion(file);if(!data)continue;sources.push(data);}
    for(const row of rows)entries.push({...row,name:path.basename(file)+'/'+row.name,read:row.read||(()=>kit.entryRead(file,row))});
   }catch{} // unsupported archive
  }
  for(const file of kit.files(dir,{name:extension,magic,max:4096}).sort()){
   const name=path.basename(file),size=kit.size(file);
   if(!eligible({name,size}))continue;
   sources.push(file);
   entries.push({name,size,read:()=>kit.head(file,size)});
  }
  return {sources,entries};
 };
}
function companion(file){
 const dir=path.dirname(file),base=path.basename(file).toLowerCase().replace(/\.bin$/,'.arc');
 const name=kit.names(dir).find(n=>n.toLowerCase()===base);
 return name&&path.join(dir,name);
}
const lsdarc={id:'gsd',hint:'LSDARC V.100',name:/\.bin$/i,magic:'LSDARC V.100',list(file,typed=false){
 const arc=companion(file),len=kit.size(file);
 if(!arc||len>MAX_INDEX)return null;
 const b=kit.head(file,len),count=b.readUInt32LE(12),out=[];
 if(!count||count>MAX_FILES)return null;
 let p=16;
 for(let i=0;i<count;i++){
  const end=b.indexOf(0,p+16);
  if(end<0)return null;
  const offset=b.readUInt32LE(p+4),size=b.readUInt32LE(p+12);
  const packed=b.readUInt32LE(p);
  if(!packed||typed)out.push({name:kit.cname(b,p+16,end),offset,size,read:()=>kit.readAt(arc,offset,size),
   ...(typed&&{packed,extract:b.readUInt32LE(p+8)})});
  p=end+1;
 }
 return checked(out,0,kit.size(arc));
}};
const gsd=engine(lsdarc);
gsd.scrFiles=typedScripts(lsdarc,/\.obj$/i,'SCR 3.00',companion);
const indices=gsd.sources;
gsd.sources=dir=>indices(dir).flatMap(f=>[f,companion(f)]).filter(Boolean);

function azIndex(b,len){
 const matches=20+b.readUInt32LE(4),literals=matches+b.readUInt32LE(8);
 if(b.readUInt32LE(16)!==len||literals+b.readUInt32LE(12)!==b.length||zlib.crc32(b.subarray(20))!==b.readUInt32LE(0))return null;
 const out=Buffer.alloc(len);
 let p=0,m=matches,l=literals;
 for(let i=20;i<matches&&p<len;i++){
  for(let mask=128;mask&&p<len;mask>>=1){
   if(b[i]&mask){
    if(m+2>literals)return null;
    const word=b.readUInt16LE(m),dist=(word&8191)+1,n=(word>>13)+3;
    m+=2;
    if(dist>p||n>len-p)return null;
    for(let j=0;j<n;j++,p++)out[p]=out[p-dist];
   }else{
    if(l>=b.length)return null;
    const n=b[l++]+1;
    if(l+n>b.length||n>len-p)return null;
    b.copy(out,p,l,l+n);l+=n;p+=n;
   }
  }
 }
 return p===len?out:null;
}
const azArc={id:'azsys',hint:'AZ System ARC',name:/\.arc$/i,magic:'ARC\x1a',list(file){
 const h=kit.head(file,48),ext=h.readUInt32LE(4),count=h.readUInt32LE(8),packed=h.readUInt32LE(12);
 if(!ext||ext>8||!count||count>MAX_FILES||packed<20||packed>MAX_INDEX||48+packed>kit.size(file))return null;
 const b=azIndex(kit.readAt(file,48,packed),count*64),out=[];
 if(!b)return null;
 for(let p=0;p<b.length;p+=64)out.push({name:kit.cname(b,p+16,p+64),offset:48+packed+b.readUInt32LE(p),size:b.readUInt32LE(p+4)});
 return checked(out,48+packed,kit.size(file));
}};
const azsys=engine(azArc);
azsys.asbFiles=typedScripts(azArc,/\.asb$/i,'ASB\x1a');
const valkyria=engine({id:'valkyria',hint:'*.odn',name:/\.odn$/i,list(file){
 const len=kit.size(file),b=kit.head(file,Math.min(len,(MAX_FILES+1)*16)),out=[];
 for(let p=0;p+16<=b.length;p+=16){
  const row=b.toString('latin1',p,p+16);
  if(row==='ffffffffffffffff'||row==='END_ffffffffffff'){
   const start=p+16;
   for(const e of out)e.offset+=start;
   for(let i=0;i<out.length;i++){
    out[i].size=(out[i+1]?.offset??len)-out[i].offset;
    out[i].encrypted=row.startsWith('END_');
   }
   return checked(out,start,len)?.filter(e=>/^scrp/i.test(e.name));
  }
  if(!/^\w{8}[\da-f]{8}$/i.test(row))return null;
  const offset=parseInt(row.slice(8),16);
  if(!p&&offset)return null;
  out.push({name:row.slice(0,8)+'.txt',offset});
 }
 return null;
},read(file,e){
 const b=kit.entryRead(file,e);
 if(e.encrypted)for(let i=0;i<b.length;i++)b[i]^=~e.offset-i;
 return b;
}});
module.exports={a98sys,fc01,fweditor,gsd,azsys,valkyria,sakanagl:require('./sakanagl.cjs')};
