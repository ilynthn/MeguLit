// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E327 zip extraction for the Japanese import. Windows' tar cannot read zips whose names are Shift-JIS without the
// UTF-8 flag (most Japanese archives), so zips are read here: central directory (with Zip64), stored and deflate
// entries, names decoded as UTF-8 when flagged and as Shift-JIS otherwise. Encrypted entries are refused.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),zlib=require('node:zlib'),{pipeline}=require('node:stream/promises');
const {Transform}=require('node:stream');

const sjis=new TextDecoder('shift_jis'),utf8=new TextDecoder('utf-8',{fatal:true});
function decodeName(buf,flag){if(flag&0x800)return buf.toString('utf8');try{return utf8.decode(buf);}catch{return sjis.decode(buf);}}

async function readAt(fd,pos,len){const b=Buffer.alloc(len);const {bytesRead}=await fd.read(b,0,len,pos);return b.subarray(0,bytesRead);}

async function openSource(source){
 if(Buffer.isBuffer(source))return {size:()=>source.length,read:(pos,len)=>source.subarray(pos,pos+len),close:()=>{}};
 const fd=await fsp.open(source,'r');
 return {size:async()=>(await fd.stat()).size,read:(pos,len)=>readAt(fd,pos,len),close:()=>fd.close()};
}

/* the central directory's records: one entry per file, with Zip64 sizes resolved */
function central(cd,count,cdOff){const list=[];let p=0;
  for(let n=0;n<count&&p+46<=cd.length;n++){if(cd.readUInt32LE(p)!==0x02014b50)break;
   const flag=cd.readUInt16LE(p+8),method=cd.readUInt16LE(p+10),nameLen=cd.readUInt16LE(p+28),extraLen=cd.readUInt16LE(p+30),commentLen=cd.readUInt16LE(p+32);
   let csize=cd.readUInt32LE(p+20),usize=cd.readUInt32LE(p+24),local=cd.readUInt32LE(p+42);
   const name=decodeName(cd.subarray(p+46,p+46+nameLen),flag),extra=cd.subarray(p+46+nameLen,p+46+nameLen+extraLen);
   for(let e=0;e+4<=extra.length;){const id=extra.readUInt16LE(e),len=extra.readUInt16LE(e+2);if(id===1){let q=e+4;
     if(usize===0xFFFFFFFF){usize=Number(extra.readBigUInt64LE(q));q+=8;}if(csize===0xFFFFFFFF){csize=Number(extra.readBigUInt64LE(q));q+=8;}if(local===0xFFFFFFFF){local=Number(extra.readBigUInt64LE(q));}}e+=4+len;}
   const crc=cd.readUInt32LE(p+16);list.push({name,flag,method,csize,usize,local,crc,boundary:cdOff});p+=46+nameLen+extraLen+commentLen;}
 return {list,end:p};}

async function entries(source,{maxIndex=Infinity,maxEntries=Infinity}={}){
 const file=await openSource(source);
 try{const size=await file.size(),tailLen=Math.min(size,65557),tail=await file.read(size-tailLen,tailLen);
  let eocd=-1;for(let i=tail.length-22;i>=0;i--)if(tail.readUInt32LE(i)===0x06054b50){eocd=i;break;}
  if(eocd<0)throw Error('IMPORT_EXTRACT_FAILED');
  let count=tail.readUInt16LE(eocd+10),cdSize=tail.readUInt32LE(eocd+12),cdOff=tail.readUInt32LE(eocd+16);
  if(cdOff===0xFFFFFFFF||count===0xFFFF){const loc=eocd-20;if(loc>=0&&tail.readUInt32LE(loc)===0x07064b50){const z=await file.read(Number(tail.readBigUInt64LE(loc+8)),56);
   if(z.readUInt32LE(0)===0x06064b50){count=Number(z.readBigUInt64LE(32));cdSize=Number(z.readBigUInt64LE(40));cdOff=Number(z.readBigUInt64LE(48));}}}
  const bounded=Number.isFinite(maxIndex);
  if(cdSize>maxIndex||count>maxEntries)throw Error('IMPORT_NPA_LIMIT');
  if(bounded&&(!Number.isSafeInteger(cdOff)||!Number.isSafeInteger(cdSize)||!Number.isSafeInteger(count)||cdOff<0||cdOff+cdSize>size-tailLen+eocd))throw Error('IMPORT_EXTRACT_FAILED');
  const {list,end:p}=central(await file.read(cdOff,cdSize),count,cdOff);
  if(bounded&&(list.length!==count||p!==cdSize))throw Error('IMPORT_EXTRACT_FAILED');
  return list;}finally{await file.close();}
}

/* The same list read at once, for the quick restore check (core/overlay-patch.cjs: a patch's own restore pack).
   null when the file is not a plain zip (no directory, Zip64, or a directory over the limit). */
function entriesSync(file,{maxIndex=4<<20}={}){
 const fd=fs.openSync(file,'r');
 try{const size=fs.fstatSync(fd).size,tail=Buffer.alloc(Math.min(size,65557));fs.readSync(fd,tail,0,tail.length,size-tail.length);
  let eocd=-1;for(let i=tail.length-22;i>=0;i--)if(tail.readUInt32LE(i)===0x06054b50){eocd=i;break;}
  if(eocd<0)return null;
  const count=tail.readUInt16LE(eocd+10),cdSize=tail.readUInt32LE(eocd+12),cdOff=tail.readUInt32LE(eocd+16);
  if(cdOff===0xFFFFFFFF||count===0xFFFF||cdSize>maxIndex||cdOff+cdSize>size)return null;
  const cd=Buffer.alloc(cdSize);fs.readSync(fd,cd,0,cdSize,cdOff);return central(cd,count,cdOff).list;}
 finally{fs.closeSync(fd);}
}

async function readMember(source,e,max){
 if(e.flag&0x41)throw Error('IMPORT_NPA_ENCRYPTED');
 if(![0,8].includes(e.method))throw Error('IMPORT_NPA_ZIP');
 if(!Number.isSafeInteger(e.csize)||!Number.isSafeInteger(e.usize)||e.csize>max||e.usize>max)throw Error('IMPORT_NPA_LIMIT');
 const file=await openSource(source);
 try{
  if(!Number.isSafeInteger(e.local)||e.local<0||e.local+30>e.boundary)throw Error('IMPORT_NPA_ZIP');
  const head=await file.read(e.local,30);
  if(head.length!==30||head.readUInt32LE(0)!==0x04034b50||head.readUInt16LE(6)!==e.flag||head.readUInt16LE(8)!==e.method)throw Error('IMPORT_NPA_ZIP');
  const nameLength=head.readUInt16LE(26),start=e.local+30+nameLength+head.readUInt16LE(28);
  if(start+e.csize>e.boundary)throw Error('IMPORT_NPA_ZIP');
  const name=await file.read(e.local+30,nameLength);
  if(decodeName(name,e.flag)!==e.name)throw Error('IMPORT_NPA_ZIP');
  const compressed=await file.read(start,e.csize);
  if(compressed.length!==e.csize)throw Error('IMPORT_NPA_ZIP');
  let data;
  try{data=e.method===8?zlib.inflateRawSync(compressed,{maxOutputLength:Math.max(1,e.usize)}):compressed;}
  catch{throw Error('IMPORT_NPA_ZIP');}
  if(data.length!==e.usize||zlib.crc32(data)!==e.crc)throw Error('IMPORT_NPA_ZIP');
  return data;
 }finally{await file.close();}
}

// Names are checked so an entry can never write outside the target folder.
async function extract(file,dest,{list,verify=false,signal}={}){
 list??=await entries(file);const root=path.resolve(dest);
 const fd=await fsp.open(file,'r');
 try{for(const e of list){
  signal?.throwIfAborted();
  const rel=e.name.replace(/\\/g,'/');if(!verify&&rel.endsWith('/'))continue;
  const target=path.resolve(root,rel);if(!target.startsWith(root+path.sep))throw Error('IMPORT_EXTRACT_FAILED');
  if(rel.endsWith('/')){await fsp.mkdir(target,{recursive:true});continue;}
  if(e.flag&1)throw Error('IMPORT_EXTRACT_FAILED');
  if(e.method!==0&&e.method!==8)throw Error('IMPORT_EXTRACT_FAILED');
  const head=await readAt(fd,e.local,30);if(head.readUInt32LE(0)!==0x04034b50)throw Error('IMPORT_EXTRACT_FAILED');
  const start=e.local+30+head.readUInt16LE(26)+head.readUInt16LE(28);
  await fsp.mkdir(path.dirname(target),{recursive:true});
  const input=e.csize?fs.createReadStream(file,{start,end:start+e.csize-1,highWaterMark:1<<20}):require('node:stream').Readable.from([]);
  const steps=[input];if(e.method===8)steps.push(zlib.createInflateRaw());
  if(verify){
   let size=0,crc=0;
   steps.push(new Transform({
    transform(chunk,encoding,next){size+=chunk.length;if(size>e.usize)return next(Error('IMPORT_EXTRACT_FAILED'));crc=zlib.crc32(chunk,crc);next(null,chunk);},
    flush(next){next(size===e.usize&&crc===e.crc?null:Error('IMPORT_EXTRACT_FAILED'));}
   }));
  }
  await pipeline(...steps,fs.createWriteStream(target,{flags:verify?'wx':'w'}),{signal});}}
 finally{await fd.close();}
 return list.length;
}

module.exports={entries,entriesSync,extract,decodeName,readMember};
