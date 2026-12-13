// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');
const packs=dir=>kit.files(dir,{name:/\.vndat$/i});
const story=name=>/^scripts\/(?:[^/]+\/)*[^/]+\.txt$/i.test(name)&&
 !/(?:^|\/)(?:system|config|menu|macros?|ui|settings?|title|save|load|backlog|init|common)(?:\/|\.txt$)/i.test(name);
const auxiliary=name=>/^scripts\/(?:system\/macros\.txt|.+\.csv)$/i.test(name);
function archive(files,resources){
 const out=[];let total=0,extra=0;
 for(const file of files){
  const entries=kit.zipList(file,8<<20);
  for(const e of entries||[]){
   // Only a scenario command may request a table or the stock name macro.
   // Keep auxiliary entries out of the default index and its script budget.
   if(!story(e.name)){
    if(!resources||!auxiliary(e.name))continue;
    const key=e.name.toLowerCase();
    if(resources.has(key)){resources.set(key,null);continue;}
    if(resources.size>=4096)continue;
    if(e.encrypted||e.comp>4<<20||e.raw>4<<20){resources.set(key,null);continue;}
    resources.set(key,()=>{
     if((extra+=e.raw)>32<<20)return;
     const data=kit.zipRead(file,e);
     if(data.length===e.raw)return kit.decodeText(data);
    });
    continue;
   }
   if(e.encrypted)throw Error('LIGHTVN_ENCRYPTED_SCRIPT');
   if(e.comp>4<<20||e.raw>4<<20||(total+=e.raw)>32<<20||out.length>=4096)throw Error('LIGHTVN_SCRIPT_BUDGET');
   out.push({name:e.name,read(){
    const data=kit.zipRead(file,e);
    if(data.length!==e.raw)throw Error('LIGHTVN_INVALID_SIZE');
    return data;
   }});
  }
 }
 return out;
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
function loose(dir){
 const manifest=project(dir);
 if(!manifest)return null;
 const files=[manifest],items=[],resources=new Map();
 let total=0;
 const skip={test:n=>/^(?:\.|save|logs?$|cache$)/i.test(n)||kit.backupDirectory(n)};
 const paths=kit.walk(path.join(dir,'Scripts'),5,n=>/\.(?:txt|csv)$/i.test(n)&&!kit.backupDirectory(n),[],skip).sort();
 for(const file of paths){
  const name=path.relative(dir,file).replace(/\\/g,'/');
  if(!story(name)&&!auxiliary(name))continue;
  const size=kit.size(file);
  if(size<0||size>4<<20||(total+=size)>32<<20||files.length>4096)return null;
  const read=()=>{
   const bytes=kit.readAt(file,0,size);
   if(bytes.length!==size)throw Error('LIGHTVN_INVALID_SIZE');
   return bytes;
  };
  files.push(file);
  if(story(name))items.push({name,read});
  else{
   const key=name.toLowerCase();
   resources.set(key,resources.has(key)?null:()=>kit.decodeText(read()));
  }
 }
 return {files,items,resources};
}
function sources(dir){
 const files=packs(dir);
 return files.length?files:loose(dir)?.files||[];
}
function scripts(dir){
 const files=packs(dir);
 if(files.length)return archive(files);
 const data=loose(dir);
 if(!data)return [];
 const scene=require('./lightvn-rows.cjs').sceneReader(data.resources);
 const {isBody}=require('../../core/script-line-sync.cjs');
 // A loose project may continue the page, wait inline, or load a CSV.
 // Use the existing command parser for both original and replacement text.
 return data.items.map(item=>{
  function projectText(read){
   const model=scene({name:item.name,read});
   const rows=model.records.filter(r=>isBody(r)&&!r.refs?.length);
   const who=rows.map(r=>r.speaker||'');
   return {lines:rows.map(r=>r.text),anchors:[],...(who.some(Boolean)&&{who})};
  }
  return {...item,parse:()=>projectText(item.read),parseReplacement:bytes=>projectText(()=>bytes)};
 });
}
function semanticScenes(dir){
 const files=packs(dir),data=files.length?null:loose(dir);
 const resources=data?.resources||new Map(),scenes=data?.items||archive(files,resources);
 return require('./lightvn-rows.cjs').models(scenes,resources);
}
// Conservative subset of explicit text mode. Do not guess whether arbitrary
// Japanese lines, Lua expressions or character window commands are dialogue.
function parse(bytes){
 const lines=[],anchors=[];
 let active=false;
 for(const row of kit.decodeText(bytes).split(/\r?\n/)){
  const t=row.trim();
  if(!t||t.startsWith('//'))continue;
  if(t.startsWith('~')){active=false;continue;}
  const start=t.startsWith('"'),cont=active&&t.startsWith('.');
  if(!start&&!cont)continue;
  const text=t.slice(1).replace(/"$/,'').replace(/\\n/g,'\n').trim();
  if(!text||text.startsWith('//'))continue;
  if(cont)lines[lines.length-1]+='\n'+text;else lines.push(text);
  active=!t.endsWith('"');
 }
 return {lines,anchors};
}
function unsupported(dir){
 try{scripts(dir);}catch(e){if(e.message.startsWith('LIGHTVN_'))return e.message;}
 return '';
}
module.exports={id:'lightvn',hint:'*.vndat / Scripts',scenes:scripts,sources,parse,unsupported,project,archives:()=>[],test:()=>false,
 semanticScenes,semanticSources:sources,semanticVersion:'lightvn-1'};
