// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scrFiles}=require('./legacy-script-packs.cjs').gsd;
const {add}=require('./semantic-rows.cjs');

// Takuyo GSS SCR is a separate VM. It shares the LSDARC V.100 directory
// with the legacy probe. The archive name alone never selects this parser.
// Format notes: GARbro ArcFormats/Gss/ArcARC.cs, pretrans-extractor
// references/engines/takuyo-gss.md, vnlens-script/src/gss and the LSD framing.
function runs(b,size){
 const out=Buffer.alloc(size);
 let p=12,q=0;
 while(p<b.length){
  const ctl=b[p++];
  if(ctl>=0xf0)break;
  const long=ctl>=0xc0,kind=long?(ctl>>4)-12:ctl>>6;
  const n=long?((ctl&15)<<8)+b[p++]:ctl&63;
  if(!n||q+n>size)return;
  if(kind===1){
   if(p+n>b.length)return;
   b.copy(out,q,p,p+n);p+=n;
  }else if(kind===2){
   if(p>=b.length)return;
   out.fill(b[p++],q,q+n);
  }
  q+=n;
 }
 if(p===b.length&&q===size)return out;
}
function huffman(b,size){
 // LSD H stores an explicit low-bit-first code for each nonzero length.
 // The length field counts bits. Byte-aligned codewords have an extra byte.
 let p=14;
 const root={};
 for(let symbol=0;symbol<256;symbol++){
  if(p>=b.length)return;
  const n=b[p++];
  if(!n)continue;
  const width=1+(n>>3);
  if(n>23||p+width>b.length)return;
  const bits=b.readUIntLE(p,width);p+=width;
  let node=root;
  for(let i=0;i<n;i++){
   if(node.symbol!=null)return;
   node=node[bits>>i&1]??={};
  }
  if(node.symbol!=null||node[0]||node[1])return;
  node.symbol=symbol;
 }
 const out=Buffer.alloc(size);
 let bit=p*8;
 for(let i=0;i<size;i++){
  let node=root;
  while(node?.symbol==null){
   if(!node||bit>=8*b.length)return;
   node=node[b[bit>>3]>>(bit&7)&1];bit++;
  }
  out[i]=node.symbol;
 }
 if(Math.ceil(bit/8)===b.length)return out;
}
function payload(entry){
 const b=entry.read(),size=entry.extract??entry.size;
 if(b.length!==entry.size||size<16||size>=16<<20)return;
 if(!entry.packed){
  if(size>b.length)return;
  return b.subarray(b.toString('latin1',0,4)==='BIN\x1a'?4:0,size);
 }
 if(b.toString('latin1',0,4)!=='LSD\x1a'||b.readUInt32LE(6)!==size)return;
 const method=b.toString('latin1',4,6);
 if(!/^[NBWS][HR]$/.test(method))return;
 const out=method[1]==='H'?huffman(b,size):runs(b,size);
 if(!out||method[0]==='N')return out;
 const width=method[0]==='B'?1:2,be=method[0]==='S';
 if(size%width)return;
 let previous=0;
 for(let p=0;p<size;p+=width){
  const current=be?out.readUInt16BE(p):out.readUIntLE(p,width),delta=(previous-current)&(width===1?255:65535);
  if(be)out.writeUInt16BE(delta,p);else out.writeUIntLE(delta,p,width);
  previous=current;
 }
 return out;
}
const sjis=new TextDecoder('shift_jis',{fatal:true});
const widths=[1,4,2,0,2,4,2,2,2];
function parse(b,name){
 if(!b||b.toString('latin1',0,8)!=='SCR 3.00')return;
 const model={name,records:[],choices:[]};
 for(let at=16;at<b.length;){
  if(b[at]===0&&at+1===b.length)break;
  if(!b[at]||at+6>b.length)return;
  const op=b.readUInt16LE(at),size=b.readUInt16LE(at+2),end=at+size;
  if(size<6||size>255||end>b.length)return;
  let text,args=0;
  for(let p=at+6;p<end;){
   const type=b[p++];args++;
   if(type===3){
    const stop=b.subarray(p,end).indexOf(0);
    if(stop<0)return;
    if(args===1&&(op===0x5a||op===0xfc))text=sjis.decode(b.subarray(p,p+stop));
    p+=stop+1;
   }else{
    if(!widths[type]||p+widths[type]>end)return;
    p+=widths[type];
   }
  }
  // Additional operands can be filenames, substitutions or flags. A slot
  // write (FD) does not identify a speaker without the game's slot binding.
  if(args===1&&text?.trim()&&!/%s|[\x00-\x09\x0b\x0c\x0e-\x1f]/.test(text)){
   if(model.records.length>=100000)return;
   add(model,at,'unknown','',{text:text.replace(/\r\n?/g,'\n'),command:op,role:op===0x5a?'body':'draw'});
  }
  at=end;
 }
 if(model.records.length)return model;
}
function semanticScenes(dir){
 const models=[];
 for(const entry of scrFiles(dir).entries){
  try{
   const model=parse(payload(entry),entry.name);
   if(model)models.push(model);
  }catch{} // unsupported encoding or damaged member
 }
 return models;
}
module.exports={semanticSources:dir=>scrFiles(dir).sources,semanticScenes};
