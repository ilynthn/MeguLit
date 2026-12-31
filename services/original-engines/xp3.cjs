// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// KiriKiri XP3 archives: index (optionally zlib), File chunks with info / segm / adlr, segments optionally zlib.
// Only plain archives are read; an encrypted one (per-game filter) is reported so callers can skip it.
const fs=require('node:fs'),zlib=require('node:zlib');
const MAGIC=Buffer.from([0x58,0x50,0x33,0x0d,0x0a,0x20,0x0a,0x1a,0x8b,0x67,0x01]);
const INDEX_MAX=256<<20; // a broken header must not ask for more memory than any real index takes
/* 1225 row 39B: KiriKiri's Releaser (tools/krkrrel.exe, output 「.EXE 形式実行可能ファイル」) writes one program with the
   archive after its sections, and the engine runs such a program as its own project folder (kr2doc Startup.html 「自分自身に
   XP3 アーカイブが結合されているとき」). Every offset in that archive counts from the archive's own first byte. base: where the
   archive starts in the file, 0 for an .xp3; null when the file holds none */
function packedBase(file){
 const kit=require('./kit.cjs'),tail=kit.peOverlay(file);if(!tail||tail.size<32)return null;
 const at=kit.readAt(file,tail.at,Math.min(tail.size,16384)).indexOf(MAGIC);
 return at<0||at+32>tail.size?null:tail.at+at;
}
function baseOf(fd,file){const b=Buffer.alloc(11);fs.readSync(fd,b,0,11,0);return b.equals(MAGIC)?0:packedBase(file);}
function readIndex(fd,size,base=0){
 const head=Buffer.alloc(32);fs.readSync(fd,head,0,32,base);if(!head.subarray(0,11).equals(MAGIC))return null;
 let at=base+Number(head.readBigUInt64LE(11));
 // Version 2 header: offset 0x17 holds an 0x80 block (u64 size, u64 index offset).
 if(at===base+0x17){const b=Buffer.alloc(17);fs.readSync(fd,b,0,17,at);if(b[0]!==0x80)return null;at=base+Number(b.readBigUInt64LE(9));}
 const flag=Buffer.alloc(9);fs.readSync(fd,flag,0,9,at);
 if(flag[0]&1){const packed=Number(flag.readBigUInt64LE(1)),b=Buffer.alloc(17);fs.readSync(fd,b,0,17,at);const plain=Number(b.readBigUInt64LE(9));if(packed>size-at-17||plain>INDEX_MAX)throw Error('XP3_INDEX_SIZE');const data=Buffer.alloc(packed);fs.readSync(fd,data,0,packed,at+17);const out=zlib.inflateSync(data,{maxOutputLength:plain+1});if(out.length!==plain)throw Error('XP3_INDEX_SIZE');return out;}
 const n=Number(flag.readBigUInt64LE(1));if(n>size-at-9||n>INDEX_MAX)throw Error('XP3_INDEX_SIZE');const data=Buffer.alloc(n);fs.readSync(fd,data,0,n,at+9);return data;
}
function chunks(buf,from,to){const out=[];let p=from;while(p+12<=to){const tag=buf.toString('latin1',p,p+4),len=Number(buf.readBigUInt64LE(p+4));out.push({tag,start:p+12,end:p+12+len});p+=12+len;}return out;}
function list(file){
 const fd=fs.openSync(file,'r');
 try{
  const base=baseOf(fd,file);if(base===null)return null;
  const index=readIndex(fd,fs.fstatSync(fd).size,base);if(!index)return null;const files=[];
  for(const c of chunks(index,0,index.length)){if(c.tag!=='File')continue;const entry={name:'',size:0,packed:0,encrypted:false,segments:[]};
   for(const s of chunks(index,c.start,c.end)){
    if(s.tag==='info'){entry.encrypted=index.readUInt32LE(s.start)!==0;entry.size=Number(index.readBigUInt64LE(s.start+4));entry.packed=Number(index.readBigUInt64LE(s.start+12));const len=index.readUInt16LE(s.start+20);entry.name=index.toString('utf16le',s.start+22,s.start+22+len*2);}
    else if(s.tag==='adlr')entry.hash=index.readUInt32LE(s.start);
    else if(s.tag==='segm')for(let p=s.start;p+28<=s.end;p+=28)entry.segments.push({zlib:(index.readUInt32LE(p)&7)===1,offset:base+Number(index.readBigUInt64LE(p+4)),size:Number(index.readBigUInt64LE(p+12)),packed:Number(index.readBigUInt64LE(p+20))});
   }
   if(entry.name)files.push(entry);}
  // E450 Yuzusoft archives (千恋＊万花 "sen:", "yuz:", "cbg:") name entries by the MD5 of their name; the real names
  // are in a zlib table the chunk points to, as in GARbro (ArcXP3.cs / YuzCrypt.cs ReadYuzNames). "dls:" is encrypted.
  const names=yuzNames(fd,index,base);
  if(names)for(const e of files){const real=names.md5.get(e.name.toLowerCase())||(e.hash!==undefined?names.hash.get(e.hash>>>0):null);if(real){e.hashedName=e.name;e.name=real;}}
  return {files,base};
 }finally{fs.closeSync(fd);}
}
function yuzNames(fd,index,base=0){const c=chunks(index,0,index.length).find(c=>/^(?:sen|yuz|cbg|dls):$/.test(c.tag));if(!c||c.end-c.start<16)return null;
 try{const offset=base+Number(index.readBigUInt64LE(c.start)),size=index.readUInt32LE(c.start+12);if(!offset||size<=0||size>(64<<20))return null;
  const raw=Buffer.alloc(size);fs.readSync(fd,raw,0,size,offset);const t=require('./yuz-names.cjs').inflateNames(raw,c.tag);if(!t)return null;const md5=new Map(),hash=new Map(),crypto=require('node:crypto');
  for(let p=0;p+12<=t.length;){const sz=Number(t.readBigInt64LE(p+4));if(sz<0)break;const at=p+12;p=at+sz;if(at+6>t.length)break;const h=t.readUInt32LE(at),n=t.readInt16LE(at+4);
   if(n>0&&at+6+n*2<=t.length){const name=t.toString('utf16le',at+6,at+6+n*2);if(!hash.has(h))hash.set(h,name);md5.set(crypto.createHash('md5').update(Buffer.from(name.toLowerCase(),'utf16le')).digest('hex'),name);}}
  return md5.size?{md5,hash}:null;}catch{return null;}}
// decrypt: a cx filter (cx-filter.cjs) applied to an encrypted entry's whole unpacked data.
function read(file,entry,decrypt){
 const fd=fs.openSync(file,'r');
 try{return readOpen(fd,entry,decrypt);}finally{fs.closeSync(fd);}
}
function readOpen(fd,entry,decrypt){const parts=entry.segments.map(s=>{const b=Buffer.alloc(s.packed);fs.readSync(fd,b,0,s.packed,s.offset);return s.zlib?zlib.inflateSync(b):b;});const out=Buffer.concat(parts);if(decrypt&&entry.encrypted)decrypt(entry.hash>>>0,0,out,0,out.length,entry);return out;}
/* 2026-12-08 (perf, docs/perf-baseline.md): several entries in one open of the archive, in file order (reading the scripts of
   an archive one open each spent a quarter of the time in open/close on Windows). jobs: [[entry, decrypt]]; each result is
   {data} or the {error} read() would have thrown. One open is one snapshot: an archive replaced afterwards is not mixed in. */
function readMany(file,jobs){
 const fd=fs.openSync(file,'r'),out=new Array(jobs.length);
 try{const order=jobs.map((_,i)=>i).sort((a,b)=>(jobs[a][0].segments[0]?.offset??0)-(jobs[b][0].segments[0]?.offset??0));
  for(const i of order){const [entry,decrypt]=jobs[i];try{out[i]={data:readOpen(fd,entry,decrypt)};}catch(error){out[i]={error};}}
  return out;}finally{fs.closeSync(fd);}
}
// Text of a script file: UTF-16LE with BOM, UTF-8 with BOM, or Shift-JIS / GBK guessed by the caller.
function decodeText(buf){
 if(buf[0]===0xff&&buf[1]===0xfe)return {text:buf.toString('utf16le',2),encoding:'utf16le'};
 if(buf[0]===0xef&&buf[1]===0xbb&&buf[2]===0xbf)return {text:buf.toString('utf8',3),encoding:'utf8'};
 if(buf[0]===0xfe&&buf[1]===0xfe&&buf[2]<=2){const t=require('./kit.cjs').krkrScrambled(buf);return t===null?null:{text:t,encoding:'utf16le'};} // KiriKiri's own scrambled text (mode 0-2)
 return {buffer:buf,encoding:''};
}
// E297: the index's top-level chunk tags. An "Hxv4" chunk marks KiriKiri Z archives using cxdec v2 (HxCrypt).
function indexTags(file){let fd;try{fd=fs.openSync(file,'r');const base=baseOf(fd,file);const index=base===null?null:readIndex(fd,fs.fstatSync(fd).size,base);return index?[...new Set(chunks(index,0,index.length).map(c=>c.tag))]:[];}catch{return [];}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{}}}
function hxChunk(file){let fd;try{fd=fs.openSync(file,'r');const base=baseOf(fd,file);const index=base===null?null:readIndex(fd,fs.fstatSync(fd).size,base);if(!index)return null;const c=chunks(index,0,index.length).find(c=>c.tag==='Hxv4');if(!c||c.end-c.start<14)return null;const offset=Number(index.readBigInt64LE(c.start)),size=index.readUInt32LE(c.start+8);if(offset<0||size<=20||size>(64<<20))return null;const raw=Buffer.alloc(size);fs.readSync(fd,raw,0,size,base+offset);return raw;}catch{return null;}finally{if(fd!==undefined)try{fs.closeSync(fd);}catch{}}}
// 2026-11-15 raw-bytes outlet for the adaptation contribution (services/adapter-contrib.cjs): the entries a filter keeps,
// unpacked but not decrypted (an encrypted entry stays as stored; the maintainer decrypts it with the key found in the
// program's code). [{name,data,encrypted}] or null when the file is not an XP3 archive.
function rawEntries(file,{filter=()=>true,max=16<<20,limit=4000}={}){const t=list(file);if(!t)return null;const out=[];
 for(const e of t.files){if(out.length>=limit)break;if(!filter(e.name)||e.size>max||!e.segments.length)continue;try{out.push({name:e.name,data:read(file,e),encrypted:!!e.encrypted});}catch{}}
 return out;}
module.exports={list,read,readMany,decodeText,MAGIC,packedBase,indexTags,hxChunk,rawEntries};
