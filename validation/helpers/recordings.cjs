// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Recordings with the real structure of their container and filler for the sound: what a game's file looks like to recording.cjs.
function page(flags,granule,body,serial=1,sequence=0){
 const lace=[];for(let left=body.length;;left-=255){lace.push(Math.min(left,255));if(left<255)break;}
 const head=Buffer.alloc(27);head.write('OggS',0,'latin1');head[5]=flags;head.writeBigInt64LE(BigInt(granule),6);head.writeUInt32LE(serial,14);head.writeUInt32LE(sequence,18);head[26]=lace.length;
 return Buffer.concat([head,Buffer.from(lace),body]);
}
// An Ogg Vorbis file; fill tells one from another, pages is how many of 4 KB it has between the first and the last.
function ogg({seconds=1,fill=0,pages=1,rate=48000}={}){
 const id=Buffer.alloc(30);id[0]=1;id.write('vorbis',1,'latin1');id[11]=2;id.writeUInt32LE(rate,12);id[28]=0xb8;id[29]=1;
 const end=Math.round(rate*seconds),out=[page(2,0,id)];
 for(let i=1;i<=pages;i++)out.push(page(0,Math.floor(end*i/(pages+1)),Buffer.alloc(4096,fill),1,i));
 return Buffer.concat([...out,page(4,end,Buffer.alloc(64,fill),1,pages+1)]);
}
function wav({seconds=1,fill=0,rate=8000}={}){
 const size=Math.round(rate*seconds)*2,b=Buffer.alloc(44+size,fill);
 b.write('RIFF',0);b.writeUInt32LE(36+size,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(size,40);
 return b;
}
module.exports={ogg,wav};
