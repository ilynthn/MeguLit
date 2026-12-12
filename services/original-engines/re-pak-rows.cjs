// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add}=require('./semantic-rows.cjs');

// AJT user.2 files have two distinct RSZ classes. Verify the complete
// instance directory before reading a single message, including the
// per-instance type/CRC pairs and the root object. Other USR types can
// also have labels, strings, private-use characters and even MSG markup.
const AA4='4584a4daa2da1252',TOPIC='42f0f3835631260b',AA56='a73a93eeaca4a11a';
const align=(value,n)=>Math.ceil(value/n)*n;
function header(data){
 const u=p=>data.readUInt32LE(p);
 const eq=(p,n)=>data.readBigUInt64LE(p)===BigInt(n);
 const base=0x30;
 if(data.length<base+0x50||u(0)!==0x525355||u(4)!==0||!eq(8,0)||!eq(16,base)||
    !eq(24,base)||!eq(32,base)||!eq(40,0)||u(base)!==0x5a5352||
    u(base+4)!==16||u(base+8)!==1||!eq(base+16,0)||!eq(base+24,0x34))return null;
 const count=u(base+12)-2,types=base+60;
 if(count<0||count>50000||!eq(base+48,count+1)||u(base+56)!==0)return null;
 const bytes=align(60+(count+1)*8,16);
 if(base+bytes+8>data.length||!eq(base+32,bytes)||!eq(base+40,bytes))return null;
 const type=i=>data.toString('hex',types+8*i,types+8*i+8);
 if(type(count)!==(count?AA56:AA4))return null;
 for(let i=0;i<count;i++)if(type(i)!==TOPIC)return null;
 return {count,at:base+bytes};
}

function output(model,index,label){
 let command,page=0,text='',controls=[],effects=[],window;
 const rows=[];
 function flush(){
  if(model.records.length+rows.length>100000)throw Error('RE_SCRIPT_ROW_LIMIT');
  const center=effects.find(e=>e.type==='align'&&e.start===0&&e.end===text.length);
  if(center)effects=effects.filter(e=>e!==center);
  if(text.trim()&&text.isWellFormed()&&(command||label))rows.push({
   ...(center&&{align:'center'}),
   position:index+'.'+page++,text,role:command?'body':'resource',
   ...(label&&{lineId:label}),...(command&&{command}),...(window&&{window}),
   ...(controls.length&&{controls}),...(effects.length&&{effects}),
  });
  text='';
  controls=[];
  effects=[];
  window=undefined;
 }
 return {
  start(op){flush();command=op;},
  append(value){text+=value;},
  get at(){return text.length;},
  fullscreen(){window={type:'nvl'};},
  control(type,value){
   if(controls.length>65535)throw Error('RE_CONTROL_LIMIT');
   controls.push({at:text.length,type,...(value!=null&&{value})});
  },
  next(){if(text)controls.push({type:'page',at:text.length});flush();},
  effect(start,type,value){
   if(effects.length>65535)throw Error('RE_EFFECT_LIMIT');
   if(start<text.length)effects.push({type,start,end:text.length,value});
  },
  finish(){
   flush();
   for(const {position,...fields} of rows)add(model,position,'unknown','',fields);
  },
 };
}

// AA4 uses UTF-16 code units. Command words occupy U+E000..U+F8FF.
// These are operand counts from the documented command signatures,
// not marker bytes: a parameter can itself look exactly like MSG.
const arity=new Map();
for(const [n,codes] of [
 [0,[0,1,2,7,0x0d,0x11,0x14,0x15,0x1f,0x24,0x2d,0x2e,0x49]],
 [1,[3,4,10,11,12,14,0x10,0x13,0x16,0x17,0x18,0x1b,0x1c,0x1d,0x21,0x22,0x23,0x26,0x28,0x29,0x2c,0x34,
     0x36,0x39,0x42,0x43,0x44,0x46,0x4e,0x5d,0x6a]],
 [2,[5,6,8,15,0x27,0x2f,0x31,0x35,0x54,0x69]],
 [3,[9,0x12,0x1e]],
 [4,[0x1a]],[5,[0x33]],
])for(const op of codes)arity.set(op,n);

function aa4Entry(model,id,data){
 const row=output(model,id);
 let palette,start=0;
 function closeColor(){
  if(palette!=null)row.effect(start,'palette',String(palette));
  palette=undefined;
 }
 for(let p=0;p<data.length;){
  const value=data.readUInt16LE(p);p+=2;
  if(value<0xe000||value>=0xf900){
   if(value<32||value===0xffff)return;
   row.append(String.fromCharCode(value));
   continue;
  }
  const op=value-0xe000,n=arity.get(op);
  // A bad signature invalidates only this directory-bounded entry.
  if(n==null||p+n*2>data.length)return;
  if(op===0x0d)break;
  if(op===0x1e||op===0x0f){
   closeColor();
   row.start(op===0x1e?'MSG':'MSG_EXAM_PARTNER');
  }else if(op===1)row.append('\n');
  else if(op===2){
   closeColor();
   row.next();
  }else if(op===3){
   closeColor();
   palette=data.readUInt16LE(p);
   start=row.at;
  }else if(op===4)row.control('pause');
  else if(op===7)row.fullscreen();
  else if([8,9,10,0x15,0x24,0x2c,0x2d,0x2e,0x36,0x49,0x6a].includes(op)){
   // CHOICE_START arguments alone do not identify individual captions
   // or prove which address space their destinations belong to.
   closeColor();
   row.start(null);
  }
  p+=n*2;
 }
 closeColor();
 row.finish();
}

function aa4(model,data,at){
 const base=at+4,count=data.readUInt32LE(base);
 if(data.readUInt32LE(at)!==data.length-base||count>50000||
    base+4*(count+1)>data.length)return false;
 let pos=base+4*(count+1);
 for(let i=0;i<count;i++){
  if(base+data.readUInt32LE(base+4+i*4)!==pos)return false;
  const end=i+1<count?base+data.readUInt32LE(base+8+i*4):data.length;
  if(end<pos||end>data.length||end%2)return false;
  aa4Entry(model,i,data.subarray(pos,end));
  pos=end;
 }
 return true;
}

// AA5/6 use tagged topic data, not the AA4 binary command alphabet.
// Labels and commands are in different fields. A named fragment with
// no MSG is only a resource, even if it looks exactly like speech.
function aa56Entry(model,id,label,source){
 const row=output(model,id,label);
 let center=null;
 function close(){
  if(center!=null)row.effect(center,'align','center');
  center=null;
 }
 for(let p=0;p<source.length;){
  const marker=source.indexOf('<',p);
  const run=source.slice(p,marker<0?source.length:marker);
  if(/[>\x00-\x09\x0b\x0c\x0e-\x1f]/.test(run))return;
  row.append(run.replace(/\r\n?/g,'\n'));
  if(marker<0)break;
  const end=source.indexOf('>',marker+1);
  if(end<0||end-marker>4096)return;
  const tag=source.slice(marker+1,end);
  p=end+1;
  if(tag==='PAGE'){close();row.next();continue;}
  if(tag==='CENTER'){center=row.at;continue;}
  if(tag==='/CENTER'){close();continue;}
  if(/^ICN \d+$/.test(tag)){row.control('icon',tag.slice(4));continue;}
  const op=/^XXXX ([A-Za-z0-9_]+)(?:,([^<>\r\n]*))?$/.exec(tag);
  if(!op)return;
  const [,command,args]=op;
  if(command==='_END_')break;
  if((command==='MSG'||command==='MSG_EXAM_PARTNER')&&args){
   close();
   row.start(command);
  }else if(!/^(?:c[0-5]|p|pa|s|w)$/.test(command)){
   // In particular CHOICE_SET, CHOICE_JUMP, scene changes and unknown
   // operations cannot turn the following text into the preceding MSG.
   close();
   row.start(null);
  }
 }
 close();
 row.finish();
}

function aa56(model,data,p,count){
 const number=()=>{const n=data.readUInt32LE(p);p+=4;return n;};
 function string(maxLength){
  const length=number();
  if(!length||length>maxLength||p+2*length>data.length||data.readUInt16LE(p+2*length-2)!==0)
   throw Error('RE_STRING_LENGTH');
  const value=data.toString('utf16le',p,p+2*length-2);
  if(value.includes('\0')||!value.isWellFormed())throw Error('RE_STRING_DATA');
  p=align(p+2*length,4);
  return value;
 }
 const topics=[];
 for(let i=0;i<count;i++)topics.push([string(1024),string(1<<20)]);
 string(4096); // Source filename, never dialogue.
 if(number()!==count||p+count*4!==data.length)return false;
 const seen=new Set();
 for(let i=0;i<count;i++){
  const id=number();
  if(id<1||id>count||seen.has(id))return false;
  seen.add(id);
  const [name,source]=topics[id-1];
  aa56Entry(model,id,name,source);
 }
 return true;
}

function script(name,data){
 const info=header(data);
 if(!info)return null;
 const model={name,records:[],choices:[]};
 const valid=info.count?aa56(model,data,info.at,info.count):aa4(model,data,info.at);
 return valid&&model.records.length?model:null;
}

module.exports=(paks,userEntries,read)=>{
 function semanticScenes(dir,root,options){
  if(!options?.resources||options.live)return [];
  const models=[];
  let rows=0,bytes=0;
  try{
   // Reuse the existing patch resolver. Decode one USR at a time with
   // the package reader's 4 MB output and 8 MB compressed-entry limits.
   for(const entry of userEntries(dir,true)){
    let model;
    try{model=script(entry.hash+'.user',read(entry));}catch{continue;}
    if(!model)continue;
    rows+=model.records.length;
    bytes+=entry.size;
    if(rows>300000||bytes>(128<<20))return [];
    models.push(model);
   }
  }catch{return [];}
  return models;
 }
 return {semanticVersion:'re-pak-user2-v1',semanticSources:paks,semanticScenes};
};
