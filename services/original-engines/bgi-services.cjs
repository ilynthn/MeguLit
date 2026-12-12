// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// BGI's system programs install the scenario services. A token number alone
// doesn't fix its signature across games. Only accept proven registrations,
// argument readers and range checks in this version of the compact _bp VM.
const kit=require('./kit.cjs');
const decoder=new TextDecoder('shift_jis',{fatal:true});
const MAX_PROGRAM=256*1024;
function check(valid){if(!valid)throw Error('BGI_PROGRAM_LAYOUT');}
function reader(code,start=0){
 let at=start;
 function take(...bytes){for(const b of bytes)check(code[at++]===b);}
 function number(op,bytes){take(op);const n=code.readUIntLE(at,bytes);at+=bytes;return n;}
 function relative(op){
  take(op);
  const target=at-1+code.readInt16LE(at);
  at+=2;check(target>=0&&target<code.length);
  return target;
 }
 function limit(){
  const n=code[at]===0?number(0,1):number(1,2);
  if(code[at]===0){take(0,1,0x20);return n+1;}
  return n;
 }
 return {take,number,relative,limit,get at(){return at;}};
}
function registry(data,dsc){
 check(data.length<=MAX_PROGRAM);
 if(data.subarray(0,15).toString('latin1')==='DSC FORMAT 1.00'){
  check(data.length>=0x220 && data.readUInt32LE(0x14)<=MAX_PROGRAM && data.readUInt32LE(0x18)<=data.readUInt32LE(0x14));
 }
 const bp=dsc(data,true);
 check(bp.readUInt32LE(0)===16&&bp.readUInt32LE(4)===bp.length-16);
 const code=bp.subarray(16), r=reader(code), handlers=new Map();
 r.take(0x10,0,0,0x20,0x11);
 let table;
 // Install a code pointer at table + (token << 2).
 while(code[r.at]===2&&code[r.at+5]===1){
  const base=r.number(2,4), token=r.number(1,2);
  table??=base;
  check(table===base&&!handlers.has(token));
  r.take(0,2,0x29,0x20);
  handlers.set(token,r.relative(6));
  r.take(9,2);
 }
 return {code,handlers,end:r.at};
}
function proves(program,token,args){
 if(!program)return false;
 try{
  const {code,handlers,end}=program, start=handlers.get(token);
  check(start>=end);
  const r=reader(code,start), frame=token===0x1a8?16:12;
  r.take(0x10,0,frame,0x20,0x11);
  // Numeric and string operands use adjacent dispatch entries. Slots
  // descend by four bytes in pop order. Strings have no numeric range.
  let pop, fail;
  for(const [i,arg] of args.entries()){
   const entry=r.number(2,4);
   pop??=entry;
   check(entry===pop+(arg?0:4));
   r.take(8,2,0x16,4,frame-4*i,0,10,2);
  }
  for(const [i,arg] of args.entries()){
   if(!arg)continue;
   const [label,min,max]=arg;
   r.take(4,frame-4*i,0,8,2,0,min);
   check(r.limit()===max);
   const ptr=r.relative(5), zero=code.indexOf(0,ptr);
   check(zero>ptr && zero-ptr<=64 && decoder.decode(code.subarray(ptr,zero))===label);
   check(r.number(2,4)===pop+8);
   r.take(8,2,0x16);
   const exit=r.relative(6);
   fail??=exit;
   check(fail===exit);
   r.take(0x15,1);
  }
  check(fail>r.at);
  reader(code,fail).take(0,0,0x10,0,frame,0x21,0x11,0x17);
  if(token===0x1a8){
   // A channel alone is ambiguous (sound effects have them too). Check
   // which archive the service loads before passing the channel to play.
   r.take(4,4,0,4,8,0,8,2,1,128,0,4,12,0,8,2);
   r.relative(6);r.take(0x16);check(r.relative(6)===fail);r.take(0x15,1);
   const archive=r.relative(5);
   check(code.subarray(archive,archive+14).toString('latin1')==='data04xxx.arc\0');
   r.take(4,12,0,8,2);r.number(2,4);r.take(8,2,0x16);
   check(r.relative(6)===fail);r.take(0x15,1);
   for(const slot of [16,12,8])r.take(4,slot,0,8,2);
   r.relative(6);r.take(0x16);
   check(r.at===fail);
  }
  if(token===0x14e){
   // Store (red << 16) | (green << 8) | blue.
   r.number(2,4);r.number(2,4);r.take(0x20);
   for(const [slot,shift] of [[12,16],[8,8],[4,0]]){
    r.take(4,slot,0,8,2);
    if(shift)r.take(0,shift,0x29);
    if(slot!==12)r.take(0x26);
   }
   r.take(9,2);
   check(r.at===fail);
  }
  return true;
 }catch{return false;}
}
// Flags are internal to the bgi-fields frames. Controllers with missing or
// ambiguous registrations cannot confer any properties on script messages.
function verifiedPrograms(files,readArc,dsc){
 if(files.length!==1||!/(?:^|[\\/])sysprg\.arc$/i.test(files[0])||kit.size(files[0])>16*1024*1024)return 0;
 const head=kit.head(files[0],16);
 if(head.length<16||head.readUInt32LE(12)>4096)return 0;
 let archive;
 try{archive=readArc(files[0]);}catch{return 0;}
 if(!archive)return 0;
 function load(name){
  const matches=archive.filter(e=>e.name.toLowerCase()===name);
  try{if(matches.length===1)return registry(matches[0].data,dsc);}catch{}
 }
 const msg=load('scrmsg._bp'), sound=load('scrsnd._bp');
 let flags=0;
 if(proves(sound,0x1a8,[['チャンネル番号',0,8],null,['ボリューム',0,129]]))flags|=1;
 if(proves(msg,0x14c,[['フォント番号',0,2],['フォントサイズ',8,201],['フォントの太さ',0,2]]))flags|=2;
 if(proves(msg,0x14e,['赤','緑','青'].map(c=>['モノローグカラー（'+c+'）',0,256])))flags|=4;
 return flags;
}
module.exports={verifiedPrograms};
