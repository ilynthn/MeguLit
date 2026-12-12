// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const ser=require('./unity-serialized.cjs');
const slots=require('./unity-text.cjs');
const fungus=require('./fungus-rows.cjs');
const adventure=require('./adventure-creator-rows.cjs');
const creator=require('./game-creator-rows.cjs');
const dialogue=require('./pixel-crushers-rows.cjs');
const {scenario}=require('./scenario-events.cjs');
const {add,rendered,unityRuby}=require('./semantic-rows.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');

// Measure formatting in the displayed UTF-16 text. A palette index carries
// no RGB information and the first argument of MesSta is not proof of audio.
function mesMarkup(source,ruby){
 const raw=source.replace(ruby,(_,base,reading,b,r)=>'<ruby="'+(reading||r)+'">'+(base||b)+'</ruby>')
  .replace(/%hos|%hoe/g,'').replace(/\[n\]|\\n/g,'\n');
 const effects=[];
 let at=0,text='',offset=0,color=null;
 function append(s){text+=s;offset+=stripRichText(s.replace(unityRuby,'$3')).length;}
 function stop(){
  if(color&&offset>color.start)effects.push({...color,end:offset});
  color=null;
 }
 for(const match of raw.matchAll(/%co(\d+|e)|%dot\(([^()]*)\)/g)){
  append(raw.slice(at,match.index));
  if(match[1]){
   stop();
   if(match[1]!=='e')color={type:'palette',value:match[1],start:offset};
  }else{
   const start=offset;
   append(match[2]);
   if(offset>start)effects.push({type:'dot',value:'true',start,end:offset});
  }
  at=match.index+match[0].length;
 }
 append(raw.slice(at));
 stop();
 return {text,...(effects.length&&{effects})};
}

// Commands between completed message boxes. A date may contain parentheses,
// and a comma in a nested option is not the start of the next option.
function mesEvent(line,pos){
 const m=/^#(Select|Tips|X|Jump|L)\((.*)\)$/.exec(line);
 if(!m)return;
 const [,op,body]=m;
 if(op==='L')return body.trim()?{op,pos,args:[body]}:undefined;
 const args=[];
 let depth=0,start=0;
 for(let i=0;i<body.length;i++){
  if(body[i]==='(')depth++;
  else if(body[i]===')'){
   if(!depth)return;
   depth--;
  }else if(body[i]===','&&!depth){
   args.push(body.slice(start,i).trim());
   start=i+1;
  }
 }
 args.push(body.slice(start).trim());
 if(depth||args.some(arg=>!arg))return;
 if(op==='Select'){
  if(!/^\d+$/.test(args[0])||+args[0]!==args.length-1||args.length<2)return;
  args.shift();
 }else if(op==='Tips'){
  if(args.length!==4||!args.slice(1).every(v=>/^\d+$/.test(v)))return;
 }else if(op==='X'&&(args.length!==1||!/^[\p{L}\p{N}_.-]+$/u.test(args[0])))return;
 return {op,pos,args};
}

function mesEvents(scene,messages,ruby){
 const model=scene.result().model,labels=new Map();
 for(const event of messages){
  if(event.op!=='X')continue;
  const label=event.args[0];
  labels.set(label,(labels.get(label)||0)+1);
 }
 function marked(source){
  const {text,effects}=mesMarkup(source,ruby),fields=rendered(text);
  if(effects)fields.effects=[...(fields.effects||[]),...effects];
  return fields;
 }
 return function emit({op,pos,args,source,speaker,nameplate,unresolved}){
  const arg=args?.[0];
  if(op==='X')add(model,pos,'system','',{command:op,lineId:arg});
  else if(op==='Jump'){
   // Only a single, unambiguous local marker proves the destination.
   const resolved=args.length===1&&labels.get(arg)===1;
   add(model,pos,'system','',{command:op,...(resolved&&{target:arg,targetKind:'label'})});
  }else if(op==='Select'){
   const options=args.map(value=>({...marked(value),command:op}));
   if(options.every(o=>o.text.trim()))scene.select(pos,options);
  }else if(op==='L'||op==='Tips'){
   const fields=marked(arg);
   if(fields.text)add(model,pos,'ui','',{...fields,command:op,...(op==='Tips'&&{lineId:args[3]})});
  }else{
   const fields=marked(source),before=model.records.length;
   scene.message(pos,fields.text,speaker,null,{command:'MesSta',...fields,...(unresolved&&{kind:'unknown',role:'body'})});
   if(speaker&&nameplate&&model.records[before]?.kind==='speaker-name'){
    const fields=marked(nameplate.replace(/@s/g,' '));
    if(fields.text===speaker)Object.assign(model.records[before],fields);
   }
  }
 };
}

// Fungus-style JSON exports name actors in arg0 and display a Say's arg1.
// Menu's label and its block destination are not interchangeable.
function commandList(source,name){
 let commands;
 try{commands=JSON.parse(source);}catch{return [];}
 if(!Array.isArray(commands)||!commands.every(c=>typeof c?.Command==='string')||
    !commands.some(c=>c.Command==='Say'&&typeof c.arg0==='string'&&typeof c.arg1==='string'))return [];
 const models=[];
 let scene=scenario(name),options=[],start=0;
 function flush(){
  if(options.length)scene.select(start,options);
  options=[];
 }
 function finish(){
  flush();
  const {model}=scene.result();
  if(model.records.length)models.push(model);
 }
 for(const [pos,c] of commands.entries()){
  if(c.Command==='Menu'){
   const text=c.arg1||c.arg0;
   if(typeof text==='string'&&text.trim()){
    if(!options.length)start=pos;
    options.push({text});
   }
   continue;
  }
  flush();
  if(c.Command==='Block'){
   finish();
   scene=scenario(name+'#'+pos);
  }else if(c.Command==='Say'&&typeof c.arg1==='string'&&typeof c.arg0==='string'){
   const speaker=c.arg0.replace(/^\d+_(?:[A-Za-z ]+_)?/,'');
   const {text,...fields}=fungus.markup(c.arg1);
   if(c.arg0&&c.arg0!==speaker)fields.speakerId=c.arg0;
   scene.message(pos,text,speaker,null,fields);
  }
 }
 finish();
 return models;
}

function collector(messageBlocks){
 const models=[];
 function script(buf,name,asset){
  if(!buf.length)return;
  const source=buf.toString('utf8').replace(/^\uFEFF/,'');
  if(/^\s*\[/.test(source)){
   models.push(...commandList(source,name));
   return;
  }
  let model;
  if(source.includes('#MesSta('))model=messageBlocks(source,name);
  else if(asset&&source.includes('※'))model=slots.semanticScript(buf,name);
  if(model?.records.length)models.push(model);
 }
 function serialized(buf,file,node){
  const parsed=ser.parse(buf),name=path.basename(file)+(node?'#'+node:'');
  if(!parsed){
   if(!node&&/^(?:resources|sharedassets\d+)\.assets$/i.test(name)&&buf.includes('※')){
    for(const slot of slots._internal.scan(buf))script(buf.subarray(slot.offset,slot.offset+slot.size),slot.name,true);
   }
   return;
  }
  for(const obj of parsed.objects){
   if(obj.type!==49||obj.offset<0||obj.size<8||obj.offset+obj.size>buf.length)continue;
   const item=ser.textAsset(buf,obj);
   if(item)script(item.text,name+'#'+obj.id,true);
  }
  models.push(...fungus.blocks(buf,parsed,name));
  models.push(...adventure.blocks(buf,parsed,name));
  models.push(...creator.blocks(buf,parsed,name));
  models.push(...dialogue.blocks(buf,parsed,name));
 }
 function want(head){
  const parsed=ser.parse(head);
  if(!parsed)return false;
  // In Fungus, a Say's referenced Character or AudioClip can follow the
  // MonoBehaviour section, so a message-only prefix is not sufficient.
  if(parsed.objects.some(o=>o.type===114&&(o.tree?.some(n=>n.name==='commandList')||
     adventure.accept(o)||creator.accept(o)||dialogue.accept(o))))return true;
  return parsed.objects.reduce((limit,o)=>o.type===49?Math.max(limit,o.offset+o.size):limit,0);
 }
 return {models,want,player:serialized,bundle:serialized,loose(buf,file){script(buf,path.basename(file),false);}};
}

module.exports={mesMarkup,mesEvent,mesEvents,collector};
