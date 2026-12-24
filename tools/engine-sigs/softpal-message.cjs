// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Softpal ADV (the game's own program, e.g. LeyLine.exe), x86: which call of the host text routine draws the speaker's name
   and which draws the line.

   SCRIPT.SRC calls engine functions by (category, index) (services/original-engines/softpal.cjs reads the same numbers: a
   message is 「17 00 01 00  <index> 00 02 00」 = category 2, index 0x02 / 0x0f-0x14, with the text and the name as arguments).
   The interpreter looks a category up in one directory of function tables. The handler of (2, 2) draws the message: it hands
   the name to one function and the text to the next, and each of them calls the host text routine (the one LunaHook's Pal
   hook sits on: arg2 = the text) once. So the first function the handler calls that reaches the text routine is the name's,
   the second is the line's.
   Mirrors native/megulithook/PalMessageSig.h; no fixed image address. */
const fs=require('node:fs');
const CATEGORY=2,INDEX=2;
function view(image,lo,hi){
 const inCode=rva=>rva>=lo&&rva<hi;
 /* a function starts on a 16-byte boundary after int3 padding, or right after 「pop ebp; ret」. A single 0xcc there may be the end of an
    instruction's operand: it is padding when what stands before it leaves the function (ret, ret n, jmp, a call that does not return) */
 const padding=a=>{const b=n=>a-n>=lo?image[a-n]:-1;return b(1)===0xcc&&(b(2)===0xcc||b(2)===0xc3||b(4)===0xc2||b(3)===0xeb||b(6)===0xe9||b(6)===0xe8||b(3)===0xff&&(b(2)&0xf8)===0xe0);};
 const isStart=a=>a%16===0&&a>=lo+2&&a<hi&&(padding(a)||image[a-2]===0x5d&&image[a-1]===0xc3);
 const end=f=>{for(let a=f+16,n=0;a<hi&&n<0x100;a+=16,n++)if(isStart(a))return a;return Math.min(hi,f+0x1000);};
 const callAt=p=>p+5<=hi&&image[p]===0xe8?(p+5+image.readInt32LE(p+1))>>>0:0;
 return {inCode,isStart,end,callAt};
}
/* mov r,[r*4+directory] … mov eax,[r+r*4]; call eax   (the later generation: … pop ebp; jmp eax) */
function directory(image,base,lo,hi){
 const found=[];
 for(let p=lo;p+0x30<=hi;p++){
  if(image[p]!==0x8b||(image[p+1]&0xc7)!==0x04||(image[p+2]&0xc7)!==0x85)continue;
  const dir=image.readUInt32LE(p+3)-base;if(!(dir>0&&dir+(CATEGORY+1)*4<=image.length))continue;
  let call=false;for(let q=p+7;q<p+0x2c&&!call;q++)call=image[q]===0x8b&&image[q+1]===0x04&&(image[q+3]===0xff&&image[q+4]===0xd0||image[q+3]===0x5d&&image[q+4]===0xff&&image[q+5]===0xe0);
  if(call)found.push(dir);
 }
 return found.length===1?found[0]:null;
}
/* image: bytes of the mapped image (index = RVA); base: the address absolute operands use; lo/hi: RVA range of the code;
   text: RVA of the host text routine */
function build(image,base,lo,hi,text){
 const V=view(image,lo,hi),dir=directory(image,base,lo,hi);
 if(dir===null)return {ok:false,why:'directory'};
 const table=image.readUInt32LE(dir+CATEGORY*4)-base;
 if(!(table>0&&table+(INDEX+1)*4<=image.length))return {ok:false,why:'message table'};
 const handler=image.readUInt32LE(table+INDEX*4)-base;
 if(!V.inCode(handler)||!V.isStart(handler))return {ok:false,why:'message handler'};
 /* the functions the handler calls, in order, that call the text routine themselves */
 const drawers=[];
 for(let p=handler,e=V.end(handler);p+5<=e;p++){
  const f=V.callAt(p);if(!f||!V.inCode(f)||!V.isStart(f)||drawers.some(d=>d.fn===f))continue;
  const sites=[];for(let q=f,fe=V.end(f);q+5<=fe;q++)if(V.callAt(q)===text)sites.push(q);
  if(sites.length)drawers.push({fn:f,sites});
 }
 if(drawers.length<2||drawers[0].sites.length!==1||drawers[1].sites.length!==1)return {ok:false,why:'name and line',dir,table,handler};
 return {ok:true,why:'',dir,table,handler,nameFn:drawers[0].fn,lineFn:drawers[1].fn,name:drawers[0].sites[0]+5,line:drawers[1].sites[0]+5};
}
/* the file as it is mapped: index = RVA */
function mapped(file){
 const {pe}=require('./draw-sites.cjs'),bytes=fs.readFileSync(file),P=pe(bytes);
 const size=Math.max(...P.secs.map(s=>s.rva+Math.max(s.vsize,s.raw))),image=Buffer.alloc(size);
 for(const s of P.secs)bytes.copy(image,s.rva,s.ptr,s.ptr+Math.min(s.raw,s.vsize||s.raw));
 const code=P.secs.find(s=>s.ch&0x20000000);
 return {image,base:P.base,lo:code.rva,hi:code.rva+Math.min(code.raw,code.vsize||code.raw)};
}
/* the host text routine, as LunaHook's Pal engine finds it: one function with this prologue, the text its second argument on the stack
   (InsertNewPal1Hook), or the one that looks for a leading 「<br>」, the text in edx (redcheris) */
const ROUTINE=[0x55,0x8b,0xec,0x83,0xec,0x78,0xa1,-1,-1,-1,-1,0x33,0xc5,0x89,0x45,0xf8];
const LEADING_BREAK=Buffer.from('8b063d3c62723e7510','hex');
function textRoutine(image,lo,hi){
 const hits=[];for(let p=lo;p+ROUTINE.length<=hi;p++)if(ROUTINE.every((b,i)=>b<0||image[p+i]===b))hits.push(p);
 if(hits.length===1)return hits[0];
 const at=image.indexOf(LEADING_BREAK,lo),V=view(image,lo,hi);
 if(hits.length||at<0||at>=hi||image.subarray(0,hi).indexOf(LEADING_BREAK,at+1)>=0)return 0;
 for(let a=at-at%16,n=0;a>=lo&&n<0x200;a-=16,n++)if(V.isStart(a))return a;
 return 0;
}
function scanFile(file){
 const M=mapped(file),text=textRoutine(M.image,M.lo,M.hi);
 if(!text)return {ok:false,why:'text routine'};
 return {text,base:M.base,...build(M.image,M.base,M.lo,M.hi,text)};
}
module.exports={build,directory,textRoutine,LEADING_BREAK,mapped,scanFile,view,CATEGORY,INDEX};
if(require.main===module)for(const f of process.argv.slice(2))console.log(JSON.stringify({file:f,...scanFile(f)},(k,v)=>typeof v==='number'&&k!=='base'?'0x'+v.toString(16):v));
