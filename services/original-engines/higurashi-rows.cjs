// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup,rendered}=require('./semantic-rows.cjs');
const {continues,unfinished}=require('../../core/sentence-pieces.cjs');
const chinese=text=>/[一-鿿]/.test(text)&&!/[ぁ-ゖァ-ヺ]/.test(text);

function builder(name) {
  const scene={name,records:[],choices:[]};
  let speaker='', after=-1, page=true;
  let previous=null;
  function instruction(pos,command,raw=command) {
    previous=null;
    if(command==='ClearMessage'){speaker='';page=true;}
    const kind=['DisableWindow','EnableWindow'].includes(command)?'ui':'system';
    return add(scene,pos,kind,raw,{command});
  }
  function output(pos,who,text,other,mode) {
    if(who){
      const row=add(scene,pos+'.name','speaker-name',who);
      if(row.text!==speaker)previous=null;
      speaker=row.text;
    }
    if(!text?.trim()){previous=null;return;}
    const part=rendered(text).text, localized=rendered(other).text;
    let raw=text, otherRaw=other;
    const fields={};
    if(previous && !/^[\s　]/.test(text) && continues(part) &&
       (previous.row.mode==='Line_ContinueAfterTyping' || /[、，,]$/.test(previous.row.text) || unfinished(previous.row.text))){
      raw=previous.raw.trimEnd()+text;
      fields.continuesFrom=previous.row.id;
      fields.aliases=[part,localized].filter(Boolean);
      otherRaw=previous.otherRaw && localized ? previous.otherRaw+other : '';
    }
    const translation=otherRaw===other ? localized : rendered(otherRaw).text;
    const row=add(scene,pos,speaker?'dialogue':'narration',raw,{
      ...(speaker&&{speaker}),...(page&&{page}),mode,...fields,
      ...(translation&&{langs:{[chinese(translation)?'zh-Hans':'en']:translation}})
    });
    previous=/(?:\n|\\n)\s*$/.test(text)?null:{row,raw,otherRaw};
    page=false;after=row.index;
  }
  function options(pos,labels,targets=[]) {
    previous=null;
    const rows=labels.map((s,i)=>add(scene,pos+'.'+i,'choice',s,targets[i]?{target:targets[i]}:undefined));
    addGroup(scene,after,rows);
  }
  function clearSpeaker(){speaker='';}
  function endLine(){previous=null;}
  return {scene,instruction,output,options,clearSpeaker,endLine};
}

const token=/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|[A-Za-z_]\w*|\d+|==|!=|[^\s]/g;
function literal(s) {
  if(!/^"(?:\\.|[^"\\])*"$/.test(s))return null;
  return s.slice(1,-1).replace(/\\(["\\nr])/g,(_,ch)=>({n:'\n',r:'\r'}[ch]??ch));
}

// Only adjacent literal SelectResult tests can be attributed to this Select.
// Nested calls and computed destinations depend on game state.
function sectionTargets(tokens,i,count){
 const targets=[];
 const take=value=>tokens[i]?.[0]===value&&++i;
 while(take('if')&&take('(')&&take('LoadValueFromLocalWork')&&take('(')&&
       take('SelectResult')&&take(')')&&take('==')){
  const index=Number(tokens[i++]?.[0]);
  if(!Number.isInteger(index)||index<0||index>=count||!take(')')||!take('{'))break;
  let target,depth=1;
  for(;i<tokens.length&&depth;i++){
   const cmd=tokens[i][0];
   if(cmd==='{')depth++;
   else if(cmd==='}')depth--;
   else if(depth===1&&cmd==='CallSection'&&tokens[i+1]?.[0]==='('&&tokens[i+3]?.[0]===')'){
    if(target!==undefined){target=null;continue;}
    target=literal(tokens[i+2][0]);
   }
  }
  if(!depth&&target)targets[index]=target;
 }
 return targets;
}

function parseText(source,name,withTargets=true) {
  const b=builder(name),tokens=Array.from(source.matchAll(token));
  const arrays=new Map(),languages=[null];
  let nextLanguage=null, previousLanguage=null;
  for(let i=0;i<tokens.length;i++){
    const [cmd]=tokens[i],pos=tokens[i].index,at=j=>tokens[j]?.[0];
    if(cmd.startsWith('//')||cmd.startsWith('/*')){add(b.scene,pos,'comment',cmd);continue;}
    if(cmd==='{'){b.endLine();languages.push(nextLanguage??languages.at(-1));nextLanguage=null;continue;}
    if(cmd==='}'){b.endLine();previousLanguage=languages.pop();continue;}
    if(cmd==='else'){nextLanguage=previousLanguage===null?null:!previousLanguage;continue;}
    if(at(i+1)==='['&&at(i+3)===']'&&at(i+4)==='='){
      const value=literal(at(i+5)||'');
      if(value!==null&&languages.at(-1)!==false){
        if(!arrays.has(cmd))arrays.set(cmd,[]);
        arrays.get(cmd)[Number(at(i+2))]=value;
      }
      continue;
    }
    if(!/^[A-Za-z_]\w*$/.test(cmd)||at(i+1)!=='(')continue;
    const args=[];let depth=1,arg='';
    for(i+=2;i<tokens.length;i++){
      const s=at(i);
      if(s==='(')depth++;
      if(s===')'){depth--;if(!depth){args.push(arg);break;}}
      if(s===','&&depth===1){args.push(arg);arg='';}else arg+=s;
    }
    if(cmd==='if'){
      const lang=/^GetGlobalFlag\(GLanguage\)(==|!=)([01])$/.exec(args[0]);
      nextLanguage=lang?((lang[1]==='==')===(lang[2]==='0')):null;
      continue;
    }
    if(cmd==='OutputLine'){
      b.output(pos,literal(args[0]),literal(args[1]),literal(args[3]),args[4]);
    }else if(cmd==='OutputLineAll'){
      const text=literal(args[1]);
      if(text?.trim())b.output(pos,literal(args[0]),text,null,args[2]);
      else {b.clearSpeaker();b.instruction(pos,cmd);}
    }else if(cmd==='Select'){
      const count=Number(args[0]),items=arrays.get(args[1])||[];
      if(count>0&&items.slice(0,count).filter(Boolean).length===count)
        b.options(pos,items.slice(0,count),withTargets?sectionTargets(tokens,i+(at(i+1)===';'?2:1),count):[]);
      arrays.delete(args[1]);
    }else{
      b.instruction(pos,cmd);
    }
  }
  return b.scene;
}
module.exports={builder,parseText,chinese};
