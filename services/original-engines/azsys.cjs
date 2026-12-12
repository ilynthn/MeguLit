// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const zlib=require('node:zlib');
const {asbFiles}=require('./legacy-script-packs.cjs').azsys;
const {add,addGroup}=require('./semantic-rows.cjs');

// AZ System. SExtractor tools/AZSystem/asb[_v3]_decrypt.py and
// src/extract_AZSystem.py, GARbro ArcFormats/AZSys/ArcAZSys.cs. The archive
// wrapper and the instruction profile are independent version choices.
function decode(b){
 if(b.length<16||b.toString('latin1',0,4)!=='ASB\x1a')return;
 const packed=b.readUInt32LE(4),size=b.readUInt32LE(8);
 if(!size||size>=16<<20)return;
 const header=b.length-packed;
 if(header!==12&&header!==16)return b.length===size+16?b.subarray(16):null;
 const data=Buffer.from(b.subarray(header));
 let key=size^0x9e370001;
 if(header===12){
  key=size^0xaf20179f;
  key^=(key|key<<12)<<11;
 }
 for(let i=0;i+4<=data.length;i+=4)data.writeUInt32LE((data.readUInt32LE(i)-key)>>>0,i);
 const stream=data.subarray(16-header);
 if(header===12&&zlib.crc32(stream)!==data.readUInt32LE(0))return;
 const {buffer,engine}=zlib.inflateSync(stream,{maxOutputLength:size,info:true});
 if(buffer.length===size&&engine.bytesWritten===stream.length)return buffer;
}

const sjis=new TextDecoder('shift_jis',{fatal:true});
function operands(b){
 const args=[];
 for(let p=12;p<b.length;){
  const size=b[p],type=b[p+1],end=p+size;
  if(size<2||end>b.length)return;
  if(type===7){
   const text=b.subarray(p+2,end-1);
   if(size<3||b[end-1]||text.includes(0))return;
   args.push(sjis.decode(text).replace(/\r\n?/g,'\n'));
  }else if([4,5,6,0x1c].includes(type))args.push(null);
  else return;
  p=end;
 }
 return args;
}
const profiles=[
 {message:0x1f,choice:[0x1d,0x11,0x1c]},
 {message:0x1b,choice:[0x16]},
 {message:0x1e,choice:[0x1b]},
];
function parse(b,name){
 if(!b)return;
 const commands=[],seen=new Set();
 for(let p=0;p<b.length;){
  const length=b.readUInt16LE(p),op=b[p+2];
  if(length<4||p+length>b.length||commands.length>=100000)return;
  // The opcode signature includes five zero bytes. Jump operands and
  // unrelated statements can contain identical text-like payloads.
  if(length>=8&&b.readUIntLE(p+3,5)===0&&profiles.some(v=>v.message===op||v.choice.includes(op))){
   commands.push({at:p+16,op,bytes:b.subarray(p,p+length)});
   seen.add(op);
  }
  p+=length;
 }
 // 1B alone is ambiguous: a speaker + message in one layout, a list of
 // options in another. Require independent evidence of a unique layout.
 const candidates=profiles.filter(v=>seen.has(v.message)&&(v.message!==0x1b||seen.has(0x16)));
 if(candidates.length!==1)return;
 const {message,choice}=candidates[0],model={name,records:[],choices:[]};
 let after=-1,hasMenu=false;
 for(const {at,op,bytes} of commands){
  if(op!==message&&!choice.includes(op))continue;
  const args=operands(bytes);
  if(!args?.length)return;
  if(op===message){
   if(args.length!==2||args.includes(null))return;
   const [raw,text]=args,speaker=raw.trim()?raw:'';
   if(!text.trim())continue;
   if(speaker)add(model,at+'.name','speaker-name','',{text:speaker});
   after=add(model,at,speaker?'dialogue':'unknown','',{text,command:op,...(speaker?{speaker}:{role:'body'})}).index;
  }else{
   const rows=[];
   for(const [i,text] of args.entries()){
    if(text?.trim())rows.push(add(model,at+'.'+i,'choice','',{text,command:op}));
   }
   // No proven mapping from a menu operand to the separate jump commands.
   addGroup(model,after,rows);
   if(rows.length)hasMenu=true;
  }
 }
 if(after>=0&&(message!==0x1b||hasMenu))return model;
}

function semanticScenes(dir){
 const models=[];
 for(const entry of asbFiles(dir).entries){
  try{
   const model=parse(decode(entry.read()),entry.name);
   if(model)models.push(model);
  }catch{} // unsupported wrappers, truncated instructions or invalid CP932
 }
 return models;
}
module.exports={semanticSources:dir=>asbFiles(dir).sources,semanticScenes};
