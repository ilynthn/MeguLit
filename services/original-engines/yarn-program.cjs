// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {line}=require('./yarn-line.cjs');

// Yarn's Program.nodes is a protobuf map. The Node schema uses field 2
// for 2.x instructions and field 7 for 3.x. Only decode the event operands,
// never execute commands, expressions, jumps or calls into the game.
function* fields(buf){
 let p=0;
 function uint(){
  let value=0;
  for(let shift=0;shift<=28&&p<buf.length;shift+=7){
   const b=buf[p++];
   value+=(b&127)*2**shift;
   if(b<128&&value<=0xffffffff)return value;
  }
  throw Error('YARN_VARINT');
 }
 while(p<buf.length){
  const tag=uint(),id=tag>>>3,wire=tag&7;
  if(!id)throw Error('YARN_TAG');
  if(wire===0){yield [id,uint()];continue;}
  const n=wire===2?uint():wire===1?8:wire===5?4:-1;
  if(n<0||n>buf.length-p)throw Error('YARN_LENGTH');
  if(wire===2)yield [id,buf.subarray(p,p+n)];
  else if(wire===5)yield [id,buf.readFloatLE(p)];
  p+=n;
 }
}
function pair(buf){
 let key,value;
 for(const [id,v] of fields(buf)){
  if(id===1)key=v.toString('utf8');
  if(id===2)value=v;
 }
 return [key,value];
}
function event(buf,v3){
 if(v3){
  for(const [op,data] of fields(buf)){
   if(op===6)return {show:true};
   if(op!==3&&op!==5)continue;
   const args=Object.fromEntries(fields(data));
   return {key:args[1]?.toString('utf8'),option:op===5,dest:args[2]??0,
    count:args[op===5?3:2],conditional:args[4]===1};
  }
 }else{
  let op;
  const args=[];
  for(const [id,data] of fields(buf)){
   if(id===1)op=data;
   if(id===2&&args.length<4)args.push(Object.fromEntries(fields(data)));
  }
  if(op===5)return {show:true};
  if(op===2||op===4)return {key:args[0]?.[1]?.toString('utf8'),option:op===4,
   label:args[1]?.[1]?.toString('utf8'),count:args[op===4?2:1]?.[3],conditional:args[3]?.[2]===1};
 }
}
function node(name,buf,src,voices,keys,prefix){
 const model={name:prefix+name,records:[],choices:[]},labels=new Map(),events=[];
 let length=0,schema;
 for(const [id,data] of fields(buf)){
  if(id===1&&data.toString('utf8')!==name)throw Error('YARN_NODE_NAME');
  if(id===3){
   const [key,target]=pair(data);
   labels.set(key,labels.has(key)?null:target??0);
  }
  if(id!==2&&id!==7)continue;
  if(schema&&schema!==id)throw Error('YARN_SCHEMA');
  schema=id;
  const e=event(data,id===7);
  if(e)events.push({...e,pos:length});
  length++;
 }
 let pending=[],after=-1;
 for(const e of events){
  if(e.show){
   if(!pending.length)continue;
   const rows=pending.map(({pos,text,fields})=>add(model,pos,'choice',text,fields));
   addGroup(model,after,rows);
   pending=[];
   continue;
  }
  if(!e.key)continue;
  keys.add(e.key);
  const raw=src.get(e.key);
  if(!raw?.trim())continue;
  const {text,...fields}=line(raw,e.count);
  if(!text)continue;
  fields.key=e.key;
  const voice=voices.get(e.key);
  if(voice)fields.voice=voice;
  if(e.option){
   const target=schema===7?e.dest:labels.get(e.label);
   if(Number.isInteger(target)&&target>=0&&target<length)Object.assign(fields,{target,targetKind:'index'});
   if(e.conditional)fields.conditional=true;
   pending.push({pos:e.pos,text,fields});
  }else{
   if(fields.speaker)add(model,e.pos+'.name','speaker-name',fields.speaker);
   const kind=fields.speaker||fields.speakerRef||fields.speakerId?'dialogue':'narration';
   after=add(model,e.pos,kind,text,fields).index;
  }
 }
 return model;
}
function parseProgram(buf,src,voices,prefix=''){
 if(!src?.size)return [];
 const models=[],names=new Set(),keys=new Set();
 try{
  for(const [id,entry] of fields(buf)){
   if(id!==2)continue;
   const [name,data]=pair(entry);
   if(!name||names.has(name)||!Buffer.isBuffer(data))return [];
   names.add(name);
   const model=node(name,data,src,voices,keys,prefix);
   if(model.records.length)models.push(model);
  }
 }catch{return [];}
 let matched=0;
 for(const key of keys)if(src.get(key)?.trim())matched++;
 return matched*2>keys.size?models:[];
}
module.exports={parseProgram};
