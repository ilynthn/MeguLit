// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');
const {sceneReader,models}=require('./lightvn-rows.cjs');
const {isBody}=require('../../core/script-line-sync.cjs');
const packs=dir=>kit.files(dir,{name:/\.vndat$/i});
const story=name=>/^scripts\/(?:[^/]+\/)*[^/]+\.txt$/i.test(name)&&
 !/(?:^|\/)(?:system|config|menu|macros?|ui|settings?|title|save|load|backlog|init|common)(?:\/|\.txt$)/i.test(name);
const auxiliary=name=>/^scripts\/(?:system\/macros\.txt|.+\.csv)$/i.test(name);
const budget='LIGHTVN_SCRIPT_BUDGET';
function* archive(files){
 for(const file of files){
  for(const e of kit.zipList(file,8<<20)||[]){
   yield {...e,file,read:()=>kit.zipRead(file,e)};
  }
 }
}
// The Simple project uses Cocos2d for its HTML export. Require the
// Light.vn command handlers as well as the entry script: neither a generic
// Cocos project nor a folder of quoted text identifies Light.vn.
function project(dir){
 try{
  for(const part of ['Scripts','_export','_export/app_html5']){
   if(!fs.lstatSync(path.join(dir,part)).isDirectory())return null;
  }
  if(!fs.lstatSync(path.join(dir,'Scripts/start0.txt')).isFile())return null;
  const file=path.join(dir,'_export/app_html5/project.json'),stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>65536)return null;
  const meta=JSON.parse(kit.head(file,stat.size).toString('utf8').replace(/^\ufeff/,''));
  if(meta.engineDir!=='./data_vn/_frameworks/cocos2d-html5'||!Array.isArray(meta.jsList))return null;
  return ['Text','Script'].every(id=>meta.jsList.includes('./data_vn/_src/CmdHandler'+id+'.js'))?file:null;
 }catch{return null;}
}
function* loose(dir){
 const skip={test:n=>/^(?:\.|save|logs?$|cache$)/i.test(n)||kit.backupDirectory(n)};
 const paths=kit.walk(path.join(dir,'Scripts'),5,n=>/\.(?:txt|csv)$/i.test(n)&&!kit.backupDirectory(n),[],skip).sort();
 for(const file of paths){
  const name=path.relative(dir,file).replace(/\\/g,'/'),raw=kit.size(file);
  yield {name,file,raw,read:()=>kit.readAt(file,0,raw)};
 }
}
// A shipped archive takes precedence even when unreadable or encrypted.
function catalog(dir,patch=false){
 const files=packs(dir),packed=files.length>0;
 const items=[],resources=new Map(),data={files,items,resources,issue:''};
 if(!packed&&!patch){
  const manifest=project(dir);
  if(!manifest)return data;
  files.push(manifest);
 }
 let total=0,extra=0;
 for(const entry of packed?archive(files):loose(dir)){
  const {name,raw,comp,encrypted}=entry,scenario=story(name);
  if(!scenario&&!auxiliary(name))continue;
  if(scenario&&encrypted)throw Error('LIGHTVN_ENCRYPTED_SCRIPT');
  const key=name.toLowerCase();
  if(!scenario&&resources.has(key)){resources.set(key,null);continue;}
  if((scenario?items.length:resources.size)>=4096){data.issue=budget;continue;}
  if(!packed)files.push(entry.file);
  if(raw<0||raw>4<<20||comp>4<<20||scenario&&total+raw>32<<20){
   data.issue=budget;
   if(!scenario)resources.set(key,null);
   continue;
  }
  const read=()=>{
   const bytes=entry.read();
   if(bytes.length!==raw)throw Error('LIGHTVN_INVALID_SIZE');
   return bytes;
  };
  if(scenario){total+=raw;items.push({name,read});continue;}
  // Charge only referenced tables/macros, separately from story scripts.
  resources.set(key,encrypted?null:()=>{
   if(extra+raw>32<<20){data.issue=budget;return;}
   extra+=raw;
   return kit.decodeText(read());
  });
 }
 return data;
}
function sources(dir){
 const files=packs(dir);
 return files.length?files:catalog(dir).files;
}
function projectText(model){
 const rows=model.records.filter(isBody),who=rows.map(r=>r.speaker||'');
 // The semantic reader retains zero-width refs for live binding. Index
 // just the known text; a pure template is not a body line.
 const anchors=model.name?rows.map(r=>JSON.stringify([r.lineId,r.command,r.tableRef,r.refs?.map(s=>s.ref)])):[];
 return {lines:rows.map(r=>r.text),anchors,...(who.some(Boolean)&&{who})};
}
// A byte-only replacement has no resource namespace. Never attach a CSV
// from the running installation to an unrelated replacement script.
function parse(bytes){
 return projectText(sceneReader(new Map())({name:'',read:()=>bytes}));
}
function scripts(dir){
 const data=catalog(dir),scene=sceneReader(data.resources);
 return data.items.map(item=>({...item,parse:()=>projectText(scene(item)),parseReplacement:parse}));
}
function semanticScenes(dir){
 const data=catalog(dir);
 return models(data.items,data.resources);
}
function patchLines(base,found){
 const roots=new Set();
 for(const dir of found.dirs)if(/^scripts$/i.test(path.basename(dir)))roots.add(path.dirname(dir));
 for(const file of found.files.values())if(file.path&&/\.vndat$/i.test(file.name))roots.add(path.dirname(file.path));
 for(const root of roots)if(path.resolve(root).toLowerCase()===path.resolve(found.running).toLowerCase())roots.delete(root);
 // Do not combine a script in one installation with a table in another.
 if(roots.size!==1)return base;
 const patch=catalog([...roots][0],true),scene=sceneReader(patch.resources);
 if(!patch.items.length&&!patch.resources.size)return base;
 const replacements=new Map(),originals=patch.resources.size?catalog(found.running).items:[];
 for(const item of patch.items){
  const key=item.name.toLowerCase();
  replacements.set(key,replacements.has(key)?null:item);
 }
 const list=base.map((own,i)=>{
  const key=own.name.toLowerCase();
  // A CSV-only patch uses the running script's commands, never its tables.
  const item=replacements.has(key)?replacements.get(key):originals[i];
  if(!item||item.name.toLowerCase()!==key)return own;
  let model;
  try{model=scene(item);}catch{return own;}
  const result=projectText(model);
  if(result.lines.length!==own.lines.length||result.anchors.some((v,k)=>v!==own.anchors[k]))return own;
  if(result.lines.every((v,k)=>v===own.lines[k]))return own;
  // Only a unique CSV key proves alignment without the normal pair check.
  const keyed=model.records.filter(isBody).every((r,k)=>r.text===own.lines[k]||typeof r.tableRef?.[1]==='string');
  return {...own,lines:result.lines,patched:true,keyed};
 });
 const first=list.find(s=>s.patched);
 if(first)first.patchFiles=patch.files;
 return list;
}
function unsupported(dir){
 try{
  const data=catalog(dir);
  // Some limits (e.g. CSV fields) are known only after a command uses a table.
  const inspect=sceneReader(data.resources,()=>{data.issue=budget;});
  for(const item of data.items){
   if(data.issue)break;
   inspect(item);
  }
  return data.issue;
 }catch(e){if(e.message.startsWith('LIGHTVN_'))return e.message;}
 return '';
}
module.exports={id:'lightvn',hint:'*.vndat / Scripts',scenes:scripts,sources,parse,unsupported,project,patchLines,archives:()=>[],test:()=>false,
 semanticScenes,semanticSources:sources,semanticVersion:'lightvn-2'};
