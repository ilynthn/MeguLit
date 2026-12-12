// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Keep the profile's existing fingerprints, encoding, archive and loose-patch
// precedence. A profile without an instruction reader has no semantic model.
const readers={
 suika2:()=>require('./suika2-rows.cjs'),
 nvlist:()=>require('./nvlist-rows.cjs'),
 vnds:()=>require('./vnds-rows.cjs'),
 pymo:()=>require('./pymo-rows.cjs'),
 pywright:()=>require('./pywright-rows.cjs'),
 instead:()=>require('./instead-rows.cjs'),
 airnovel:()=>require('./airnovel-rows.cjs'),
};
module.exports=(engine,profileOf,decode)=>({
 semanticSources(dir){
  return readers[profileOf(dir)?.id]?engine.sources(dir):[];
 },
 semanticScenes(dir){
  const profile=profileOf(dir),read=readers[profile?.id]?.();
  if(!read)return [];
  const sources=[];
  for(const scene of engine.scenes(dir)){
   try{sources.push({name:scene.name,source:decode(profile,scene.read()).replace(/^\uFEFF/,'')});}catch{}
  }
  const catalog=read.catalog?.(sources);
  return sources.map(({source,name})=>read.parse(source,name,catalog)).filter(scene=>scene?.records.length);
 },
});
