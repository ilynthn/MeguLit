// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* CMVS (Purple software), x86: which script command hands a text to the engine's two text functions.

   The script VM calls its system commands through one jump table (command number - 0x2000). Three of them put text into
   a window (services/original-engines/cmvs-bytecode.cjs reads the same numbers from the scripts):
     0x2152  the line of a message window, typed out          -> typed draw
     0x2154  a row drawn at once into a message window: the speaker's name  -> immediate draw
     0x210a / 0x210b  a row on a script text object (choice labels, system pages), typed / at once
   A call of a text function is given the role of the commands whose handler reaches it, directly or through one wrapper.
   Mirrors native/megulithook/CmvsMessageSig.h; no fixed image address. */
const fs=require('node:fs');
const BODY=0x2152,NAME=0x2154,OBJECT=[0x210a,0x210b],ROLE={none:0,body:1,name:2,object:3,other:4};
/* image: bytes of the mapped image (index = RVA); base: the address the code's absolute operands use; lo/hi: RVA range of the code */
function view(image,base,lo,hi){
 const inCode=rva=>rva>=lo&&rva<hi;
 /* a function starts on a 16-byte boundary after padding or a return */
 const isStart=a=>a%16===0&&a>=lo+3&&a<hi&&(image[a-1]===0xcc||image[a-1]===0xc3||image[a-3]===0xc2&&image[a-1]===0);
 const enclosing=x=>{for(let a=x-x%16,n=0;a>=lo&&n<0x200;a-=16,n++)if(isStart(a))return a;return 0;};
 const end=f=>{for(let a=f+16,n=0;a<hi&&n<0x200;a+=16,n++)if(isStart(a))return a;return Math.min(hi,f+0x2000);};
 const callAt=p=>p+5<=hi&&image[p]===0xe8?(p+5+image.readInt32LE(p+1))>>>0:0;
 const calls=(f,target)=>{for(let p=f,e=end(f);p+5<=e;p++)if(callAt(p)===target)return true;return false;};
 return {inCode,isStart,enclosing,end,callAt,calls};
}
/* movzx eax,word[ebp+8] … cmp eax,N; ja …; jmp [eax*4+table] */
function dispatcher(image,base,lo,hi){
 const found=[];
 for(let p=lo;p+24<=hi;p++){
  if(image[p]!==0x0f||image[p+1]!==0xb7||image[p+2]!==0x45||image[p+3]!==0x08)continue;
  for(let q=p+4;q<p+10;q++){
   if(image[q]!==0x3d)continue;
   const last=image.readUInt32LE(q+1);if(last<0x15c||last>0x7ff)continue;
   const ja=image[q+5]===0x77?q+7:image[q+5]===0x0f&&image[q+6]===0x87?q+11:0;
   if(!ja||image[ja]!==0xff||image[ja+1]!==0x24||image[ja+2]!==0x85)continue;
   const table=image.readUInt32LE(ja+3)-base;
   if(table>0&&table+(last+1)*4<=image.length)found.push({table,count:last+1});
  }
 }
 return found.length===1?found[0]:null;
}
function build(image,base,lo,hi,typed,immediate){
 const V=view(image,base,lo,hi),D=dispatcher(image,base,lo,hi);
 if(!D)return {ok:false,why:'dispatcher'};
 /* the table entry of a command is a stub 「call handler; …; ret 4」 */
 const handlers=new Map();
 for(let i=0;i<D.count;i++){
  const stub=image.readUInt32LE(D.table+i*4)-base;if(!V.inCode(stub))continue;
  const h=V.callAt(stub);if(!h||!V.inCode(h))continue;
  if(!handlers.has(h))handlers.set(h,[]);handlers.get(h).push(0x2000+i);
 }
 const sites=[];
 [typed,immediate].forEach((target,draw)=>{
  for(let p=lo;p+5<=hi;p++){
   if(V.callAt(p)!==target)continue;
   const f=V.enclosing(p),commands=[];
   for(const [h,list] of handlers)if(h===f||f&&V.calls(h,f))commands.push(...list);
   commands.sort((a,b)=>a-b);
   const role=commands.includes(BODY)?ROLE.body:commands.length===1&&commands[0]===NAME?ROLE.name:
    commands.length&&commands.every(c=>OBJECT.includes(c))?ROLE.object:commands.length?ROLE.other:ROLE.none;
   sites.push({ret:p+5,draw,role,commands,index:role===ROLE.object?indexRegister(image,p):-1});
  }
 });
 const ok=sites.some(s=>s.role===ROLE.body&&s.draw===0)&&sites.some(s=>s.role===ROLE.name&&s.draw===1);
 return {ok,why:ok?'':'roles',table:D.table,count:D.count,sites};
}
/* 「mov ecx,[base+index*4+disp32]; test ecx,ecx; je …; push …; call」: the register that holds the object's index at the call */
function indexRegister(image,call){
 for(let p=call-7;p>=call-24;p--){
  if(image[p]!==0x8b||image[p+1]!==0x8c||(image[p+2]>>6)!==2)continue;
  const index=(image[p+2]>>3)&7;if(index===4)continue;
  let q=p+7,plain=true;
  while(q<call&&plain){const b=image[q];if(b===0x85&&image[q+1]===0xc9)q+=2;else if(b===0x74||b===0x6a)q+=2;else if(b>=0x50&&b<=0x57)q+=1;else plain=false;}
  if(plain&&q===call)return index;
 }
 return -1;
}
/* the file as it is mapped: index = RVA */
function mapped(file){
 const {pe}=require('./draw-sites.cjs'),bytes=fs.readFileSync(file),P=pe(bytes);
 const size=Math.max(...P.secs.map(s=>s.rva+Math.max(s.vsize,s.raw))),image=Buffer.alloc(size);
 for(const s of P.secs)bytes.copy(image,s.rva,s.ptr,s.ptr+Math.min(s.raw,s.vsize||s.raw));
 const code=P.secs.find(s=>s.ch&0x20000000);
 return {image,base:P.base,lo:code.rva,hi:code.rva+Math.min(code.raw,code.vsize||code.raw)};
}
/* the two text functions, as LunaHook's CMVS engine finds them: the scenario pattern and the history pattern, each inside one function */
const TYPED=Buffer.from('b8cdccccccf7e1c1ea02d1e92bca','hex'),IMMEDIATE=Buffer.from('b8cdccccccf7e1d1e9c1ea022bca','hex');
function textFunctions(image,base,lo,hi){
 const V=view(image,base,lo,hi),one=pattern=>{const at=image.indexOf(pattern,lo);if(at<0||at>=hi||image.indexOf(pattern,at+1)>=0&&image.indexOf(pattern,at+1)<hi)return 0;return V.enclosing(at);};
 return {typed:one(TYPED),immediate:one(IMMEDIATE)};
}
function scanFile(file){
 const M=mapped(file),T=textFunctions(M.image,M.base,M.lo,M.hi);
 if(!T.typed||!T.immediate)return {ok:false,why:'text functions',...T};
 return {...T,base:M.base,...build(M.image,M.base,M.lo,M.hi,T.typed,T.immediate)};
}
module.exports={build,dispatcher,indexRegister,textFunctions,mapped,scanFile,view,ROLE,BODY,NAME,OBJECT};
if(require.main===module)for(const f of process.argv.slice(2))console.log(JSON.stringify({file:f,...scanFile(f)},(k,v)=>k==='commands'?v.map(c=>'0x'+c.toString(16)):v,1));
