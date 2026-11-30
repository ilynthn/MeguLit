// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');

function builder(name) {
  const scene={name,records:[],choices:[]};
  let speaker='', after=-1, page=true;
  function instruction(pos,command,raw=command) {
    if(command==='ClearMessage'){speaker='';page=true;}
    const kind=['DisableWindow','EnableWindow'].includes(command)?'ui':'system';
    return add(scene,pos,kind,raw,{command});
  }
  function output(pos,who,text,other,mode) {
    if(who){
      const row=add(scene,pos+'.name','speaker-name',who);
      speaker=row.text;
    }
    if(!text?.trim())return;
    const row=add(scene,pos,speaker?'dialogue':'narration',text,{
      ...(speaker&&{speaker}),...(page&&{page}),mode,...(other&&{translation:other})
    });
    page=false;after=row.index;
  }
  function options(pos,labels) {
    const rows=labels.map((s,i)=>add(scene,pos+'.'+i,'choice',s));
    addGroup(scene,after,rows);
  }
  function clearSpeaker(){speaker='';}
  return {scene,instruction,output,options,clearSpeaker};
}

const token=/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|[A-Za-z_]\w*|\d+|==|!=|[^\s]/g;
function literal(s) {
  if(!/^"(?:\\.|[^"\\])*"$/.test(s))return null;
  return s.slice(1,-1).replace(/\\(["\\nr])/g,(_,ch)=>({n:'\n',r:'\r'}[ch]??ch));
}

function parseText(source,name) {
  const b=builder(name),tokens=Array.from(source.matchAll(token));
  const arrays=new Map(),languages=[null];
  let nextLanguage=null, previousLanguage=null;
  for(let i=0;i<tokens.length;i++){
    const [cmd]=tokens[i],pos=tokens[i].index,at=j=>tokens[j]?.[0];
    if(cmd.startsWith('//')||cmd.startsWith('/*')){add(b.scene,pos,'comment',cmd);continue;}
    if(cmd==='{'){languages.push(nextLanguage??languages.at(-1));nextLanguage=null;continue;}
    if(cmd==='}'){previousLanguage=languages.pop();continue;}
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
      if(count>0&&items.slice(0,count).filter(Boolean).length===count)b.options(pos,items.slice(0,count));
      arrays.delete(args[1]);
    }else{
      b.instruction(pos,cmd);
    }
  }
  return b.scene;
}
module.exports={builder,parseText};
