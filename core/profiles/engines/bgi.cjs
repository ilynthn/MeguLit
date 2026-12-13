// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Newer hooks also use the name BGI. Only the affected game's Seed opts in.
module.exports={
 engine:'bgi',
 settings:{source:{scriptSemantics:true}},
 // Without glyph boxes, only a page made of distinct, already displayed
 // sentences is evidence. A single line drawn twice is common during play.
 backlogPage(dialogue,side,recent,glued,minLength){
  if(dialogue==='EmbedBGI'){
   // HookBridge sends a longer multiline batch as hookPageText without
   // a role. A regular auxiliary message still needs the observed role.
   const page=side.type==='hookPageText'&&side.role===undefined;
   if(side.sourceName!==dialogue||!page&&side.role!==0||recent.length<2)return false;
   // EmbedBGI lays out its backlog in reading order, with indented
   // narration and bracketed name plates. A voiced entry above the
   // visible tail may be rendered twice (normal and highlighted).
   const keys=recent.map(r=>r.key),matched=new Set();
   const entries=side.text.split(/(?=　|【)/u);
   for(let i=entries.length-1;i>=0;i--){
    const body=entries[i].replace(/^【[^】\r\n]{1,16}】/u,'');
    const rows=glued(body,keys);
    if(i===entries.length-1&&rows?.at(-1)!==keys.at(-1))return false;
    // An earlier voiced sentence can be incomplete in the live stream.
    // Ignore only an identical named pair, never count it as a match.
    if(!rows?.length){
     if(entries[i]===entries[i-1]&&body!==entries[i]){i--;continue;}
     return false;
    }
    for(const row of rows)if(row.length>=minLength)matched.add(row);
    if(matched.size>=2)return true;
   }
   return false;
  }
  if(dialogue!=='BGI'||!['BGI','WideCharToMultiByte','MultiByteToWideChar'].includes(side.sourceName))return false;
  const rows=glued(side.text,recent.map(r=>r.key));
  return rows?.filter(s=>s.length>=minLength).length>=2;
 }
};
