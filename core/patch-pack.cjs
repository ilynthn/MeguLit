// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 What a translation patch's restore pack holds, read without unpacking it and without running anything
   (core/overlay-patch.cjs asks; core/japanese-import-original.cjs unpacks on the user's click).
   - .zip: its central directory (core/zip-extract.cjs), sizes and CRCs
   - .7z / .rar: Windows' own tar lists them (core/system-archive.cjs), sizes only
   - .exe (uninstall.exe, 卸载.exe, 还原.exe …): never started. The tools patches are packed with:
       7-Zip SFX (7z.sfx, 7zCon.sfx, 7zSD.sfx + an optional ;!@Install@! text), WinRAR SFX, zip SFX: the archive is
         appended after the program (the PE overlay). It is found by its signature and read as the archive it is.
       NSIS (overlay: flags, EF BE AD DE "NullsoftInst", one compressed stream holding script and files) and Inno Setup
         (overlay: its own compressed setup-0 stream; unins000.exe holds no files at all, the list is unins000.dat):
         neither is an archive tar or the zip reader can list, and an uninstaller made by either restores by running
         its script. These are reported as not readable; the dialog says MeguLit will not run them.
   A member counts as changed when the game has a file of the same name with other content: another size, or the same
   size (up to 64 MB) and other bytes. A same-size member that could not be compared is not counted. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const SIGNS=[['7z',Buffer.from('377abcaf271c','hex')],['rar',Buffer.from('526172211a07','hex')],['zip',Buffer.from('504b0304','hex')]];
const WINDOW=1<<20,COMPARE_MAX=64<<20,CARVE_MAX=1<<30,cache=new Map();
function readAt(fd,at,length){const b=Buffer.alloc(length);return b.subarray(0,fs.readSync(fd,b,0,length,at));}
/* the archive appended to a program: {at, ext, size}, or null when the program carries none */
function embedded(file){
 let fd;try{fd=fs.openSync(file,'r');const size=fs.fstatSync(fd).size,dos=readAt(fd,0,64);
  if(dos.length<64||dos.readUInt16LE(0)!==0x5a4d)return null;
  const pe=dos.readUInt32LE(60),head=readAt(fd,pe,24);if(head.length<24||head.readUInt32LE(0)!==0x4550)return null;
  const count=head.readUInt16LE(6),sections=readAt(fd,pe+24+head.readUInt16LE(20),count*40);let end=0;
  for(let i=0;i+40<=sections.length;i+=40)end=Math.max(end,sections.readUInt32LE(i+20)+sections.readUInt32LE(i+16));
  if(!end||end>=size)return null;
  const window=readAt(fd,end,Math.min(WINDOW,size-end));let best=null;
  for(const [ext,sign] of SIGNS){const i=window.indexOf(sign);if(i>=0&&(!best||i<best.at-end))best={at:end+i,ext,size:size-end-i};}
  return best;}
 catch{return null;}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
function carveSync(file,found,to){
 const from=fs.openSync(file,'r'),out=fs.openSync(to,'wx'),chunk=Buffer.alloc(1<<20);
 try{for(let at=found.at,n;(n=fs.readSync(from,chunk,0,chunk.length,at))>0;at+=n)fs.writeSync(out,chunk,0,n);}
 finally{fs.closeSync(from);fs.closeSync(out);}
}
const stat=f=>{try{return fs.statSync(f);}catch{return null;}};
/* The pack's members that differ from the game's files. find(name) gives the game file a member stands for:
   {rel, file} or null. Returns the rel paths, or null when the pack cannot be read as an archive. */
function changed(pack,find){
 const s=stat(pack);if(!s?.isFile())return null;
 let temp='';
 try{
  let source=pack,zipped=/\.zip$/i.test(pack);
  const found=/\.exe$/i.test(pack)?embedded(pack):null;
  if(/\.exe$/i.test(pack)&&(!found||found.size>CARVE_MAX))return null;
  if(found)zipped=found.ext==='zip';
  /* a program's archive is copied out to a temporary file for the time of the reading */
  const open=()=>{if(found&&!temp){temp=path.join(os.tmpdir(),'megulit-pack-'+crypto.randomBytes(8).toString('hex')+'.'+found.ext);carveSync(pack,found,temp);source=temp;}};
  const list=()=>{
   open();
   if(!zipped)return require('./system-archive.cjs').inventorySync(source);
   const entries=require('./zip-extract.cjs').entriesSync(source);
   return entries&&entries.filter(e=>!e.name.endsWith('/')&&!(e.flag&1)).map(e=>({name:e.name,size:e.usize,crc:e.crc}));};
  const listKey=[path.resolve(pack).toLowerCase(),s.size,s.mtimeMs].join('|');
  let entries=cache.get(listKey);
  if(entries===undefined){try{entries=list()||null;}catch{entries=null;}cache.set(listKey,entries);}
  if(!entries)return null;
  const hits=[],seen=new Set();
  for(const e of entries){const hit=find(e.name),g=hit&&stat(hit.file);if(!g?.isFile()||seen.has(hit.rel.toLowerCase()))continue;seen.add(hit.rel.toLowerCase());hits.push({...hit,entry:e,size:g.size,mtime:g.mtimeMs});}
  const key=listKey+'>'+hits.map(h=>[h.rel,h.size,h.mtime].join(':')).join('|');
  if(cache.has(key))return cache.get(key);
  const close=hits.filter(h=>h.size===h.entry.size&&h.size<=COMPARE_MAX),differ=new Set();
  if(zipped)for(const h of close){if(zlib.crc32(fs.readFileSync(h.file))!==h.entry.crc)differ.add(h);}
  else{
   /* one pass over the archive: tar writes the asked members one after another, in the archive's order */
   const asked=[];let total=0;
   for(const h of close)if(/^[\x20-\x7e]+$/.test(h.entry.name)&&!/^-|[*?[\]\\]/.test(h.entry.name)&&total+h.size<=COMPARE_MAX){asked.push(h);total+=h.size;}
   if(asked.length){open();let data=null;try{data=require('./system-archive.cjs').contentsSync(source,asked.map(h=>h.entry.name),total);}catch{}
    if(data?.length===total){let at=0;for(const h of asked){if(data.subarray(at,at+h.size).compare(fs.readFileSync(h.file)))differ.add(h);at+=h.size;}}}
  }
  const out=hits.filter(h=>h.size!==h.entry.size||differ.has(h)).map(h=>h.rel);
  cache.set(key,out);if(cache.size>400)cache.delete(cache.keys().next().value);
  return out;}
 finally{if(temp)fs.rmSync(temp,{force:true});}
}
/* 2026-12-14 Which programs in a game folder are the patch's own way back, not the game's. A game installed with Inno Setup
   or NSIS leaves its own uninstaller in the same folder (OZMAFIA!! with a fan patch: unins000.exe and unins000.dat are the
   2013 Japanese installer's, its log lists ozmafia.exe and ysbin.ypf); running that one removes the whole game. A program is
   the patch's when
   - its name says it restores (还原.exe, 恢复原版.exe, restore.exe), or says uninstall together with the patch or the
     language (卸载汉化补丁.exe, uninst_chs.exe)
   - it is an Inno Setup uninstaller installed after another (unins001.exe beside unins000.exe: Inno numbers them in install
     order), or its log (unins###.dat) gives an application name that says patch or Chinese
   A folder name like 汉化版 says nothing about whose uninstaller it is. */
const RESTORE_NAME=/还原|還原|恢复|恢復|復元|restore/i,UNINSTALL_NAME=/卸载|卸載|uninst|アンインストール/i,INNO=/^unins\d{3}\.exe$/i;
const PATCH_MARK=/汉化|漢化|中文|简体|簡體|繁体|繁體|简中|繁中|补丁|補丁|patch|(?:^|[^a-z])(?:chs|cht|cn|sc|tc|zh|chinese)(?:[^a-z]|$)/i;
/* the application name in an Inno Setup uninstall log: 64 bytes of signature, the app id (128), the app name (128) */
function innoApp(dat){
 let fd;try{fd=fs.openSync(dat,'r');const b=readAt(fd,0,320);if(b.length<320||!b.subarray(0,24).equals(Buffer.from('Inno Setup Uninstall Log')))return '';
  let name=b.subarray(192,320);const end=name.indexOf(0);if(end>=0)name=name.subarray(0,end);
  const utf=name.toString('utf8');return utf.includes('\ufffd')?new TextDecoder('gbk').decode(name):utf;}
 catch{return '';}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
/* the patch's own uninstall and restore programs among a folder's names: {named, inno}, inno in install order */
function uninstallers(dir,names){
 const exes=names.filter(n=>/\.exe$/i.test(n)),stem=n=>n.replace(/\.exe$/i,'');
 const named=exes.filter(n=>!INNO.test(n)&&(RESTORE_NAME.test(stem(n))||UNINSTALL_NAME.test(stem(n))&&PATCH_MARK.test(stem(n))));
 const inno=exes.filter(n=>INNO.test(n)).sort((a,b)=>a.toLowerCase().localeCompare(b.toLowerCase()));
 return {named,inno:inno.filter((n,i)=>i>0||PATCH_MARK.test(innoApp(path.join(dir,stem(n)+'.dat'))))};
}
module.exports={embedded,changed,uninstallers};
