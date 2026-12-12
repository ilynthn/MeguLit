// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Keep semantic-only readers out of the generic HTML5 engine list. A
// packaged platform's ordinary scenes(), sources() and probes stay intact.
function documents(entries,pattern,reader,accept){
 const limit=4*1024*1024;
 function select(dir){
  const candidates=[];
  let total=0;
  for(const e of entries(dir,true,true)){
   if(!pattern.test(e.name)||e.size<1||e.size>limit||/(?:^|\/)\.\.(?:\/|$)/.test(e.name))continue;
   if((total+=e.size)>48*1024*1024||candidates.length>=1024)break;
   try{if(!accept||accept(e))candidates.push(e);}catch{}
  }
  return candidates.sort((a,b)=>a.name.localeCompare(b.name));
 }
 return {
  semanticSources:dir=>[...new Set(select(dir).map(e=>e.from||e.name))],
  semanticScenes:dir=>select(dir).flatMap(e=>{
   let text;
   try{
    const buf=e.read();
    if(buf.length>limit)return [];
    text=new TextDecoder('utf-8',{fatal:true}).decode(buf);
   }catch{return [];}
   return reader.parse(text,e.name);
  })
 };
}
function install(engines,entries){
 const htmlvn=require('./htmlvn-rows.cjs');
 const kag=require('./web-kag-rows.cjs');
 for(const id of ['htmlvn','novelsphere','nvlmaker']){
  const reader=id==='htmlvn'?documents(entries,/\.xml$/i,htmlvn,e=>e.head(4096).includes(htmlvn.namespace)):
   kag.install(id,entries);
  Object.defineProperty(engines,id,{value:{id,...reader},enumerable:false});
 }
 // A package.json and an HTML shell alone do not identify a script
 // grammar. Only route projects with an explicit story loader.
 Object.assign(engines.html5,{
  semanticVersion:'html5-tuesday-1',
  semanticSources:dir=>[...new Set(require('./tuesday-rows.cjs').sources(entries(dir,false,true)).map(e=>e.from||e.name))],
  semanticScenes:dir=>require('./tuesday-rows.cjs').scenes(entries(dir,false,true))
 });
 Object.assign(engines.love,require('./talkies-rows.cjs').install(entries));
 Object.assign(engines.defold,require('./defork-rows.cjs').install(entries));
 Object.assign(engines.solar2d,require('./corona-vn-rows.cjs').install(entries));
 Object.assign(engines.cocos,require('./dream-avg-rows.cjs').install(entries));
 Object.assign(engines.decker,documents(entries,/\.(?:deck|html?)$/i,require('./decker-rows.cjs'),
  e=>/\.deck$/i.test(e.name)||/<script\b[^>]*\blanguage=["']decker["']/i.test(e.head(16384).toString('utf8'))));
}
module.exports={install};
