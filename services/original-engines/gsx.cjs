// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* GSX (Mirai: PersonA ～オペラ座の怪人～; 2026-12-31, #2839). The whole scenario is one compiled <game>.sce in a "CRPT" container.
   Layout worked out from the official trial's own files and program:
     CRPT      u32 version at 4, u32 plain size at 8, header of 32 bytes, then blocks of 1024. In a block each plain byte is the
               stored byte at a stepping place XOR the plain byte before it; version 0x30001 also XORs a fixed 256-word table.
     GSCE      u32 function count at 0x18, label bytes at 0x1c, string bytes at 0x20. The end of the file is the labels, then the
               strings: {u32 function, u32 UTF-16 units, NUL-separated text} for each function that has any.
     functions rows of 0x80 bytes: u32 id, u32 code offset, name in UTF-16 at 0x10. The code is u32 words: 3,(value<<16|type)
               pushes an argument (type 0x20: a string of this function), 4,(function<<16|0x25) calls.
   The functions that show text are the game's own and differ in number from build to build, so an argument place is text when
   most of the strings passed there are Japanese. A value put into a sentence (the heroine's name) is U+0005 and three units; the
   program fills it in while it runs, so the line is read without it. */
const fs=require('node:fs'),path=require('node:path');
const {head,size}=require('./kit.cjs');
const LIMIT=64<<20,BLOCK=1024,ROW=0x80;
const JAPANESE=/[ぁ-ゖァ-ヺ一-鿿]/,FILE=/^[^\s]*[\\/][^\s]*$|\.[a-z0-9]{2,4}$/i;
const TABLE=(()=>{const t=Buffer.alloc(BLOCK);let x=0x915354a9;for(let i=0;i<BLOCK;i+=4){t.writeUInt32LE(x,i);x=(Math.imul(x,0x41c64e6d)+0x3039)>>>0;}return t;})();
const bad=code=>{throw Error('GSX_'+code);};

function decrypt(b){
 if(b.length<32||b.toString('latin1',0,4)!=='CRPT')bad('CONTAINER');
 const version=b.readUInt32LE(4),length=b.readUInt32LE(8);
 if(version!==0x30001)bad('UNSUPPORTED_VERSION');
 if(length>LIMIT||length>b.length-32)bad('TRUNCATED');
 const out=Buffer.alloc(Math.ceil(length/BLOCK)*BLOCK);
 for(let at=0;at<length;at+=BLOCK){
  let place=0x2c,plain=0;
  for(let i=0;i<BLOCK;i++){
   plain^=b[32+at+place]??0;out[at+i]=plain^TABLE[i];
   place=i?place+0x17&BLOCK-1:0x43;
  }
 }
 return out.subarray(0,length);
}
function records(b,at,end){
 const out=new Map();
 while(at<end){
  if(end-at<8)bad('STRINGS');
  const id=b.readUInt32LE(at),bytes=b.readUInt32LE(at+4)*2;at+=8;
  if(bytes>end-at||out.has(id))bad('STRINGS');
  out.set(id,b.toString('utf16le',at,at+bytes).replace(/\x05[^\0]{3}/g,'').split('\0'));at+=bytes;
 }
 return out;
}
function functions(b,count,end){
 if(!count||count>1<<16)bad('FUNCTIONS');
 const word=(at,i,field=0)=>b.readUInt32LE(at+i*ROW+field);
 for(let at=0x200;at+count*ROW<=end;at+=4){
  let i=0;
  while(i<count&&word(at,i)===i&&word(at,i,4)<=end&&(i?word(at,i,4)>=word(at,i-1,4):word(at,i,4)>=at+count*ROW))i++;
  if(i<count)continue;
  return Array.from({length:count},(_,n)=>({id:n,from:word(at,n,4),to:n+1<count?word(at,n+1,4):end,name:b.toString('utf16le',at+n*ROW+0x10,at+(n+1)*ROW).split('\0')[0]}));
 }
 return bad('FUNCTIONS');
}
// every call that passes strings: [{call: 'callee/arguments', strings: [[place, text], ...]}]
function calls(b,{from,to},strings){
 const out=[];let args=[];
 for(let at=from;at+8<=to;){
  const op=b.readUInt32LE(at),value=b.readUInt32LE(at+4),type=value&0xffff;
  if(op===3)args.push(type===0x20?strings[value>>>16]:undefined);
  else if(op===4&&type===0x25){
   const passed=args.flatMap((s,place)=>s?[[place,s]]:[]);
   if(passed.length)out.push({call:(value>>>16)+'/'+args.length,strings:passed});
   args=[];
  }else{at+=4;continue;}
  at+=8;
 }
 return out;
}
// → {text:Set, speaker:Set} of 'callee/arguments/place'
function places(all){
 const seen=new Map();
 for(const {call,strings} of all)for(const [place,s] of strings){
  const key=call+'/'+place;if(!seen.has(key))seen.set(key,{call,key,uses:0,japanese:0,texts:new Set()});
  const slot=seen.get(key);slot.uses++;if(JAPANESE.test(s)&&!FILE.test(s))slot.japanese++;slot.texts.add(s);
 }
 const text=new Set(),speaker=new Set(),slots=[...seen.values()].filter(s=>s.japanese*2>s.uses);
 for(const slot of slots){
  // beside a longer text in the same call, a place that says the same few short strings again and again names who speaks
  const longer=slots.some(o=>o!==slot&&o.call===slot.call&&o.texts.size>slot.texts.size*2);
  (longer&&slot.uses>slot.texts.size&&[...slot.texts].every(s=>s.length<=24)?speaker:text).add(slot.key);
 }
 return {text,speaker};
}
function parse(b){
 if(b.toString('latin1',0,4)!=='GSCE')b=decrypt(b);
 if(b.length<0x200||b.toString('latin1',0,4)!=='GSCE')bad('SCRIPT');
 const pool=b.length-b.readUInt32LE(0x20),end=pool-b.readUInt32LE(0x1c);
 if(end<0x200)bad('STRINGS');
 const strings=records(b,pool,b.length),scenes=[];
 for(const f of functions(b,b.readUInt32LE(0x18),end))if(strings.has(f.id))scenes.push({name:f.name,calls:calls(b,f,strings.get(f.id))});
 const {text,speaker}=places(scenes.flatMap(s=>s.calls));
 return scenes.map(({name,calls})=>{
  const lines=[],who=[];
  for(const c of calls){
   const name=c.strings.find(([place])=>speaker.has(c.call+'/'+place))?.[1]||'';
   for(const [place,s] of c.strings)if(text.has(c.call+'/'+place)&&JAPANESE.test(s)&&!FILE.test(s)){lines.push(s);who.push(name);}
  }
  return {name,lines,anchors:[],...who.some(Boolean)?{who}:{}};
 }).filter(s=>s.lines.length);
}
/* the .sce beside the program, or up to two folders below it: a launcher often sits outside the game's own folder */
function sources(dir){
 let level=[dir];
 for(let depth=0;depth<=2&&level.length;depth++){
  const next=[],found=[];
  for(const folder of level.slice(0,64)){
   let list=[];try{list=fs.readdirSync(folder,{withFileTypes:true});}catch{}
   for(const e of list){
    const full=path.join(folder,e.name);
    if(e.isDirectory())next.push(full);
    else if(/\.sce$/i.test(e.name)&&head(full,4).toString('latin1')==='CRPT')found.push(full);
   }
  }
  if(found.length)return found.sort();
  level=next;
 }
 return [];
}
function scenes(dir){
 return sources(dir).flatMap(file=>{
  if(size(file)>LIMIT)bad('BUDGET');
  return parse(fs.readFileSync(file)).map(({name,...parsed})=>({name,read:()=>Buffer.from(parsed.lines.join('\n')),parse:()=>parsed}));
 });
}
module.exports={id:'gsx',hint:'*.sce (CRPT)',scenes,sources,archives:()=>[],test:()=>false,
 parse:b=>{const all=parse(b);return {lines:all.flatMap(s=>s.lines),anchors:[]};},_internal:{places,decrypt}};
