// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const cpk=require('./cri-cpk.cjs');
const {engine,spcList,stxStrings}=require('./drv3.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {caption,tracks,resources,cost}=require('./spike-rows.cjs');

// WRD operands are big-endian words, while its directories are little
// endian. LABEL and PARAMETER indices refer to different string pools.
// The external STX form has no embedded dialogue strings at offset 1c.
function pool(b,at,end,count){
 const out=[],decoder=new TextDecoder('utf8',{fatal:true});
 for(let i=0;i<count;i++){
  if(at>=end)return;
  const size=b[at++];
  if(at+size>=end||b[at+size]!==0)return;
  const s=decoder.decode(b.subarray(at,at+size));
  if(s.includes('\0'))return;
  out.push(s);at+=size+1;
 }
 return out;
}
function program(b){
 if(!b||b.length<32||b.readUInt32LE(28))return;
 const n=b.readUInt16LE(2),m=b.readUInt16LE(4),localCount=b.readUInt16LE(6);
 const end=b.readUInt32LE(12),offsets=b.readUInt32LE(16);
 const names=b.readUInt32LE(20),params=b.readUInt32LE(24);
 if(end<32||(end&1)||end+4*localCount>offsets||offsets+2*n>names||names>params||params>b.length)return;
 const labels=pool(b,names,params,n),keys=pool(b,params,b.length,m);
 if(!labels||!keys)return;
 const commands=[],branches=new Map(),destinations=new Map(),labelIds=new Map();
 labels.forEach((name,i)=>unique(labelIds,name,i));
 let p=32,section=0;
 while(p<end){
  if(commands.length>=131072||b[p]!==0x70||b[p+1]>0x4b)return;
  const at=p,op=b[p+1];p+=2;
  // The marker is significant only at a word boundary. In particular,
  // an argument ending in 70 does not start another opcode.
  while(p<end&&b[p]!==0x70)p+=2;
  const arity=(p-at-2)/2;
  if([0x0a,0x14,0x15,0x1d,0x46,0x4a,0x4b].includes(op)&&arity!==1||
     op===0x19&&arity!==2||[0x36,0x47].includes(op)&&arity!==0)return;
  const a=arity?b.readUInt16BE(at+2):null;
  if(op===0x14)section=at;
  const c={at,op,a,key:keys[a],second:arity>1?keys[b.readUInt16BE(at+4)]:null,section};
  commands.push(c);
  if(op===0x14){
   const name=labels[a];
   if(name&&labelIds.get(name)===a)unique(destinations,name,b.readUInt16LE(offsets+2*a)===at-32?at:null);
  }
  if(op===0x4a)unique(branches,a,c);
 }
 // Local branch numbers are reusable. Only a unique verified location
 // in this script is enough to address a static JMN without runtime state.
 const local=new Map();
 for(let i=0;i<localCount;i++){
  const id=b.readUInt16LE(end+4*i),off=b.readUInt16LE(end+4*i+2);
  const dest=branches.get(id);
  unique(local,id,dest?.at===off+32?dest:null);
 }
 return {commands,destinations,local};
}

// JPLL also occurs in localized editions. It is not a Japanese-language
// test. Accept only an unambiguous first/sole ID table. Reused offsets are
// legitimate but bound the total text size *before* stxStrings expands it.
function table(b){
 if(!b||b.length<32||b.toString('latin1',0,8)!=='STXTJPLL'||b.readUInt32LE(8)!==1)return;
 const start=b.readUInt32LE(12),n=b.readUInt32LE(20),end=start+n*8;
 if(n>65536||start<32||end>b.length)return;
 const ids=new Set();
 let units=0;
 for(let i=0;i<n;i++){
  const id=b.readUInt32LE(start+i*8);
  let p=b.readUInt32LE(start+8*i+4);
  if(p<end||p%2||ids.has(id))return;
  ids.add(id);
  while(p+1<b.length&&b.readUInt16LE(p)){
   if(++units>8<<20)return;
   p+=2;
  }
  if(p+1>=b.length)return;
 }
 const out=new Map();
 let expansion=0;
 for(const {id,text} of stxStrings(b)){
  if(!text.isWellFormed())return;
  const fields=caption(text);
  if(!fields)return;
  expansion+=cost(fields);
  if(expansion>8<<20)return;
  out.set(id,fields);
 }
 return out;
}

// CHK ChoiceN gives a case value, not a jump. Keep actual JMP/JMN
// commands as their own branch events instead of attributing a later
// jump (possibly the exit from a case) to a neighbouring answer.
function scene(name,strings,script){
 const model={name,records:[],choices:[]};
 if(!script||!script.commands.some(c=>c.op===0x46))return resources(model,strings);
 let last,speaker,clips=[],log,check,after=-1,answers=[],units=0;
 function flush(){addGroup(model,after,answers);answers=[];}
 function reset(){speaker=check=log=undefined;clips=[];}
 for(const {op,at,a,key,second,section} of script.commands){
  if(op===0x47&&last)last.controls=[...(last.controls||[]),{at:last.text.length,type:'wait'}];
  last=null;
  if(op===0x1d){speaker=key;continue;} // CHN
  if(op===0x19){ // VOI, not BGM, SE or a derived speaker name
   if(key)clips.push({voice:key,...(second&&{volume:second})});
   continue;
  }
  if(op===0x36){log=true;continue;}
  if(op===0x0a){
   reset();check=key;
   if(!/^Choice\d+$/.test(check))flush();
   continue;
  }
  if(op===0x46){ // LOC addresses an STX ID, never a physical table index.
   const fields=strings.get(a),choice=/^Choice(\d+)$/.exec(check);
   if(!choice)flush();
   if(fields?.text.trim()){
    units+=cost(fields);
    if(units>8<<20)return;
    const base={...fields,messageSerial:a,command:'LOC'};
    if(choice){
     answers.push(add(model,at,'choice','',{...base,selection:choice[1]}));
    }else if(check==='ChkTimeOut')add(model,at,'system','',{...base,role:'timeout'});
    else{
     last=add(model,at,speaker?'dialogue':'unknown','',{...base,role:'body',...tracks(clips),
      ...(speaker&&{speakerId:speaker}),...(log&&{backlog:true})});
     after=last.index;
    }
   }
   reset();continue;
  }
  if(op===0x15||op===0x4b){
   const dest=script.local.get(a);
   const local=op===0x4b,target=local?(dest?.section===section?dest.at:null):script.destinations.get(key);
   add(model,at,'unknown','',{role:'branch',command:local?'JMN':'JMP',
    ...(target!=null&&{target:local?target:key,targetKind:local?'byte':'label'})});
  }
  if([0x1a,0x1b,0x1c,0x1e,0x1f,0x23,0x2b,0x34].includes(op))continue;
  if(op!==0x47)flush();
  reset();
 }
 flush();
 return model;
}

const enabled=options=>options?.resources===true&&!options.live;
function semanticSources(dir,root,options){
 return enabled(options)?engine.sources(dir):[];
}
function contents(ref){
 if(!ref)return [];
 const {file,entry}=ref;
 if(!(entry.size>0)||entry.size>64<<20||entry.extract>64<<20)return [];
 const raw=cpk.read(file,entry);
 if(raw.length<0x50||raw.readUInt32LE(0x28)>16384)return [];
 const entries=spcList(raw,{strict:true});
 // A missing tail could contain another same-named script.
 return entries?.length===raw.readUInt32LE(0x28)?entries:[];
}
function payload(member){
 if(!member||!member.size||member.size>16<<20)return;
 const data=member.read();
 if(data?.length===member.size)return data;
}
function unique(map,name,value){map.set(name,map.has(name)?null:value);}
function scripts(members){
 const out=new Map();
 for(const x of members)if(/\.wrd$/i.test(x.name))unique(out,x.name.toLowerCase(),x);
 return out;
}
function semanticScenes(dir,root,options){
 const archives=new Map(),text=[],out=[],seen=new Map();
 for(const file of semanticSources(dir,root,options))for(const entry of cpk.list(file)||[]){
  const key=entry.name.toLowerCase();
  if(key.length>1024||!/(?:^|\/)wrd_script\/.*\.spc$/.test(key))continue;
  const ref={file,entry,key};
  unique(archives,key,ref);
  // Follow the same text-archive scope as the original index. Do not
  // project explicitly foreign language layers as Japanese dialogue.
  const leaf=path.posix.basename(key);
  const lang=/(?:^|_)text_([a-z]+)(?:[_.-])/.exec(leaf)?.[1];
  if(!leaf.includes('text')||lang&&lang!=='jp')continue;
  text.push(ref);
 }
 for(const ref of text){
  let members;
  try{members=contents(ref);}catch{continue;}
  const own=scripts(members),base=ref.key.replace(/_text_jp\.spc$/,'.spc'),tables=new Map();
  for(const x of members)if(/\.stx$/i.test(x.name))unique(tables,x.name.toLowerCase(),x);
  let sibling;
  for(const x of members)if(x.name.length<=1024&&/\.stx$/i.test(x.name)){
   const stem=x.name.slice(0,-4),id=stem.toLowerCase()+'.wrd';
   const name=path.posix.basename(ref.entry.name).slice(0,-4)+'/'+stem;
   const n=(seen.get(name)||0)+1;seen.set(name,n);
   const strings=table(payload(x));
   if(!strings?.size)continue;
   let parsed;
   try{
    // Same archive first. The only supported split layout is the
    // same member of the sibling archive in the exact same chapter.
    if(tables.get(x.name.toLowerCase())){
     if(!own.has(id)&&base!==ref.key)sibling??=scripts(contents(archives.get(base)));
     parsed=program(payload(own.has(id)?own.get(id):sibling?.get(id)));
    }
   }catch{ /* Damaged WRD: keep the independently validated STX table. */ }
   const model=scene(n===1?name:name+'~'+n,strings,parsed);
   if(model?.records.length)out.push(model);
  }
 }
 return out.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
}
module.exports={semanticSources,semanticScenes,semanticVersion:'wrd-fields-1'};
