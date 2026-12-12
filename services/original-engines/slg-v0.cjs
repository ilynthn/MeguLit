// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path'),kit=require('./kit.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// SLG System v0 (SLGSystemScriptTool). The single-file .sd has no
// signature. Validate the padded name, header tables, message numbers
// and code-relative destinations together before exposing any records.
const limit=64<<20;
const shapes=new Map();
for(const [shape,ops] of [
 ['', [0,0x14,0x1c,0x26,0x2a,0x33,0x49]],
 ['I',[6,7,0x28,0x2b]],['IZ',[0x0e,0x0f,0x10]],['IG',[0x11,0x2e]],
 ['S',[0x36]],['SZ',[0x20]],['SZZ',[5]],['ZSZ',[0x23]],['ZZSZ',[0x3a]],['ZZSZZZZZZ',[0x1d]],
 ['Z',[3,0x0c,0x21,0x25,0x27,0x42,0x43,0x44,0x47,0x4a,0x4b]],
 ['ZZ',[0x24,0x41]],['ZZZ',[0x48]],['ZZZZ',[8,0x3d]],['ZZZZZ',[0x3c]],['ZZZZZZZ',[0x1e]],
])for(const op of ops)shapes.set(op,shape);

function parse(buf,name){
 const nul=buf.subarray(0,256).indexOf(0);
 if(nul<=0||buf.subarray(nul,256).some(Boolean)||buf.subarray(260,388).some(Boolean))return null;
 const decoder=new TextDecoder('shift_jis',{fatal:true});
 if(/[\x00-\x1f]/.test(decoder.decode(buf.subarray(0,nul))))return null;
 let p=256;
 function take(n){
  if(p+n>buf.length)throw new RangeError();
  p+=n;return p-n;
 }
 const byte=()=>buf[take(1)],word=()=>buf.readUInt32LE(take(4));
 function string(){
  const end=buf.indexOf(0,p);
  if(end<0)throw new RangeError();
  const data=buf.subarray(p,end);
  p=end+1;
  return decoder.decode(data);
 }
 const total=word();
 if(!total)return null;
 take(128);
 function table(stride){
  const count=word();
  return {at:take(count*stride),stride,count};
 }
 const events=table(68);table(68); // event names + offsets, then variables
 const effects=table(268);table(268); // effects have entry points, image resources do not
 const base=p,marks=Buffer.alloc(buf.length-base);
 function destination(offset){
  if(offset>=marks.length)throw new RangeError();
  marks[offset]|=2;
 }
 for(const [list,field] of [[events,64],[effects,4]]){
  for(let i=0;i<list.count;i++)destination(buf.readUInt32LE(list.at+i*list.stride+field));
 }

 const model={name,records:[],choices:[]};
 let next=0,after=-1;
 // Z is a tagged operand. A nested command consumes its own operands but
 // does not represent a display event on the outer instruction stream.
 function value(depth){
  if(depth>32)throw new RangeError();
  const tag=byte(),sub=buf[p];
  if(tag<=1)return take(4);
  if(tag===2&&sub===2)return take(4);
  if(tag===3&&(sub<=1||sub>=0x12&&sub<=0x17)){
   take(4);
   if(sub<=1)for(let i=0;i<4;i++)value(depth+1);
   return;
  }
  if(tag===4){
   take(1);take(byte());
   if(byte()!==0)throw new RangeError();
   return;
  }
  command(tag,depth);
 }
 function command(op,depth){
  const pos=p-1;
  if(op===0x15||op===0x16){
   const number=word();
   if(!depth){
    if(number!==next||next>=total)throw new RangeError();
    next++;
   }
   value(depth+1);value(depth+1);
   // Only the trailing u32-sized GROUP contains the displayed lines.
   // The preceding string slots cannot be assigned to speaker or audio.
   if(op===0x15)byte();else string();
   string();string();
   const count=word(),start=p;
   if(count>buf.length-p)throw new RangeError();
   // Decode the bounded group as a single string. An oversized list of
   // empty rows must not allocate one JS object per byte of input.
   for(let i=0;i<count;i++){
    const end=buf.indexOf(0,p);
    if(end<0)throw new RangeError();
    p=end+1;
   }
   const text=count?decoder.decode(buf.subarray(start,p-1)).replace(/\0/g,'\n'):'';
   if(!depth&&text.trim())after=add(model,pos,op===0x15?'narration':'dialogue','',{text,messageSerial:number}).index;
  }else if(op===0x1a){
   const n=byte(),rows=[],ids=Array.from({length:n},word);
   for(let i=0;i<n;i++){
    const text=string();
    if(!depth&&text.trim())rows.push(add(model,pos+'.'+i,'choice','',{text,selection:ids[i]}));
   }
   if(!depth)addGroup(model,after,rows);
  }else if(op===0x45){
   const text=string();
   if(!depth&&text.trim())add(model,pos,'title','',{text});
  }else if(op===0x19)destination(word());
  else{
   const shape=shapes.get(op);
   if(shape===undefined)throw new RangeError();
   for(const type of shape){
    if(type==='Z')value(depth+1);
    else if(type==='S')string();
    else if(type==='G')take(4*word());
    else take(4);
   }
  }
 }
 while(p<buf.length){
  marks[p-base]|=1;
  command(byte(),0);
 }
 return next===total&&!marks.includes(2)?model:null;
}

function read(buf,name){
 if(!Buffer.isBuffer(buf)||buf.length<404||buf.length>limit)return null;
 try{return parse(buf,name);}
 catch(err){
  if(err instanceof RangeError||err.code==='ERR_ENCODING_INVALID_ENCODED_DATA')return null;
  throw err;
 }
}

// SLG v0 can also store loose scripts one level below Data/Stript.
function extraSources(dir){
 const root=path.join(dir,'Data','Stript');
 return kit.walk(root,1,(n,f)=>/\.sd$/i.test(n)&&/^(main|Map\d{3})$/i.test(path.basename(path.dirname(f))));
}
function extraScenes(dir){
 const models=[];
 for(const file of extraSources(dir)){
  const size=kit.size(file);
  if(!size||size>limit)continue;
  const model=read(kit.readAt(file,0,size),path.relative(dir,file).replace(/\\/g,'/'));
  if(model?.records.length)models.push(model);
 }
 return models;
}
module.exports={read,extraSources,extraScenes};
