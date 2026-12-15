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
function entries(file){
 const {start,end}=region(file),h=kit.readAt(file,start,40);
 const version=h.readUInt32LE(4),flags=h.readUInt32LE(20);
 if(![2,3].includes(version)||flags&~2)return null;
 const base=Number(h.readBigUInt64LE(24))+(version===3||flags&2?start:0);
 const index=start+(version===3?Number(h.readBigUInt64LE(32)):96);
 if(index<start+40||index+4>end||base>end)return null;
 const count=kit.readAt(file,index,4).readUInt32LE();
 if(!count||count>100000)return null;
 const b=kit.readAt(file,index+4,Math.min(end-index-4,16<<20,count*1064));
 const scripts=[],cast=[],names=new Set();
 let p=0,total=0,extra=0,complete=true;
 for(let i=0;i<count;i++){
  const n=b.readUInt32LE(p);p+=4;
  if(!n||n>1024||p+n+36>b.length)return null;
  const name=utf8.decode(b.subarray(p,p+n)).replace(/\0+$/,'').replace(/^res:\/\//,'');p+=n;
  const offset=base+Number(b.readBigUInt64LE(p)),size=Number(b.readBigUInt64LE(p+8)),mode=b.readUInt32LE(p+32);p+=36;
  const script=/\.dtl$/i.test(name);
  if(!script&&!/\.dch$|^project\.(?:binary|godot)$/i.test(name))continue;
  if(names.has(name)||/[:\\\0]|(?:^|\/)\.\.?(?:\/|$)|^\//.test(name)||offset<start+40||offset+size>end)return null;
  names.add(name);
  if(script){
   if(mode||size>4<<20||(total+=size)>32<<20||scripts.length>=4096)return null;
  }else if(!complete||mode||size>4<<20||(extra+=size)>32<<20||cast.length>=4096){
   complete=false;continue;
  }
  (script?scripts:cast).push({name,offset,size,read:()=>kit.readAt(file,offset,size)});
 }
 const min=index+4+p;
 const valid=e=>version===3?e.offset+e.size<=index:e.offset>=min;
 if(!scripts.length||!scripts.every(valid)||!cast.every(valid))return null;
 // A hidden or invalid cast entry cannot disable readable dialogue, nor
 // can we present an unresolved character ID as the speaker's name.
 const usable=complete&&total+extra<=32<<20&&scripts.length+cast.length<=4096;
 return {scripts,cast:usable?cast:null};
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
function project(dir,automatic){
 const files=packs(dir);
 let scripts,cast;
 if(files.length){
  // Do not guess patch priority when several packages contain timelines.
  const sets=files.map(f=>{try{return entries(f);}catch{return null;}}).filter(Boolean);
  if(sets.length!==1)return {scripts:[],names:null};
  ({scripts,cast}=sets[0]);
 }else{
  cast=loose(dir,automatic);
  scripts=cast.filter(e=>/\.dtl$/i.test(e.name));
 }
 return {scripts,names:cast&&require('./godot-dialogic-characters.cjs').characters(cast)};
}
function scenes(dir){
 const {scripts,names}=project(dir,true);
 return scripts.map(e=>({...e,parse:()=>parse(e.read(),e.name,names),parseReplacement:bytes=>parse(bytes,e.name,names)}));
}
function semanticSources(dir){
 const files=packs(dir);
 return files.length?files:loose(dir).map(e=>e.file);
}
function semanticScenes(dir){
 const {scripts,names}=project(dir,false);
 return require('./godot-dialogic-rows.cjs').models(scripts,names);
}
function parse(bytes,name='',names=new Map()){
 // Resolve character remaps and formatting with the same event parser
 // used for semantic reads. Do not index unresolved variable fragments.
 const {timeline}=require('./godot-dialogic-rows.cjs');
 const rows=timeline(bytes,name,names)?.records.filter(r=>
  (r.kind==='dialogue'||r.kind==='narration')&&!r.refs?.length)||[];
 const who=rows.map(r=>r.speaker||'');
 return {lines:rows.map(r=>r.text),anchors:[],...(who.some(Boolean)&&{who})};
}
module.exports={id:'godot-dialogic',hint:'GDPC / Dialogic (*.dtl)',sources,scenes,parse,region,application,archives:()=>[],test:()=>false,
 semanticSources,semanticScenes,semanticVersion:'dialogic-events-2'};
