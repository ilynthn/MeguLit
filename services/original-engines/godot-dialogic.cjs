// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// GDPC v2/v3, Dialogic 2 text timelines. Format references in THIRD-PARTY.md.
const kit=require('./kit.cjs');
const path=require('node:path');
const utf8=new TextDecoder('utf-8',{fatal:true});
function region(file){
 const size=kit.size(file);
 if(size<40)return null;
 if(/\.pck$/i.test(file))return kit.head(file,4).toString('latin1')==='GDPC'?{start:0,end:size}:null;
 const tail=kit.tail(file,12);
 if(tail.toString('latin1',8)!=='GDPC'||kit.head(file,2).toString('latin1')!=='MZ')return null;
 const end=size-12,start=end-Number(tail.readBigUInt64LE());
 return start>=2&&end-start>=40&&kit.readAt(file,start,4).toString('latin1')==='GDPC'?{start,end}:null;
}
function packs(dir){
 return kit.files(dir,{name:/\.(?:exe|pck)$/i}).filter(region);
}
function entries(file,characters=false){
 const {start,end}=region(file),h=kit.readAt(file,start,40);
 const version=h.readUInt32LE(4),flags=h.readUInt32LE(20);
 if(![2,3].includes(version)||flags&~2)return [];
 const base=Number(h.readBigUInt64LE(24))+(version===3||flags&2?start:0);
 const index=start+(version===3?Number(h.readBigUInt64LE(32)):96);
 if(index<start+40||index+4>end||base>end)return [];
 const count=kit.readAt(file,index,4).readUInt32LE();
 if(!count||count>100000)return [];
 const b=kit.readAt(file,index+4,Math.min(end-index-4,16<<20,count*1064));
 const out=[],names=new Set();
 let p=0,total=0;
 for(let i=0;i<count;i++){
  const n=b.readUInt32LE(p);p+=4;
  if(!n||n>1024||p+n+36>b.length)return [];
  const name=utf8.decode(b.subarray(p,p+n)).replace(/\0+$/,'').replace(/^res:\/\//,'');p+=n;
  const offset=base+Number(b.readBigUInt64LE(p)),size=Number(b.readBigUInt64LE(p+8)),mode=b.readUInt32LE(p+32);p+=36;
  if(!/\.dtl$/i.test(name)&&!(characters&&/\.dch$|^project\.(?:binary|godot)$/i.test(name)))continue;
  if(mode||names.has(name)||/[:\\\0]|(?:^|\/)\.\.?(?:\/|$)|^\//.test(name))return [];
  if(offset<start+40||offset+size>end||size>4<<20||(total+=size)>32<<20||out.length>=4096)return [];
  names.add(name);
  out.push({name,offset,size,read:()=>kit.readAt(file,offset,size)});
 }
 const min=index+4+p;
 return out.every(e=>version===3?e.offset+e.size<=index:e.offset>=min)?out:[];
}
function packed(files,characters){
 // Do not guess patch priority when several packages contain timelines.
 const sets=files.map(f=>{try{return entries(f,characters);}catch{return [];}}).filter(a=>a.some(e=>/\.dtl$/i.test(e.name)));
 return sets.length===1?sets[0]:[];
}
// Explicit semantic reads also accept minimal editor projects. Automatic
// discovery requires a runnable project with a Dialogic plugin marker.
function projectFile(file,application){
 const size=kit.size(file);
 if(size<0||size>4<<20)return false;
 const text=kit.head(file,65536).toString('utf8');
 if(!/(?:^\[dialogic\]\s*$|res:\/\/addons\/dialogic\/(?:plugin\.cfg|Core\/DialogicGameHandler\.gd))/m.test(text))return false;
 if(!application)return true;
 if(!/^config_version=5\s*$/m.test(text))return false;
 let section='',main=false,plugin=false;
 for(const line of text.split(/\r?\n/)){
  if(line.startsWith('['))section=line.trim();
  if(section==='[application]'&&/^run\/main_scene="(?:res:\/\/[^"\r\n]+\.t?scn|uid:\/\/[a-z0-9]+)"\s*$/.test(line))main=true;
  if(section==='[dialogic]'||
    section==='[editor_plugins]'&&/^enabled=.*"res:\/\/addons\/dialogic\/plugin\.cfg"/.test(line)||
    section==='[autoload]'&&/^Dialogic="\*?res:\/\/addons\/dialogic\/Core\/DialogicGameHandler\.gd"/.test(line))plugin=true;
 }
 return main&&plugin;
}
const application=file=>projectFile(file,true);
function loose(dir,app=false){
 const project=path.join(dir,'project.godot');
 if(!projectFile(project,app))return [];
 if(app&&kit.names(dir).some(f=>/\.pck$/i.test(f)))return [];
 const skip=/^(?:\.|addons$|user$|saves?$|savedata$|logs?$|cache$)/i;
 const files=kit.walk(dir,6,n=>/\.(?:dtl|dch)$/i.test(n),[],{test:n=>skip.test(n)||kit.backupDirectory(n)});
 if(files.length>4096||!files.some(f=>/\.dtl$/i.test(f)))return [];
 let total=0;
 const items=[];
 for(const file of [project,...files.sort()]){
  const size=kit.size(file);
  if(size<0||size>4<<20||(total+=size)>32<<20)return [];
  items.push({file,name:path.relative(dir,file).replace(/\\/g,'/'),read:()=>kit.readAt(file,0,size)});
 }
 return items;
}
function sources(dir){
 const files=packs(dir);
 return files.length?files:loose(dir,true).map(e=>e.file);
}
function scenes(dir){
 const files=packs(dir);
 if(files.length)return packed(files,false);
 const items=loose(dir,true);
 if(!items.length)return [];
 const names=require('./godot-dialogic-characters.cjs').characters(items);
 const {timeline}=require('./godot-dialogic-rows.cjs');
 return items.filter(e=>/\.dtl$/i.test(e.name)).map(e=>{
  // Resolve character remaps and formatting with the same event parser
  // used for semantic reads. Do not index unresolved variable fragments.
  function project(bytes){
   const rows=timeline(bytes,e.name,names)?.records.filter(r=>
    (r.kind==='dialogue'||r.kind==='narration')&&!r.refs?.length)||[];
   const who=rows.map(r=>r.speaker||'');
   return {lines:rows.map(r=>r.text),anchors:[],...(who.some(Boolean)&&{who})};
  }
  return {...e,parse:()=>project(e.read()),parseReplacement:project};
 });
}
function semanticSources(dir){
 const files=packs(dir);
 return files.length?files:loose(dir).map(e=>e.file);
}
function semanticScenes(dir){
 const files=packs(dir);
 const items=files.length?packed(files,true):loose(dir);
 return require('./godot-dialogic-rows.cjs').models(items);
}
function parse(bytes){
 const lines=[],who=[],anchors=[],rows=utf8.decode(bytes).split(/\r?\n/);
 for(let i=0;i<rows.length;i++){
  let row=rows[i].trim();
  if(!row||/^(?:#|\/\/|\[|-|(?:join|leave|update|if|elif|else|label|jump|return|set|do|end)(?:\s|:|$))/i.test(row))continue;
  while(row.endsWith('\\')&&i+1<rows.length)row=row.slice(0,-1)+'\n'+rows[++i].trim();
  const speaker=/^([^:\n()]{1,64}?)(?:\s*\([^)]*\))?:\s+/.exec(row);
  const text=row.slice(speaker?.[0].length||0).trim();
  if(!text||text.includes('res://'))continue;
  lines.push(text);who.push(speaker?.[1].trim()||'');
 }
 return {lines,anchors,...(who.some(Boolean)?{who}:{})};
}
module.exports={id:'godot-dialogic',hint:'GDPC / Dialogic (*.dtl)',sources,scenes,parse,region,application,archives:()=>[],test:()=>false,
 semanticSources,semanticScenes};
