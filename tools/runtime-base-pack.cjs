// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Adds the dictionary index (core/jmdict-index.cjs) to the base runtime pack, the pack that carries runtime\dictionaries\
   jmdict.json: a fresh install then reads its first line without parsing the 68 MB JSON or building the index in the
   background. Every entry of the source pack is copied as it is (same name, same compressed bytes, same CRC); the index is
   built from that pack's own jmdict.json / jmdict.english.json and appended as runtime/dictionaries/jmdict-index.sqlite.

     node tools/runtime-base-pack.cjs <MeguLit-runtime-base-v*.zip> <out.zip> [--manifest <version>]

   Prints the new pack's size, unpacked size and SHA-256. --manifest also writes them, with the release URL of tag
   runtime-v<version>, into setup/runtime.json's "base" entry; do that only together with uploading the zip to that release
   (a release step for the maintainer). Until then setup/runtime.json keeps pointing at the old pack, and installs build the
   index in the cache on their first start, as before. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const INDEX='runtime/dictionaries/jmdict-index.sqlite';

function centralDirectory(buf){
 let eocd=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(buf.readUInt32LE(i)===0x06054b50){eocd=i;break;}
 if(eocd<0)throw Error('not a zip (no end record)');
 const count=buf.readUInt16LE(eocd+10),size=buf.readUInt32LE(eocd+12),offset=buf.readUInt32LE(eocd+16);
 if(count===0xffff||offset===0xffffffff)throw Error('zip64 packs are not supported');
 const out=[];let at=offset;
 for(let n=0;n<count;n++){
  if(buf.readUInt32LE(at)!==0x02014b50)throw Error('bad central directory');
  const nameLen=buf.readUInt16LE(at+28),extraLen=buf.readUInt16LE(at+30),commentLen=buf.readUInt16LE(at+32),end=at+46+nameLen+extraLen+commentLen;
  const record=buf.subarray(at,end),local=buf.readUInt32LE(at+42),csize=buf.readUInt32LE(at+20);
  const name=buf.toString('utf8',at+46,at+46+nameLen).replace(/\\/g,'/');
  const lname=buf.readUInt16LE(local+26),lextra=buf.readUInt16LE(local+28),flags=buf.readUInt16LE(local+6);
  let dataEnd=local+30+lname+lextra+csize;if(flags&8)dataEnd+=buf.readUInt32LE(dataEnd)===0x08074b50?16:12;/* data descriptor */
  out.push({name,record,local:buf.subarray(local,dataEnd),usize:buf.readUInt32LE(at+24)});at=end;
 }
 return {entries:out,size,eocd};
}
const dosTime=d=>((d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1))&0xffff,dosDate=d=>(((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate())&0xffff;
function newEntry(name,data,when=new Date()){
 const packed=zlib.deflateRawSync(data,{level:9}),n=Buffer.from(name,'utf8'),crc=zlib.crc32(data);
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt16LE(8,8);
 local.writeUInt16LE(dosTime(when),10);local.writeUInt16LE(dosDate(when),12);local.writeUInt32LE(crc,14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26);
 const record=Buffer.alloc(46);record.writeUInt32LE(0x02014b50,0);record.writeUInt16LE(20,4);record.writeUInt16LE(20,6);record.writeUInt16LE(0x0800,8);record.writeUInt16LE(8,10);
 record.writeUInt16LE(dosTime(when),12);record.writeUInt16LE(dosDate(when),14);record.writeUInt32LE(crc,16);record.writeUInt32LE(packed.length,20);record.writeUInt32LE(data.length,24);record.writeUInt16LE(n.length,28);
 return {name,local:Buffer.concat([local,n,packed]),record:Buffer.concat([record,n]),usize:data.length};
}
/* the zip of entries in order, each record pointing at its local header */
function writeZip(file,entries){
 const fd=fs.openSync(file,'w'),records=[];let at=0;
 try{
  for(const e of entries){const record=Buffer.from(e.record);record.writeUInt32LE(at,42);records.push(record);fs.writeSync(fd,e.local);at+=e.local.length;}
  const cd=Buffer.concat(records),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(at,16);
  fs.writeSync(fd,cd);fs.writeSync(fd,end);
 }finally{fs.closeSync(fd);}
}
async function pack(source,out){
 const buf=fs.readFileSync(source),{entries}=centralDirectory(buf);
 const take=name=>entries.find(e=>e.name===name);
 if(!take('runtime/dictionaries/jmdict.json'))throw Error('the source pack has no runtime/dictionaries/jmdict.json (it is not the base pack)');
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-base-pack-')),dir=path.join(work,'dictionaries');fs.mkdirSync(dir);
 try{
  const {extract}=require('../core/zip-extract.cjs'),list=(await require('../core/zip-extract.cjs').entries(source)).filter(e=>/^runtime[\\/]dictionaries[\\/]jmdict(\.english)?\.json$/.test(e.name));
  await extract(source,work,{list});
  for(const f of ['jmdict.json','jmdict.english.json']){const from=path.join(work,'runtime','dictionaries',f);if(fs.existsSync(from))fs.renameSync(from,path.join(dir,f));}
  const J=require('../core/jmdict-index.cjs'),files=J.sourceFiles(dir),index=path.join(dir,J.SHIPPED);J.build(files,index);
  /* the index answers for these very files (core/jmdict-index.cjs open() compares the same stamp) */
  {const v=J.openFile(index,files);try{const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(index,{readOnly:true});try{if(db.prepare("SELECT v FROM meta WHERE k='stamp'").get()?.v!==J.stampOf(files))throw Error('index stamp mismatch');}finally{db.close();}}finally{v.close();}}
  const kept=entries.filter(e=>e.name!==INDEX),added=newEntry(INDEX,fs.readFileSync(index));
  writeZip(out,[...kept,added]);
  const bytes=fs.readFileSync(out);
  return {size:bytes.length,unpacked:[...kept,added].reduce((n,e)=>n+e.usize,0),sha256:crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(),indexBytes:added.usize,indexPacked:added.local.length,sourceSize:buf.length};
 }finally{fs.rmSync(work,{recursive:true,force:true});}
}
/* the "base" entry of setup/runtime.json, rewritten in place (the file is hand-kept: only these values change) */
function writeManifest(file,{size,unpacked,sha256},version){
 const raw=fs.readFileSync(file,'utf8'),at=raw.indexOf('"base"');if(at<0)throw Error('no "base" pack in '+file);
 const end=raw.indexOf('}',at),block=raw.slice(at,end);
 const url='https://github.com/ilynthn/MeguLit/releases/download/runtime-v'+version+'/MeguLit-runtime-base-v'+version+'.zip';
 const next=block.replace(/("size":\s*)\d+/,'$1'+size).replace(/("unpacked":\s*)\d+/,'$1'+unpacked).replace(/("sha256":\s*)"[0-9A-Fa-f]+"/,'$1"'+sha256+'"').replace(/https:\/\/github\.com\/ilynthn\/MeguLit\/releases\/download\/runtime-v[\d.]+\/MeguLit-runtime-base-v[\d.]+\.zip/,url);
 const text=raw.slice(0,at)+next+raw.slice(end);JSON.parse(text.replace(/^﻿/,''));fs.writeFileSync(file,text);
}
if(require.main===module){
 const args=process.argv.slice(2),flag=args.indexOf('--manifest'),version=flag>=0?args.splice(flag,2)[1]:'';
 const [source,out]=args;if(!source||!out)throw Error('usage: node tools/runtime-base-pack.cjs <base pack zip> <out zip> [--manifest <version>]');
 pack(path.resolve(source),path.resolve(out)).then(r=>{
  if(version)writeManifest(path.join(__dirname,'..','setup','runtime.json'),r,version);
  console.log(JSON.stringify({...r,growth:r.size-r.sourceSize,manifest:version?'setup/runtime.json base -> runtime-v'+version:'not written'}));
 }).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={pack,writeManifest,centralDirectory,INDEX};
