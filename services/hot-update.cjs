'use strict';
/* SPDX-License-Identifier: GPL-3.0-or-later
   Updates without a restart (user 2026-11-13: 不重启装更新). When a release changes only page and service files (not
   MeguLit.exe's own code, native helpers or HTML), Release.ps1 also publishes a small package of just those files:
     MeguLit-v<version>-hot-from-v<previous version>-<first 12 hex of the previous package's sha256>.zip
   It is offered only to an install that runs exactly that previous version from exactly that package (the digest kept in
   data/update-installed.json); everyone else gets the full package as before. Installation checks the cached archive's
   release digest, reads members from those same bytes, then checks them against hot.json. The previous files are kept
   in cache/update/hot-rollback before writing in place. data/hot-update.json names the
   exe they belong to, so MeguLit.exe serves the new pages from the web folder (desktop/src/hot_assets.rs) and the main
   window restarts the service and reloads its pages (hot_reload). */
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {entries,readMember}=require('../core/zip-extract.cjs');
const NAME=/^MeguLit-v([0-9A-Za-z.-]+?)-hot-from-v([0-9A-Za-z.-]+?)-([a-f0-9]{12})\.zip$/i;
const HOSTS=new Set(['github.com','objects.githubusercontent.com','release-assets.githubusercontent.com']);
/* Only these folders may change in a hot update; native helpers, the runtime and user data never do. */
/* 2026-11-21 The Seed/: the built-in game diffs (docs/diff-layers.md) come with hot updates too */
const ALLOWED=/^(web|services|core|setup|The Seed)\//;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const MAX_BYTES=256*1024*1024;

function asset(rel){
 for(const a of rel.assets||[]){const m=NAME.exec(a.name||'');if(!m)continue;
  try{const u=new URL(a.browser_download_url);if(u.protocol!=='https:'||!HOSTS.has(u.hostname))continue;}catch{continue;}
  const digest=/^sha256:[a-f0-9]{64}$/i.test(a.digest||'')?a.digest.slice(7).toLowerCase():'';if(!digest)continue;
  return {name:a.name,url:a.browser_download_url,size:a.size||0,digest,from:m[2],fromDigest:m[3].toLowerCase()};}
 return null;
}
/* the running install is exactly the one this package was made from */
function fits(hot,current,installed){return !!(hot&&installed&&String(current).replace(/^v/,'')===hot.from&&String(installed.digest||'').toLowerCase().startsWith(hot.fromDigest));}
function exeStamp(root){const s=fs.statSync(path.join(root,'MeguLit.exe'));return s.size+'-'+Math.floor(s.mtimeMs);}
function safe(rel){return typeof rel==='string'&&ALLOWED.test(rel)&&!/\.html?$/i.test(rel)&&rel.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!/[:\\]/.test(p));}

function verifiedArchive(zip,digest){
 if(!/^[a-f0-9]{64}$/.test(digest||''))throw Error('HOT_HASH_MISMATCH');
 const fd=fs.openSync(zip,'r');
 try{
  const stat=fs.fstatSync(fd);
  if(!stat.isFile()||stat.size>MAX_BYTES)throw Error('HOT_EXTRACT_FAILED');
  const bytes=Buffer.allocUnsafe(stat.size);
  for(let offset=0;offset<bytes.length;){
   const read=fs.readSync(fd,bytes,offset,bytes.length-offset,null);
   if(!read)throw Error('HOT_HASH_MISMATCH');
   offset+=read;
  }
  if(sha(bytes)!==digest)throw Error('HOT_HASH_MISMATCH');
  return bytes;
 }finally{fs.closeSync(fd);}
}

async function members(bytes){
 let index;
 try{index=await entries(bytes,{maxIndex:16*1024*1024,maxEntries:20000});}catch{throw Error('HOT_EXTRACT_FAILED');}
 const byName=new Map(index.map(entry=>[entry.name.replace(/\\/g,'/'),entry]));
 if(byName.size!==index.length)throw Error('HOT_PATH_REJECTED');
 let manifest;
 try{manifest=JSON.parse((await readMember(bytes,byName.get('MeguLit/hot.json'),16*1024*1024)).toString('utf8'));}
 catch{throw Error('HOT_MANIFEST_MISSING');}
 if(!Array.isArray(manifest?.files)||!manifest.files.length)throw Error('HOT_MANIFEST_MISSING');
 const files=[];
 const seen=new Set();
 let remaining=MAX_BYTES;
 for(const file of manifest.files){
  if(!safe(file?.path)||seen.has(file.path.toLowerCase()))throw Error('HOT_PATH_REJECTED');
  seen.add(file.path.toLowerCase());
  const entry=byName.get('MeguLit/'+file.path);
  if(!entry)throw Error('HOT_FILE_MISSING');
  let body;
  try{body=await readMember(bytes,entry,remaining);}catch{throw Error('HOT_EXTRACT_FAILED');}
  if(sha(body)!==String(file.sha256||'').toLowerCase())throw Error('HOT_HASH_MISMATCH');
  remaining-=body.length;
  files.push({path:file.path,bytes:body});
 }
 return {manifest,files};
}

/* Validate the exact bytes before overwriting installed files. */
async function apply(root,zip,{digest,signal,beforeRename=()=>{}}={}){
 const {manifest,files}=await members(verifiedArchive(zip,digest));
 if(signal?.aborted)throw Error('HOT_APPLY_CANCELLED');
 const version=String(manifest.version||'unknown');
 if(!/^[0-9A-Za-z][0-9A-Za-z.-]*$/.test(version)||version.endsWith('.'))throw Error('HOT_PATH_REJECTED');
 const back=path.join(root,'cache','update','hot-rollback',version);
 fs.rmSync(back,{recursive:true,force:true});
 const changes=files.map(file=>{
  const to=path.join(root,...file.path.split('/'));
  const previous=fs.existsSync(to)?fs.readFileSync(to):null;
  if(previous!==null){
   const keep=path.join(back,...file.path.split('/'));
   fs.mkdirSync(path.dirname(keep),{recursive:true});
   fs.writeFileSync(keep,previous);
  }
  return {...file,to,previous};
 });
 const written=[];
 try{
  for(const file of changes){
   const tmp=file.to+'.hot-new';
   fs.mkdirSync(path.dirname(file.to),{recursive:true});
   fs.writeFileSync(tmp,file.bytes);
   beforeRename(file.path);
   fs.renameSync(tmp,file.to);
   written.push(file);
  }
  fs.mkdirSync(path.join(root,'data'),{recursive:true});
  fs.writeFileSync(path.join(root,'data','hot-update.json'),JSON.stringify({version:String(manifest.version||''),from:String(manifest.from||''),exe:exeStamp(root),files:files.length,at:new Date().toISOString()}));
 }catch{
  for(const {to} of changes){try{fs.rmSync(to+'.hot-new',{force:true});}catch{}}
  for(const {to,previous} of written){try{if(previous===null)fs.rmSync(to,{force:true});else fs.writeFileSync(to,previous);}catch{}}
  throw Error('HOT_WRITE_FAILED');
 }
 return manifest;
}
module.exports={asset,fits,apply,exeStamp,safe,NAME};
