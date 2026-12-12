// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),fs=require('node:fs');
const kit=require('./kit.cjs'),scan=require('./archive-scan.cjs');
const {scenario}=require('./scenario-events.cjs');
const engine=scan.ENGINES.slg;

// SLGSystemScriptTool documents one LE offset per MESSAGE or CHOICE in .tko,
// with zero padding. An index belongs to a specific .sd, not every script
// with the same basename in a patched game.
function companions(dir){
 const map=new Map(),sources=engine.sources(dir);
 const key=s=>s.replace(/\\/g,'/').toLowerCase();
 const loose=new Map(kit.files(dir,{name:/\.tko$/i,subs:['','script','data'],max:20000}).map(f=>[key(f),f]));
 for(const file of [...sources]){
  if(/\.sd$/i.test(file)){
   const tko=loose.get(key(file).replace(/\.sd$/,'.tko'));
   if(tko)sources.push(tko);
   map.set(key(path.basename(file)),tko?()=>fs.readFileSync(tko):null);
   continue;
  }
  const spd=/\.spd$/i.test(file);
  if(spd){
   const spl=file.replace(/\.spd$/i,'.spl');
   sources.push(kit.isFile(spl)?spl:file.replace(/\.spd$/i,'.SPL'));
  }
  const entries=(spd?scan.spdList(file):scan.szsList(file))||[];
  const byName=new Map(entries.map(e=>[key(e.name),e]));
  for(const e of entries){
   const name=key(e.name);
   if(!name.endsWith('.sd'))continue;
   const ix=byName.get(name.slice(0,-3)+'.tko');
   map.set(path.posix.basename(name),!ix?null:()=>{
    const buf=kit.entryRead(file,ix);
    return ix.xor?kit.xor(buf,ix.xor):buf;
   });
  }
 }
 return {map,sources};
}

function offsets(ix,b){
 if(!ix.length||ix.length%4)return null;
 const result=[];
 for(let p=0;p<ix.length;p+=4){
  const off=ix.readUInt32LE(p);
  if(!off)return result.length&&!ix.subarray(p).some(Boolean)?result:null;
  if(off>=b.length||off<=(result.at(-1)??0))return null;
  result.push(off);
 }
 return result;
}

// SLG v1 commands carry a byte and a word of source metadata, v2+ two
// words. The two leading message counters count (messages + choices) and
// messages respectively. They must agree even without an index.
function interpret(b,name,version,index){
 const modern=version>=3,header=version===1?4:5;
 const menu=modern?0x14:0x13,wait=modern?0x11:0x10;
 const out=scenario(name),decoder=new TextDecoder('shift_jis',{fatal:true});
 let pos=0,number=0,message=0,voice=null;
 function skip(n){
  if(pos+n>b.length)throw new RangeError();
  pos+=n;
 }
 function byte(){skip(1);return b[pos-1];}
 function word(){skip(4);return b.readUInt32LE(pos-4);}
 function string(){
  const start=pos,end=b.indexOf(0,pos);
  if(end<0)throw new RangeError();
  pos=end+1;
  return decoder.decode(b.subarray(start,end));
 }
 // Permit literal integer arguments in audio commands. An expression
 // with an unknown length cannot be skipped by looking for a NUL.
 function scalar(){
  if(byte()>1)throw new RangeError();
  skip(4);
 }
 while(pos<b.length){
  const at=pos,op=b[pos];
  if(!op&&!b.subarray(pos).some(Boolean))break;
  const clip=voice;
  voice=null;
  if(op===0x0f||op===menu){
   if(index&&index[number]!==at)return null;
   skip(header);
   if(word()!==number++)return null;
   if(op===menu){
    const count=byte(),options=[];
    if(!count)return null;
    // Columnar choice arguments are selection values, then labels. No
    // direct jump address is specified for this command.
    for(let i=0;i<count;i++)options.push({selection:word()});
    for(const o of options)o.text=string();
    out.select(at,options.filter(o=>o.text.trim()));
   }else{
    if(word()!==message++)return null;
    const speaker=string(),count=byte(),parts=[];
    if(!count)return null;
    for(let i=0;i<count;i++){
     parts.push(string());
     if(modern)skip(11); // u8, u16 and two i32 fields of a message component
    }
    const text=parts.join('\n').replace(/\\n/g,'\n').trim();
    const click=b[pos]===wait;
    if(click)skip(header);
    out.message(at,text,speaker,clip,click?{controls:[{type:'wait',at:text.length}]}:{});
   }
  }else if(op===2||modern&&op===0x13){
   skip(header+4);
  }else if(op===0x2d||op===0x0e||modern&&(op===0x10||op===0x1f)||!modern&&(op===0x2e||op===0x47)){
   skip(header);
  }else if(!modern&&(op===0x43||op===0x53||op===0x49)){
   skip(header);
   string(); // video, image or BGM
   if(op===0x49)scalar();
  }else if(!modern&&(op===0x1f||op===0x22)){
   skip(header);
   if(op===0x22)scalar();
   else skip(4);
   const audio=string();
   scalar();
   if(op===0x1f)voice=audio;
  }else if(index&&index[number]>at){
   // Skip opaque operations only up to a known command boundary. This
   // also discards any previous voice across an uninterpreted gap.
   pos=index[number];
  }else return null;
  if(index&&pos>index[number])return null;
 }
 if(!number||index&&number!==index.length)return null;
 return out.result().model;
}

function read(b,name,ix){
 const data=scan.slgDecrypt(b);
 if(!data)return null;
 const index=ix&&offsets(ix,data);
 if(ix&&!index)return null;
 let match=null;
 for(const version of [2,1,3]){
  let model;
  try{model=interpret(data,name,version,index);}
  catch(err){
   if(err instanceof RangeError||err.code==='ERR_ENCODING_INVALID_ENCODED_DATA')continue;
   throw err;
  }
  if(!model)continue;
  if(match)return null; // More than one complete layout is ambiguous.
  match=model;
 }
 return match;
}

function semanticScenes(dir){
 const {map}=companions(dir),scenes=[];
 for(const s of engine.scenes(dir)){
  const scene=read(s.read(),s.name,map.get(s.name.toLowerCase())?.());
  if(scene?.records.length)scenes.push(scene);
 }
 return scenes;
}
module.exports={semanticScenes,semanticSources:dir=>companions(dir).sources};
