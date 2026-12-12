// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// GSC SELECT stores five address slots. Modern DYNANS instead stores the
// value written to register 0 by DYNDO. Only an actual VM jump proves a
// target. Keep all addresses relative to the start of the code section
// until checking them against the decoded instruction boundaries.
const {add,addGroup}=require('./semantic-rows.cjs');
function destinations(b,ops,start,at){
 const targets=new Map();
 for(;[0x4800,0x4200,0x9800,0x9200].includes(ops.get(at));at+=14){
  const op=ops.get(at),jump=ops.get(at+8);
  // A direct comparison of R0 with a signed literal, writing temp 0.
  // JNZ on == and JZ on != jump precisely when this answer was chosen.
  const left=!!(op&0x0800);
  if(b.readUInt16LE(at+2)!==0||b.readUInt16LE(at+(left?4:6))!==0)break;
  if(jump!==(op<0x9000?4:3))break;
  const value=b.readInt16LE(at+(left?6:4)),to=start+b.readInt32LE(at+10);
  if(!ops.has(to))break;
  if(!targets.has(value))targets.set(value,to);
 }
 return targets;
}
function result(value,register){
 if(value==null)return {};
 return {selection:value,...(register!=null&&register>=0&&{setExpression:'r['+register+'] = '+value})};
}
function menuReader(b,model,ops,start,string,literal,render){
 let dynamic=null;
 function display(pos,after,{prompt,answers,next}){
  function ui(source,role){
   if(!source)return;
   const fields=render(source);
   if(fields.text.trim())add(model,pos+'.'+role,'ui','',{...fields,role});
  }
  ui(prompt,'prompt');
  const rows=[];
  for(const [i,{caption,target,...metadata}] of answers.entries()){
   const fields=render(caption);
   if(!fields.text.trim())continue;
   if(ops.has(target)){fields.target=target;fields.targetKind='byte';}
   rows.push(add(model,pos+'.'+i,'choice','',{...fields,...metadata}));
  }
  addGroup(model,after,rows);
  // DYNNEXT supplies a paging button, never a sixth branch.
  if(answers.length>5)ui(next,'next-page');
 }
 function select(pos,after){
  const count=b.readInt16LE(pos+2),answers=[];
  if(count<1||count>5)return false;
  const prompt=b.readUInt32LE(pos+4)?string(pos+4):'';
  if(prompt==null)return false;
  const shortMenu=ops.has(pos+48)||pos+48===start+b.readInt32LE(8);
  const register=shortMenu?0:literal(pos+48);
  for(let i=0;i<count;i++){
   const caption=string(pos+28+4*i),target=start+b.readInt32LE(pos+8+4*i);
   if(caption==null)return false;
   answers.push({caption,target,...result(i,register)});
  }
  display(pos,after,{prompt,answers});
  return true;
 }
 function command(pos,op,after,arg){
  if(op===0xd2){
   const prompt=string(pos+2),append=arg(1);
   if(prompt==null)return false;
   if(append===0)dynamic={answers:[]};
   else if(append==null)dynamic=null;
   if(dynamic)dynamic.prompt=prompt;
  }else if(op===0xd3){
   const caption=string(pos+2),flag=arg(2),inverted=arg(3);
   if(caption==null)return false;
   if(dynamic&&dynamic.answers.length<100){
    const answer={caption,...result(arg(1),0)};
    // The flag operand identifies a register. The runtime filters on
    // its truth value and never interprets it as a destination.
    if(flag>0){
     answer.conditional=true;
     if(inverted!=null)answer.condition='r['+flag+'] '+(inverted?'!=':'==')+' 0';
    }
    dynamic.answers.push(answer);
   }
  }else if(op===0xd4){
   const next=string(pos+2);
   if(next==null)return false;
   if(dynamic)dynamic.next=next;
  }else if(op===0xd5&&dynamic){
   const targets=destinations(b,ops,start,pos+14);
   const answers=dynamic.answers.map(a=>({...a,target:targets.get(a.selection)}));
   display(pos,after,{...dynamic,answers});
   dynamic.prompt='';
  }
  return true;
 }
 return {select,command,reset(){dynamic=null;}};
}
module.exports={menuReader};
