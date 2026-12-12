// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),kit=require('./kit.cjs');
const {dxaList,dxaRead}=require('./wolf.cjs')._internal;
const {add}=require('./semantic-rows.cjs');
const limit=16<<20;

// DXArchive does not define a script language. Only accept the documented
// DxLib type-0 .txt dialect (1F1E33-float32/Tools, VisualNovel/Engine/DXLib).
// A full-width marker introduces speaker and audio columns. A blank line
// closes the block. An optional third column has no established meaning.
function type0(buf,name){
 let source;
 try{source=new TextDecoder('utf-8',{fatal:true}).decode(buf);}
 catch{
  try{source=new TextDecoder('shift-jis',{fatal:true}).decode(buf);}
  catch{return null;}
 }
 if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(source)||!source.includes('＠'))return null;
 const model={name,records:[],choices:[]},lines=source.split(/\r\n?|\n/);
 for(let p=0;p<lines.length;){
  const start=p,header=lines[p++].trim();
  if(!header)continue;
  const fields=/^＠([^,]*),([^,]*)(?:,.*)?$/u.exec(header);
  let valid=!!fields;
  while(p<lines.length&&lines[p].trim()){
   if(lines[p].trimStart().startsWith('＠'))valid=false;
   p++;
  }
  if(!valid||p===start+1)continue;
  const speaker=fields[1].trim(),voice=fields[2].trim()||null;
  const text=lines.slice(start+1,p).join('\n');
  // Only physical line endings are known here. Preserve the speaker
  // and message literally, including any unconfirmed escape sequences.
  if(speaker)add(model,start+'.name','speaker-name','',{text:speaker});
  add(model,start,speaker?'dialogue':'unknown','',{text,...(speaker?{speaker}:{role:'body'}),...(voice&&{voice})});
 }
 return model;
}

function packs(dir){
 const out=[];
 for(const file of kit.files(dir,{name:/\.dxa$/i,magic:'DX'})){
  const index=dxaList(file);
  if(index.state!=='plain')continue;
  const end=kit.size(file);
  const entries=index.files.filter(e=>{
   const length=e.packed<0?e.size:e.packed;
   return /\.txt$/i.test(e.name)&&e.size>0&&e.size<limit&&length>0&&length<=limit&&e.offset+length<=end;
  });
  if(entries.length)out.push({file,entries});
 }
 return out;
}

function semanticScenes(dir){
 const scenes=[];
 for(const {file,entries} of packs(dir))for(const e of entries){
  // The shared DXA reader allocates the size in the LZ header. Verify it
  // against the bounded directory entry before handing off a packed script.
  if(e.packed>=0){
   const head=kit.readAt(file,e.offset,8);
   if(e.packed<9||head.length<8||head.readUInt32LE(0)!==e.size||head.readUInt32LE(4)!==e.packed)continue;
  }
  let buf;
  try{buf=dxaRead(file,e);}catch{continue;}
  if(buf.length!==e.size)continue;
  const model=type0(buf,path.basename(file)+'/'+e.name);
  if(model?.records.length)scenes.push(model);
 }
 return scenes;
}
module.exports={semanticScenes,semanticSources:dir=>packs(dir).map(a=>a.file)};
