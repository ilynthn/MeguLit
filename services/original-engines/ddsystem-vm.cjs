// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// DDWu 05.15. Each fixed operand is a postfix expression terminated by FF.
// Extra address words, parameter lists and the TEXTGET selector are outside
// those expressions. Advance only from an established instruction boundary.
const operands=[
 // 0 1 2 3 4 5 6 7 8 9 A  B C D  E F
    1,2,0,1,2,1,3,1,1,1,0, 1,2,3,11,4, // 00
    9,5,5,2,3,8,12,8,3,1,1,1,2,1,0,2, // 10
    0,0,0,1,1,1,1,1,1,0,1, 1,4,4,3,3, // 20
    0,4,6,1,1,2,2,1,2,0,3, 3,1,1,2,0, // 30
    1,2,2,2,3,3,2,2,4,2,2, 3,3,3,2,1, // 40
    3,0,2,2,2,4,2,1,2,4,2, 6,1,0,2,3, // 50
];

function wideEnd(b,start,stop){
 let p=start;
 while(p+2<=stop&&b.readUInt16LE(p))p+=2;
 return p+2<=stop?p+2:-1;
}

function instructionEnd(b,at,stop){
 let p=at;
 const op=b[p++];
 if(op>=operands.length||p>stop)return -1;
 function expression(expected){
  const stack=[];
  while(p<stop){
   const t=b[p++];
   if(t===0xff)return stack.length===1&&(!expected||stack[0]===expected);
   if(t<0x10){
    if(t>=13)p+=1<<(t-13);
    stack.push(2);
   }else if(t<0x40||t>=0x90&&t<0xc0){
    if((t&15)>=14)p+=(t&15)-13;
    stack.push(t>=0x90?1:2);
   }else if(t===0x80){
    p=wideEnd(b,p,stop);
    if(p<0)return false;
    stack.push(1);
   }else if(t>=0x70&&t<=0x7f&&t!==0x77){
    if(!stack.length)return false;
    stack[stack.length-1]=t>=0x7c?1:2;
   }else if(t>=0x40&&t<=0x47||t>=0x50&&t<=0x55||t===0x60||t===0x61||t>=0x68&&t<=0x6e){
    if(stack.length<2)return false;
    const right=stack.pop(),left=stack.pop();
    stack.push(t<0x50?left:t===0x60&&(left===1||right===1)?1:2);
   }else return false;
   if(stack.length>256)return false;
  }
  return false;
 }
 for(let i=0;i<operands[op];i++){
  if(op===0x36&&i===1)p++; // selector byte
  if(!expression(op===6&&i===0?1:op===3?2:0))return -1;
 }
 if(op===2||op===3||op===6||op===0x3e){
  while(p<stop&&b[p]){
   const kind=b[p++];
   if((kind!==1&&kind!==2)||!expression(kind))return -1;
  }
  if(p>=stop)return -1;
  p++;
 }
 if(op===2||op===0x26||op===0x27||op===0x29)p+=3;
 else if(op===0x28)p+=6;
 else if(op===0x2a){
  if(p+2>stop)return -1;
  p+=2+3*b.readUInt16BE(p);
 }
 return p<=stop?p:-1;
}
module.exports={wideEnd,instructionEnd};
