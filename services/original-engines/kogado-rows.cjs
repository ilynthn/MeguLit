// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add}=require('./semantic-rows.cjs');
const cp932=new TextDecoder('shift_jis',{fatal:true});

// SR01 only. Function and stack operand layout from the SR01 VM format
// described by SMlc666/kogado-hy-godot. Later KGO signatures use different
// function headers and assign different meanings to the same numbers.
function check(ok){if(!ok)throw Error('KGO_SR01');}
function instructions(data){
 const u32=p=>data.readUInt32LE(p);
 const start=u32(28),stop=start+u32(32),count=u32(36);
 const strings=u32(40),size=u32(44);
 check(start>=52&&start<stop&&stop<=strings&&strings+size<=data.length&&count&&count<=65535);
 const code=new Map(),starts=[],destinations=new Set(),joins=new Set();
 function edge(address){
  if(destinations.has(address))joins.add(address);
  destinations.add(address);
 }
 let p=start;
 for(let i=0;i<count;i++){
  check(p+12<=stop);
  const end=p+u32(p),entry=p+12+data.readUInt16LE(p+4),limit=entry+u32(p+8);
  check(entry<limit&&limit<=end&&end<=stop);
  check(!data.subarray(limit,end).some(Boolean));
  starts.push(entry);
  edge(entry);
  for(let at=entry;at<limit;){
   const op=data.readUInt16LE(at);
   const immediate=op===1||op>=3&&op<=6;
   const next=at+(immediate?6:2);
   check(next<=limit&&op<=0x98&&code.size<500000);
   const value=immediate?data.readInt32LE(at+2):null;
   const dest=immediate&&op!==1?at+value:null;
   if(dest!==null)edge(dest);
   if(next<limit&&op!==3&&op!==14&&op!==15&&op!==0x30)edge(next);
   code.set(at,{op,value,dest,next:next<limit?next:null});
   at=next;
  }
  p=end;
 }
 check(!data.subarray(p,stop).some(Boolean));
 for(const at of destinations)check(code.has(at));
 return {code,starts,joins};
}

function content(raw){
 const refs=[];
 let pos=0,text='';
 for(const m of raw.matchAll(/%[rvs]/g)){
  text+=raw.slice(pos,m.index);
  if(m[0]==='%r')text+='\n';
  else refs.push({start:text.length,end:text.length,ref:m[0]});
  pos=m.index+2;
 }
 text+=raw.slice(pos);
 return {text,...(refs.length&&{refs})};
}

function parse(data,name,strings){
 const {code,starts,joins}=instructions(data);
 const model={name,records:[],choices:[]};
 const pending=starts.reverse(),visited=new Set(),decoded=new Map();
 let remaining=16<<20;
 function lookup(index){
  if(!index)return null;
  check(index>0&&index<=strings.length);
  if(!decoded.has(index)){
   const s=cp932.decode(strings[index-1]);
   check(!s.includes('\0'));
   decoded.set(index,s);
  }
  const raw=decoded.get(index);
  remaining-=raw.length;
  check(remaining>=0);
  return content(raw);
 }
 while(pending.length){
  let at=pending.pop(),speaker=null,last=null;
  const stack=[];
  while(at!=null&&!visited.has(at)){
   const source=at,{op,value,dest,next}=code.get(at);
   visited.add(at);
   // An alternative entry can supply a different stack and name.
   if(joins.has(at)){stack.length=0;speaker=last=null;}
   at=next;
   if(op===0)continue;
   if(op===1){stack.push(value);continue;}
   if(op===2){stack.pop();continue;}
   if(op===3){at=dest;continue;}
   if(op===4||op===5){
    const test=stack.pop();
    if(test==null)pending.push(dest);
    else if((test===0)===(op===4))at=dest;
    continue;
   }
   if(op===6){
    if(next!=null)pending.push(next);
    at=dest;
    continue;
   }
   if(op===8){stack.push(stack.at(-1));continue;}
   if(op===9){const a=stack.pop(),b=stack.pop();stack.push(a,b);continue;}
   if(op===10){stack.push(stack.at(-2));continue;}
   if(op===14||op===15||op===0x30)break;
   if(op===0x47){
    speaker=lookup(stack.pop());
    if(speaker?.text)add(model,source,'speaker-name','',speaker);
    last=null;
    continue;
   }
   if(op===0x40){
    const fields=lookup(stack.pop());
    last=null;
    if(!fields?.text.trim()&&!fields?.refs)continue;
    if(speaker?.refs){
     if(!speaker.text&&speaker.refs.length===1)fields.speakerRef=speaker.refs[0].ref;
     else fields.speakerTemplate=speaker;
    }else if(speaker?.text)fields.speaker=speaker.text;
    else fields.role='body';
    last=add(model,source,fields.role?'unknown':'dialogue','',fields);
    continue;
   }
   if(op===0x41||op===0x42||op===0x43||op===0x44||op===0x49){
    const type=op===0x41?'break':op===0x43?'clear':'wait';
    if(last)(last.controls??=[]).push({type,at:last.text.length});
    if(type==='clear')last=null;
    continue;
   }
   // Other opcode widths are known; do not propagate imaginary stack
   // operands through a flag read, computation or unmodelled operation.
   stack.length=0;
   if(op===7)speaker=last=null;
  }
 }
 return model;
}
module.exports={parse};
