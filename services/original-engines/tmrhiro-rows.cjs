// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {substitutions}=require('./scenario-events.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});
const nibble=b=>((b>>>4)&15)|((b&15)<<4);
const word=n=>nibble(n)|(nibble(n>>>8)<<8);

function text(bytes){
 const s=sjis.decode(bytes);
 if(/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(s))throw Error('TMR_TEXT');
 return s;
}
function writer(name){
 const model={name,records:[],choices:[]};
 let after=-1;
 function say(at,body,actor='',voice='',kind,sct=false){
  const data=sct?substitutions(body,/(＄[α-ω])|\\n/g):substitutions(body,/\\n/g);
  if(!data.text.trim()&&!data.refs)return;
  const speaker=actor.trim();
  if(sct&&/^＄[α-ω]$/.test(speaker))data.speakerRef=speaker;
  else if(speaker){
   data.speaker=speaker;
   add(model,at+'.name','speaker-name','',{text:speaker});
  }
  if(voice)data.voice=voice;
  if(sct)(data.controls??=[]).push({at:data.text.length,type:'wait'});
  kind=kind||(speaker?'dialogue':voice?'unknown':'narration');
  if(kind==='unknown')data.role='body';
  if(kind==='title')after=-1;
  if(!data.text&&data.refs)kind='template';
  const row=add(model,at,kind,'',data);
  if(kind!=='title'&&kind!=='template')after=row.index;
  return row;
 }
 function select(at,items){
  const rows=items.map((item,i)=>add(model,at+'.'+i,'choice','',item));
  addGroup(model,after,rows);
 }
 function system(at,command,fields){
  add(model,at,'system','',{command,...fields});
  if(fields.label)after=-1;
 }
 return {model,say,select,system};
}

// VNTextPatch-net8 CodeScript uses a three-byte prefix before the first
// " d...,...". Validate the entire operand, including the last label.
function choices(raw,withCount){
 if(raw.length<5||raw[3]!==32)return [];
 const entries=text(raw.subarray(3)).split(' d');
 if(entries.shift()!==''||withCount&&raw[2]!==entries.length)return [];
 const result=[];
 for(const entry of entries){
  const match=/^([^,]+),([A-Za-z0-9_]+)$/.exec(entry);
  if(!match||!match[1].trim())return [];
  result.push({...substitutions(match[1],/\\n/g),target:match[2]});
 }
 return result;
}

function codeScript(out,bytes,records,opMessage,opChoice){
 for(const r of records){
  const raw=bytes.subarray(r.at,r.end),at=r.at-6;
  if(r.op===opChoice)out.select(at,choices(raw,false));
  else if(r.op===opMessage||(r.op&0xffff)===0){
   const parts=text(raw).split(',');
   if(parts.length===1)out.say(at,parts[0]);
   else if(parts.length===2||parts.length===3&&/^[\w]*$/.test(parts[2])){
    out.say(at,parts[1],parts[0],parts[2]);
   }
  }
 }
}

// SCT operand facts: KizunaEngine, enginego/brand/tmrhiro/{script,vm}.
// This dialect also swaps the nibbles of each opcode/argument byte.
// Its op 5 subcode 51 is a title, despite sharing the on-disk code of
// an SRP message. Require the SCT resource type and a valid command group.
function sct(out,bytes,records){
 let identified=false;
 for(const r of records){
  const op=word(r.op),arg=word(r.op>>>16),at=r.at-6;
  if(op>5)return false;
  const raw=bytes.subarray(r.at,r.end);
  if(op===5&&(arg===0x15||arg===0x51)){
   identified=true;
   out.say(at,text(raw),'','','title');
  }else if(op===5&&arg===0x82){
   const ms=text(raw).trim();
   if(/^\d+$/.test(ms)&&Number.isSafeInteger(+ms))out.system(at,'5/82',{controls:[{at:0,type:'pause',ms:Number(ms)}]});
  }else if(op===1&&arg===0x41){
   const menu=choices(raw,true);
   if(menu.length)identified=true;
   out.select(at,menu);
  }else if(op===0){
   if(arg===0){out.say(at,text(raw),'','','narration',true);continue;}
   if(![2,0x20,0x30,0x60].includes(arg))continue;
   const fields=text(raw).split(',');
   if(fields.length<2||fields.length>(arg===0x30?3:2))continue;
   identified=true;
   const thought=arg===0x60;
   out.say(at,thought?'（'+fields[1]+'）':fields[1],fields[0],fields[2]?.trim(),thought?'monologue':undefined,true);
  }
 }
 return identified;
}

// SExtractor tools/TmrHiro documents a separate count + LF instruction
// stream. It has no shared opcodes with SRP. A0 SCRIPT_ID distinguishes
// this format from ordinary lines and extensionless TextScript records.
function lineScript(out,data){
 if(data.length<6)return false;
 const n=data.readUInt32LE();
 if(!n||n>200000)return false;
 const commands=[],labels=new Set();
 let p=4,id;
 for(let i=0;i<n;i++){
  const end=data.indexOf(10,p);
  if(end<=p||end-p>65535)return false;
  const op=nibble(data[p]^10),payload=Buffer.from(data.subarray(p+1,end));
  for(let j=0;j<payload.length;j++)payload[j]=nibble(payload[j]^10);
  if(op===0xa0){
   if(id)return false;
   id=text(payload);
   if(!/^\d+$/.test(id))return false;
  }else if(op===0x21){
   const label=text(payload);
   if(!/^[\w]+$/.test(label)||labels.has(label))return false;
   labels.add(label);
  }
  commands.push({op,payload,at:p});
  p=end+1;
 }
 if(p!==data.length||!id)return false;
 let previous;
 for(const {at,op,payload} of commands){
  const last=previous;
  previous=undefined;
  if(op===0xa1)out.say(at,text(payload),'','','title');
  else if(op===0x21)out.system(at,'21',{label:text(payload)});
  else if(op>=0x26&&op<=0x28&&!payload.length){
   if(last)(last.controls??=[]).push({at:last.text.length,type:'wait'});
   else out.system(at,op.toString(16),{controls:[{type:'wait',at:0}]});
  }else if(op===0x6e&&payload.length){
   // A separate VOICE_PLAY can be a system clip. Preserve its position
   // without assigning it to an unrelated later line or a speaker.
   out.system(at,'6e',{role:'voice',voice:text(payload)});
  }else if(op===0x6f&&!payload.length)out.system(at,'6f',{controls:[{type:'voiceStop',at:0}]});
  else if(op===0x23){
   // The leading count encoding and layout byte vary. Only bind
   // complete text,label pairs to an actual 21 label in this script.
   if(payload.length<=2)continue;
   const entries=text(payload.subarray(2)).trim().split(/ +/),items=[];
   for(const entry of entries){
    const pair=/^([^,]+),(\w+)$/.exec(entry);
    if(!pair||!labels.has(pair[2]))break;
    items.push({text:pair[1],target:pair[2]});
   }
   if(items.length===entries.length)out.select(at,items);
  }else if(op>=0x14&&op<=0x17){
   const fields=text(payload).split(',');
   const voice=op===0x15||op===0x17?fields.shift():'';
   const name=op===0x16||op===0x17?fields.shift():'';
   if(fields.length===1)previous=out.say(at,fields[0],name,voice);
  }
 }
 return true;
}

function parse(name,format,bytes,reader){
 const out=writer(name);
 try{
  if(format==='text'){
   // VNTextPatch TextScript carries one CP932 message per i16 record.
   // No speaker or control language has been established for it.
   for(const [i,s] of reader.textScript(bytes).entries()){
    add(out.model,i,'unknown','',{text:s,role:'body'});
   }
  }else if(format==='line'||format==='sct'&&bytes[4]===0&&bytes.at(-1)===10){
   if(!lineScript(out,bytes))return null;
  }else{
   if(bytes.length<12||bytes.readUInt32LE()>200000)return null;
   const records=reader.walk(bytes);
   if(!records.length||records.length!==bytes.readInt32LE()||records.at(-1).end!==bytes.length)return null;
   if(format==='sct'){
    if(!sct(out,reader.swapped(bytes,records),records))return null;
   }else{
    if(records[0].op!==reader.OP_HEADER||records[0].end!==12)return null;
    if(format==='pac')bytes=reader.swapped(bytes,records);
    codeScript(out,bytes,records,reader.OP_MSG,reader.OP_CHOICE);
   }
  }
 }catch{return null;}
 return out.model.records.some(row=>row.kind!=='system')?out.model:null;
}
module.exports={parse};
