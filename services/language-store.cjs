// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const tx=require('../core/launch-script-transaction.cjs');
const archive=require('./language-archive.cjs');
const DIR='.megulit-scripts',HOME='study-scripts',MAX=192<<20;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const token=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const changed=()=>{throw Error('SOURCE_CHANGED');};
function directory(root,parts,create=false){
 let dir=root;
 for(const name of parts){
  if(!name||/[\\/:]/.test(name)||name==='.'||name==='..')changed();
  dir=path.join(dir,name);
  if(create&&!fs.existsSync(dir))fs.mkdirSync(dir);
  const stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink())changed();
 }
 return dir;
}
function home(root,create){return directory(root,['data',HOME],create);}
function stage(root,id,create){
 if(!token(id))changed();
 const parent=directory(home(root,create),['downloads'],create);
 if(create)fs.mkdirSync(path.join(parent,id));
 return directory(parent,[id]);
}
function read(dir,name,max){
 return JSON.parse(tx.readLocal(dir,name,max).toString('utf8'));
}
function publish(dir,name,value){
 const file=path.join(dir,name);
 if(fs.existsSync(file))tx.readLocal(dir,name,1<<20);
 const temp=path.join(dir,randomUUID()+'.tmp');
 fs.writeFileSync(temp,JSON.stringify(value),{flag:'wx'});
 fs.renameSync(temp,file);
}
function binding(local){
 const hash=createHash('sha256'),seen=new Set();
 if(!local?.edition||!local.lines?.length)changed();
 hash.update(local.edition);
 for(const {branch,id,role,sourceHash,speakerHash,cellHash,language} of local.lines){
  const key=JSON.stringify([branch,id]);
  if(!branch||!id||seen.has(key)||!['b','c'].includes(role)||!digest(sourceHash)||
    !digest(cellHash)||speakerHash!==''&&!digest(speakerHash)||!language)changed();
  seen.add(key);
  hash.update(JSON.stringify([branch,id,role,language,sourceHash,speakerHash,cellHash]));
 }
 return hash.digest('hex');
}
function valid(local,installed,language,proof){
 if(installed?.edition!==local.edition||installed.language!==language||installed.proof!==proof||
   !Array.isArray(installed.lines)||installed.lines.length!==local.lines.length)changed();
 for(const [i,line] of installed.lines.entries()){
  const base=local.lines[i];
  if(line?.id!==base.id||line.branch!==base.branch||typeof line.text!=='string'||!line.text.trim()||
    line.text.length>8192||!line.text.isWellFormed()||/[\x00-\x08\x0b-\x1f\x7f]/.test(line.text))changed();
 }
 return {edition:local.edition,language,lines:installed.lines};
}
function recordDir(root,game,create){
 if(!digest(game?.key))changed();
 return directory(home(root,create),[game.key],create);
}
function languages(root,game){
 try{
  const dir=recordDir(root,game);
  return fs.readdirSync(dir).filter(n=>/^[\da-f]{64}\.json$/.test(n)).flatMap(name=>{
   try{
    const {language}=read(dir,name,1<<20);
    return typeof language==='string'&&tx.sha(language)+'.json'===name?[language]:[];
   }catch{return [];}
  });
 }catch{return [];}
}
function load(root,game,local,language,proof=binding(local)){
 const dir=recordDir(root,game),record=read(dir,tx.sha(language)+'.json',1<<20);
 if(record.game!==game.key||record.language!==language||!digest(record.hash)||!token(record.id))changed();
 const bytes=tx.readLocal(local.dir,DIR+'/'+record.id+'.json',MAX);
 if(record.hash!==tx.sha(bytes))changed();
 const installed=valid(local,JSON.parse(bytes.toString('utf8')),language,proof);
 return {installed,record};
}
// A game directory is not a trust root. Only an app-side receipt published
// after re-reading the exact, newly created file can make it discoverable.
function save(root,game,local,language,lines,job){
 if(!token(job.id)||!['patch','edition'].includes(job.source))changed();
 const proof=binding(local),value={edition:local.edition,language,proof,lines};
 valid(local,value,language,proof);
 const bytes=Buffer.from(JSON.stringify(value),'utf8');
 if(bytes.length>MAX)changed();
 const dir=directory(local.dir,[DIR],true),name=job.id+'.json';
 fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx'});
 const check=tx.readLocal(local.dir,DIR+'/'+name,MAX);
 if(!check.equals(bytes))changed();
 valid(local,JSON.parse(check.toString('utf8')),language,proof);
 const record={id:job.id,language,game:game.key,hash:tx.sha(bytes),source:job.source,files:job.files};
 publish(recordDir(root,game,true),tx.sha(language)+'.json',record);
 return record;
}
function same(file,entry){
 const stat=fs.lstatSync(file,{bigint:true});
 if(!stat.isFile()||stat.nlink!==1n||Number(stat.size)!==entry.size||archive.identity(stat)!==entry.identity)changed();
}
async function checkFiles(folder,files){
 if(!Array.isArray(files)||!files.length||new Set(files.map(f=>f.name)).size!==files.length||
    fs.readdirSync(folder).length!==files.length)changed();
 for(const entry of files){
  if(!digest(entry.sha256)||archive.diskName(entry.name)!==entry.name)changed();
  const file=path.join(folder,entry.name);
  same(file,entry);
  const hash=createHash('sha256');
  for await(const block of fs.createReadStream(file))hash.update(block);
  if(hash.digest('hex')!==entry.sha256)changed();
  same(file,entry);
 }
}
// No renderer paths, globbing or recursive removal. A replaced download,
// added file, hard link or junction blocks cleanup of the entire batch.
async function cleanup(root,game,record,verify){
 const folder=stage(root,record.id,false);
 await checkFiles(folder,record.files);
 const current=verify();
 if(current?.id!==record.id||current.hash!==record.hash||current.game!==game.key)changed();
 for(const entry of record.files){
  const file=path.join(stage(root,record.id,false),entry.name);
  same(file,entry);
  fs.unlinkSync(file);
 }
 fs.rmdirSync(folder);
 publish(recordDir(root,game),tx.sha(record.language)+'.json',{...record,files:[]});
}
module.exports={stage,binding,languages,load,save,cleanup,token};
