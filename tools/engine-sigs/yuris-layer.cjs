// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS: where a layer object keeps the X / Y the script gave it with CG (docs/engine-yuris-embed.md "逐字位置"). The
   reference for the native matcher in native/megulithook/YurisBody.h (FieldOf / Fields): both must find the same two
   fields in the same bytes (validation/engine-sig-yuris-layer.test.cjs, native/megulithook/selftest/yurisbody.cpp).

   CG's handler reads the layer's present value before it takes an argument the script gave:
     movzx eax, byte [types + arg]     0f b6 05 <abs32>     (the argument's type; 0 = not given)
     test  eax, eax                    85 c0
     je    ...                         74 rel8 | 0f 84 rel32
     mov   ecx, [ebp + field]          8b 4d disp8 | 8b 8d disp32   (ebp = the layer object; the low half of a 64-bit integer)
   or, in another build, "jne" (75 rel8 | 0f 85 rel32) to that mov, into any register.
   The argument numbers come from the build's own ysc.ybn (services/original-engines/yuris.cjs drawTable), the type table
   from the GOSUB signature (YurisMessageSig.h). X and Y are neighbours: field(Y) = field(X) + 8. */
function fieldOf(code,types,arg){
 const want=Buffer.alloc(4);want.writeUInt32LE((types+arg)>>>0);
 let field=-1,hits=0;
 for(let i=0;i+20<=code.length;i++){
  if(code[i]!==0x0f||code[i+1]!==0xb6||code[i+2]!==0x05||code.compare(want,0,4,i+3,i+7))continue;
  let at=i+7;
  if(code[at]!==0x85||code[at+1]!==0xc0)continue;
  at+=2;
  let given=0;
  if(code[at]===0x74)at+=2;else if(code[at]===0x0f&&code[at+1]===0x84)at+=6;
  else if(code[at]===0x75){given=code.readInt8(at+1);at+=2;}
  else if(code[at]===0x0f&&code[at+1]===0x85&&at+6<=code.length){given=code.readInt32LE(at+2);at+=6;}
  else continue;
  if(given<0)continue;
  at+=given;
  if(at+6>code.length||code[at]!==0x8b)continue;
  let value=-1;
  if((code[at+1]&0xc7)===0x45)value=code.readInt8(at+2);
  else if((code[at+1]&0xc7)===0x85)value=code.readInt32LE(at+2);
  if(value<8||value>0x4000||(value&3))continue;
  field=value;hits++;
 }
 return hits===1?field:-1;
}
function fields(code,types,x,y){
 const fx=fieldOf(code,types,x),fy=fieldOf(code,types,y);
 return fx<0||fy!==fx+8?null:{x:fx,y:fy};
}
module.exports={fieldOf,fields};
