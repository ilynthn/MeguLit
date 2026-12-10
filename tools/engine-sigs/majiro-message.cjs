// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Old Majiro (cdecl string draw, tools/engine-sigs/majiro-draw.cjs), x86: where the script's message reaches the screen.

   The interpreter reads 16-bit opcodes (services/original-engines/majiro.cjs reads the same numbers from the .mjo files):
     0x840 text   appends a fragment to the message buffer
     0x841 proc   records the whole message in the backlog, then draws it one character at a time: speaker, 「, line, 」
     0x842 ctrl   page / wait / line break
   The opcodes from 0x836 on go through one jump table. The entry of 0x841 is 「push 2; call proc」, and inside proc the call
   of the string draw that follows the check for 「 (push 0x8175) is the one that puts the message's characters on the page.
   Both the text opcode and proc read the message slot through one global (mov esi,[slot]): proc's first such load names it.
   A game whose scripts draw the message themselves (STARLESS 体験版: a text syscall, rows of the message one call each) reaches
   the string draw from elsewhere; those pieces are told by being part of the message proc took (native/megulithook/MajiroMessage.h).
   Mirrors native/megulithook/MajiroMessageSig.h; no fixed image address. */
const fs=require('node:fs');
const FIRST=0x836,TEXT=0x840,PROC=0x841,REACH=0x2000,BRACKET=Buffer.from('6875810000','hex');
/* image: bytes of the mapped image (index = RVA); base: the address absolute operands use; lo/hi: RVA range of the code;
   draw: RVA of the string draw */
function build(image,base,lo,hi,draw){
 const inCode=rva=>rva>=lo&&rva<hi,callAt=p=>p+5<=hi&&image[p]===0xe8?(p+5+image.readInt32LE(p+1))>>>0:0;
 /* lea r,[eax-0x836]; cmp r,N; ja …; jmp [r*4+table] */
 const tables=[];
 for(let p=lo;p+22<=hi;p++){
  if(image[p]!==0x8d||(image[p+1]&0xc7)!==0x80||image.readUInt32LE(p+2)!==(0x100000000-FIRST))continue;
  const r=(image[p+1]>>3)&7;
  if(image[p+6]!==0x83||image[p+7]!==(0xf8|r)||image[p+8]<PROC-FIRST||image[p+9]!==0x0f||image[p+10]!==0x87)continue;
  if(image[p+15]!==0xff||image[p+16]!==0x24||image[p+17]!==(0x85|r<<3))continue;
  const table=image.readUInt32LE(p+18)-base;
  if(table>0&&table+(image[p+8]+1)*4<=image.length)tables.push(table);
 }
 if(tables.length!==1)return {ok:false,why:'opcode table'};
 const table=tables[0],entry=op=>image.readUInt32LE(table+(op-FIRST)*4)-base;
 const procCase=entry(PROC),textCase=entry(TEXT);
 if(!inCode(procCase)||!inCode(textCase)||image[procCase]!==0x6a||image[procCase+1]!==2)return {ok:false,why:'proc case'};
 const proc=callAt(procCase+2),text=callAt(textCase);
 if(!inCode(proc)||!inCode(text))return {ok:false,why:'proc case'};
 const sites=[];
 for(let p=proc;p+5<=Math.min(hi,proc+REACH);p++){
  if(callAt(p)!==draw)continue;
  const from=Math.max(proc,p-0x80),at=image.subarray(from,p).indexOf(BRACKET);
  if(at>=0)sites.push(p);
 }
 if(sites.length!==1)return {ok:false,why:'message draw',table,proc,text};
 /* the message slot: proc's first 「mov esi,[abs]」 in its head, which the text opcode's handler reads too */
 let slot=0;for(let p=proc;p+6<=proc+0x20;p++)if(image[p]===0x8b&&image[p+1]===0x35){slot=image.readUInt32LE(p+2);break;}
 let shared=false;for(let p=text;p+6<=Math.min(hi,text+0x80)&&slot;p++)if(image[p]===0x8b&&image[p+1]===0x35&&image.readUInt32LE(p+2)===slot)shared=true;
 if(!slot||!shared||slot-base>=image.length)return {ok:false,why:'message slot',table,proc,text};
 return {ok:true,why:'',table,proc,text,site:sites[0],ret:sites[0]+5,slot:slot-base};
}
/* the file as it is mapped: index = RVA */
function mapped(file){
 const {pe}=require('./draw-sites.cjs'),bytes=fs.readFileSync(file),P=pe(bytes);
 const size=Math.max(...P.secs.map(s=>s.rva+Math.max(s.vsize,s.raw))),image=Buffer.alloc(size);
 for(const s of P.secs)bytes.copy(image,s.rva,s.ptr,s.ptr+Math.min(s.raw,s.vsize||s.raw));
 const code=P.secs.find(s=>s.ch&0x20000000);
 return {image,base:P.base,lo:code.rva,hi:code.rva+Math.min(code.raw,code.vsize||code.raw)};
}
function scanFile(file){
 const M=mapped(file),draws=require('./majiro-draw.cjs').find(M.image.subarray(M.lo,M.hi));
 if(draws.length!==1)return {ok:false,why:'string draw'};
 const draw=M.lo+draws[0].offset;
 return {draw,base:M.base,...build(M.image,M.base,M.lo,M.hi,draw)};
}
/* what the engine draws for a piece MeguLit hides: every character becomes a blank of the same width (CP932, same length) */
function blank(piece){
 const out=Buffer.alloc(piece.length);let any=false;
 for(let i=0;i<piece.length;){
  const c=piece[i];
  if(c>=0x81&&c<=0x9f||c>=0xe0&&c<=0xfc){if(i+1>=piece.length)return null;any=any||c!==0x81||piece[i+1]!==0x40;out[i]=0x81;out[i+1]=0x40;i+=2;}
  else if(c<0x20){out[i]=c;i++;}
  else{any=any||c!==0x20;out[i]=0x20;i++;}
 }
 return any?out:null;
}
module.exports={build,mapped,scanFile,blank,FIRST,TEXT,PROC};
if(require.main===module)for(const f of process.argv.slice(2))console.log(JSON.stringify({file:f,...scanFile(f)},(k,v)=>typeof v==='number'&&k!=='base'?'0x'+v.toString(16):v));
