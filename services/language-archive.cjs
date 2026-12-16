// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {checkedTree,space}=require('./remote-games/install.cjs');
const catalog=require('./language-catalog.cjs');
const zip=require('../core/zip-extract.cjs');
const fail=()=>{throw Error('SOURCE_FORMAT');};

// Keep the original volume format, never the remote basename. A workspace is
// unique to a single confirmation and is not shared with normal downloads.
function diskName(file){
 const suffix=file.match(/(?:\.part\d+\.rar|\.(?:7z|zip)\.\d{3,}|\.z\d{2,}|\.(?:zip|7z|rar))$/i)?.[0];
 if(!suffix)fail();
 return 'payload'+suffix.toLowerCase();
}
async function download(candidate,stage,signal,progress){
 const {source,files,total}=await catalog.files(candidate,signal);
 if(!files.length||!total||files.some(item=>!Number.isSafeInteger(item.size)||item.size<=0))fail();
 const names=files.map(item=>diskName(item.name));
 if(new Set(names).size!==files.length)fail();
 await space(stage,total);
 let received=0;
 progress(0,total);
 const receipts=[];
 for(const [i,file] of files.entries()){
  signal.throwIfAborted();
  const remote=await source.file(file);
  if(!remote?.url||remote.size!==file.size)throw Error('SOURCE_CHANGED');
  const dest=path.join(stage,names[i]);
  if(!fs.lstatSync(stage).isDirectory()||['','.part','.part.json'].some(ext=>fs.lstatSync(dest+ext,{throwIfNoEntry:false})))fail();
  const result=await require('../core/fast-download.cjs').download({
   urls:[remote.url],dest,size:file.size,fetch:remote.fetch,sha256:remote.sha256,
   connections:1,maxConnections:1,endgame:false,segment:Infinity,china:false,signal,
   onProgress:part=>progress(received+part.received,total)
  });
  const stat=fs.lstatSync(dest,{bigint:true});
  if(!stat.isFile()||stat.nlink!==1n||Number(stat.size)!==file.size)fail();
  receipts.push({name:names[i],size:file.size,sha256:result.sha256,identity:identity(stat)});
  received+=file.size;
  progress(received,total);
 }
 return receipts;
}
function identity(stat){
 return [stat.dev,stat.ino,stat.birthtimeNs,stat.mtimeNs].join(':');
}

// Select the one script tree only, keeping member order for tar's stdout.
// Files on disk are never materialized from the package, even in staging.
function selection(game){
 const picked=new Map();
 function select(entries){
  if(entries.length>100000)fail();
  const seen=new Set(),roots=new Set();
  let total=0;
  for(const item of entries){
   const file=item.name,app=/(?:^|\/)(steam_appid\.txt)$/i.exec(file);
   const sig=/(?:^|\/)(?:dat\/(text\d+\.dbs)|(scene[^/]*\.pck))$/i.exec(file);
   const rpg=/(?:^|\/)data\/((?:System|MapInfos|Map\d+|CommonEvents|Troops)\.json)$/i.exec(file);
   if(!app&&!sig&&!rpg)continue;
   if(sig&&game.engine!=='siglus'||rpg&&game.engine!=='rpgmaker')fail();
   const name=app?'steam_appid.txt':sig?sig[1]||sig[2]:rpg[1];
   const max=app?128:sig?.[2]?512<<20:32<<20;
   if(!Number.isSafeInteger(item.size)||item.size<=0||item.size>max||seen.has(name.toLowerCase()))fail();
   if((total+=item.size)>(game.engine==='rpgmaker'?256:704)*1024**2||picked.size>2049)fail();
   if(!app)roots.add(file.slice(0,(sig||rpg).index));
   seen.add(name.toLowerCase());picked.set(item,name);
  }
  if(roots.size!==1)fail();
  return [...picked.keys()];
 }
 function members(buffers){
  const out=new Map();
  for(const [item,name] of picked){
   const value=buffers.get(item);
   if(value?.length!==item.size)fail();
   if(name==='steam_appid.txt'){
    if(!game.appid||value.toString('utf8').trim()!==game.appid)throw Error('SOURCE_CHANGED');
   }else out.set(name,value);
  }
  return out;
 }
 return {select,members};
}

async function read(stage,receipts,candidate,game,signal){
 const file=path.join(stage,receipts[0].name),{select,members}=selection(game);
 let useSeven=receipts.length>1;
 if(!useSeven&&/\.zip$/i.test(file)){
  const entries=await zip.entries(file,{maxIndex:16<<20,maxEntries:100000}),check=checkedTree();
  const files=[];
  for(const entry of entries){
   const name=entry.name.replaceAll('\\','/'),dir=name.endsWith('/');
   check(name,dir);
   if(!dir)files.push({entry,name,size:entry.usize});
  }
  const selected=select(files);
  if(!selected.some(row=>row.entry.flag&0x41)){
   const buffers=new Map();
   for(const item of selected){
    signal.throwIfAborted();
    buffers.set(item,await zip.readMember(file,item.entry,item.size+(1<<20)));
   }
   return members(buffers);
  }
  useSeven=true;
 }
 const seven=require('../core/seven-zip.cjs'),command=seven.sevenZip();
 const options=useSeven?selection(game):{select,members};
 if(command)return options.members(await seven.unpack(command,file,null,{signal,site:candidate.site,check:checkedTree(),select:options.select}));
 if(useSeven)throw Error('SOURCE_SEVENZIP');
 return members(await require('../core/system-archive.cjs').selectMembers(file,signal,checkedTree(),select));
}
module.exports={download,read,identity,diskName};
