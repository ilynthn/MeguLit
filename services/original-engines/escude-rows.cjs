// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const kit=require('./kit.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// ACPXScriptTool acpx_command_lib.py and msg-tool src/scripts/escude/{script,
// list,ops/*}.rs describe the older VM. For the split VM see the @code /
// @mess and mdb layouts in engines/escude.md (GalGameReverse-Skill) and
// vnlens-script/src/escude/scenario.rs. Procedure IDs vary between projects.
const sjis=new TextDecoder('shift_jis',{fatal:true});
const sig=b=>b.toString('latin1',0,8);
function orderedPool(b,off,count,base,end,zero){
 if(count>500000||off+4*count>base||base>end||end>b.length)return false;
 let p=base;
 for(let i=0;i<count;i++){
  if(base+b.readUInt32LE(off+4*i)!==p)return false;
  const q=b.indexOf(zero,p);
  if(q<0||q>=end||q-p>65535)return false;
  p=q+1;
 }
 return p===end;
}

// enum_scr.bin LIST table 1 contains fixed 100-byte character rows.
// A display name may be shared by several rows or deliberately anonymous.
function legacyNames(b){
 if(b.toString('latin1',0,4)!=='LIST'||8+b.readUInt32LE(4)!==b.length)return;
 let names;
 for(let p=8;p<b.length;){
  const id=b.readUInt32LE(p),n=b.readUInt32LE(p+4);
  p+=8;
  if(p+n>b.length)return;
  if(id===1){
   if(names||n%100||n>1e7)return;
   names=[];
   for(let i=p;i<p+n;i+=100)names.push({name:sjis.decode(b.subarray(i,i+64)).split('\0')[0].trimEnd(),color:b.readUInt32LE(i+64)});
  }
  p+=n;
 }
 return names;
}

// Only this complete column schema documents NAME as a row number. Image IDs,
// voice groups and the raw colour word are not proof of the active voice/style.
function castNames(b){
 if(b.toString('latin1',0,4)!=='mdb\0')return;
 const schema=['名前','文字色','キャラID','音声グループ','顔画像'];
 let p=4,names;
 while(p<b.length){
  const hdr=b.readUInt32LE(p);p+=4;
  if(!hdr)return p===b.length?names:undefined;
  const table=b.readUInt32LE(p),count=b.readUInt32LE(p+4),cols=p+8;
  if(!count||count>256||hdr!==8+count*8)return;
  p+=hdr;
  const len=b.readUInt32LE(p),data=p+4; p=data+len;
  const size=b.readUInt32LE(p),pool=p+4; p=pool+size;
  if(p>b.length)return;
  const strings=new Map();
  function str(offset){
   if(strings.has(offset))return strings.get(offset);
   const start=pool+offset;
   if(offset>=size||offset&&b[start-1]!==0)return;
   const end=b.indexOf(0,start);
   if(end<0||end>=p||end-start>512)return;
   const s=sjis.decode(b.subarray(start,end));
   strings.set(offset,s);
   return s;
  }
  if(str(table)!=='登場人物')continue;
  if(names||count!==5||!len||len%20||len>2e6)return;
  for(let i=0;i<count;i++){
   const q=cols+i*8;
   if(b.readUInt16LE(q)!==(i===0||i===4?4:1)||b.readUInt16LE(q+2)!==4||str(b.readUInt32LE(q+4))!==schema[i])return;
  }
  names=[];
  for(let i=data;i<data+len;i+=20){
   const name=str(b.readUInt32LE(i));
   if(name===undefined||!names.length&&name)return;
   names.push({name,color:b.readUInt32LE(i+4)});
  }
 }
}

function inline(s){
 const ruby=[],readings=[],refs=[],effects=[],fonts=[];
 let text='',pos=0;
 const tags=/<r>|\\n|<ruby\s+text=(['"])([^<>'"]+)\1>([^<>]+)<\/ruby>|<font\s+color=(['"])([^<>'"]+)\4>|<\/font>|%\{([^{}]+)\}/gi;
 function fontEnd(){
  const f=fonts.at(-1);
  if(f&&text.length>f.start)effects.push({...f,end:text.length});
 }
 for(const m of s.matchAll(tags)){
  text+=s.slice(pos,m.index);pos=m.index+m[0].length;
  const start=text.length;
  if(m[2]){
   text+=m[3];
   ruby.push([m[3],m[2]]);
   readings.push({start,end:text.length,reading:m[2]});
  }else if(m[5]){
   fontEnd();fonts.push({type:'fontColor',value:m[5],start});
  }else if(m[6])refs.push({start,end:start,ref:m[6]});
  else if(m[0].toLowerCase()==='</font>'){
   fontEnd();fonts.pop();
   if(fonts.length)fonts.at(-1).start=start;
  }else text+='\n';
 }
 text+=s.slice(pos);fontEnd();
 return {text,...(ruby.length&&{ruby,readings}),...(refs.length&&{refs}),...(effects.length&&{effects})};
}

function output(name,names){
 const model={name,records:[],choices:[]};
 let after=-1,pending=[],remaining=8<<20;
 function readText(s){
  remaining-=s.length;
  if(remaining<0||model.records.length>=100000)throw Error('Oversized Escu:de script');
  return inline(s);
 }
 function flush(){
  if(pending.length)addGroup(model,after,pending);
  pending=[];
 }
 function message(at,s,id,command){
  flush();
  const fields=readText(s),profile=names?.[id],speaker=profile?.name;
  if(!fields.text.trim()&&!fields.refs)return;
  const ref=speaker&&/^%\{([^{}]+)\}$/.exec(speaker);
  if(ref)fields.speakerRef=ref[1];
  else if(speaker&&!speaker.includes('%{')){
   fields.speaker=speaker;
   add(model,at+'.name','speaker-name','',{text:speaker,sourceColorValue:profile.color});
  }
  if(id>0||fields.speaker)fields.speakerId=id;
  const kind=!fields.text.trim()?'template':fields.speakerId!=null?'dialogue':'unknown';
  const row=add(model,at,kind,'',{...fields,command,...(kind==='unknown'&&{role:'body'})});
  if(kind!=='template')after=row.index;
  return row;
 }
 function option(at,s,extra){
  const fields=readText(s);
  if(fields.text.trim()||fields.refs)pending.push(add(model,at,'choice','',{...fields,...extra}));
 }
 return {model,flush,message,option,readText};
}

// VM branch words are relative to the code section. Export absolute byte
// offsets in the decoded script, the same coordinate system as lineId.
function splitVm(name,b,m,names,strings){
 if(!m||sig(m)!=='@mess:__'||m.length<16||b.length<24)return;
 const end=24+b.readUInt32LE(8),count=b.readUInt32LE(12),size=b.readUInt32LE(16),n=b.readUInt32LE(20);
 const start=16+n*4;
 if(end+count*4+size!==b.length||!orderedPool(b,end,count,end+count*4,b.length,0))return;
 if(n!==m.readUInt32LE(8)||start+m.readUInt32LE(12)!==m.length||!orderedPool(m,16,n,start,m.length,0x55))return;
 const messages=strings(m).list.map(v=>sjis.decode(v));
 const ops=new Map(),targets=new Set();
 for(let at=24;at<end;){
  const op=b[at],words=op===43?2:+(op===2||op===4||op===5||op>=7&&op<=13||op>=15&&op<=17||op===40||op===41||op===44||op===45);
  if(!op||op>45||at+1+words*4>end||ops.size>500000)return;
  const arg=words?b.readInt32LE(at+1):null;
  if(op===7&&(arg<0||arg>=count)||[8,41,43].includes(op)&&(arg<0||arg>=n))return;
  const target=op===43?24+b.readInt32LE(at+5):op>=15&&op<=17?24+arg:null;
  if(target!==null)targets.add(target);
  ops.set(at,{op,arg,target});
  at+=1+4*words;
 }
 for(const target of targets)if(!ops.has(target))return;
 const out=output(name,names);
 let id,last;
 for(const [at,{op,arg,target}] of ops){
  if(targets.has(at)){out.flush();id=last=undefined;}
  if(op===45)continue;
  if(op!==43)out.flush();
  if(op===40){id=arg>=0?arg:undefined;last=undefined;}
  else if(op===41)last=out.message(at,messages[arg],id,'TEXT');
  else if(op===2||op===4)last=undefined;
  else{
   if(op===42&&last)last.controls=[{at:last.text.length,type:'wait'},{at:last.text.length,type:'page'}];
   if(op===43)out.option(at,messages[arg],{command:'OPTION',target,targetKind:'byte'});
   id=last=undefined;
  }
 }
 out.flush();
 return out.model;
}

// ESCR1_00. Restrict this to the shared instruction widths. MES consumes
// a typed STR from the VM stack. The immediate following TLK counts its
// arguments, it does not identify the character.
function legacyVm(name,b,names,{strings,decodeV1,restring}){
 const n=b.readUInt32LE(8),first=16+n*4;
 if(first>b.length)return;
 const end=first+b.readUInt32LE(first-4);
 if(!orderedPool(b,12,n,end+4,b.length,0))return;
 const messages=strings(b).list.map(v=>restring(decodeV1(v)));
 if(messages.some(s=>s.includes('\ufffd')))return;
 const ops=new Map(),targets=new Set();
 for(let at=first;at<end;){
  const op=b[at],word=[1,2,3,5,7,0x21,0x2b,0x2f,0x30,0x34].includes(op);
  if(op>0x53||[0x23,0x24,0x32,0x3a].includes(op)||word&&at+5>end||ops.size>500000)return;
  if(op===0&&at+1<end){if(b.subarray(at+1,end).some(Boolean))return;break;}
  const arg=word?b.readInt32LE(at+1):null;
  if(op===7&&(arg<0||arg>=n))return;
  if(op>=1&&op<=3)targets.add(first+arg);
  ops.set(at,{op,arg});
  at+=word?5:1;
 }
 for(const target of targets)if(!ops.has(target))return;
 const out=output(name,names),stack=[];
 let id;
 for(const [at,{op,arg}] of ops){
  if(targets.has(at)){out.flush();stack.length=0;id=undefined;}
  if(op===0x21)continue;
  if(op===5||op===7){
   if(stack.length>=4096)return;
   stack.push({op,arg});continue;
  }
  if(op!==0x2c)out.flush();
  const top=stack.at(-1);
  if(op===0x2b){
   const firstArg=arg>0&&arg<=stack.length&&stack.at(-arg);
   id=firstArg?.op===5&&firstArg.arg>=0?firstArg.arg:undefined;
  }else{
   if(op===0x2a&&top?.op===7)out.message(at,messages[top.arg],id,'MES');
   if(op===0x2c&&stack.at(-2)?.op===7&&stack.at(-3)?.op===5){
    // The menu item number is not a branch address.
    out.option(at,messages[stack.at(-2).arg],{command:'MENU',selection:stack.at(-3).arg});
   }
   if(op===0x52&&top?.op===7){
    const fields=out.readText(messages[top.arg]);
    if(fields.text)add(out.model,at,'title','',{...fields,command:'TITLE'});
   }
   id=undefined;
  }
  stack.length=0;
 }
 out.flush();
 return out.model;
}

// Keep full member paths for the pairing. Two script folders can each have
// a 0001.bin / 0001.001 pair. Never look up either path on the host.
const MAX=32<<20;
function entries(dir,sources,{list,unpack}){
 const all=new Map();
 function put(name,file,offset,size){
  if(!size||size>MAX||!/\.(?:bin|001)$/i.test(name))return;
  const key=name.toLowerCase();
  if(all.has(key)){all.set(key,null);return;}
  all.set(key,{name,read(){
   const h=kit.readAt(file,offset,Math.min(size,8));
   if(!['@code:__','@mess:__','ESCR1_00'].includes(sig(h))&&!['LIST','mdb\0','acp\0'].includes(h.toString('latin1',0,4)))return;
   const stored=kit.readAt(file,offset,size);
   if(stored.length!==size)return;
   const acp=stored.toString('latin1',0,4)==='acp\0';
   if(acp&&(size<=8||stored.readUInt32BE(4)>MAX))return;
   const b=unpack(stored);
   if(!acp||b.length===stored.readUInt32BE(4))return b;
  }});
 }
 for(const file of sources){
  try{
   const name=path.relative(dir,file).replaceAll('\\','/'),h=kit.head(file,8);
   if(h.toString('latin1',0,7)==='ESC-ARC'){
    for(const e of list(file)||[])put(name+'/'+e.name,file,e.offset,e.size);
   }else put(name,file,0,kit.size(file));
  }catch{} // unavailable or malformed archive
 }
 return all;
}
function read(dir,sources,api){
 const all=entries(dir,sources,api),out=[];
 function table(base,decode){
  const matches=[...all.keys()].filter(k=>k===base||k.endsWith('/'+base));
  try{if(matches.length===1)return decode(all.get(matches[0]).read());}catch{}
 }
 const old=table('enum_scr.bin',legacyNames),modern=table('db_scripts.bin',castNames);
 for(const [key,item] of all){
  if(!item||!key.endsWith('.bin')||/(?:^|\/)(enum_scr|db_scripts)\.bin$/.test(key))continue;
  try{
   const b=item.read(),tag=b&&sig(b);
   const model=tag==='ESCR1_00'?legacyVm(item.name,b,old,api)
    :tag==='@code:__'?splitVm(item.name,b,all.get(key.slice(0,-4)+'.001')?.read(),modern,api.strings):null;
   if(model?.records.length)out.push(model);
  }catch{} // Unreadable entries do not affect other scripts.
 }
 return out;
}
module.exports={read};
