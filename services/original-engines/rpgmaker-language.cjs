// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {observe}=require('./script-language.cjs');
const rpg=require('./rpgmaker.cjs');

// The name box, Actors, System.locale, plugin parameters and voice names can all
// have a language of their own. Parse the bare event files so \N[n] stays empty.
function* eventFiles(dir){
 for(const name of fs.readdirSync(dir).filter(rpg.test)){
  yield {name,...rpg.parse(fs.readFileSync(path.join(dir,name)))};
 }
}

const MIN_ROWS=20, MIN_SHARE=0.05, DOMINANT_SHARE=0.90;
// Input is a data directory or {scenes:[{name,...rpg.parse(buf)}]}.
// Keep the parser's optional unexpanded overrides when copying a scene.
// Count a mixed row once in the denominator and once per observed language.
function evidence(input){
 const counts=new Map();
 let total=0;
 try{
  const scenes=typeof input==='string'?eventFiles(input):input.scenes;
  for(const {name,keys,lines,unexpanded} of scenes){
   if(!rpg.test(name))continue;
   for(const [i,key] of keys.entries()){
    if(!/^(?:[et]\d+\.p\d+|c\d+):[msc]#\d+$/.test(key)||typeof lines[i]!=='string')continue;
    for(const row of (unexpanded?.[i]??lines[i]).split(/\r?\n/)){
     const found=new Set();
     observe(row,found);
     if(!found.size)continue;
     total++;
     for(const lang of found)counts.set(lang,(counts.get(lang)||0)+1);
    }
   }
  }
 }catch{return {language:'',languages:[]};}
 const languages=[],dominant=[];
 for(const [lang,n] of counts){
  if(n>=MIN_ROWS&&n/total>=MIN_SHARE)languages.push(lang);
  if(n/total>=DOMINANT_SHARE)dominant.push(lang);
 }
 return {language:dominant.length===1?dominant[0]:'',languages:languages.sort()};
}
module.exports={evidence};
