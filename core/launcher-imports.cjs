// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner, サノバウィッチ: 「游戏在窗口准备好前就退出了」 right after 恢复日文). A translated launcher can load the
   translation itself at start: SabbatOfTheWitch_crack.exe has patch4.xp3 in its import table, so Windows loads that file as a
   DLL before the game runs. The Japanese restore moved patch4.xp3 aside as the Chinese patch, and the launcher then died at
   once with 0xC0000135 (a DLL not found). One answer for every engine, from the program's import table only (nothing runs):
   - which of some game files a launcher loads at start (the restore must not move those away from the launcher it keeps);
   - which files a launcher loads at start that are gone, named so the launch can say exactly what is missing.
   Only imports that are surely the game's own count as missing: a name with another extension than .dll (patch4.xp3), or
   one that sits in a MeguLit backup folder. A missing plain .dll may still come from Windows (WinSxS, PATH), so it never
   blocks a launch.
   2026-12-22: nor does a file Windows itself supplies under another extension. Every NW.js and Electron program imports
   WINSPOOL.DRV from the system folder, and each of those games was refused as LAUNCHER_FILE_MISSING. */
const fs=require('node:fs'),path=require('node:path');
const isFile=f=>{try{return fs.statSync(f).isFile();}catch{return false;}};
/* the DLL names of a program's import table, as written there */
function importNames(exe){
 let buf;try{buf=fs.readFileSync(exe);}catch{return [];}
 try{
  const at=buf.readUInt32LE(0x3c);if(at+24>buf.length||buf.toString('latin1',at,at+4)!=='PE\0\0')return [];
  const count=buf.readUInt16LE(at+6),optSize=buf.readUInt16LE(at+20),opt=at+24,magic=buf.readUInt16LE(opt),dirs=opt+(magic===0x20b?112:96),sections=[];
  for(let i=0,s=opt+optSize;i<count&&s+40<=buf.length;i++,s+=40)sections.push({va:buf.readUInt32LE(s+12),size:Math.max(buf.readUInt32LE(s+8),buf.readUInt32LE(s+16)),raw:buf.readUInt32LE(s+20)});
  const off=rva=>{const s=sections.find(x=>rva>=x.va&&rva<x.va+x.size);return s?rva-s.va+s.raw:-1;};
  const out=[];let d=off(buf.readUInt32LE(dirs+8));
  for(let n=0;d>0&&d+20<=buf.length&&n<512;n++,d+=20){const nameRva=buf.readUInt32LE(d+12);if(!nameRva)break;const o=off(nameRva);if(o<0||o>=buf.length)break;const end=buf.indexOf(0,o);out.push(buf.toString('latin1',o,end<0?Math.min(o+260,buf.length):end));}
  return out;
 }catch{return [];}
}
/* the file name Windows looks for: a name without an extension gets .dll */
const fileName=name=>path.extname(name)?name:name+'.dll';
/* which of the given files (names in the launcher's folder) the launcher loads at start */
function needs(exe,files){
 const wanted=new Set(importNames(exe).map(n=>fileName(n).toLowerCase()));
 return files.filter(f=>!/[\\/]/.test(f)&&wanted.has(String(f).toLowerCase()));
}
/* a copy of a file in one of MeguLit's backup folders next to the program (.megulit-japanese-import/files/<name> ...) */
function backupOf(dir,name){
 let entries=[];try{entries=fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()&&/^\.megulit-/i.test(e.name));}catch{}
 for(const e of entries)for(const f of [path.join(dir,e.name,'files',name),path.join(dir,e.name,name)])if(isFile(f))return path.relative(dir,f);
 return '';
}
/* the files the launcher loads at start that are surely the game's own and are gone: [{file, backup}] */
const systemFolders=()=>{const w=process.env.SystemRoot||process.env.windir;return w?[path.join(w,'System32'),path.join(w,'SysWOW64')]:[];};
function missing(exe,system=systemFolders()){
 const dir=path.dirname(exe),out=[];
 for(const name of importNames(exe)){
  const file=fileName(name);if(isFile(path.join(dir,file)))continue;
  const backup=backupOf(dir,file);
  if(backup||!/\.dll$/i.test(file)&&!system.some(d=>isFile(path.join(d,file))))out.push({file,backup});
 }
 return out;
}
module.exports={importNames,needs,missing};
