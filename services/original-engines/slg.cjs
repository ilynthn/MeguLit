// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),fs=require('node:fs');
const kit=require('./kit.cjs'),scan=require('./archive-scan.cjs');
const {scenario}=require('./scenario-events.cjs');
const engine=scan.ENGINES.slg;
const v0=require('./slg-v0.cjs');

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

// Commands shared across the covered revisions, plus layouts specific
// to the two message families. Each digit is a fixed byte count, S a
// terminated string, Z a tagged value, G a counted array of 32-bit words.
// Leave operands with incompatible layouts to .tko unless distinguished.
const common={
 0x02:'4',0x03:'ZZZZ',0x06:'Z',0x08:'4Z',0x0b:'4G',0x0e:'',0x12:'4',
 0x22:'ZSZ',0x29:'4S',0x2a:'4S',0x2d:'',0x40:'Z',0x4b:'ZSZS',0x6c:'ZZZ',
 0x6e:'8',0x6f:'84'
};
const legacy={
 ...common,0x01:'4',0x09:'4S4',0x0a:'4S4',0x0c:'4S4',0x14:'',0x17:'8Z',
 0x1d:'SZ',0x1e:'4',0x28:'',0x2e:'',0x2f:'4',0x30:'4',0x3b:'ZZZ',0x3c:'4SS',
 0x3d:'ZZZZZ',0x3e:'ZZZ',0x3f:'555',0x43:'S',0x47:'',0x49:'SZ',0x50:'',
 0x51:'',0x53:'S',0x56:'',0x62:'',0x63:'ZZ',0x66:'ZZZZ',0x67:'',0x68:'',
 0x69:'4ZZZZ',0x6b:'ZZ',0x6d:'ZZ',0x70:'8',0x71:'8'
};
const extended={
 ...common,0x09:'4Z',0x0a:'4Z',0x0c:'4Z',0x10:'',0x13:'4',0x15:'',0x16:'4Z4',
 0x18:'4',0x19:'4SZ',0x1b:'ZSZ8',0x1c:'4Z',0x1d:'',0x1e:'',0x1f:'',0x20:'4',
 0x26:'ZZZZZZ',0x27:'ZZZZ',0x28:'ZZZZ',0x2f:'ZS4Z4',0x30:'ZSZ',0x31:'',
 0x36:'ZS',0x38:'ZZZZ',0x39:'',0x3a:'4ZZZZ',0x3b:'4ZSZZS',0x3c:'4',0x3d:'ZZ',
 0x3f:'ZZ',0x41:'ZZZ',0x43:'ZZ',0x44:'ZZZZ',0x45:'ZZZZ',0x46:'',0x47:'ZZ',
 0x49:'Z',0x4c:'ZZZZZ',0x4e:'ZZZ',0x51:'8',0x57:'ZS',0x5a:'ZZ',0x5c:'ZZ',
 0x5d:'SZ',0x5e:'ZZ',0x5f:'ZZZZZZ',0x61:'ZZZZZZ',0x62:'ZZZZZZZZ',0x63:'ZZZZ',
 0x66:'SZZ',0x67:'ZZS',0x68:'ZZS',0x6a:'ZZZZZ',0x6b:'',0x6d:'',0x70:'4SZ',0x71:'S',0x72:'',
 0x73:'ZZZZZZ',0x7b:'Z',0x7d:'ZZ',0x7e:'ZZ',0x7f:'Z',0x80:'ZZZ',0x81:'Z4',0x82:'Z',0x83:'ZZ',0x84:'ZSZ'
};

// The 3.x and 4.x layouts agree on display opcodes, but disagree on
// several intervening commands. Keep incompatible widths separate for
// the whole file. R denotes a counted list of (u32, Z) pairs.
const v30={
 0x01:'4',0x17:'ZSZS',0x21:'8',0x2e:'ZS1Z',0x33:'SZZ',0x3e:'ZZZ',0x4d:'',
 0x4f:'ZZ',0x50:'Z4',0x52:'8',0x53:'ZZ',0x54:'ZZZ',0x56:'S',0x69:''
};
const v31={...v30,0x17:'SZS',0x2e:'SZS'};
const v40={
 0x01:'8',0x17:'ZS1Z',0x21:'8',0x2e:'ZS1Z',0x33:'SZZZZ',0x3e:'ZZ',0x48:'ZSZ',
 0x4d:'ZZZ',0x4f:'Z4',0x50:'8',0x52:'ZZ',0x53:'ZZZ',0x54:'Z',0x55:'4',0x56:'',0x69:'',
 0x85:'ZZ',0x8a:'Z',0x8b:'ZZ',0x8c:'ZZ',0x8d:'S4',0x8e:'Z',0x8f:'Z',0x90:'ZZ',
 0x91:'Z',0x92:'ZZZ',0x93:'ZZ',0x94:'ZZ'
};
const revisions={3:v30,3.1:v31,4:v40,4.1:{...v40,0x01:'4R',0x21:'ZZ'}};

// SLG v1 commands carry a byte and a word of source metadata, v2+ two
// words. The two leading message counters count (messages + choices) and
// messages respectively. They must agree even without an index.
function interpret(b,name,version,index,equivalent){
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
 // Z expressions can contain four nested arguments or a counted string.
 // Never interpret an embedded command as an event on this execution path.
 function value(depth=0){
  if(depth>=32)throw new RangeError();
  const tag=byte();
  if(tag<=1)return skip(4);
  if(tag===2&&byte()===2)return skip(3);
  if(tag===3){
   const type=byte();
   skip(3);
   if(type>=0x12&&type<=0x17)return;
   if(type>1)throw new RangeError();
   for(let i=0;i<4;i++)value(depth+1);
   return;
  }
  if(tag===4){
   skip(1);
   skip(byte());
   if(!byte())return;
  }
  throw new RangeError();
 }
 function operands(shape){
  for(const arg of shape){
   if(arg==='Z')value();
   else if(arg==='S')string();
   else if(arg==='G')skip(word()*4);
   else if(arg==='R'){
    const count=word();
    if(count>(b.length-pos)/8)throw new RangeError();
    for(let i=0;i<count;i++){skip(4);value();}
   }
   else skip(Number(arg));
  }
 }
 const shapes=modern?extended:legacy;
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
    const messageSerial=word();
    if(messageSerial!==message++)return null;
    const speaker=string(),count=byte(),parts=[];
    if(!count)return null;
    for(let i=0;i<count;i++){
     parts.push(string());
     if(modern)skip(11); // u8, u16 and two i32 fields of a message component
    }
    const text=parts.join('\n').replace(/\\n/g,'\n').trim();
    const click=b[pos]===wait;
    if(click)skip(header);
    const fields={messageSerial};
    if(click)fields.controls=[{type:'wait',at:text.length}];
    out.message(at,text,speaker,clip,fields);
   }
  }else if(!modern&&op===0x1f){
   skip(header+4);
   const audio=string();
   value();
   voice=audio;
  }else if(shapes[op]!==undefined){
   skip(header);
   operands(shapes[op]); // includes SE/BGM and the unconfirmed modern 0x19
  }else if(equivalent){
   const shape=revisions[version][op];
   for(const other of equivalent)if(revisions[other][op]!==shape)equivalent.delete(other);
   if(shape===undefined)return null;
   skip(header);
   operands(shape);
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
 if(!data)return ix?null:v0.read(b,name);
 const index=ix&&offsets(ix,data);
 if(ix&&!index)return null;
 let match=null;
 const pending=new Set(index?[2,1,3]:[2,1,3,3.1,4,4.1]);
 for(const version of pending){
  pending.delete(version);
  // Revisions that consumed the exact same operands up to completion
  // (or failure) need no second pass. Retry only different layouts.
  const equivalent=version>=3&&!index?new Set(pending):null;
  let model;
  try{model=interpret(data,name,version,index,equivalent);}
  catch(err){
   if(err instanceof RangeError||err.code==='ERR_ENCODING_INVALID_ENCODED_DATA')continue;
   throw err;
  }finally{
   if(equivalent)for(const other of equivalent)pending.delete(other);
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
 return scenes.concat(v0.extraScenes(dir));
}
module.exports={semanticVersion:'slg-layouts-2',semanticScenes,semanticSources:dir=>[...companions(dir).sources,...v0.extraSources(dir)]};
