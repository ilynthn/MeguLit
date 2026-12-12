// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const bridge=require('./rust-reader.cjs');

// A typed member selects its own grammar. In particular, compatibility
// scans of .txt and .scx files are never inputs to a script model.
function accepts(name){
 if(/(?:^|[\\/])(?:saves?|cache|\.megulit)(?:[\\/]|$)/i.test(name))return false;
 return /\.(?:ks|rpy|dtl|dch|was|lsb)$/i.test(name)||/^project\.(?:binary|godot)$/i.test(name);
}

// Ren'Py pairs tl/<language>/<primary>. An outer directory belongs to
// the primary key, not to the translation prefix. Preserve the base path.
function renpyEntry(entry){
 const match=/^(.+\/)tl\/([^/]+)\/(.+\.rpy)$/i.exec(entry.name);
 return match?{...entry,name:'tl/'+match[2]+'/'+match[1]+match[3]}:entry;
}

function reader(directory){
 function semanticSources(dir,root){
  const files=directory.sources(dir);
  return root?[...files,bridge.executable(root)]:files;
 }

 function semanticScenes(dir,root){
  const entries=directory.scenes(dir).map(e=>({...e,name:e.name.replaceAll('\\','/')}));
  if(entries.length>4096)return [];
  const models=[];
  const scripts=entries.filter(e=>/\.lsb$/i.test(e.name));
  if(scripts.length){
   const {semanticScript}=require('./livemaker-reader.cjs');
   // Validate the whole LSB group as the VF reader does. A truncated
   // sibling must not expose a partial story or silence an unrelated DTL.
   try{
    const group=scripts.map(e=>semanticScript(e.read(),e.name));
    models.push(...group.filter(m=>m.records.length));
   }catch(error){if(!error?.code?.startsWith('LIVEMAKER_'))throw error;}
  }
  if(entries.some(e=>/\.dtl$/i.test(e.name)))models.push(...require('./godot-dialogic-rows.cjs').models(entries));
  if(entries.some(e=>/\.was$/i.test(e.name)))models.push(...require('./air-was-rows.cjs').models(entries));
  for(const [engine,ext] of [['kag',/\.ks$/i],['renpy',/\.rpy$/i]]){
   // Cross-file macros, characters and menus require the entire group.
   // Use framed input. Do not materialize paths from an archive on disk.
   const files=entries.filter(e=>ext.test(e.name));
   if(files.length)models.push(...bridge.framed(root,engine,engine==='renpy'?files.map(renpyEntry):files));
  }
  const order=new Map(entries.map((e,i)=>[e.name,i]));
  return models.sort((a,b)=>order.get(a.name)-order.get(b.name));
 }
 return {semanticSources,semanticScenes,semanticVersion:'inner-script-2'};
}

module.exports={accepts,reader};
