// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {scriptTable}=require('../../core/rgss-scripts.cjs');
const {aceMessageSystem}=require('./rpgmaker-plugins.cjs');

function loose(dir){
 const file=path.join(dir,'Data','Scripts.rvdata2');
 try{if(fs.lstatSync(file).isFile())return file;}catch{}
}

// Use the existing bounded, data-only Marshal reader. Script order matters:
// plugin definitions after Main are not available during the game loop.
function installed(buffer){
 const rows=scriptTable(buffer).rows;
 const main=rows.findIndex(r=>r.name==='Main');
 if(main<0)return false;
 return rows.slice(0,main).some(row=>{
  const text=row.source.toString('utf8').replace(/^\uFEFF/,'').replace(/\r/g,'')
   .replace(/^=begin\b[\s\S]*?(?:^=end\b[^\n]*|$(?![\s\S]))/gm,'').split(/^__END__$/m,1)[0];
  if(!/^\s*\$imported\s*\[\s*(['"])YEA-MessageSystem\1\s*\]\s*=\s*true\s*(?:#.*)?$/m.test(text))return false;
  return /^class\s+Window_Message\s*<\s*Window_Base\b/m.test(text)&&
   /^[ \t]*def\s+namebox_escape_characters\b/m.test(text)&&/^[ \t]*def\s+message_escape_characters\b/m.test(text);
 });
}

function plugins(dir,archives,list,read){
 try{
  const file=loose(dir);
  let buf;
  if(file){
   if(fs.statSync(file).size>8<<20)return;
   buf=fs.readFileSync(file);
  }else{
   const candidates=[];
   for(const file of archives){
    if(!/\.rgss3a$/i.test(file))continue;
    for(const entry of list(file)||[]){
     if(/^Data\/Scripts\.rvdata2$/i.test(entry.name))candidates.push({file,entry});
    }
   }
   if(candidates.length!==1||candidates[0].entry.size>8<<20)return;
   buf=read(candidates[0].file,candidates[0].entry);
  }
  if(installed(buf))return new Map([[aceMessageSystem,{}]]);
 }catch{
  // A damaged or custom script table does not invalidate the map events.
 }
}
module.exports={loose,plugins};
