// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// WAMES messages are #name ... ko commands inside each bounded MES block.
// A string-table entry need not contain any dialogue at all.
const {add}=require('./semantic-rows.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});
function block(model,raw,slot){
 if(!raw.startsWith('{')||!raw.endsWith('}'))return;
 const command=/#(?:bgx +\d+ +\d+|mon|pcm +\d+)/y;
 const name=/#name ?(\d*)/y;
 let i=1,ordinal=0;
 function skip(){
  command.lastIndex=i;
  if(!command.test(raw))return false;
  i=command.lastIndex;
  return true;
 }
 while(i<raw.length-1){
  if(skip())continue;
  name.lastIndex=i;
  const head=name.exec(raw);
  if(!head)return;
  i=name.lastIndex;
  const refs=[],controls=[];
  let text='';
  while(i<raw.length-1&&!raw.startsWith('ko',i)){
   if(raw[i]==='#'){
    if(!skip())return;
   }else if(raw.startsWith('%N0000',i)){
    refs.push({start:text.length,end:text.length,ref:'N0000'});i+=6;
   }else if(raw.startsWith('kr',i)){
    text+='\n';i+=2;
   }else if(raw[i]==='k'){
    controls.push({at:text.length,type:'wait'});i++;
   }else if('%{}'.includes(raw[i]))return;
   else text+=raw[i++];
  }
  if(!raw.startsWith('ko',i))return;
  i+=2;
  const id=slot+'.'+ordinal++;
  if(!text&&!refs.length)continue;
  // Zero is a real slot. No table of display names or evidence that an
  // omitted slot always means narration is available in these scripts.
  const speakerId=head[1];
  add(model,id,!text?'template':speakerId?'dialogue':'unknown','',{
   text,command:'#name',pageControl:'ko',...(speakerId?{speakerId}:{role:'body'}),
   ...(refs.length&&{refs}),...(controls.length&&{controls})});
 }
}

function parse(b,name){
 if(b.length<8)return null;
 const count=b.readUInt32LE(0),base=4+4*count;
 if(!count||count>100000||base>=b.length)return null;
 const model={name,records:[],choices:[]};
 for(let i=0;i<count;i++){
  const start=base+b.readUInt32LE(4+i*4),end=i+1<count?base+b.readUInt32LE(8+i*4):b.length;
  if(start>=end||end>b.length)return null;
  const part=b.subarray(start,end),nul=part.indexOf(0);
  if(nul<0)return null;
  try{block(model,sjis.decode(part.subarray(0,nul)),i);}catch{}
 }
 return model.records.length?model:null;
}
module.exports={parse};
