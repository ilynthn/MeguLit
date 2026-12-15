// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {sample,inventoryCache}=require('./script-language.cjs');
const rpg=require('./rpgmaker.cjs');
const cached=inventoryCache();

// Parse bare data so neither the interface nor Actors can supply a language.
function* eventFiles(files){
 for(const file of files)yield {name:path.basename(file),...rpg.parse(fs.readFileSync(file))};
}

function edition(scenes){
 const rows=[];
 for(const {name,keys,lines,unexpanded} of scenes){
  if(!rpg.test(name))continue;
  for(let i=0;i<keys.length;i++){
   if(!/^(?:[et]\d+\.p\d+|c\d+):[msc]#\d+$/.test(keys[i])||typeof lines[i]!=='string')continue;
   const text=unexpanded?.[i]??lines[i];
   if(text.includes('\n')){
    for(const row of text.split(/\r?\n/))rows.push(row);
   }else rows.push(text);
  }
 }
 return sample(rows);
}

/**
 * Accept a data directory or {scenes:[{name,...rpg.parse(buf)}]} including
 * unexpanded actor overrides. A nonempty language is always in languages,
 * even for short editions. In-memory editions may change without file I/O.
 */
function evidence(input){
 try{
  if(typeof input!=='string')return edition(input.scenes);
  const dir=path.resolve(input);
  const files=fs.readdirSync(dir).filter(rpg.test).sort().map(name=>path.join(dir,name));
  return cached(dir,files,()=>edition(eventFiles(files)));
 }catch{return {language:'',languages:[]};}
}
module.exports={evidence};
