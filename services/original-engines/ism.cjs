// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');
const {ismList}=require('./archive-scan.cjs');
const {add}=require('./semantic-rows.cjs');
const {substitutions}=require('./scenario-events.cjs');
const voiceRef=require('./voice-ref.cjs');
const magic='ISM SCRIPT\0\0';
const sjis=new TextDecoder('shift_jis',{fatal:true});
function check(valid){if(!valid)throw Error('ISM_FORMAT');}

// ISM Engine/collection's VM format report describes this header and
// code-relative STRREF dialect. The high bit identifies variable entries,
// which never serve as branch destinations.
function header(data){
 check(data.length>=56&&data.toString('latin1',0,12)===magic&&data.readUInt32LE(12)===data.length);
 const base=data.readUInt32LE(16),roots=new Set([0]);
 check(base>=56&&base<data.length);
 let p=24;
 function count(){
  const n=data.readUInt32LE(p);p+=4;
  check(n<=200000);
  return n;
 }
 function name(){
  const n=data[p++];
  check(p+n<base&&!data[p+n]);
  p+=n+1;
 }
 function code(named){
  const offset=data.readUInt32LE(p);p+=12;
  if(!(offset&0x80000000))roots.add(offset);
  if(named)name();
 }
 const entries=count();
 check(count()===entries);
 for(let i=0;i<entries;i++)code(false);
 const funcs=count();p+=8;
 for(let i=0;i<funcs;i++)code(true);
 const e=count();
 check(count()===e);
 for(let i=e+count();i;i--)name();
 if(p<base){
  check(data[p++]===255&&data[p++]===1);
  for(let i=count();i;i--)code(true);
 }
 check(p===base);
 return {bytes:data.subarray(base),base,roots};
}

const padding=new Set([0,5,0x22,0x2b]);

// Accept a JZ pair or SWITCH arms only if each consists of complete MSG
// tuples and has a single entry. Every non-final arm must jump to the
// same join. SWITCH is control flow, with no implied choice text.
function branch(at,guard,instructions,targets,shared,base){
 const arms=guard.cases?guard.cases.slice().sort((a,b)=>a.dest-b.dest):[
  {dest:guard.next,arm:'fallthrough'},{dest:guard.dest,arm:'jump'},
 ];
 if(arms.length<2||arms[0].dest!==guard.next||!guard.cases&&targets.has(guard.next))return;
 let join;
 const rows=[],skips=[];
 for(let i=0;i<arms.length;i++){
  const {dest,arm,value}=arms[i];
  if(shared.has(dest))return;
  const stop=arms[i+1]?.dest??join;
  if(stop<=dest)return;
  let p=dest,n=0,count=0;
  while(p<stop){
   const ins=instructions.get(p);
   if(!ins||p!==dest&&targets.has(p))return;
   if(ins.op===0x20||ins.op===0x24){
    join??=ins.dest;
    if(join<=arms.at(-1).dest||ins.dest!==join||ins.next!==stop)return;
    skips.push(p);
   }else if(ins.ref!==undefined)n++;
   else if(ins.op===0x2c&&n===3){
    rows.push([p,{at:base+at,code:guard.op,arm,target:base+(guard.cases?dest:guard.dest),
     targetKind:'byte',...(value!==undefined&&{value})}]);
    count++;
    n=0;
   }else if(!padding.has(ins.op))return;
   p=ins.next;
  }
  if(!count||n||p!==stop||i+1<arms.length&&skips.length!==i+1)return;
 }
 // Visiting proven arms in file order keeps their common continuation
 // after all alternatives, even when the default case is stored last.
 guard.linear=true;
 for(const p of skips)instructions.get(p).linear=true;
 for(const [p,condition] of rows)instructions.get(p).condition={...condition,join:base+join};
}

function program(bytes,roots,base){
 const instructions=new Map(),literals=new Map(),tables=[];
 let p=0,end=bytes.length;
 function u32(){const v=bytes.readUInt32LE(p);p+=4;return v;}
 while(p<end){
  check(instructions.size<350000);
  const at=p,op=bytes[p++],ins={op};
  if(op===0x33){
   let n=bytes[p++];
   if(n===255)n=u32();
   literals.set(at,bytes.subarray(p,p+n));
   ins.ref=at;p+=n;
  }else if(op===0x45)ins.ref=u32();
  else if(op===0x20||op===0x21||op===0x24){
   ins.dest=at+bytes.readInt32LE(p);p+=4;
  }else if(op===0x0f){
   const table=u32(),length=u32();
   check(table>=p&&table<bytes.length&&length<=200000);
   tables.push({at,table,length,ins});
   end=Math.min(end,table);
  }else if(op===0x32)p+=8;
  else if([0x23,0x30,0x31,0x38,0x3a,0x3c,0x3e].includes(op))p+=4;
  else if([0x39,0x3b,0x3d,0x3f].includes(op))p+=5;
  else if(op===0xf3)p++;
  else check([0,5,6,9,0x50,0x51,0x52,0x60,0x61].includes(op)||
    op>=0x0b&&op<=0x25||op>=0x28&&op<=0x47||op>=0x80);
  check(p<=end);
  ins.next=p;
  instructions.set(at,ins);
 }
 // A switch table is data, even when it contains a plausible 2C.
 // Both the default and every case target are relative to the SWITCH.
 for(const {at,table,length,ins} of tables.sort((a,b)=>a.table-b.table)){
  check(table===p);
  const marker=u32();
  check(marker===0xff000000||marker===0xfe000000&&length>0);
  const dense=marker===0xff000000;
  ins.cases=[{arm:'default',dest:at+(u32()|0)}];
  const min=dense?u32():0;
  for(let i=dense?0:1;i<length;i++){
   const value=dense?min+i:u32();
   if(value>0xffffffff||!dense&&i>1&&ins.cases.at(-1).value>=value)ins.ambiguous=true;
   ins.cases.push({arm:'case',value,dest:at+(u32()|0)});
  }
 }
 check(p===bytes.length);
 const targets=new Set(roots),shared=new Set();
 for(const at of roots)check(instructions.has(at));
 function target(at){
  // An opcode-relative jump can terminate at code_end, including the
  // boundary immediately before a switch table. The table isn't code.
  check(at===end||instructions.has(at));
  if(targets.has(at))shared.add(at);
  targets.add(at);
 }
 for(const ins of instructions.values()){
  if(ins.ref!==undefined)check(literals.has(ins.ref));
  if(ins.dest!==undefined)target(ins.dest);
  if(ins.cases)for(const {dest} of ins.cases)target(dest);
 }
 for(const [at,ins] of instructions){
  if(ins.op===0x21||ins.cases&&!ins.ambiguous)branch(at,ins,instructions,targets,shared,base);
 }
 return {instructions,targets,literals};
}

function parse(data,name){
 const {bytes,base,roots}=header(data);
 const {instructions,targets,literals}=program(bytes,roots,base);
 const seen=new Set(),model={name,records:[],choices:[]};
 const strings=new Map();
 function value(ref){
  if(!strings.has(ref)){
   const encoded=literals.get(ref),mask=(ref&255)===255?255:255^(ref&255);
   check(encoded.length<=65536);
   const plain=Buffer.alloc(encoded.length);
   for(let i=0;i<plain.length;i++)plain[i]=encoded[i]^mask;
   const text=sjis.decode(plain);
   check(!/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(text));
   strings.set(ref,text);
  }
  return strings.get(ref);
 }
 let remaining=16<<20;
 function message(at,stack,condition){
  const [speaker,body,file]=stack.map(value);
  remaining-=speaker.length+body.length+file.length;
  check(remaining>=0);
  const fields=substitutions(body,/\\[nN]/g);
  if(!fields.text.trim())return;
  if(condition)fields.condition=condition;
  if(speaker){
   fields.speaker=speaker;
   add(model,at+'.name','speaker-name','',{text:speaker});
  }
  const voice=voiceRef.clean(file);
  if(voice){
   fields.voice=voice;
   fields.voiceTracks=[{voice,file}];
  }
  const kind=speaker?'dialogue':file?'unknown':'narration';
  if(kind==='unknown')fields.role='body';
  add(model,at,kind,'',fields);
 }

 // Only a complete [speaker, body, voice] tuple consumed by MSG is a
 // message. A new control-flow entry or an intervening operation invalidates
 // a partial tuple. Never scan orphan STR values for likely narration.
 for(const start of roots){
  const stack=[];
  for(let at=start;at<bytes.length&&!seen.has(at);){
   if(targets.has(at))stack.length=0;
   const ins=instructions.get(at);
   if(!ins)break;
   seen.add(at);
   if(ins.ref!==undefined){
    if(stack.length<4)stack.push(ins.ref);
   }else if(!padding.has(ins.op)){
    if(ins.op===0x2c&&stack.length===3)message(base+at,stack,ins.condition);
    stack.length=0;
   }
   if(ins.op===0x25||ins.op===0x29)break;
   if(ins.linear){at=ins.next;continue;}
   if(ins.cases){
    for(const {dest} of ins.cases)roots.add(dest);
    break;
   }
   if(ins.op===0x21)roots.add(ins.dest);
   at=ins.op===0x20||ins.op===0x24?ins.dest:ins.next;
  }
 }
 return model;
}

function sources(dir){
 const entries=[],files=[],probe=Buffer.alloc(12);
 for(const file of kit.files(dir,{name:/\.isa$/i,magic:'ISM ARCHIVED'})){
  const list=ismList(file);
  if(!list)continue;
  const fd=fs.openSync(file,'r'),before=entries.length;
  try{
   for(const [i,e] of list.entries()){
    if(e.size<56||e.size>16<<20)continue;
    if(fs.readSync(fd,probe,0,12,e.offset)!==12||probe.toString('latin1')!==magic)continue;
    // Old ISA entries can truncate a long name to ".I". Use the script
    // signature and member ordinal instead of guessing a file extension.
    const name=path.basename(file)+'/'+e.name+(/\.ism$/i.test(e.name)?'':'@'+i);
    entries.push({name,read:()=>kit.entryRead(file,e)});
   }
  }finally{fs.closeSync(fd);}
  if(entries.length>before)files.push(file);
 }
 for(const file of kit.files(dir,{name:/\.ism$/i,magic})){
  const size=kit.size(file);
  if(size<56||size>16<<20)continue;
  files.push(file);
  entries.push({name:path.basename(file),read:()=>kit.readAt(file,0,size)});
 }
 return {entries,files};
}
function semanticScenes(dir){
 const out=[];
 for(const e of sources(dir).entries){
  try{
   const model=parse(e.read(),e.name);
   if(model.records.length)out.push(model);
  }catch{} // Reject the entire malformed program, not just its last record.
 }
 return out;
}
module.exports={semanticVersion:'ism-flow-2',semanticScenes,semanticSources:dir=>sources(dir).files};
