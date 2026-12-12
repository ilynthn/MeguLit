// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

function cpk(name,data){
 // One @UTF row with either u32 values or pointers into the string pool.
 function chunk(magic,fields){
  const items=Object.entries(fields),row=32+items.length*5,start=row+items.length*4;
  const b=Buffer.alloc(start),pool=[];
  function ref(s){const off=Buffer.concat(pool).length;pool.push(Buffer.from(s+'\0'));return off;}
  b.write('@UTF');b.writeUInt32BE(row-8,8);b.writeUInt32BE(start-8,12);
  b.writeUInt32BE(ref('Table'),20);b.writeUInt16BE(items.length,24);
  b.writeUInt16BE(items.length*4,26);b.writeUInt32BE(1,28);
  items.forEach(([k,v],i)=>{
   const string=typeof v==='string';b[32+i*5]=string?0x5a:0x54;
   b.writeUInt32BE(ref(k),33+i*5);b.writeUInt32BE(string?ref(v):v,row+i*4);
  });
  const table=Buffer.concat([b,...pool]),head=Buffer.alloc(16);
  table.writeUInt32BE(table.length-8,4);table.writeUInt32BE(table.length-8,16);
  head.write(magic);head.writeUInt32LE(table.length,8);return Buffer.concat([head,table]);
 }
 const b=Buffer.alloc(512);
 chunk('CPK ',{TocOffset:256,ContentOffset:512}).copy(b);
 chunk('TOC ',{DirName:'story',FileName:name,FileSize:data.length,FileOffset:256}).copy(b,256);
 return Buffer.concat([b,data]);
}

function mpk(files){const head=Buffer.alloc(0x40+files.length*256);head.write('MPK\0',0,'latin1');head.writeUInt16LE(2,6);head.writeUInt32LE(files.length,8);let off=head.length;
 files.forEach(([name,data],i)=>{const p=0x40+i*256;head.writeUInt32LE(i,p+4);head.writeBigUInt64LE(BigInt(off),p+8);head.writeBigUInt64LE(BigInt(data.length),p+16);head.writeBigUInt64LE(BigInt(data.length),p+24);head.write(name,p+32,'latin1');off+=data.length;});
 return Buffer.concat([head,...files.map(f=>f[1])]);}

module.exports={cpk,mpk};
