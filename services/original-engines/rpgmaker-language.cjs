// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const rpg=require('./rpgmaker.cjs');
const {observe}=require('./script-language.cjs');

// The name box, Actors, System.locale, plugin parameters and voice names can all
// have a language of their own. Parse the bare event files so \N[n] stays empty.
function* eventFiles(dir){
 for(const name of fs.readdirSync(dir).filter(rpg.test)){
  yield {name,...rpg.parse(fs.readFileSync(path.join(dir,name)))};
 }
}

// A single directory represents one installed track. Report conflicting evidence
// separately, never turn a majority language into a selectable edition. Callers
// which already compared event files may pass {dir,scenes:[{name,...parse(buf)}]}.
function evidence(input){
 const found=new Set();
 try{
  const scenes=typeof input==='string'?eventFiles(input):input.scenes;
  for(const {name,keys,lines} of scenes){
   if(!rpg.test(name))continue;
   const choices=new Map();
   for(const [i,key] of keys.entries()){
    const match=/^((?:[et]\d+\.p\d+|c\d+)):([msc])#\d+$/.exec(key);
    if(!match||typeof lines[i]!=='string')continue;
    const text=lines.unexpanded?.get(i)??lines[i];
    if(match[2]==='c'){
     const group=match[1];
     if(!choices.has(group))choices.set(group,[]);
     choices.get(group).push(text);
    }else observe(text,found);
   }
   for(const options of choices.values())observe(options.join(' '),found);
  }
 }catch{return {language:'',languages:[]};}
 const languages=[...found].sort();
 return {language:languages.length===1?languages[0]:'',languages};
}
module.exports={evidence};
