// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Malie (x86, Direct3D 9): the scene node every laid out text is drawn by (draw.engineBody, docs/engine-malie-embed.md). The reference for
   the native matcher in native/megulithook/MalieBodySig.h: both must find the same places in the same bytes
   (validation/engine-sig-malie-body.test.cjs runs this one, native/megulithook/selftest/enginebody.cpp the C++ one).
   image = {b: the program as it is loaded, base, lo, hi: the code section} -> addresses {draw, range, destroy, scene, device} or null */
const {imageOf}=require('./pe-image.cjs');
const NAME=Buffer.from('RICHTEXT3D\0','utf16le');
/* the draw sets the world matrix (256) on the device and compares its characters, 34h bytes apart, with the long dash */
const WORLD=Buffer.from('6800010000508b088b81b0000000','hex'),DASH=Buffer.from('341520','hex');
/* all offsets of `what` in b[from,to) */
function*every(b,what,from,to){for(let i=b.indexOf(what,from);i>=0&&i+what.length<=to;i=b.indexOf(what,i+1))yield i;}
function find({b,base,lo,hi}){
 const code=at=>at>=base+lo&&at<base+hi,u32=o=>b.readUInt32LE(o);
 const names=[...every(b,NAME,hi,b.length)].filter(i=>!(i&1));if(names.length!==1)return null;
 /* the registration: the name is copied to the front of a structure on the stack, the handlers follow it: mov dword ptr [ebp-NN],handler */
 const ref=Buffer.alloc(4);ref.writeUInt32LE(base+names[0]);
 let hit=null;
 for(const i of every(b,ref,lo,hi)){
  let destroy=0,draw=0;
  for(let k=i;k<i+0x60&&k+7<=hi;k++){
   if(b[k]!==0xc7||b[k+1]!==0x45||!code(u32(k+3)))continue;
   if(b[k+2]===0xc4)destroy=u32(k+3);else if(b[k+2]===0xd4)draw=u32(k+3);
  }
  if(!destroy||!draw)continue;
  if(hit)return null;
  hit={draw,destroy};
 }
 if(!hit||hit.draw-base+0x500>hi)return null;
 const d=b.subarray(hit.draw-base,hit.draw-base+0x480);if(d.indexOf(WORLD)<0||d.indexOf(DASH)<0)return null;
 const ranges=[],scenes=[];
 /* the message window's own function: node -> its text -> from, to */
 for(const i of every(b,Buffer.from('558bec8b','hex'),lo,hi-32))
  if(b[i+5]===8&&b[i+6]===0x85&&b[i+8]===0x74&&b[i+10]===0x8b&&b[i+12]===0x1c&&b[i+13]===0x8b&&b[i+15]===0x0c&&b[i+16]===0x89&&u32(i+18)===0xa4)ranges.push(i);
 /* the end of a scene: mov eax,[device]; push eax; mov ecx,[eax]; mov eax,[ecx+0a8h]; call eax */
 for(const i of every(b,Buffer.from('508b088b81a8000000ffd0','hex'),lo+5,hi-11))if(b[i-5]===0xa1)scenes.push(i-5);
 if(ranges.length!==1||scenes.length!==1)return null;
 const device=u32(scenes[0]+1);if(device<base+hi||device+4>base+b.length)return null;
 return {draw:hit.draw,range:base+ranges[0],destroy:hit.destroy,scene:base+scenes[0],device};
}
module.exports={find};
if(require.main===module)for(const f of process.argv.slice(2)){const r=find(imageOf(require('node:fs').readFileSync(f)));console.log(f,JSON.stringify(r,(k,v)=>typeof v==='number'?v.toString(16):v));}
