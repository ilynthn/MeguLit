// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// RealLive koe/zNNNN.nwk: numbered NWA recordings, not the Ogg data
// of the identically numbered OVK banks. Support the measured mono,
// 16-bit level-5 layout with runs and a fresh predictor every 512 samples.
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');
function supported(h,size){
 if(h.length<44||h.readUInt16LE()!==1||h.readUInt16LE(2)!==16||
    h.readUInt32LE(4)!==44100||h.readUInt32LE(8)!==5||h.readUInt32LE(12)!==1)return false;
 const blocks=h.readUInt32LE(16),samples=h.readUInt32LE(28),last=h.readUInt32LE(36);
 return blocks>0&&last>0&&last<=512&&h.readUInt32LE(32)===512&&samples===(blocks-1)*512+last&&
  h.readUInt32LE(20)===samples*2&&h.readUInt32LE(24)===size&&44+blocks*(4+45)<=size&&
  samples<=16*1024*1024&&size<=32*1024*1024;
}
function wav(data){
 if(!supported(data,data.length))return null;
 const blocks=data.readUInt32LE(16),samples=data.readUInt32LE(28);
 if(data.readUInt32LE(44)!==44+4*blocks)return null;
 const out=Buffer.alloc(44+samples*2);
 out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);
 out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);
 out.writeUInt32LE(44100,24);out.writeUInt32LE(88200,28);
 out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);
 out.write('data',36);out.writeUInt32LE(samples*2,40);
 for(let i=0;i<blocks;i++){
  const start=data.readUInt32LE(44+i*4),end=i+1<blocks?data.readUInt32LE(48+i*4):data.length;
  // Each block carries 42 bytes of padding after its last packed byte.
  if(end>data.length||end-start<45)return null;
  let value=data.readInt16LE(start),bit=(start+2)*8;
  const bits=width=>{
   const at=bit>>>3,n=((data[at]|data[at+1]<<8)>>>(bit&7))&((1<<width)-1);
   bit+=width;
   return n;
  };
  const limit=Math.min(512,samples-512*i);
  for(let j=0;j<limit;){
   const type=bits(3);
   let repeat=0;
   if(!type){
    if(bits(1)){repeat=bits(2);if(repeat===3)repeat=bits(8);}
   }else if(type===7&&bits(1))value=0;
   else{
    const delta=bits(8),step=(delta&127)<<(type===7?9:type+1);
    value+=delta&128?-step:step;
   }
   if(value<-32768||value>32767||j+repeat>=limit||bit>(end-42)*8)return null;
   do{out.writeInt16LE(value,44+2*(i*512+j++));}while(repeat--);
  }
  if(Math.ceil(bit/8)!==end-42)return null;
 }
 return out;
}
function clips(file){
 const match=/^z(\d{4})\.nwk$/i.exec(path.basename(file));
 if(!match||!/^koe$/i.test(path.basename(path.dirname(file))))return [];
 const head=kit.head(file,4),length=kit.size(file);
 if(head.length!==4)return [];
 const count=head.readUInt32LE(),base=4+count*12;
 if(!count||count>100000||base>length)return [];
 const index=kit.readAt(file,4,count*12),header=Buffer.alloc(44),out=[];
 if(index.length!==count*12)return [];
 const fd=fs.openSync(file,'r');
 try{
  let previous=-1,next=base;
  for(let at=0;at<index.length;at+=12){
   const size=index.readUInt32LE(at),offset=index.readUInt32LE(at+4),id=index.readUInt32LE(at+8);
   if(offset!==next||size<44||offset+size>length||id<=previous||id>=100000)return [];
   next=offset+size;previous=id;
   if(fs.readSync(fd,header,0,44,offset)!==44||!supported(header,size))continue;
   out.push({id:Number(match[1])*100000+id,read:()=>wav(kit.readAt(file,offset,size))});
  }
  return next===length?out:[];
 }finally{fs.closeSync(fd);}
}
module.exports={clips};
