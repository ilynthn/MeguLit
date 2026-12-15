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
function program(data,dsc){
 check(data.length<=MAX_PROGRAM);
 if(data.subarray(0,15).toString('latin1')==='DSC FORMAT 1.00'){
  check(data.length>=0x220 && data.readUInt32LE(0x14)<=MAX_PROGRAM && data.readUInt32LE(0x18)<=data.readUInt32LE(0x14));
 }
 const bp=dsc(data,true);
 check(bp.readUInt32LE(0)===16&&bp.readUInt32LE(4)===bp.length-16);
 return bp.subarray(16);
}
function registry(code){
 const r=reader(code), handlers=new Map();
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
  if(token===0x14c){
   // WindowSetFont receives local 8 for size and local 4 for bold.
   r.number(2,4);r.take(8,2);r.number(1,2);r.number(0,1);r.take(0x20,8,1);
   r.take(4,8,0,8,2);
   const base=r.number(2,4),font=r.number(2,4);
   r.take(0x20,0,3,0x20,8,1,4,4,0,8,2);
   check(r.number(2,4)===base&&r.number(2,4)===font);
   r.take(0x20,0,6,0x20,8,0,0,0,0x91,0x88);
   check(r.at<=fail);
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

// Single-file voice service. Its file argument must be used both to look up
// data04xxx.arc and to play channel zero. A sound effect uses another bank.
function directVoice(sound){
 try{
  const {code,handlers,end}=sound, start=handlers.get(0x1a5);
  check(start>=end);
  const r=reader(code,start);
  r.take(0x10,0,4,0x20,0x11);
  r.number(2,4);r.take(8,2,0x16,4,4,0,10,2);
  const archive=r.relative(5);
  check(code.subarray(archive,archive+14).toString('latin1')==='data04xxx.arc\0');
  r.take(4,4,0,8,2);r.number(2,4);r.take(8,2,0x16);
  const fail=r.relative(6);
  r.take(0x15,1,0,0,4,4,0,8,2,1,128,0);
  r.relative(6);r.take(0x16);
  check(r.at===fail);
  r.take(0,0,0x10,0,4,0x21,0x11,0x17);
  return true;
 }catch{return false;}
}

// Trace the compact-VM routines used for the message log. Relative operands
// are measured from their own opcode. Stop at return, never scan string data.
function routine(code,start){
 const out=[];
 let at=start;
 for(let n=0;n<2048;n++){
  const pc=at,op=code[at++];
  // Reject variable-width forms belonging to other program generations.
  check(!(op===0x0b||op===0x0c||op===0x0f||op===0x12||
   (op>=0x18&&op<=0x1f)||(op>=0x2c&&op<=0x2f)||op===0x3b||op===0x3c));
  const width=op===2?4:[1,4,5,6].includes(op)?2:
   op===0||[8,9,10,0x15].includes(op)||op>=0x80?1:0;
  check(op!==undefined&&at+width<=code.length);
  let arg=width?code.readUIntLE(at,width):null;
  if(op===0x15)check(arg<=5);
  if(op===5||op===6){
   arg=pc+code.readInt16LE(at);
   check(arg>=0&&arg<code.length);
  }
  out.push({pc,op,arg});at+=width;
  if(op===0x17){
   // Ignore bytes bypassed by a direct jump. These procedures use only
   // relative destinations and have no dynamic branch table.
   const indices=new Map(out.map((ins,i)=>[ins.pc,i])), todo=[0];
   while(todo.length){
    const i=todo.pop(), current=out[i];
    check(current);
    if(current.reachable)continue;
    current.reachable=true;
    if(current.op===0x14||current.op===0x15){
     check(out[i-1]?.op===6);
     todo.push(indices.get(out[i-1].arg));
     if(current.op===0x14)continue;
    }
    if(current.op!==0x17)todo.push(i+1);
   }
   return out;
  }
 }
 throw Error('BGI_PROGRAM_ROUTINE');
}
function matches(ops,start,...pattern){
 return start>=0&&pattern.every((item,n)=>{
  const ins=ops[start+n];
  return ins?.reachable&&(Array.isArray(item)?ins.op===item[0]&&ins.arg===item[1]:ins.op===item);
 });
}
const contains=(ops,...pattern)=>ops.some((_,n)=>matches(ops,n,...pattern));
function logReader(code,ring,base,block,size){
 const root=routine(code,0);
 if(!contains(root,[2,base],[2,block],0x20,[1,size],0x60)||
    !contains(root,[1,ring],[8,2],[0x80,0x9a]))return false;
 // Follow the log window's calls to its record reader. Only bounded direct
 // calls qualify. Unreferenced functions (including other rings) don't.
 const queue=[[root,0]],seen=new Set([0]);
 for(const [ops,depth] of queue){
  if(contains(ops,[1,ring],[8,2],[0x80,0x9a])&&
     contains(ops,[1,ring],[8,2],4,[8,2],[0x80,0x9d]))return true;
  if(depth>=2)continue;
  for(let i=0;i+1<ops.length;i++){
   if(!matches(ops,i,6,0x16))continue;
   const target=ops[i].arg;
   if(seen.has(target))continue;
   check(seen.size<48);
   seen.add(target);
   try{queue.push([routine(code,target),depth+1]);}catch{ /* unrelated procedure */ }
  }
 }
 return false;
}
function provesHistory(msg,log){
 if(!msg||!log)return false;
 try{
  const {code,handlers,end}=msg, entry=handlers.get(0x143);
  check(entry>=end);
  const calls=routine(code,entry);
  // The two string arguments are popped into 8 (name) and 4 (body).
  // Only a direct call with both commit flags set is a history event.
  const i=calls.length-24;
  check(i===22&&matches(calls,0,0x10,[0,8],0x20,0x11,2,[8,2],6,[0x15,1],1,[8,2],6,[0x15,0],
   [0x80,0x5f],6,0x14,2,2,2,0x60,2,[0,1],[9,2]));
  check(calls[6].arg===calls[15].pc&&calls[10].arg===calls[15].pc&&calls[13].arg===calls[4].pc);
  check(matches(calls,i,2,[8,2],0x16,[4,8],[10,2],2,[8,2],0x16,[4,4],[10,2],
   [4,8],[8,2],[4,4],[8,2],[0,1],[0,1],6,0x16,[0,0],0x10,[0,8],0x21,0x11,0x17));
  check(calls[i].arg===calls[i+5].arg);
  const writes=routine(code,calls[i+16].arg);
  const boundaries=new Set(writes.map(x=>x.pc));
  check(!writes.some(x=>x.op===0x14||x.op===0x16||(x.op===6&&!boundaries.has(x.arg))));
  check(matches(writes,0,0x10,[0,84],0x20,0x11,[4,72],[10,2],[4,76],[10,2],[4,80],[10,2],[4,84],[10,2]));
  // Find the actual record copied into the snapshot before the ring push.
  const push=writes.findIndex(x=>x.reachable&&x.op===0x80&&x.arg===0x9c);
  check(matches(writes,push-11,2,2,0x20,2,2,0x20,1,0x60,1,[8,2],2,[0x80,0x9c]));
  const base=writes[push-8].arg,block=writes[push-7].arg,size=writes[push-5].arg,ring=writes[push-3].arg;
  check(writes[push-11].arg===writes[push-1].arg&&writes[push-10].arg===block);
  check(calls[15].arg===writes[push-1].arg&&calls[16].arg===base&&calls[17].arg>=block+size);
  const preceding=writes.slice(0,push);
  let previous=-1;
  for(const slot of [84,80]){
   const store=preceding.findIndex((_,n)=>matches(preceding,n,[2,base],[2,block],0x20,[1,1808],
    0x20,[4,60],[8,2],0x20,[4,slot],[8,2],0x6a,[4,slot],[8,2],0x68));
   check(store>previous);
   previous=store;
  }
  return logReader(log,ring,base,block,size);
 }catch{return false;}
}

// Flags are internal to the bgi-fields frames. Controllers with missing or
// ambiguous registrations cannot confer any properties on script messages.
function verifiedPrograms(files,readArc,dsc){
 const archives=files.filter(f=>/(?:^|[\\/])sysprg\.arc$/i.test(f));
 if(archives.length!==1||kit.size(archives[0])>16*1024*1024)return 0;
 const blocked=new Set(files.map(f=>f.split(/[\\/]/).pop().toLowerCase()));
 const head=kit.head(archives[0],16);
 if(head.length<16||head.readUInt32LE(12)>4096)return 0;
 let archive;
 try{archive=readArc(archives[0]);}catch{return 0;}
 if(!archive)return 0;
 function load(name,read=registry){
  if(blocked.has(name))return undefined;
  const matches=archive.filter(e=>e.name.toLowerCase()===name);
  try{if(matches.length===1)return read(program(matches[0].data,dsc));}catch{}
 }
 const msg=load('scrmsg._bp'), sound=load('scrsnd._bp');
 let flags=0;
 if(proves(sound,0x1a8,[['チャンネル番号',0,8],null,['ボリューム',0,129]]))flags|=1;
 if(proves(msg,0x14c,[['フォント番号',0,2],['フォントサイズ',8,201],['フォントの太さ',0,2]]))flags|=2;
 if(proves(msg,0x14e,['赤','緑','青'].map(c=>['モノローグカラー（'+c+'）',0,256])))flags|=4;
 if(provesHistory(msg,load('logwnd._bp',code=>code)))flags|=8;
 if(directVoice(sound))flags|=16;
 return flags;
}
module.exports={verifiedPrograms};
