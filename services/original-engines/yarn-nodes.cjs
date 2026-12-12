// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario}=require('./scenario-events.cjs');

// Localization tables are dictionaries. Only a node gives its lines an
// execution position, including repeated references to the same line key.
function parseNodes(source,localized,splitSpeaker,semantic=false){
 const scenes=[];
 let title='',body=null;
 function line(raw){
  const key=/(?:^|\s)#(line:[\w.-]+)/.exec(raw)?.[1];
  const text=raw.replace(/\s+#.*$/,'').replace(/\s*<<if\s+.*?>>\s*$/,'').trim();
  if(semantic){
   const condition=/<<if\s+(.+?)>>\s*(?:#.*)?$/.exec(raw)?.[1];
   const fields=require('./yarn-line.cjs').line(localized?.get(key)??text);
   return {...fields,...(key&&{key}),...(condition&&{condition,conditional:true})};
  }
  const {speaker,body}=splitSpeaker(localized?.get(key)??text);
  return {key,speaker,text:body.trim().replace(/<br\s*\/?>|｜/gi,'\n')};
 }
 function node(){
  const out=scenario(title);
  function block(first,last,depth){
   if(depth>64)return;
   for(let i=first;i<last;){
    const {pos,indent,raw}=body[i++];
    if(raw.startsWith('<<'))continue;
    if(!raw.startsWith('->')){
     const {speaker,text,...fields}=line(raw);
     out.message(pos,text,speaker,null,fields);
     continue;
    }
    const options=[],arms=[];
    let label=raw;
    for(;;){
     const start=i;
     while(i<last&&body[i].indent>indent)i++;
     const jump=start<i&&/^<<jump\s+([\w.-]+)\s*>>$/.exec(body[start].raw);
     const {text,speaker,...fields}=line(label.slice(2).trim());
     options.push({text,...fields,target:jump?jump[1]:undefined});
     arms.push([start,i]);
     if(i===last||body[i].indent!==indent||!body[i].raw.startsWith('->'))break;
     label=body[i++].raw;
    }
    out.select(pos,options);
    for(const [start,end] of arms)block(start,end,depth+1);
   }
  }
  block(0,body.length,0);
  const {model}=out.result();
  if(model.records.length)scenes.push(model);
 }
 for(const [pos,s] of source.split(/\r?\n/).entries()){
  const raw=s.trim();
  if(!raw||raw.startsWith('//'))continue;
  if(!body){
   const header=/^title:\s*([^\s]+)$/.exec(raw);
   if(header)title=header[1];
   else if(title&&raw==='---')body=[];
  }else if(raw==='==='){
   node();body=null;title='';
  }else body.push({pos,raw,indent:s.length-s.trimStart().length});
 }
 return scenes;
}
module.exports={parseNodes};
