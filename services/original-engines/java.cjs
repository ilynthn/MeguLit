// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {ENGINES}=require('./makers.cjs');
const ink=require('./ink-rows.cjs');

// Java/libGDX has no shared message opcode. blade-ink loads compiled Ink
// JSON from game assets. Keep the Java reader's JAR and loose asset discovery,
// then let Ink validate inkVersion/root and interpret the actual commands.
const assets=dir=>ENGINES.java.scenes(dir).filter(s=>/\.json$/i.test(s.name));
function semanticScenes(dir){
 const models=[];
 for(const s of assets(dir)){
  const jar=/\.jar$/i.test(s.file);
  const name=jar?path.relative(dir,s.file).replace(/\\/g,'/')+'/'+s.name:s.name;
  let source;
  try{
   const buf=s.read();
   if(buf.length>(32<<20))continue;
   source=new TextDecoder('utf-8',{fatal:true}).decode(buf);
  }catch{continue;}
  for(const model of ink.parse(source,name))models.push(model);
 }
 return models;
}
const semanticSources=dir=>[...new Set(assets(dir).map(s=>s.file))];
module.exports={semanticSources,semanticScenes};
