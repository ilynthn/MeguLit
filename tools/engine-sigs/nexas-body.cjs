// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* NeXAS (the UTF-8 builds, x86): the class every text on the screen is made of, and the message window's current one (draw.engineBody,
   docs/engine-nexas-embed.md). The reference for the native matcher in native/megulithook/NexasBodySig.h: both must find the same
   places in the same bytes (validation/engine-sig-nexas-body.test.cjs runs this one, native/megulithook/selftest/enginebody.cpp the C++ one).
   image = {b: the program as it is loaded, base, lo, hi: the code section} -> addresses {update, draw, end, current, typing} or null */
const {imageOf}=require('./pe-image.cjs');
const NAME=Buffer.from('.?AVCString@@\0','latin1');
/* `cmp byte ptr [reg+disp],0` */
const flag=(b,i,disp)=>b[i]===0x80&&(b[i+1]&0xf8)===0xb8&&b.readUInt32LE(i+2)===disp&&!b[i+6];
/* the class's method table: name -> type descriptor -> complete object locator (of the whole object) -> table */
function table({b,base,lo,hi}){
 const at=b.indexOf(NAME),code=o=>{const v=b.readUInt32LE(o);return v>=base+lo&&v<base+hi;};
 if(at<8||b.indexOf(NAME,at+1)>=0)return 0;
 const word=v=>{const w=Buffer.alloc(4);w.writeUInt32LE(v);return w;};
 const type=word(base+at-8);
 for(let i=b.indexOf(type,hi);i>=0;i=b.indexOf(type,i+1)){
  if(i&3||b.readUInt32LE(i-12)||b.readUInt32LE(i-8))continue;
  const locator=word(base+i-12);
  for(let k=b.indexOf(locator,hi);k>=0&&k+20<=b.length;k=b.indexOf(locator,k+1))if(!(k&3)&&code(k+4)&&code(k+12))return k+4;
 }
 return 0;
}
function find(image){
 const {b,base,lo,hi}=image,t=table(image);if(!t)return null;
 const [end,update,draw]=[0,4,8].map(o=>b.readUInt32LE(t+o));
 if([end,update,draw].some(v=>v<base+lo||v>=base+hi)||draw-base+0x300>hi)return null;
 let off=false,list=false,place=false,typing=0;
 for(let i=draw-base,to=i+0x280;i<to;i++){
  if(flag(b,i,0x1fd)&&b[i+7]===0x0f&&flag(b,i+13,0x206))off=true;
  if(b[i]===0x8b&&(b[i+1]&0xc0)===0x80&&b.readUInt32LE(i+2)===0xa0)list=true;
  if((b[i]===0x03||b[i]===0x8b)/* added from memory, or loaded first */&&(b[i+1]&0xc0)===0x80&&b.readUInt32LE(i+2)===0x1b0)place=true;
  if(b[i]===0x81&&(b[i+1]&0xf8)===0xb8&&b.readUInt32LE(i+2)===0x9c){const v=b.readUInt32LE(i+6);if(v>=base+lo&&v<base+hi)typing=v;}
 }
 if(!off||!list||!place||!typing)return null;
 let current=0;/* mov eax,[current]; test eax,eax; je ..; cmp byte ptr [eax+1fah],0 */
 for(let i=b.indexOf(0xa1,lo);i>=0&&i+24<=hi;i=b.indexOf(0xa1,i+1)){
  if(b[i+5]!==0x85||b[i+6]!==0xc0)continue;
  const next=b[i+7]===0x74?9:b[i+7]===0x0f&&b[i+8]===0x84?13:0;
  if(!next||!flag(b,i+next,0x1fa)||b[i+next+1]!==0xb8)continue;
  const at=b.readUInt32LE(i+1);
  if(at<base+hi||at+4>base+b.length||current&&current!==at)return null;
  current=at;
 }
 return current?{update,draw,end,current,typing}:null;
}
module.exports={find,table};
if(require.main===module)for(const f of process.argv.slice(2)){const r=find(imageOf(require('node:fs').readFileSync(f)));console.log(f,JSON.stringify(r,(k,v)=>typeof v==='number'?v.toString(16):v));}
