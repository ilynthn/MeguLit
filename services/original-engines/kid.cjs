// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E663 KID engine (Ever17, Remember11, Memories Off PC): "LNK\0" *.dat archives, as in GARbro (morkt, MIT: Kid/ArcDAT.cs)
   and e17p (dsp2003, GPL-2.0+): i32 count at 4, index from 0x10, 32 bytes each (u32 offset from the end of the index,
   u32 size << 1 | packed, name[0x18]); a packed entry starts "lnd\0", u32 unpacked size at 8, data from 0x10 in the LND
   run coding (lnd()). script.dat holds *.scr scenes. The default index keeps the generic scan, while semanticScenes
   follows known Ever17 event references. Remember11's AFS archives go through GARbro. */
const kit=require('./kit.cjs');
function lnd(src,unpacked,at=0){const out=Buffer.alloc(unpacked);let s=at,d=0;
 while(d<unpacked&&s<src.length){const ctl=src[s++];
  if(ctl&0x80){if(ctl&0x40){let n=(ctl&0x1f)+2;if(ctl&0x20)n+=src[s++]<<5;n=Math.min(n,unpacked-d);const v=src[s++];out.fill(v,d,d+n);d+=n;}
   else{const n=Math.min(((ctl>>2)&0xf)+2,unpacked-d),off=((ctl&3)<<8)+src[s++]+1;if(off>d)break;for(let k=0;k<n;k++,d++)out[d]=out[d-off];}}
  else if(ctl&0x40){const len=Math.min((ctl&0x3f)+2,unpacked-d);const rep=src[s++];src.copy(out,d,s,s+len);s+=len;d+=len;let n=Math.min(rep*len,unpacked-d);for(let k=0;k<n;k++,d++)out[d]=out[d-len];}
  else{let n=(ctl&0x1f)+1;if(ctl&0x20)n+=src[s++]<<5;n=Math.min(n,unpacked-d,src.length-s);src.copy(out,d,s,s+n);s+=n;d+=n;}}
 return out.subarray(0,d);}
function list(file){const sz=kit.size(file);if(sz<0x10)return null;const h=kit.readAt(file,0,0x10);if(h.toString('latin1',0,4)!=='LNK\0')return null;
 const count=h.readInt32LE(4);if(count<=0||count>100000)return null;const idx=kit.readAt(file,0x10,count*32);if(idx.length<count*32)return null;const base=0x10+count*32,out=[];
 for(let i=0;i<count;i++){const offset=base+idx.readUInt32LE(i*32),raw=idx.readUInt32LE(i*32+4),nb=idx.subarray(i*32+8,i*32+32),z=nb.indexOf(0);const name=kit.cname(nb).trim();
  if(!name)return null;const e={name,offset,size:raw>>>1,packed:!!(raw&1)};if(e.offset+e.size>sz)return null;out.push(e);}
 return out;}
function read(file,e){const b=kit.readAt(file,e.offset,e.size);if(e.packed&&b.length>=0x10&&b.toString('latin1',0,4)==='lnd\0')return lnd(b,b.readUInt32LE(8),0x10);return b;}
const scripts=file=>{const l=list(file);if(!l)return null;const s=l.filter(e=>/\.(scr|txt|bin)$/i.test(e.name));return s.length?s:null;};
const engine=kit.engine({id:'kid',hint:'script.dat（LNK，*.scr）',archives:{name:/\.dat$/i,list:scripts,read},parse:buf=>({lines:kit.decodeRuns(buf),anchors:[]}),test:()=>false});
const {scenario,semanticReader}=require('./scenario-events.cjs');

// Ever17 SC3 (format notes: e17p ever17/ff/scr.py). Expressions end at a
// zero *token*, not the first zero byte. Their values are never executed.
function expression(buf,p,end){
 while(p<end){
  const op=buf[p++];
  if(!op)return p;
  p+=1+(op&128?[0,1,2,4][(op>>5)&3]:0);
 }
 return -1;
}
// Operands for known event instructions. a expression, f file ref, z cstring,
// d non-code block index, other digits raw byte counts. Stop an unfamiliar
// instruction at its block boundary instead of searching its arguments for FF.
const operands={
 0x0001:'aa2',0x0003:'',0x0004:'ad2a2',0x0005:'a',0x000a:'1a2',0x000b:'2',0x000d:'a2',
 0x000f:'2a',0x0010:'1a2',0x0011:'1a',0x0012:'a',0x0013:'a',0x0015:'1aa2',0x0019:'aa',
 0x001a:'',0x0021:'',0x0023:'',0x0024:'',0x0025:'1',0x0026:'a',0x0027:'a2',0x0028:'',
 0x0100:'2',0x0101:'aa',0x0103:'a'.repeat(20)+'2',0x0104:'a',0x0106:'aad',0x0107:'aa',
 0x0113:'88d',0x0114:'aa',0x0115:'aa',0x0116:'aa',0x0118:'',0x0119:'aa4',
 0x1003:'aa',0x1004:'',0x1005:'zaa',0x1006:'',0x1007:'',0x1008:'z2',
 0x100c:'faa',0x100d:'aaa',0x100e:'a',0x100f:'afaa',0x1010:'aa',0x1012:'aaffaaa',
 0x1013:'aa',0x1014:'aaa',0x1015:'aa',0x1016:'fffaaaa',0x1018:'',0x1019:'',0x101a:'aa',
 0x101b:'a',0x101d:'f',0x101e:'a',0x101f:'aa',0x1020:'a',0x1021:'a',0x1023:'a',0x1024:'a',
 0x1025:'a',0x1026:'a',0x1027:'faa',0x1029:'',0x102a:'a',0x102b:'a',0x102c:'1a',0x102d:'a',
 0x102e:'aa',0x1037:'f',0x1038:'',0x1039:'z',0x103a:'',0x103b:'a',0x103c:'',0x103f:'a',
 0x1040:'faaaaaa',0x1041:'aaaaa',0x1043:'a',0x1044:'2',0x1045:'aa',0x1046:'a',0x8005:'4',0x8013:'2'
};
function events(buf,p,end,data,emit){
 while(p<end){
  const at=p,op=buf[p++];
  if(op===0xff){
   if(p+2>end)return;
   emit(at,buf.readUInt16LE(p));
   p+=2;
   continue;
  }
  if(op!==0xfe&&p>=end)return;
  const code=op===0xfe?op:op*256+buf[p++];
  // Indirect branch uses a non-script jump table. No fall-through.
  if(code===0x0008){
   p=expression(buf,p,end);
   if(p>=0&&p+2<=end)data.add(buf.readUInt16LE(p));
   return;
  }
  const shape=op===0xfe?'a':operands[code];
  if(shape===undefined)return; // also covers exit, unconditional jump and return
  for(const item of shape.replaceAll('f','aaaa2')){
   if(item==='a')p=expression(buf,p,end);
   else if(item==='z'){
    const zero=buf.subarray(p,end).indexOf(0);
    if(zero<0)return;
    p+=zero+1;
   }else if(item==='d'){
    if(p+2>end)return;
    data.add(buf.readUInt16LE(p));
    p+=2;
   }else p+=Number(item);
   if(p<0||p>end)return;
  }
 }
}
const decoder=new TextDecoder('shift-jis',{fatal:true});
const printable=b=>b>=0x20||b===9||b===10;
function conversation(buf,p,end,event,out){
 let text='',voice=null,options=null,start=p;
 function string(){
  const from=p;
  while(p<end&&printable(buf[p]))p++;
  try{return decoder.decode(buf.subarray(from,p));}catch{return null;}
 }
 function flush(wait=false){
  const pos=event+'.'+start;
  if(options)out.select(pos,options);
  if(text.trim()){
   const fields={kind:'unknown',role:'body'};
   if(wait)fields.controls=[{at:text.trim().length,type:'wait'}];
   out.message(pos,text,'',voice,fields);
  }
  text='';voice=null;options=null;start=p;
 }
 while(p<end){
  if(printable(buf[p])){
   if(options)flush();
   const chunk=string();
   if(chunk==null)return;
   text+=chunk;
   continue;
  }
  const op=buf[p++];
  if(op===0){flush();return;}
  if(op===1)text+='\n';
  else if(op===2||op===3||op===0x0c||op===0x0e)flush(op===2);
  else if(op===4||op===5){
   if(op===4)flush();
   p=expression(buf,p,end);
   if(p<0)return;
  }else if(op===0x0d){
   if(options)flush();
   if(voice)return;
   voice=string();
   if(!voice||!/^[\x20-\x7e]+$/.test(voice)||p>=end||buf[p++]!==0)return;
  }else if(op===0x0b){
   if(p>=end)return;
   const sub=buf[p++];
   if(sub===0){
    flush();
    if(p+2>end)return;
    p+=2; // question ID, not a jump target
    options=[];
   }else{
    if(!options||(sub!==1&&sub!==2))return;
    if(sub===2&&(p=expression(buf,p,end))<0)return;
    const label=string();
    if(!label||p>=end||buf[p++]!==1)return;
    if(label.trim())options.push({text:label,...(sub===2&&{conditional:true})});
   }
  }else if(op===0x10){if(++p>end)return;}
  else return;
 }
 flush();
}
function sc3(buf,name){
 if(!/\.scr$/i.test(name)||/^(?:system|startup)\.scr$/i.test(name)||
    buf.length<16||buf.toString('latin1',0,4)!=='SC3\0')return null;
 const table=buf.readUInt32LE(4),files=buf.readUInt32LE(8),first=buf.readUInt32LE(12);
 // The unaligned event table variant has one extra word before the padding.
 const count=Math.floor((first-12)/4)-(first%4?1:0),entries=(files-table)/4;
 if(first>=table||table>=files||files>buf.length||!Number.isInteger(entries)||
    count<1||count>65536||entries>65536)return null;
 const begin=buf.readUInt32LE(table);
 if(begin<files||begin>buf.length||(begin-files)%4)return null;
 const limit=begin>files?buf.readUInt32LE(files):buf.length;
 if(limit<begin||limit>buf.length)return null;
 function offsets(at,n,stop){
  const list=[];
  for(let i=0;i<n;i++){
   const off=buf.readUInt32LE(at+4*i);
   if(off>stop||i&&off<list[i-1])return null;
   list.push(off);
  }
  return [...list,stop];
 }
 const blocks=offsets(12,count,table),texts=offsets(table,entries,limit);
 if(!blocks||!texts)return null;
 const data=new Set(),refs=[],out=scenario(name);
 for(let i=0;i<count;i++){
  if(data.has(i))continue;
  events(buf,blocks[i],blocks[i+1],data,(at,idx)=>{
   if(idx<entries&&refs.length<=100000)refs.push({i,at,idx});
  });
 }
 if(refs.length>100000)return null;
 let total=0;
 for(const {i,at,idx} of refs){
  if(data.has(i))continue;
  const from=texts[idx],to=texts[idx+1];
  if((total+=to-from)>32*1024*1024)return null;
  conversation(buf,from,to,at,out);
 }
 return out.result().model;
}
module.exports={engine,list,read,lnd,...semanticReader(engine,sc3)};
