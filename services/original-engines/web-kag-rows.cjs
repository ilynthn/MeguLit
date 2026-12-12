// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// NS KAG projects (novelsphere.js manual, flow_production and ref_config)
// and THE NVL Maker (begin_scenario, begin_bgm_se) both ship KAG sources.
// Only adapt documented dialect differences. The shared Rust KAG reader
// owns text, voices, macros, window state, style ranges and choices.
const fs=require('node:fs'),path=require('node:path');
const rust=require('./rust-reader.cjs');
const {decodeText}=require('./kit.cjs');
const valid=e=>e.size>0&&e.size<=4*1024*1024&&!/(?:^|\/)\.\.(?:\/|$)/.test(e.name);
function source(e){
 if(!e||!valid(e))return '';
 try{
  const buf=e.read();
  if(buf.length<=4*1024*1024)return decodeText(buf);
 }catch{}
 return '';
}
function configuration(entry){
 if(!entry||entry.size>256*1024)return;
 let data;
 try{data=JSON.parse(source(entry));}catch{return;}
 if(data&&Number.isInteger(data.numMessageLayers)&&Number.isInteger(data.scWidth)&&Number.isInteger(data.scHeight))return data;
}

function projects(id,entries){
 const ns=id==='novelsphere', projects=[];
 const start=ns?/^(.*?)(?:data\/)?scenario\/first\.ks$/i:/^(.*?)(?:data\/)?scenario\/prelogue\.ks$/i;
 let total=0,scanned=0;
 for(const e of entries){
  const match=start.exec(e.name);
  if(!match||!valid(e))continue;
  if(++scanned>32)return [];
  const dir=match[1].toLowerCase(), folder=e.name.slice(0,e.name.lastIndexOf('/')+1).toLowerCase();
  const config=ns&&entries.find(f=>f.name.toLowerCase()===dir+'config.json');
  const marker=entries.find(f=>{
   const name=f.name.toLowerCase();
   return name.startsWith(dir)&&(ns?/^(?:engine\/)?novelsphere(?:\.min)?\.js$/:
    /^nvlmaker(?:\.[\w-]+)*\.(?:js|json|html?)$/).test(name.slice(dir.length));
  });
  const settings=ns&&configuration(config);
  const first=source(e);
  if(!first||!/(?:^[ \t]*@|\[)(?:p|l|r|cm|ct|position|link|vo|jump|current|font|ruby|call|s)(?:\s|]|$)/mi.test(first))continue;
  const dialect=ns?/(?:^[ \t]*@|\[)o2_\w+/mi.test(first):
   /(?:^[ \t]*@|\[)vo\s+storage\s*=/mi.test(first)&&/(?:^[ \t]*@|\[)endvo\b/mi.test(first);
  if(!marker&&!settings&&!dialect)continue;
  const files=entries.filter(f=>valid(f)&&f.name.toLowerCase().startsWith(folder)&&/\.ks$/i.test(f.name));
  files.sort((a,b)=>Number(b===e)-Number(a===e)||a.name.localeCompare(b.name));
  total+=files.reduce((n,f)=>n+f.size,0);
  if(files.length>1024||projects.length>=16||total>48*1024*1024)return [];
  projects.push({ns,settings,files,sources:[...files,config,marker].filter(Boolean)});
 }
 return projects;
}

function initial(settings){
 if(!settings)return '';
 const position=[],font=[];
 for(const [key,attr] of [['PositionX','left'],['PositionY','top'],['Width','width'],['Height','height']]){
  const v=settings['messageLayerCurrent'+key];
  if(Number.isSafeInteger(v))position.push(attr+'='+v);
 }
 const size=settings.messageLayerDefaultFontSize;
 if(Number.isSafeInteger(size)&&size>0)font.push('size='+size);
 for(const [key,attr] of [['Bold','bold'],['Itaric','italic']]){
  const v=settings['messageLayerDefaultFont'+key];
  if(typeof v==='boolean')font.push(attr+'='+v);
 }
 let tags='';
 if(position.length)tags+='[position '+position.join(' ')+']';
 if(font.length)tags+='[deffont '+font.join(' ')+'][resetfont]';
 const color=settings.messageLayerDefaultFontColor;
 if(/^0x[\da-f]{6}$/i.test(color))tags+='[font color='+color+']';
 return tags?tags+'\n':'';
}
// O2 uses o2_cond/o2_exp instead of their TJS counterparts. Rewriting
// attribute names must never touch quoted values or literal text.
function nsTag(tag){
 return tag.replace(/^([ \t]*[@[])(o2_iscript|o2_endscript|waitclick)\b/i,(_,start,name)=>
  start+(name.toLowerCase()==='waitclick'?'l':name.slice(3)))
 .replace(/"[^"]*"|'[^']*'|(\s+)(o2_)?(cond|exp)(?=\s*=)/gi,(word,space,ns,key)=>
  space?space+(ns?'':'ignored_')+key:word);
}
function normalize(raw){
 return raw.replace(/^[ \t]*@[^\r\n]+|\[\[|\[(?:[^[\]"']|"[^"]*"|'[^']*')*\]/gm,nsTag);
}

function scenes(projects,root){
 if(!root)return [];
 const models=[];
 for(const [i,project] of projects.entries()){
  const names=new Map();
  const extracted=rust.extract(root,(work,out)=>{
   for(const [j,file] of project.files.entries()){
    let text=source(file);
    if(!text)continue;
    if(project.ns)text=(j===0?initial(project.settings):'')+normalize(text);
    // Do not use archive paths as filenames. dump detects loose .ks files
    // in its root, and resolves macros across files in the same project.
    const key='project'+i+'_'+String(j).padStart(4,'0')+'.ks';
    names.set(key,file.name);
    fs.writeFileSync(path.join(work,key),'\ufeff'+text,{flag:'wx'});
   }
   return ['dump',work,'--out',out];
  });
  for(const scene of extracted.sort((a,b)=>a.name.localeCompare(b.name))){
   const name=names.get(scene.name);
   if(!name)continue;
   // Keep externally visible IDs stable if another chapter is added.
   const restore=id=>id?.startsWith(scene.name)?name+id.slice(scene.name.length):id;
   for(const row of scene.records){
    row.id=restore(row.id);
    if(row.choiceGroup)row.choiceGroup=restore(row.choiceGroup);
   }
   for(const group of scene.choices)group.id=restore(group.id);
   models.push({...scene,name});
  }
 }
 return models;
}
function install(id,entries){
 const select=dir=>projects(id,entries(dir,true,true));
 return {
  semanticSources(dir,root){
   const deps=select(dir).flatMap(p=>p.sources.map(f=>f.from||f.name));
   if(root&&deps.length)deps.push(rust.executable(root));
   return [...new Set(deps)];
  },
  semanticScenes:(dir,root)=>scenes(select(dir),root)
 };
}
module.exports={install};
