// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');
const sources=dir=>kit.files(dir,{name:/\.vndat$/i});
const story=name=>/^scripts\/(?:[^/]+\/)*[^/]+\.txt$/i.test(name)&&
 !/(?:^|\/)(?:system|config|menu|macros?|ui|settings?|title|save|load|backlog|init|common)(?:\/|\.txt$)/i.test(name);
function archive(dir,resources){
 const out=[];let total=0,extra=0;
 for(const file of sources(dir)){
  const entries=kit.zipList(file,8<<20);
  for(const e of entries||[]){
   // Only a scenario command may request a table or the stock name macro.
   // Keep auxiliary entries out of the default index and its script budget.
   if(!story(e.name)){
    if(!resources||!/^scripts\/(?:system\/macros\.txt|.+\.csv)$/i.test(e.name))continue;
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
const scripts=dir=>archive(dir);
function semanticScenes(dir){
 const resources=new Map(),scenes=archive(dir,resources);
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
module.exports={id:'lightvn',hint:'*.vndat / Scripts',scenes:scripts,sources,parse,unsupported,archives:()=>[],test:()=>false,
 semanticScenes,semanticSources:sources,semanticVersion:'lightvn-1'};
