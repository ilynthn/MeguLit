// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const align=b=>Buffer.concat([b,Buffer.alloc((4-b.length%4)%4)]);
const u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v>>>0);return b;};
const i32=v=>{const b=Buffer.alloc(4);b.writeInt32LE(v|0);return b;};
const str=s=>{const b=Buffer.from(String(s),'utf8');return Buffer.concat([u32(b.length),align(b)]);};

function gridBytes(sheetName,rows,tailInts=5){
 const parts=[i32(rows.length)];
 rows.forEach((cells,idx)=>{
  parts.push(i32(idx),i32(cells.length));
  for(const c of cells)parts.push(str(c));
  parts.push(i32(0),i32(0));
 });
 parts.push(str(sheetName));
 for(let k=0;k<tailInts;k++)parts.push(i32(k===0?1:0));
 return Buffer.concat(parts);
}

function monoBook(name,sheets){
 const hdr=Buffer.concat([Buffer.alloc(12),i32(1),i32(1),Buffer.alloc(8),str(name),i32(0),i32(sheets.length)]);
 return Buffer.concat([hdr,...sheets.map(([n,rows])=>gridBytes(n,rows,5))]);
}

function monoChapter(name,grids){
 const hdr=Buffer.concat([Buffer.alloc(12),i32(1),i32(1),Buffer.alloc(8),str(name),i32(0),i32(1),Buffer.alloc(12),i32(grids.length)]);
 return Buffer.concat([hdr,...grids.map(([n,rows])=>gridBytes(n,rows,3))]);
}

// Uncompressed format-22 SerializedFile holding MonoBehaviours (classId 114).
function serializedFile(monos){
 const ver=Buffer.from('2022.3.17f1\0','latin1');
 const meta=[ver,u32(19),Buffer.from([0]),u32(1),i32(114),Buffer.from([0]),Buffer.from([0xff,0xff]),Buffer.alloc(32),u32(monos.length)];
 let len=48+meta.reduce((s,b)=>s+b.length,0);const entries=[];let dataAt=0;
 monos.forEach((m,i)=>{
  const pad=Buffer.alloc((4-len%4)%4);len+=pad.length;
  const e=Buffer.alloc(24);e.writeBigInt64LE(BigInt(i+1),0);e.writeBigUInt64LE(BigInt(dataAt),8);e.writeUInt32LE(m.length,16);e.writeInt32LE(0,20);
  entries.push(pad,e);len+=24;dataAt+=m.length;
 });
 const dataOffset=(len+15)&~15,head=Buffer.alloc(48);
 head.writeUInt32BE(22,8);head[16]=0;head.writeUInt32BE(len-48,20);
 head.writeBigUInt64BE(BigInt(dataOffset+dataAt),24);head.writeBigUInt64BE(BigInt(dataOffset),32);
 return Buffer.concat([head,...meta,...entries,Buffer.alloc(dataOffset-len),...monos]);
}

module.exports={monoBook,monoChapter,serializedFile,i32,u32,str,gridBytes};
