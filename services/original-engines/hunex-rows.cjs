// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const utf8=new TextDecoder('utf-8',{fatal:true});
const signature='HunexCompiledScriptVer1.00\0';

// CHS 1.00, aaronbamblett/hunex-tools docs/formats/opcodes.md.
// Only these registered instructions have zero inline dwords. Reject an
// unknown id, rather than reinterpreting its operands as the next opcode.
const zero=new Set();
for(const range of (
 '10-11 18 1a-2b 30-35 38-3a 3f-40 48 80-83 90 92 94-95 e0-eb f0 f3-f4 f6-f9 fe '+
 '10e 110-112 118 120-122 128 12a 12c 12f-131 138 13c 140-142 14b 151-154 158 '+
 '160-162 164 180 184-186 190 194-197 1a0 1a8 1c0-1c2 200-201 220-223 228 '+
 '240-247 250-26a 270-274 276 278-27a 27f 300 340-341 380-381 390-392 3a0-3a1'
).split(' ')){
 const [lo,hi=lo]=range.split('-').map(n=>parseInt(n,16));
 for(let n=lo;n<=hi;n++)zero.add(n);
}
function check(ok){if(!ok)throw Error('CHS_FORMAT');}
function code(data){
 const h=signature.length;
 check(data.toString('latin1',0,h)===signature);
 const base=h+data.readUInt32LE(h),includes=data.readUInt32LE(h+4);
 check(base>=h+8&&base<data.length&&includes<=base-h-8);
 let p=h+8;
 for(let i=0;i<includes;i++){
  p=data.indexOf(0,p)+1;
  check(p&&p<=base);
 }
 const commands=[],starts=new Map(),targets=new Set();
 let pool=data.length;
 p=base;
 while(p<pool){
  const at=p,op=data.readUInt32LE(p);
  const n=op===0x7b?3:op===0x7f?2:op<=3||op>=8&&op<=10||op===0x19?1:0;
  check((n||zero.has(op))&&commands.length<350000);
  p+=4*(1+n);
  check(p<=pool);
  const value=n?data.readUInt32LE(at+4):null;
  const ins={op,at,value};
  if(op===1)targets.add(base+value);
  if(op===3||op===0x7f){
   ins.pointer=base+value;
   pool=Math.min(pool,ins.pointer);
  }
  if(op===0x7b)ins.meta=base+data.readUInt32LE(at+12);
  starts.set(at,commands.length);
  commands.push(ins);
 }
 check(p===pool&&pool<data.length&&commands.at(-1)?.op===0x1b);
 for(const target of targets)check(starts.has(target));
 const strings=new Map();
 for(const ins of commands){
  if(targets.has(ins.at))ins.entry=true;
  const addr=ins.pointer;
  if(addr===undefined)continue;
  check(addr>=pool&&addr<data.length&&(addr===pool||!data[addr-1]));
  if(!strings.has(addr)){
   const end=data.indexOf(0,addr);
   check(end>=addr&&end-addr<=65536);
   strings.set(addr,utf8.decode(data.subarray(addr,end)));
  }
  ins.string=strings.get(addr);
 }
 // A push-offset immediately consumed by Jmp has one successor.
 // Other referenced entries (including conditional and dispatch targets)
 // remain visible without assuming a value for the runtime selector.
 const order=[],roots=new Set([0]),visited=new Set();
 for(const root of roots){
  for(let i=root;i<commands.length&&!visited.has(i);){
   const ins=commands[i];
   visited.add(i);order.push(ins);
   if(ins.op===0x1b)break;
   if(ins.op===1){
    const dest=starts.get(base+ins.value);
    if(commands[i+1]?.op===0x18&&!commands[i+1].entry){
     i=dest;continue;
    }
    roots.add(dest);
   }
   i++;
  }
 }
 return {base,commands:order};
}

// A target in the middle of a stack setup makes the apparent operands
// path-dependent. Only bind the instruction sequence as one unit.
function matches(commands,start,ops){
 return ops.every((op,i)=>{
  const ins=commands[start+i];
  return ins&&ins.op===op&&(!i||!ins.entry);
 });
}
function destinations(code,i,base){
 // SELD writes D000 (bank 2, index 0). GOTS reads the same selector
 // after 19 reversed destinations. FFFFFFFF pads unused slots.
 if(i+22>code.length||code[i].entry||!matches(code,i+19,[0,0,0x162])||
    code[i+19].entry||code[i+19].value!==0||code[i+20].value!==2)return [];
 const slots=[];
 for(let j=0;j<19;j++){
  const ins=code[i+j];
  if(ins.entry)return [];
  if(ins.op===1)slots.unshift(base+ins.value);
  else if(!ins.op&&ins.value===0xffffffff)slots.unshift(null);
  else return [];
 }
 return slots;
}

// Preserve one row per referenced CTD id for the reading layer. The
// script can request several lines, repeat an id, or use a different order.
function parse(data,name,tables,field){
 const {base,commands:c}=code(data);
 const model={name,records:[],choices:[]};
 let after=-1,voice=null,options=[],fresh=true,remaining=16<<20;
 function lookup(id){
  const text=tables.ja[id];
  check(text!==undefined&&text.trim());
  remaining-=text.length;check(remaining>=0);
  const fields=field(text);
  check(fields.text.trim());
  const langs={};
  for(const lang of ['zh-Hans','zh-Hant','en']){
   const value=tables[lang]?.[id];
   if(value?.trim())langs[lang]=field(value).text;
  }
  if(Object.keys(langs).length){fields.langs=langs;fields.official=true;}
  return fields;
 }
 function caption(raw){
  const match=/^\$(\d{6})$/.exec(raw);
  if(match)return lookup(+match[1]);
  if(!raw||raw.includes('$'))return null;
  return field(raw);
 }
 for(let i=0;i<c.length;){
  const cmd=c[i];
  if(cmd.entry){voice=null;options=[];}
  if(cmd.op===0x7f){i++;continue;}
  if(matches(c,i,[0,3,0x1a0])){
   const file=c[i+1].string;
   voice=file?{file,voice:file,channel:0}:null;
   i+=3;continue;
  }
  if(matches(c,i,[0x7b,0,0,0,0,3,0x140])&&cmd.value===0x12345678&&
    c[i+2].value===1&&!c[i+3].value&&!c[i+4].value&&cmd.meta===c[i+5].pointer){
   const raw=c[i+5].string,mode=c[i+1].value,clear=c[i+7]?.op===0x141&&!c[i+7].entry;
   const parts=raw.split('\n').map(s=>/^((?:@[a-z]\d*)*)\$(\d{6})$/i.exec(s));
   if(parts.every(Boolean)){
    for(let j=0;j<parts.length;j++){
     const id=Number(parts[j][2]),fields=lookup(id);
     const controls=fields.controls||[];
     if(!j&&voice){fields.voice=voice.voice;fields.voiceTracks=[voice];}
     else if(voice)fields.voice='unknown'; // the same clip may go on into this line
     if(!j&&fresh)fields.page=true;
     if(/^@x/.test(parts[j][1]))controls.push({type:'continue',at:0});
     if(j<parts.length-1)controls.push({type:'break',at:fields.text.length});
     else if(clear){
      if(mode===2)controls.push({type:'wait',at:fields.text.length});
      controls.push({type:'clear',at:fields.text.length});
     }
     if(controls.length)fields.controls=controls;
     after=add(model,cmd.at+'.'+j,'unknown','',{...fields,role:'body',mode,lineId:id}).index;
    }
   }
   voice=null;options=[];fresh=clear;
   i+=clear?8:7;continue;
  }
  voice=null;
  if(matches(c,i,[3,0,0x160])){
   const fields=caption(cmd.string);
   options.push({at:cmd.at,fields,value:c[i+1].value});
   i+=3;continue;
  }
  if(options.length&&matches(c,i,[0,0,0,0,0x161])&&[0,2,0,2].every((v,j)=>c[i+j].value===v)){
   if(options.every(o=>o.fields?.text.trim())){
    const slots=destinations(c,i+5,base);
    const rows=options.map(({at,fields,value})=>{
     const target=slots[value];
     return add(model,at,'choice','',{...fields,selection:value,...(target!=null&&{target,targetKind:'byte'})});
    });
    addGroup(model,after,rows);
   }
   options=[];i+=5;continue;
  }
  if(cmd.op===0x141)fresh=true;
  options=[];i++;
 }
 return model;
}
module.exports={parse};
