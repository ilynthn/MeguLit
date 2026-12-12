// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path').posix;
const readers={
 gdevelop:require('./gdevelop-rows.cjs'),
 construct:require('./construct-rows.cjs'),
 ink:{
  files(dir,es){
   return es.filter(e=>{
    if(/\.ink(?:\.json)?$/i.test(e.name))return true;
    if(!/\.json$/i.test(e.name))return false;
    try{return /"inkVersion"\s*:/.test(e.head(4096).toString('utf8'));}catch{return false;}
   });
  },
  parse:(source,name)=>require('./ink-rows.cjs').parse(source,name),
 },
 bitsy:{
  files(dir,es){
   return es.filter(e=>/\.bitsy$/i.test(e.name)||(/\.(?:html?|txt)$/i.test(e.name)&&e.size<4*1024*1024&&
    /bitsyGameData|(?:^|\n)DLG\s+\S/i.test(e.head(e.size).toString('utf8'))));
  },
  parse:(source,name)=>require('./bitsy-rows.cjs').parse(source,name),
 },
 gbstudio:{
  files(dir,es){
   const projects=es.filter(e=>/\.gbsproj$/i.test(e.name));
   if(!projects.length)return [];
   const roots=projects.map(e=>path.join(path.dirname(e.name),'project/').toLowerCase());
   return projects.concat(es.filter(e=>/\.gbsres$/i.test(e.name)&&roots.some(root=>e.name.toLowerCase().startsWith(root))));
  },
  parse:(source,name)=>require('./gbstudio-rows.cjs').parse(source,name),
 },
};
function install(engines,entries){
 for(const [id,reader] of Object.entries(readers)){
  const project=id==='gbstudio'||id==='bitsy'||id==='construct';
  const files=dir=>reader.files(dir,entries(dir,true,project)).sort((a,b)=>a.name.localeCompare(b.name));
  engines[id].semanticSources=dir=>[...new Set(files(dir).map(e=>e.from||e.name))];
  engines[id].semanticScenes=dir=>{
   const results=new Map();
   for(const e of files(dir)){
    if(e.dependency)continue;
    let source;try{source=e.read().toString('utf8').replace(/^\uFEFF/,'');}catch{continue;}
    const scenes=reader.parse(source,e.name);
    if(!scenes.length)continue;
    // A failed build must not hide its source. Prefer the compiled
    // program only once it has produced records for the same project.
    const key=id==='ink'?e.name.toLowerCase().replace(/(?:\.ink)?\.json$/,'.ink'):e.name;
    if(!results.has(key)||/\.json$/i.test(e.name))results.set(key,scenes);
   }
   return [...results.values()].flat();
  };
 }
}
module.exports={install};
