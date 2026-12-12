// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),kit=require('./kit.cjs');
const {snnList}=require('./archive-scan.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});
const capacity=4000;

// SExtractor's Engine_BlueGale_bdt preset and indexwww.dat writer.
// Offsets in the companion table count original CP932 bytes, including
// CRLF and indentation. The final block has a zero length.
function validIndex(index,labels){
 if(index.length!==capacity*16)return false;
 for(let i=0;i<labels.length;i++){
  const p=i*16,{key,at}=labels[i];
  const len=i+1<labels.length?labels[i+1].at-at:0;
  if(!index.subarray(p,p+key.length).equals(key)||index.subarray(p+key.length,p+8).some(Boolean)||
     index.readUInt32LE(p+8)!==at||index.readUInt32LE(p+12)!==len)return false;
 }
 return !index.subarray(labels.length*16).some(Boolean);
}

function parse(bytes,name,index){
 const labels=[],seen=new Set(),model={name,records:[],choices:[]};
 let after=-1;
 for(let p=0;p<bytes.length;){
  const at=p,end=bytes.indexOf('\r\n',p);
  const raw=bytes.subarray(p,end<0?bytes.length:end);
  p+=raw.length+2;
  if(raw.length>32768||raw.some(b=>b<32&&b!==9)||model.records.length>200000)return null;
  let line;
  try{line=sjis.decode(raw);}catch{return null;}
  const mark=/^\t*[$%]/.exec(line);
  if(mark){
   const key=raw.subarray(mark[0].length),id=key.toString('hex');
   if(!key.length||key.length>8||seen.has(id)||labels.length===capacity)return null;
   seen.add(id);
   labels.push({key,at:at+mark[0].length-1});
   continue;
  }
  if(/^\s*[($%#]/.test(line))continue;
  const said=/^(V[0-9A-Z]+)?\s*!([^\s"]+)\s*"(.+)$/.exec(line);
  if(said){
   const [,voice,speaker,text]=said;
   add(model,at+'.name','speaker-name','',{text:speaker});
   after=add(model,at,'dialogue','',{text,speaker,...(voice&&{voice})}).index;
   continue;
  }
  const message=/^\s*"(.+)$/.exec(line);
  if(message){
   after=add(model,at,'narration','',{text:message[1]}).index;
   continue;
  }
  const qp=/^\s*QP([^,]+),([^,]+)(?:,([^,]+))?$/.exec(line);
  if(qp){
   const options=qp.slice(1).filter(s=>s!==undefined);
   if(options.every(s=>s.trim()))addGroup(model,after,
    options.map((text,i)=>add(model,at+'.'+i,'choice','',{text})));
  }
 }
 if(!labels.length||(after<0&&!model.choices.length)||(index&&!validIndex(index,labels)))return null;
 return model;
}

function bundles(dir){
 const groups=[];
 const loose=kit.files(dir,{name:/\.bdt$|^indexwww\.dat$/i});
 if(loose.some(file=>/\.bdt$/i.test(file)))groups.push({
  files:loose,entries:loose.map(file=>({name:path.basename(file),file,size:kit.size(file),offset:0})),
 });
 for(const file of kit.files(dir,{name:/\.snn$/i})){
  const entries=snnList(file);
  if(!entries?.some(e=>/\.bdt$/i.test(e.name)))continue;
  const inx=file.replace(/\.snn$/i,'.inx');
  groups.push({files:[file,kit.isFile(inx)?inx:file.replace(/\.snn$/i,'.Inx')],entries});
 }
 return groups;
}

function semanticScenes(dir){
 const scenes=[];
 for(const {files,entries} of bundles(dir)){
  const indexes=new Map();
  for(const e of entries)if(/(?:^|[\\/])indexwww\.dat$/i.test(e.name)){
   const key=path.win32.dirname(e.name).toLowerCase();
   indexes.set(key,indexes.has(key)?null:e);
  }
  const read=e=>kit.readAt(e.file||files[0],e.offset,e.size);
  for(const e of entries){
   if(!/\.bdt$/i.test(e.name)||e.size<=0||e.size>16<<20)continue;
   const idx=indexes.get(path.win32.dirname(e.name).toLowerCase());
   if(idx===null||(idx&&idx.size!==capacity*16))continue;
   const bytes=read(e),index=idx&&read(idx);
   if(bytes.length!==e.size)continue;
   const name=e.file?e.name:path.basename(files[0])+'/'+e.name;
   // Only the documented original and bytewise inverted variants can
   // contain CRLF. A successful decode alone never identifies a script.
   let model=bytes.includes('\r\n')&&parse(bytes,name,index);
   if(bytes.includes(Buffer.from([0xf2,0xf5]))){
    for(let i=0;i<bytes.length;i++)bytes[i]^=255;
    const inverted=parse(bytes,name,index);
    if(inverted&&model)continue;
    if(inverted)model=inverted;
   }
   if(model)scenes.push(model);
  }
 }
 return scenes;
}
module.exports={semanticScenes,semanticSources:dir=>bundles(dir).flatMap(g=>g.files)};
