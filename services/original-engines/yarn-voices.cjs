// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Yarn Spinner for Unity 2.x Localization stores a separate asset dictionary.
// It may be sparse or reordered and is not restricted to AudioClips.
function attach(loc,table,clip){
 if(!Array.isArray(table?.keys)||!Array.isArray(table.values)||table.keys.length!==table.values.length)return;
 const known=new Set(loc.keys);
 for(const [i,key] of table.keys.entries()){
  if(!known.has(key))continue;
  const voices=loc.voices??=new Map();
  voices.set(key,voices.has(key)?null:clip(table.values[i]));
 }
}

// A game may contain several projects with overlapping line IDs. Match only
// the selected source language; conflicting bindings stay unresolved.
function resolve(locs,src){
 const result=new Map();
 if(!src)return result;
 for(const loc of locs){
  if(!loc.voices||loc.locale.toLowerCase()!==src.loc)continue;
  for(const [i,key] of loc.keys.entries()){
   if(!loc.voices.has(key))continue;
   const clip=loc.voices.get(key);
   result.set(key,src.map.get(key)!==loc.values[i]||result.has(key)&&result.get(key)!==clip?null:clip);
  }
 }
 return result;
}
module.exports={attach,resolve};
