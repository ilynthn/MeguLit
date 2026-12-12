// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario}=require('./scenario-events.cjs');

// Only literal, single-line strings. Don't interpret expressions or execute plugins.
function literal(s, yaml){
 if(s.startsWith('"')){
  try{return JSON.parse(s);}catch{return '';}
 }
 if(!yaml)return '';
 if(s.startsWith("'"))return s.endsWith("'")?s.slice(1,-1).replace(/''/g,"'"):'';
 return /^[|>!&*[{]/.test(s)?'':s.replace(/\s+#.*$/,'');
}

// Keep the immediate children for menus. A jump inside an if or another
// choice cannot establish the destination of an enclosing option.
function commands(source,yaml){
 const stack=[],rows=[];
 for(const [pos,line] of source.split(/\r?\n/).entries()){
  const raw=line.trim(),depth=line.length-line.trimStart().length;
  if(!raw||raw.startsWith(yaml?'#':'//'))continue;
  while(stack.length&&stack.at(-1).depth>=depth)stack.pop();
  const row={pos,depth,raw,children:[]};
  stack.at(-1)?.children.push(row);
  stack.push(row);
  rows.push(row);
 }
 return rows;
}

function renjsNames(source){
 const names=new Map();
 for(const row of commands(source,true)){
  if(row.depth||row.raw!=='characters:')continue;
  for(const actor of row.children){
   const id=/^([\w-]+):$/.exec(actor.raw)?.[1];
   const name=actor.children.find(r=>r.raw.startsWith('displayName:'))?.raw.slice(12).trim();
   if(id&&name&&!name.includes('{'))names.set(id,literal(name,true));
  }
 }
 return names;
}

function renjsText(raw){
 const controls=[],stack=[];
 let text='',at=0,offset=0;
 for(const m of raw.matchAll(/\((bold|italic|color:#[a-f\d]{6}|end|pause:\s*(?:click|\d+))\)/gi)){
  const part=raw.slice(at,m.index);
  text+=part;
  offset+=part.length;
  at=m.index+m[0].length;
  const tag=m[1].toLowerCase();
  if(tag==='end'){
   if(stack.length)text+='</'+stack.pop()+'>';
  }else if(tag.startsWith('pause:')){
   const duration=tag.slice(6).trim();
   controls.push(duration==='click'?{type:'wait',at:offset}:{type:'pause',at:offset,ms:Number(duration)});
  }else{
   const name=tag==='bold'?'b':tag==='italic'?'i':'color';
   stack.push(name);
   text+=name==='color'?'<color='+tag.slice(6)+'>':'<'+name+'>';
  }
 }
 return {text:text+raw.slice(at),fields:controls.length?{controls}:{}};
}

function indented(source,name,names){
 const yaml=!!names,scene=scenario(name,'label');
 const rows=commands(source,yaml);
 for(const row of rows){
  const {pos,raw}=row;
  if(raw===(yaml?'- choice:':'choice:')){
   const options=[];
   let firstOption;
   for(const child of row.children){
    const key=yaml?/^- (.+):$/.exec(child.raw):/^("(?:[^"\\]|\\.)*"):$/.exec(child.raw);
    if(!key)continue;
    child.option=true;
    const text=literal(yaml?key[1].replace(/\s+!if\(.*\)$/,''):key[1],yaml);
    if(!text)continue;
    const first=child.children[0]?.raw||'';
    const target=(yaml?/^- scene:\s+([\w.-]+)$/:/^jump\s+([\w.-]+)$/).exec(first)?.[1];
    options.push({text,...(target&&{target})});
    firstOption??=child;
   }
   if(firstOption)firstOption.options=options;
  }else if(row.option){
   if(row.options)scene.select(pos,row.options);
  }else if(yaml){
   const m=/^- (?:([\w-]+) says(?: [\w-]+)?|text):\s+(.+)$/.exec(raw);
   if(!m)continue;
   const {text,fields}=renjsText(literal(m[2],true));
   if(m[1])Object.assign(fields,{kind:'dialogue',speakerId:m[1]});
   scene.message(pos,text,names.get(m[1]),null,fields);
  }else{
   const m=/^(?:(?:(talk|think)\s+([\w-]+)\s+[\w-]+|narrate)\s+)?("(?:[^"\\]|\\.)*")$/.exec(raw);
   if(!m)continue;
   scene.message(pos,literal(m[3],false),'',null,m[1]?{
    speakerId:m[2],kind:m[1]==='think'?'monologue':'dialogue',
   }:{});
  }
 }
 const {model}=scene.result();
 return model.records.length?[model]:[];
}

function sugarCube(passages,file){
 const scenes=[];
 for(const {name,tags,text} of passages){
  if(/\b(script|stylesheet|widget|init)\b/i.test(tags))continue;
  const title=name==='StoryDisplayTitle'||name==='StoryTitle';
  if(!title&&/^(?:Story(?:Author|Banner|Caption|Init|Interface|Menu|Script|Settings|Share|Stylesheet|Subtitle)|Passage(?:Done|Footer|Header|Ready)|Config|SaveTitle)$/.test(name))continue;
  const scene=scenario(file+'#'+name,'label');
  const lines=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<<(script|silently|widget|style)\b[^>]*>>[\s\S]*?<<\/\1>>/gi,'')
   .replace(/<<[\s\S]*?>>|\/%[\s\S]*?%\/|<!--[\s\S]*?-->/g,'').replace(/<br\s*\/?>/gi,'\n').split(/\r?\n/);
  let options=[],start;
  function flush(){
   if(options.length)scene.select(start,options);
   options=[];
  }
  function body(pos,value){
   const s=value.replace(/<\/?[a-z][^>]*>/gi,'').trim();
   if(!s)return;
   flush();
   scene.message(pos,s,'',null,title?{kind:'title'}:{kind:'unknown',role:'body'});
  }
  for(const [i,line] of lines.entries()){
   let at=0;
   for(const m of line.matchAll(/\[\[([^\]]+?)(?:\]\[[^\]]*)?\]\]/g)){
    body(i+'.'+at,line.slice(at,m.index));
    at=m.index+m[0].length;
    const parts=m[1].split(/(\||->|<-)/);
    const [a,arrow,b]=parts;
    const label=(arrow==='<-'?b:a).trim(),target=(arrow==='<-'?a:b??a).trim();
    if(!label||title)continue;
    if(!options.length)start=i+'.'+m.index;
    options.push({text:label,...(target&&!/^[$_]|:\/\//.test(target)&&{target})});
   }
   body(i+'.'+at,line.slice(at));
  }
  flush();
  const {model}=scene.result();
  if(model.records.length)scenes.push(model);
 }
 return scenes;
}

module.exports={indented,renjsNames,sugarCube};
