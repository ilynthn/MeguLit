// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {head}=require('./kit.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});

// IGA0 (Flowers): the second byte counts the entire fixed instruction.
// Only specific commands have a trailing byte string. For example, a
// background and a dialogue both use a 4-byte header with length at +3.
// Framing checked against FlowerScript's start.s disassembly and the
// vntools igscript instruction descriptions. No resync inside operands.
const widths=new Map();
for(const [size,ops] of [
 [4,[0,1,2,0x0f,0x10,0x12,0x1b,0x1c,0x1e,0x21,0x23,0x29,0x2a,0x35,0x36,0x3a,0x3f,0x40,
     0x4c,0x54,0x57,0x5d,0x5e,0x61,0x74,0x75,0x8b,0x9c,0xb3,0xb4,0xb6,0xb8,0xba]],
 [5,[0x51]],
 [8,[4,5,0x0c,0x0d,0x0e,0x11,0x13,0x14,0x16,0x1d,0x22,0x24,0x27,0x28,0x2c,0x3b,
     0x4d,0x5f,0x83,0xb2,0xbb,0xbc,0xbd,0xbe]],
 [12,[0x25,0x2d,0x50]],
 [16,[6,8,9,0xbf,0xc0]],
 [20,[0x72,0x73]],
 [84,[0x60]],
])for(const op of ops)widths.set(op,size);

function instructions(data,classic){
 const commands=[],starts=new Set(),joins=new Set();
 for(let at=0;at<data.length;){
  const op=data[at],size=data[at+1];
  if(!size||size!==widths.get(op)||at+size>data.length||commands.length>=150000)return null;
  // Earlier PACKDAT revisions reuse some opcodes, e.g. 081E carries
  // an audio string. Accept only their shared framing and message subset.
  let length=0,target;
  if([0,2,0x0f,0x10,0x12,0x3f,0x9c,0xb4].includes(op))length=data[at+3];
  else if([0x22,0x27,0x28].includes(op))length=data[at+7];
  else if(op===0x25||op===0x2d)length=data[at+8];
  else if(op===0x1d)length=data.readUInt16LE(at+2);
  if([6,8,9,0x0d,0x1d,0x3b].includes(op)){
   target=data.readUInt32LE(at+size-4);
   joins.add(target);
  }
  if((op===0&&data[at+2]!==0)||length>255)return null;
  const from=at+size,next=from+length;
  if(next>data.length)return null;
  let raw='';
  if(length&&(op===0||op===0x1d||!classic&&(op===0x27||op===0x3f))){
   const bytes=data.subarray(from,next),end=bytes.indexOf(0);
   // Zero to four padding bytes. Reject any concealed extra payload.
   if(end>=0&&(length-end>4||bytes.subarray(end).some(Boolean)))return null;
   raw=sjis.decode(end<0?bytes:bytes.subarray(0,end));
   if(/[\x00-\x08\x0b-\x1f]/.test(raw))return null;
  }
  starts.add(at);
  commands.push({at,op,raw,target});
  at=next;
 }
 return {commands,starts,joins};
}

function caption(raw){
 raw=raw.replace(/＄/g,'\n');
 let text='',pos=0;
 const ruby=[],readings=[];
 for(const m of raw.matchAll(/<([^<>\n]+)<([^<>\n]+)>/g)){
  text+=raw.slice(pos,m.index);
  const base=m[1],reading=m[2].replace(/_/g,'').trim(),start=text.length;
  text+=base;
  if(reading){
   ruby.push([base,reading]);
   readings.push({start,end:text.length,reading});
  }
  pos=m.index+m[0].length;
 }
 return {text:text+raw.slice(pos),...(ruby.length&&{ruby,readings})};
}

function scene(name,data,classic){
 const parsed=instructions(data,classic);
 if(!parsed)return null;
 const {commands,starts,joins}=parsed;
 const model={name,records:[],choices:[]};
 let previous,windowStyle,menu,speaker,voice,serial,after=-1;
 function clear(){
  speaker=voice=previous=serial=undefined;
 }
 for(const {at,op,raw,target} of commands){
  if(joins.has(at)){
   clear();
   menu=windowStyle=undefined;
  }
  if(menu&&op!==0x1d&&op!==0x1b)menu=undefined;
  if(op===0x1c){
   clear();
   menu=[];
  }else if(op===0x1d){
   if(menu&&raw){
    const jump=starts.has(target)?{target,targetKind:'byte'}:{};
    menu.push({at,...caption(raw),...jump});
   }else menu=undefined;
  }else if(op===0x1b){
   if(menu?.length){
    addGroup(model,after,menu.map(({at,...option})=>add(model,at,'choice','',{...option,command:'sel_add'})));
   }
   menu=undefined;
   clear();
  }else if(op===0){
   if(!raw){clear();continue;}
   if(raw.startsWith('＃')&&windowStyle!==1){
    previous=undefined;
    speaker=raw.slice(1);
    if(speaker)add(model,at,'speaker-name','',{text:speaker,command:'showMessage'});
    continue;
   }
   const kind=speaker?'dialogue':windowStyle===1?'monologue':windowStyle===2?'narration':'unknown';
   const fields={...caption(raw),command:'showMessage',role:'body'};
   if(speaker)fields.speaker=speaker;
   if(voice)fields.voice=voice;
   if(serial!=null)fields.messageSerial=serial;
   if(windowStyle!=null){
    fields.window={id:String(windowStyle),type:['adv','nvl','transparent'][windowStyle]};
    if(windowStyle===1)fields.window.vertical=true;
   }
   clear();
   previous=add(model,at,kind,'',fields);
   after=previous.index;
  }else if(classic){
   clear();
  }else if(op===0x3f){
   clear();
   if(raw)add(model,at,'recollection','',{...caption(raw),role:'history',command:'addBacklog',backlog:true});
  }else if(op===0x27){
   previous=undefined;
   // Do not infer a character or a channel from the filename. Two clips
   // with no intervening message do not prove which belongs to the line.
   voice=voice===undefined?raw:null;
  }else if(op===0x2a){
   voice=undefined;
  }else if(op===0x0c){
   previous=undefined;
   // Some revisions use a full word, others a 16-bit counter followed
   // by padding. Only retain a value when both layouts agree.
   const value=data.readUInt32LE(at+4);
   serial=value<=65535?value:undefined;
  }else if(op===0xb6){
   clear();
   windowStyle=data[at+2]<=2?data[at+2]:undefined;
  }else if(previous&&(op===0x4c||op===0x54||op===0x0e)){
   const atText=previous.text.length;
   const duration=op===0x0e&&data.readUInt32LE(at+4);
   const control=op===0x4c&&windowStyle===1?{type:'clear'}:
    op===0x54&&[1,2].includes(data[at+3])?{type:'wait'}:
    duration>0&&duration<=65535?{type:'pause',value:duration+'ms'}:null;
   if(control)(previous.controls??=[]).push({at:atText,...control});
   if(op===0x4c)clear();
  }else{
   // Barriers include sounds (28), music (22), assets, calls and exits.
   clear();
   if([1,2,6,8,9,0x0d,0x3b].includes(op))windowStyle=undefined;
  }
 }
 return model.records.length?model:null;
}

module.exports=(scriptIga,entries)=>{
 function semanticSources(dir){
  const file=scriptIga(dir);
  return file?[file]:[];
 }
 function semanticScenes(dir,root,options){
  if(!options?.fields||options.live)return [];
  const file=scriptIga(dir);
  if(!file)return [];
  const classic=head(file,8).toString('latin1')==='PACKDAT.';
  const list=entries(file,{entries:30000,bytes:128<<20,entry:8<<20});
  const models=[];
  let count=0;
  for(const item of list||[]){
   if(!/\.s$/i.test(item.name))continue;
   let model;
   try{model=scene(item.name,item.read(),classic);}catch{continue;}
   if(!model)continue;
   count+=model.records.length;
   if(count>400000)return [];
   models.push(model);
  }
  return models;
 }
 return {semanticVersion:'iga-fields-v1',semanticSources,semanticScenes};
};
