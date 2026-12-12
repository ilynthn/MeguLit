// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {SJIS}=require('./kit.cjs');
const voiceRef=require('./voice-ref.cjs');

// cCOD operands documented by ONScripter_Multi_Converter/Ariga2ONS.
// Keep the AGS 1.6.2 word reader for cTEX. Byte-addressed slots can also
// occur in earlier files: only use them if an aligned word table is
// impossible and every referenced byte slot has an actual entry boundary.
const absent=0xffffffff;
function cstring(data,offset){
 if(offset>=data.length||offset&&data[offset-1])return '';
 const start=data.subarray(offset,offset+4097);
 const end=start.indexOf(0);
 if(end<0)return '';
 const value=SJIS.decode(start.subarray(0,end)).trim();
 return /[\ufffd\u0001-\u0008\u000b-\u001f]/.test(value)?'':value;
}
function parse(script,name){
 const {instructions,code,text}=script;
 const names=script.read('cFNM');
 const positions=new Map(),slots=new Set(),model={name,records:[],choices:[]};
 const operand=(cmd,n)=>code.readUInt32LE(cmd.at+4+n*4);
 for(let i=0;i<instructions.length;i++){
  const cmd=instructions[i],{at,op,size}=cmd;
  positions.set(at,i);
  if(op===1&&size===12)slots.add(operand(cmd,1));
  if(op===2&&size===20){slots.add(operand(cmd,1));slots.add(operand(cmd,2));}
  if(op===9&&(size===20||size===28)){
   slots.add(operand(cmd,2));
   if(size===28)slots.add(operand(cmd,4));
  }
 }
 slots.delete(absent);
 const offsets=[...slots];
 // An isolated odd pointer is malformed in the word format. Require a
 // pair of consecutive, referenced byte cells starting at zero before
 // accepting the byte format, with an odd second-cell address.
 const second=text.indexOf(0)+1;
 const narrow=second>1&&second%2===1&&slots.has(0)&&slots.has(second)&&
  offsets.every(n=>!!cstring(text,n));
 let remaining=16<<20;
 function line(offset){
  const value=narrow?cstring(text,offset):script.line(offset);
  remaining-=value.length;
  if(remaining<0)throw Error('IVORY_TEXT_BUDGET');
  return value;
 }
 const queue=[0],visited=new Set();
 function destination(raw,next){
  if(raw===absent){
   if(!instructions[next])return {};
   raw=instructions[next].at;
  }
  if(raw>>>24===0xff){
   const target=cstring(names,raw&0xffffff);
   return target?{target,targetKind:'label'}:{};
  }
  return positions.has(raw)?{target:raw,targetKind:'byte'}:{};
 }
 for(const root of queue){
  let i=root,after=-1;
  while(i<instructions.length&&!visited.has(i)){
   visited.add(i);
   const cmd=instructions[i++],{op,size,at}=cmd;
   if(op===1&&size===12||op===2&&size===20){
    const body=line(operand(cmd,op));
    if(!body)continue;
    const fields={text:body};
    if(op===2){
     const speaker=line(operand(cmd,1));
     if(speaker){
      fields.speaker=speaker;
      add(model,at+'.name','speaker-name','',{text:speaker});
     }
     const file=cstring(names,operand(cmd,3));
     if(file){
      fields.voice=voiceRef.clean(file)||file;
      fields.voiceTracks=[{file,voice:fields.voice}];
     }
    }
    after=add(model,at,op===1?'narration':'dialogue','',fields).index;
   }else if(op===9&&(size===28||size===20)){
    const pairs=[];
    if(size===28&&operand(cmd,1)===2){
     pairs.push([cmd,2],[cmd,4]);
    }else if(size===20&&operand(cmd,1)===1){
     pairs.push([cmd,2]);
     while(i<instructions.length){
      const next=instructions[i];
      if(next.op!==9||next.size!==20||operand(next,1)!==1||visited.has(i))break;
      pairs.push([next,2]);visited.add(i++);
     }
    }
    if(pairs.length<2)continue;
    const options=pairs.map(([record,index])=>({
     text:line(operand(record,index)),...destination(operand(record,index+1),i)
    }));
    if(options.some(o=>!o.text))continue;
    const rows=options.map((fields,k)=>add(model,at+'.'+k,'choice','',fields));
    addGroup(model,after,rows);
    for(const option of options){
     if(option.targetKind==='byte')queue.push(positions.get(option.target));
    }
    break;
   }else if(op===0x0a&&size===8){
    const dest=destination(operand(cmd,0),i);
    if(dest.targetKind!=='byte')break;
    i=positions.get(dest.target);
   }else if(op===0x0d&&size===20){
    // The comparison operand can depend on runtime flags. Visit both arms.
    const dest=destination(operand(cmd,3),i);
    if(dest.targetKind==='byte')queue.push(positions.get(dest.target));
   }
  }
 }
 return model;
}
module.exports={parse};
