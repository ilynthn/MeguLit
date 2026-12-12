// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Big-endian MES.BIN, not the LSCR virtual machine. The only instruction
// decoded here is 0F. Accept contiguous records and the exact preamble /
// separators in the #303 fixtures. Stop at an unknown instruction, whose
// operands might include a perfectly plausible 0F message.
const {add,addGroup}=require('./semantic-rows.cjs');
const {inline}=require('./aquaplus-rows.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});
const opening=Buffer.from([0x11,1,0,0,0,0,0,0x14]);
const separator=Buffer.from([0x41,0,0x22,0]);

function parse(b,name){
 const model={name,records:[],choices:[]};
 let i=b.subarray(0,opening.length).equals(opening)?opening.length:0;
 let previous=-1,after=-1,options=[];
 while(i+8<b.length){
  const marked=b[i]===0x42&&b[i+1]===1;
  if(marked)i+=2;
  if(i+8>=b.length||b[i]!==0x0f)break;
  const messageSerial=b.readUInt32BE(i+1),speaker=b.readUInt16BE(i+5),flag=b[i+7];
  const choice=speaker===0xffff&&flag===0xff;
  if(messageSerial<=previous||!choice&&(marked||speaker>0xfff||flag>1))break;
  previous=messageSerial;
  const end=b.indexOf(0,i+8);
  if(end<0)break;
  if(!choice&&options.length){addGroup(model,after,options);options=[];}
  let content;
  try{if(end>=i+10)content=inline(sjis.decode(b.subarray(i+8,end)),true);}catch{}
  if(content?.text){
   const fields={command:0x0f,messageSerial,...content};
   if(choice)options.push(add(model,i,'choice','',fields));
   // The flag and numeric slot alone do not distinguish a narrator
   // from an actor, nor provide that actor's display name.
   else after=add(model,i,'unknown','',{...fields,role:'body',speakerId:String(speaker)}).index;
  }
  i=end+1;
  if(b.subarray(i,i+separator.length).equals(separator))i+=separator.length;
 }
 addGroup(model,after,options);
 return model.records.length?model:null;
}
module.exports={parse};
