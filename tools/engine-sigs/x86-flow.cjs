// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A small reader of compiler-made x86-32 code, the reference for native/megulithook/X86Flow.h (same algorithm): instruction
   lengths and operands, and one forward pass over a routine that follows where register values come from. It answers what a
   routine computes ([a]*[b]+[c], [a]-[b], [a]-1 ...) whatever compiler, register or spill slot was used, so a signature can
   ask for the computation and not for one build's bytes.

   The pass goes through the routine in address order. A forward branch carries its state to the target, where only values all
   ways in agree on are kept; back edges are not followed (the values asked for are loaded and used inside one block). */

const MODRM1=new Set([0x62,0x63,0x69,0x6b,0x80,0x81,0x82,0x83,0xc0,0xc1,0xc4,0xc5,0xc6,0xc7,0xd0,0xd1,0xd2,0xd3,0xf6,0xf7,0xfe,0xff]);
const PLAIN2=new Set([0x05,0x0b,0x31,0x77,0xa0,0xa1,0xa2,0xa8,0xa9]),IMM2=new Set([0x70,0x71,0x72,0x73,0xa4,0xac,0xba,0xc2,0xc4,0xc5,0xc6]);

/* one instruction at b[i] -> {n, op, w16, mod, reg, rm, abs, base, index, scale, disp, imm} or null; op is 0x0fXX for the
   two-byte ones. abs: the operand is a plain [address]. base / index -1: none. */
function decode(b,i){
 const s=i;let w16=false;
 for(;i<b.length;i++){const c=b[i];if(c===0x66)w16=true;else if(!(c===0xf2||c===0xf3||c===0xf0||c===0x64||c===0x65||c===0x26||c===0x2e||c===0x36||c===0x3e))break;}
 if(i>=b.length||i-s>4)return null;
 let op=b[i++],modrm=false,imm=0;const wide=w16?2:4;
 if(op===0x0f){if(i>=b.length)return null;const c=b[i++];op=0x0f00|c;
  if(c>=0x80&&c<0x90)imm=4;else if(PLAIN2.has(c)||c>=0xc8&&c<0xd0);else{modrm=true;if(c===0x38)i++;else if(c===0x3a){i++;imm=1;}else if(IMM2.has(c))imm=1;}}
 else if(op<0x40){const k=op&7;if(k<4)modrm=true;else if(k===4)imm=1;else if(k===5)imm=wide;}
 else if(op<0x62);
 else if(op===0x68||op===0xa9||op>=0xb8&&op<0xc0)imm=wide;
 else if(op===0x6a||op===0xa8||op>=0x70&&op<0x80||op>=0xb0&&op<0xb8||op===0xcd||op===0xd4||op===0xd5||op>=0xe0&&op<0xe8||op===0xeb)imm=1;
 else if(op===0x9a||op===0xea)imm=6;
 else if(op>=0xa0&&op<0xa4||op===0xe8||op===0xe9)imm=4;
 else if(op===0xc2||op===0xca)imm=2;
 else if(op===0xc8)imm=3;
 else if(op>=0x84&&op<0x90||op>=0xd8&&op<0xe0||MODRM1.has(op)){modrm=true;
  if(op===0x69||op===0x81||op===0xc7)imm=wide;else if(op===0x6b||op===0x80||op===0x82||op===0x83||op===0xc0||op===0xc1||op===0xc6)imm=1;}
 const d={n:0,op,w16,mod:-1,reg:-1,rm:-1,abs:false,base:-1,index:-1,scale:1,disp:0,imm:0};
 if(modrm){if(i>=b.length)return null;const m=b[i++];d.mod=m>>6;d.reg=(m>>3)&7;d.rm=m&7;
  if(d.mod!==3){let width=d.mod===1?1:d.mod===2?4:0;d.base=d.rm;
   if(d.rm===4){if(i>=b.length)return null;const x=b[i++];d.base=x&7;d.index=(x>>3)&7;d.scale=1<<(x>>6);if(d.index===4)d.index=-1;}
   if(d.mod===0&&d.base===5){width=4;d.base=-1;d.abs=d.index<0;}
   if(i+width>b.length)return null;d.disp=width===1?b.readInt8(i):width===4?b.readUInt32LE(i)>>>0:0;i+=width;}
  if(op===0xf6&&d.reg<2)imm=1;else if(op===0xf7&&d.reg<2)imm=wide;}
 if(i+imm>b.length)return null;
 if(op>=0xa0&&op<0xa4){d.abs=true;d.disp=b.readUInt32LE(i);}
 else d.imm=imm===1?b.readInt8(i):imm===2?b.readUInt16LE(i):imm===4?b.readUInt32LE(i)>>>0:0;
 d.n=i+imm-s;return d;
}
/* the branch of an instruction at va -> {to, always, cond} or null (calls are not branches) */
function branch(d,va){
 if(d.op>=0x70&&d.op<0x80||d.op>=0xe0&&d.op<0xe4)return {to:(va+d.n+d.imm)>>>0,always:false};
 if(d.op>=0x0f80&&d.op<0x0f90)return {to:(va+d.n+d.imm)>>>0,always:false};
 if(d.op===0xeb||d.op===0xe9)return {to:(va+d.n+d.imm)>>>0,always:true};
 return null;
}
const isRet=d=>d.op===0xc2||d.op===0xc3;
/* the end of the routine at b[start] (va of b[0]): after the first ret / jmp that no forward branch goes past, or at the padding
   after a last call that does not return (a failed bounds check); -1 not a routine */
function routineEnd(b,va,start,limit){
 let far=start;
 for(let i=start;i<Math.min(b.length,start+limit);){const d=decode(b,i);if(!d)return -1;const j=branch(d,va+i),t=j?j.to-va:-1;
  if(d.op===0xcc&&i>far)return i;
  if(t>far&&t<start+limit)far=t;
  if((isRet(d)||j&&j.always||d.op===0xff&&d.reg===4)&&i>=far)return i+d.n;
  i+=d.n;}
 return -1;
}

/* values: [G] load; [A]*[B] mul; [A]*[B]+[C] pos; [A]-[B] sub; [A]-1 dec; [A]*3 tri; [A]*24+7 stride (a 24-bit row);
   ?*[G] scale and ?*[G]+[O] grid, where ? is the int an argument points at (c: which argument) or unknown (c 0); that int
   itself (at); the entry values of ecx and edx and the arguments on the stack (arg, a: 4 for the first) */
const V={load:1,mul:2,pos:3,sub:4,dec:5,tri:6,stride:7,scale:8,grid:9,at:10,ecx:11,edx:12,arg:13};
/* which argument a pointer is: its offset on the stack, 1 for ecx, 2 for edx */
const source=v=>v.k===V.arg?v.a:v.k===V.ecx?1:2;
const same=(a,b)=>a===b||a&&b&&a.k===b.k&&a.a===b.a&&a.b===b.b&&a.c===b.c;
const plus=(x,y)=>{if(!x||!y)return null;if(y.k!==V.load)[x,y]=[y,x];if(y.k!==V.load)return null;
 return x.k===V.mul?{k:V.pos,a:x.a,b:x.b,c:y.a}:x.k===V.scale?{k:V.grid,a:x.a,b:y.a,c:x.c}:null;};
const times=(x,y)=>{if(!x||x.k!==V.load&&y&&y.k===V.load)[x,y]=[y,x];if(!x||x.k!==V.load)return null;/* x is a global */
 return y&&y.k===V.load?{k:V.mul,a:Math.min(x.a,y.a),b:Math.max(x.a,y.a)}:{k:V.scale,a:x.a,c:y&&y.k===V.at?y.a:0};};

/* instructions that leave the flags alone (a compiler puts them between a test and its branch) */
const FLAGLESS=op=>op===0x8b||op===0x89||op===0x8a||op===0x88||op===0x8d||op===0xc7||op===0xc6||op>=0xa0&&op<0xa4||op>=0x50&&op<0x60||op>=0xb0&&op<0xc0||op===0x68||op===0x6a||op===0x90||op===0x0fb6||op===0x0fbe;

/* xchg and the two-byte instructions that write their r/m operand (bts btr btc shld shrd cmpxchg xadd) */
const TO_RM=new Set([0x86,0x87,0x0fa4,0x0fa5,0x0fab,0x0fac,0x0fad,0x0fb0,0x0fb1,0x0fb3,0x0fba,0x0fbb,0x0fc0,0x0fc1]);

/* on(event) for every value made, every byte read through a pointer, every test of a global against zero that a branch follows,
   and every global stored; events: {t:'value',at,v} {t:'byte',at,v} {t:'zero',at,g,to} {t:'store',at,next,g,v}.
   Returning true stops the pass. */
function flow(b,va,start,end,on){
 const framed=b[start]===0x55&&b[start+1]===0x8b&&b[start+2]===0xec;
 /* slots: what the routine keeps on its stack, by the distance from its return address; esp: how far below it esp is, -1 unknown
    (after a call, or an aligned stack). Both compilers' frames reach the same slots through ebp or esp. */
 let r=Array(8).fill(null),slots=new Map(),live=true,tested=0,esp=0;
 r[1]={k:V.ecx};r[2]={k:V.edx};
 const waiting=new Map();
 const carry=to=>{const old=waiting.get(to);if(!old){waiting.set(to,{r:r.slice(),slots:new Map(slots),esp});return;}
  if(old.esp<0)old.esp=esp;
  for(let k=0;k<8;k++)if(!same(old.r[k],r[k]))old.r[k]=null;for(const [k,v] of old.slots)if(!same(v,slots.get(k)))old.slots.delete(k);};
 for(let i=start;i<end;){
  const w=waiting.get(i);if(w){if(live)carry(i);r=w.r;slots=w.slots;esp=w.esp;waiting.delete(i);live=true;tested=0;}
  else if(!live){r=Array(8).fill(null);slots=new Map();live=true;tested=0;esp=-1;}
  const d=decode(b,i);if(!d)return false;
  const at=va+i,next=i+d.n,op=d.op,local=d.mod>=0&&d.mod<3&&d.index<0&&(framed&&d.base===5&&d.mod>0||d.base===4&&esp>=0),slot=local?(d.base===5?(d.disp|0)-4:(d.disp|0)-esp):0;
  /* the value of the r/m operand (32-bit) */
  const rm=()=>d.w16?null:d.mod===3?r[d.rm]:d.abs?{k:V.load,a:d.disp>>>0}:local?slots.get(slot)||(slot>=4&&!(slot&3)&&!slots.has(slot)?{k:V.arg,a:slot}:null):d.disp===0&&d.base>=0&&d.index<0&&r[d.base]&&r[d.base].k>=V.ecx?{k:V.at,a:source(r[d.base])}:null;
  let stop=false;const say=e=>{if(on(e))stop=true;};
  const set=(k,v)=>{r[k]=v||null;if(k===4)esp=-1;if(v&&v.k!==V.load&&v.k<V.at)say({t:'value',at,v});};
  const store=v=>{if(local)slots.set(slot,v||null);};
  const wasTested=tested;tested=FLAGLESS(op)?wasTested:0;
  const j=branch(d,at);
  if(j){if(wasTested&&(op===0x75||op===0x0f85))say({t:'zero',at,g:wasTested,to:j.to});
   const t=j.to-va;if(t>i&&t<end)carry(t);if(j.always)live=false;else tested=0;}
  else if(isRet(d)||op===0xff&&d.reg===4)live=false;
  else if(op===0xe8||op===0xff&&d.reg===2){r[0]=r[1]=r[2]=null;esp=-1;}
  else if(op===0x8b||op===0xa1){const k=op===0xa1?0:d.reg,v=op===0xa1?(d.w16?null:{k:V.load,a:d.disp>>>0}):rm();set(k,v);}
  else if(op===0x89||op===0xa3){const v=d.w16?null:r[op===0xa3?0:d.reg];
   if(d.abs)say({t:'store',at,next:va+next,g:d.disp>>>0,v});else if(d.mod===3)set(d.rm,v);else store(v);}
  else if(op===0x8d&&d.reg===4&&d.base===4&&d.index<0){if(esp>=0)esp-=d.disp|0;}/* also the padding lea esp,[esp] */
  else if(op===0x8d){const x=d.base>=0?r[d.base]:null,y=d.index>=0?r[d.index]:null;let v=null;
   if(x&&y&&d.scale===2&&d.disp===0&&x.k===V.load&&same(x,y))v={k:V.tri,a:x.a};
   else if(d.base<0&&y&&y.k===V.tri&&d.scale===8&&d.disp===7)v={k:V.stride,a:y.a};
   else if(x&&y&&d.scale===1&&d.disp===0)v=plus(x,y);
   else if(x&&d.index<0&&x.k===V.load&&d.disp===-1)v={k:V.dec,a:x.a};
   else if(x&&d.index<0&&d.disp===0)v=x;
   set(d.reg,v);}
  else if(op===0x0faf)set(d.reg,times(r[d.reg],rm()));
  else if(op===0x03)set(d.reg,plus(r[d.reg],rm()));
  else if(op===0x01){const v=plus(r[d.reg],rm());if(d.mod===3)set(d.rm,v);else store(v);}
  else if(op===0x2b){const x=r[d.reg],y=rm();set(d.reg,x&&y&&x.k===V.load&&y.k===V.load?{k:V.sub,a:x.a,b:y.a}:null);}
  else if(op===0x29&&d.mod===3){const x=r[d.rm],y=r[d.reg];set(d.rm,x&&y&&x.k===V.load&&y.k===V.load?{k:V.sub,a:x.a,b:y.a}:null);}
  else if(op>=0x48&&op<0x50){const x=r[op&7];set(op&7,x&&x.k===V.load?{k:V.dec,a:x.a}:null);}
  else if(op===0x8a||op===0x0fb6||op===0x0fbe){if(d.mod<3&&d.base>=0&&d.index<0&&r[d.base]&&r[d.base].k>=V.ecx)say({t:'byte',at,v:r[d.base]});set(op===0x8a?d.reg&3:d.reg,null);}
  else if(op===0x39||op===0x3b){const x=rm(),y=r[d.reg];/* against a register: the compilers keep zero in one */
   if(x&&x.k===V.load&&!y)tested=x.a;else if(y&&y.k===V.load&&!x)tested=y.a;}
  else if(op===0x83&&d.reg===7){const x=rm();if(x&&x.k===V.load&&d.imm===0)tested=x.a;}
  else if(op===0x85){const x=rm();if(x&&d.mod===3&&d.reg===d.rm&&x.k===V.load)tested=x.a;}
  else if(op===0x81&&d.reg===7||op===0x80&&d.reg===7||op===0x38||op===0x3a||op===0x3c||op===0x3d||op===0x84||op===0xa8||op===0xa9||(op===0xf6||op===0xf7)&&d.reg<2);
  else if(op===0x90);
  else if(op===0x68||op===0x6a||op>=0x50&&op<0x58||op===0xff&&d.reg===6){if(esp>=0){esp+=4;slots.set(-esp,op>=0x50&&op<0x58?r[op&7]:null);}if(op===0xff)tested=wasTested;}
  else if((op===0x81||op===0x83)&&d.mod===3&&d.rm===4&&(d.reg===5||d.reg===0||d.reg===4)){if(esp>=0)esp=d.reg===4?-1:esp+(d.reg===5?d.imm:-d.imm);}
  else{
   /* everything else only ends values: the registers it can write */
   if(op>=0x58&&op<0x60){if(esp>=0)esp-=4;set(op&7,null);}
   else if(op>=0x40&&op<0x48)set(op&7,null);
   else if(op>=0xb0&&op<0xc0)set(op>=0xb8?op&7:op&3,null);
   else if(op===0x99)r[2]=null;
   else if(op===0x98)r[0]=null;
   else if(op===0xae){if(r[7]&&r[7].k>=V.ecx)say({t:'byte',at,v:r[7]});r[0]=r[1]=r[7]=null;}
   else if(op>=0xa4&&op<0xb0){r[0]=r[1]=r[6]=r[7]=null;}
   else if(op===0x61||op===0xc9||op===0x0fa2){r=Array(8).fill(null);slots=new Map();esp=-1;}
   else if((op===0xf6||op===0xf7)&&d.reg>=4)r[0]=r[2]=null;
   else if(op>=0xd8&&op<0xe0){if(op===0xdf)r[0]=null;}
   else if(d.mod>=0){const eight=op<0x40?!(op&1):op===0x80||op===0x86||op===0x88||op===0xc0||op===0xc6||op===0xd0||op===0xd2||op===0xf6||op===0xfe||op>=0x0f90&&op<0x0fa0;
    /* which operand it writes: the register one for op r,r/m and most two-byte ones, both for xchg */
    const toReg=op<0x40?(op&7)>1:op===0x69||op===0x6b||op===0x86||op===0x87||op>=0x0f00&&!(op>=0x0f90&&op<0x0fa0),toRm=!toReg||TO_RM.has(op);
    if(toRm){if(d.mod===3)set(eight?d.rm&3:d.rm,null);else store(null);}
    if(toReg)set(eight&&op<0x100?d.reg&3:d.reg,null);}
   else if(op<0x40&&((op&7)===4||(op&7)===5))r[0]=null;
  }
  if(stop)return true;
  i=next;
 }
 return true;
}
/* an inline hook of `size` bytes fits at b[at]: whole instructions of the routine, no branch of it lands inside them */
function hookable(b,va,start,end,at,size=5){
 let covered=0;for(let i=at;covered<size;){const d=decode(b,i);if(!d||i+d.n>end)return false;covered+=d.n;i+=d.n;}
 let seen=false;
 for(let i=start;i<end;){const d=decode(b,i);if(!d)return false;if(i===at)seen=true;const j=branch(d,va+i),t=j?j.to-va:-1;if(t>at&&t<at+covered)return false;i+=d.n;}
 return seen;
}
module.exports={decode,branch,isRet,routineEnd,flow,hookable,source,V};
