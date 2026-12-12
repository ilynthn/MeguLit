// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const path=require('node:path'),kit=require('./kit.cjs');

// This SIA-Soft retail build stores the script key in its executable's .data section.
const BRAND=Buffer.from('SIA-Soft\0'),BRAND_OFFSET=0x58d20,KEY_OFFSET=0x59010,KEY_LENGTH=400;
const MAX_SCRIPT_BYTES=1<<20;
const TEXT_COMMANDS=new Set(['TEXT','TEXT_NO_INP','ADD_TEXT']);
const isGameExecutable=executable=>path.basename(String(executable||'')).toLowerCase()==='1055.exe';

function installation(dir){
 const executable=path.join(dir,'1055.exe');
 try{
  if(kit.head(executable,2).toString('ascii')!=='MZ'||!kit.readAt(executable,BRAND_OFFSET,BRAND.length).equals(BRAND))return null;
  const key=kit.readAt(executable,KEY_OFFSET,KEY_LENGTH+1);
  if(key.indexOf(0)!==KEY_LENGTH)return null;
  const files=kit.files(dir,{name:/\.pac$/i,subs:['data'],max:20000});
  return {executable,key:kit.not(key.subarray(0,KEY_LENGTH)),files};
 }catch{return null;}
}

function claimedInstallation(dir){
 const game=installation(dir);
 return game&&require('./registry.cjs').readersFor(dir).includes('sia')?game:null;
}

function read(file,key){
 const data=kit.readAt(file,0,MAX_SCRIPT_BYTES+1);
 if(data.length>MAX_SCRIPT_BYTES)return Buffer.alloc(0);
 // A zero prefix marks a repeating XOR stream. Other scripts pass through.
 return data[0]===0?kit.xor(data.subarray(1),key):data;
}

function scan(data,code){
 const text=kit.SJIS.decode(data),lines=[],anchors=[];
 if(/[\u0000\ufffd]/.test(text))return {lines,anchors};
 const rows=text.split(/\r?\n/);
 let comment=false;
 for(let i=0;i<rows.length;i++){
  const command=rows[i].trim();
  if(comment){if(command.endsWith('*/'))comment=false;continue;}
  if(command.startsWith('/*')){comment=!command.endsWith('*/');continue;}
  if(command.startsWith('#')){
   anchors.push(command);
   if(code)code.push({command:'label',at:i,label:command.slice(1)});
  }
  if(code&&command==='GOTO'&&/^#[^\s#*]+$/.test(rows[i+1]?.trim())){
   code.push({command,at:i,label:rows[++i].trim().slice(1)});
   continue;
  }
  if(code&&command==='CASE'){
   const count=rows[i+1]?.trim();
   if(!/^[1-9]\d{0,2}$/.test(count)||i+1+2*Number(count)>=rows.length)continue;
   const options=[];
   for(let k=0;k<Number(count);k++){
    const at=i+2+k*2,text=rows[at].trim(),target=rows[at+1].trim();
    const m=/^([^\\/*]+\.pac)\*([^\s#*]+)$/i.exec(target);
    if(!m||!text||text.startsWith('/*'))break;
    options.push({at,text,target,file:m[1],label:m[2]});
   }
   if(options.length===Number(count)){
    code.push({command,at:i,options});
    i+=1+options.length*2;
   }
   continue;
  }
  if(!TEXT_COMMANDS.has(command))continue;
  const payload=(rows[i+1]||'').trim();
  if(payload.startsWith('/*'))continue;
  i++;
  const voice=/@([\w.-]+\.wav)$/i.exec(payload);
  const text=payload.slice(0,voice?.index).replace(/\\n/g,'\n').trim();
  if(text){
   lines.push(text);
   if(code)code.push({at:i-1,command,text,voice:voice?.[1]});
  }
 }
 return {lines,anchors};
}

function parse(data){return scan(data);}

const {add,addGroup}=require('./semantic-rows.cjs');
function semanticScenes(dir){
 const scripts=[],destinations=new Map();
 const key=(file,label)=>file.toLowerCase()+'*'+label;
 for(const file of engine.scenes(dir)){
  const code=[];
  try{scan(file.read(),code);}catch{continue;}
  for(let i=0;i<code.length;i++){
   if(code[i].command!=='label')continue;
   const id=key(file.name,code[i].label);
   destinations.set(id,destinations.has(id)?null:{code,index:i});
  }
  if(code.length)scripts.push({name:file.name,code});
 }
 const models=[];
 for(const {name,code} of scripts){
  const model={name,records:[],choices:[]};
  const visited=new Set(),entries=new Set([0]);
  // CASE stores literal PAC*label pairs. A referenced label may also
  // begin an arm skipped by an earlier unconditional GOTO.
  for(const root of entries){
   let after=-1;
   for(let i=root;i<code.length&&!visited.has(i);){
    visited.add(i);
    const {at,command,options,label,text,voice}=code[i++];
    if(command==='label')continue;
    if(command==='GOTO'){
     const dest=destinations.get(key(name,label));
     if(dest?.code===code)i=dest.index;
     continue;
    }
    if(command==='CASE'){
     const rows=options.map(o=>{
      const dest=destinations.get(key(o.file,o.label));
      if(dest?.code===code)entries.add(dest.index);
      const jump=dest?{target:o.target,targetKind:'label'}:{};
      return add(model,o.at,'choice','',{text:o.text,command,...jump});
     });
     addGroup(model,after,rows);
     continue;
    }
    // In this PAC dialect the name occupies its own bracketed line.
    // Do not split an inline bracket, infer names from quotes or assume
    // an audio filename identifies the person who spoke.
    const match=/^【([^【】\n]+)】\n(?=\S)/.exec(text);
    const fields={command,text:match?text.slice(match[0].length):text};
    if(match){
     fields.speaker=match[1];
     add(model,at+'.name','speaker-name','',{text:match[1]});
    }else fields.role='body';
    if(voice)fields.voice=voice;
    if(command==='ADD_TEXT')fields.controls=[{type:'continue',at:0}];
    after=add(model,at,match?'dialogue':'unknown','',fields).index;
   }
  }
  if(model.records.length)models.push(model);
 }
 return models;
}

const engine={id:'sia',hint:'data\\*.pac',
 sources(dir){const game=claimedInstallation(dir);return game?[game.executable,...game.files]:[];},
 scenes(dir){
  const game=claimedInstallation(dir);
  if(!game)return [];
  return game.files.map(file=>({name:path.basename(file),read:()=>read(file,game.key)}));
 },
 parse,
 // A replacement PAC cannot be read with the installed executable's key by assumption.
 test:()=>false,
 archives:()=>[],
};
module.exports={engine,semanticSources:engine.sources,semanticScenes,isGameExecutable,probe:dir=>!!installation(dir)?.files.length};
