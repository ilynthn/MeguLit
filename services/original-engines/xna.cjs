// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES,xnbBody}=require('./makers.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// MonoGame ContentReader, ContentTypeReaderManager and DictionaryReader.
// Strings are reference types. Each key and value includes a reader index,
// so a scan for BinaryWriter strings cannot distinguish an event value.
const dictionaryType=/^Microsoft\.Xna\.Framework\.Content\.DictionaryReader\x602\[\[System\.String(?:,[^\[\]]+)?\],\s*\[System\.String(?:,[^\[\]]+)?\]\](?:,\s*(?:Microsoft\.Xna\.Framework|MonoGame\.Framework|FNA)(?:,.*)?)?$/;
const stringType=/^Microsoft\.Xna\.Framework\.Content\.StringReader(?:,\s*(?:Microsoft\.Xna\.Framework|MonoGame\.Framework|FNA)(?:,.*)?)?$/;
function dictionary(buf){
 if(buf.length<14||![4,5].includes(buf[4])||buf.readUInt32LE(6)!==buf.length||buf[5]&0x80)return;
 const size=buf[5]&0x40?buf.readUInt32LE(10):buf.length-10;
 if(size>(32<<20))return;
 const b=xnbBody(buf);
 if(!b||b.length!==size)return;
 let p=0;
 const decoder=new TextDecoder('utf8',{fatal:true});
 function varint(){
  let result=0;
  for(let i=0;i<4&&p<b.length;i++){
   const c=b[p++];
   result|=(c&127)<<(7*i);
   if(!(c&128))return result;
  }
  throw Error('XNB integer');
 }
 function word(){const value=b.readUInt32LE(p);p+=4;return value;}
 function string(){
  const len=varint();
  if(p+len>b.length)throw Error('XNB string');
  p+=len;
  return decoder.decode(b.subarray(p-len,p));
 }
 const count=varint(),types=[''];
 if(!count||count>32)return;
 for(let i=0;i<count;i++){
  types.push(string());word(); // reader name and version
 }
 if(varint()!==0||!dictionaryType.test(types[varint()]))return;
 const n=word(),events=new Map();
 if(n>100000)return;
 for(let i=0;i<n;i++){
  if(!stringType.test(types[varint()]))return;
  const key=string();
  if(events.has(key)||!stringType.test(types[varint()]))return;
  events.set(key,string());
 }
 if(p===b.length)return events;
}

// Data/Events: music, camera tile, and actor tuples must precede commands.
// A slash inside a quoted argument (notably $q answer IDs) is not a command.
// https://stardewvalleywiki.com/Modding:Event_data
function script(source){
 const cmds=[];
 let quote=false,start=0;
 for(let i=0;i<source.length;i++){
  if(quote&&source[i]==='\\'&&i+1<source.length){i++;continue;}
  if(source[i]==='"')quote=!quote;
  if(!quote&&source[i]==='/'){cmds.push(source.slice(start,i).trim());start=i+1;}
 }
 if(quote)return;
 if(start<source.length)cmds.push(source.slice(start).trim());
 if(cmds.length<4||!/^[-\w.]+$/.test(cmds[0])||!/^[-+]?\d+\s+[-+]?\d+$/.test(cmds[1]))return;
 const actors=new Set(),parts=cmds[2].split(/\s+/);
 if(parts.length%4)return;
 for(let i=0;i<parts.length;i+=4){
  const id=parts[i];
  if(!/^[-\w.]+$/.test(id)||actors.has(id)||!/^[-+]?\d+$/.test(parts[i+1])||
    !/^[-+]?\d+$/.test(parts[i+2])||!/^[0-3]$/.test(parts[i+3]))return;
  actors.add(id);
 }
 for(let i=3;i<cmds.length;i++)if(!/^[A-Za-z_][\w.:-]*(?:\s|$)/.test(cmds[i]))return;
 return {cmds,actors};
}

// https://stardewvalleywiki.com/Modding:Dialogue
// A character ID is not a localized display name. Portrait aliases refer
// to a frame index and must never be interpreted as text styling.
function line(raw,actor,bubble=false){
 let text=raw.replace(/\\"/g,'"').trim();
 const fields={};
 if(actor){
  fields.speakerId=actor;
  const face=/\$(\d+|[hsula])$/.exec(text);
  if(face){
   fields.face={index:({h:1,s:2,u:3,l:4,a:5})[face[1]]??Number(face[1])};
   text=text.slice(0,face.index).trimEnd();
  }
 }
 if(bubble)fields.window={type:'bubble'};
 if(!text||/[$#^%|\[\]]|\{\{/.test(text))return;
 if(!bubble&&text.includes('@')){
  const refs=[];
  text=text.replace(/@/g,(_,i)=>{
   const start=i-refs.length;
   refs.push({start,end:start,ref:'@'});
   return '';
  });
  fields.refs=refs;
 }
 return {...fields,text};
}

function event(name,{cmds,actors}){
 const model={name,records:[],choices:[]};
 let after=-1,lastQuestion;
 function say(at,raw,who,extra={},bubble=false){
  const fields=line(raw,who,bubble);
  if(!fields)return;
  if(!who)fields.role='body';
  const kind=!fields.text?'template':who?'dialogue':'unknown';
  const row=add(model,at,kind,'',{...fields,...extra});
  if(fields.text)after=row.index;
  return row;
 }
 function choices(at,options){
  if(!options.length||options.some(o=>!o?.text))return;
  const rows=options.map((o,i)=>add(model,at+'.'+i,'choice','',o));
  addGroup(model,after,rows);
  return rows;
 }
 function speak(i,who,raw,extra={}){
  // $e resumes on a subsequent interaction, outside the current event.
  const pages=raw.split('#$e#',1)[0].split('#$b#');
  for(let j=0;j<pages.length;j++){
   const key=j?i+'.'+j:i;
   const q=who&&/^\$q ([^\s#]+) ([^\s#]+)#([^#]+)((?:#\$r [^#]+#[^#]+)+)$/.exec(pages[j]);
   if(q){
    const options=[];
    for(const response of q[4].split('#$r ').slice(1)){
     if(!response)continue;
     const r=/^([^\s#]+) -?\d+ ([-\w.]+)(?: [^#]+)?#([^#]+)$/.exec(response);
     const body=r&&line(r[3]);
     if(!body){options.length=0;break;}
     options.push({...body,selection:r[1],target:r[2],targetKind:'label',conditional:true});
    }
    if(options.length&&say(key,q[3],who,{...extra,conditional:true}))choices(key,options);
    return;
   }
   const row=say(key,pages[j],who,extra);
   if(row&&j+1<pages.length)row.controls=[{at:row.text.length,type:'wait'},{at:row.text.length,type:'page'}];
  }
 }
 for(let i=3;i<cmds.length;i++){
  const cmd=cmds[i];
  if(/^end(?:\s|$)/.test(cmd))break; // "end dialogue" schedules a later chat
  const dialogue=/^(speak|textAboveHead|splitSpeak)\s+([-\w.]+)\s+"((?:\\.|[^"\\])*)"$/.exec(cmd);
  if(dialogue&&actors.has(dialogue[2])){
   const [,op,id,text]=dialogue;
   if(op==='speak')speak(i,id,text);
   if(op==='textAboveHead')say(i,text,id,{},true);
   if(op==='splitSpeak'&&lastQuestion?.at===i-1){
    const parts=text.split('~');
    if(parts.length===lastQuestion.count){
     parts.forEach((part,index)=>say(i+'.'+index,part,id,{conditional:true,selection:index}));
    }
   }
   continue;
  }
  const message=/^message\s+"((?:\\.|[^"\\])*)"$/.exec(cmd);
  if(message){speak(i,null,message[1]);continue;}
  const question=/^question\s+(null|fork(\d+))\s+"((?:\\.|[^"\\])*)"$/.exec(cmd);
  if(question){
   const [prompt,...labels]=question[3].split('#');
   const selected=Number(question[2]);
   if(!labels.length||selected>=labels.length)continue;
   // Only an adjacent fork with no independent prerequisite is tied
   // directly to this choice. Other forks can test mail and dialogue IDs.
   const branch=/^fork\s+([-\w.]+)$/.exec(cmds[i+1]);
   const options=labels.map((label,index)=>{
    const body=line(label);
    if(!body)return;
    const option={...body,selection:index};
    if(branch&&selected===index){option.target=branch[1];option.targetKind='label';}
    return option;
   });
   if(prompt&&!say(i,prompt,null))continue;
   if(choices(i,options))lastQuestion={at:i,count:labels.length};
  }
 }
 if(model.records.length)return model;
}

function assets(dir){
 return ENGINES.xna.scenes(dir).filter(s=>/^Content\/Data\/Events\/[^/]+\.xnb$/i.test(s.name));
}
function semanticScenes(dir){
 const list=[];
 for(const item of assets(dir)){
  if(kit.size(item.file)>(32<<20))continue;
  try{
   const entries=dictionary(item.read());
   if(!entries)continue;
   for(const [key,source] of entries){
    if(!/^[-\w.]+(?:\/[^/\0\r\n]+)*$/.test(key))continue;
    const parsed=script(source);
    if(!parsed)continue;
    const model=event(item.name+'/'+key,parsed);
    if(model)list.push(model);
   }
  }catch{} // malformed or unsupported XNB
 }
 return list;
}
module.exports={semanticSources:dir=>assets(dir).map(s=>s.file),semanticScenes};
