// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* YU-RIS message write-back signature (docs/engine-yuris-embed.md). The reference for the native matcher in
   native/megulithook/YurisMessageSig.h: both must find the same two instruction handlers and the same fields in the same
   bytes (validation/engine-sig-yuris-message.test.cjs runs this one on the fixture snippets and on the exes on this PC).

   The engine keeps one handler per YSTB instruction, stored with  mov dword [table+4*op], <handler>  (c7 05 addr imm32).
     WORD        push ..; sub esp, n; mov eax, <op>; call <evaluate arguments>; movsx eax, al; test eax, eax; jne <fail>
                 tail: mov L, [lenGlobal]; mov edx, [ctxGlobal]; mov eax, [edx+lenOff]; lea ecx, [eax+L-1]
                       cmp ecx, 0x1ffe; jge <too long>
                       mov S, [scriptGlobal]; mov S, [S+resOff]; add S, [offGlobal]
                       mov edx, [edx+textOff]; add edx, eax; push L; push S; push edx; call [memcpy]; add esp, 0xc
     RETURNCODE  mov c, [ctx+countOff]; lea n, [c+1]; mov [ctx+countOff], n; mov s, [ctx+sizesOff]; mov byte [c+s], 'E'
                 mov r, [scriptGlobal]; mov byte [r+9], 1; mov eax, -1; pop; ret
   A build is taken only with exactly one of each, both handlers of that table, sharing the message context global. */
const {textOf}=require('./yuris-draw.cjs');
const CMP=Buffer.from([0x81,0xf9,0xfe,0x1f,0x00,0x00,0x0f,0x8d]);

/* every address inside the code the code itself stores as a 32-bit immediate into an absolute address */
function handlers(code,va){const set=new Set();
 for(let i=code.indexOf(0xc7);i>=0&&i+10<=code.length;i=code.indexOf(0xc7,i+1)){if(code[i+1]!==0x05)continue;const v=code.readUInt32LE(i+6);if(v>=va&&v<va+code.length)set.add(v);}
 return set;}
function entryBefore(code,va,table,site,span){for(let back=0;back<span&&back<=site;back++){const at=site-back;if(code[at]>=0x50&&code[at]<=0x57&&table.has(va+at))return at;}return -1;}

function word(code,va,table,i){
 if(i<0x40||i+0x40>code.length)return null;
 if(code[i-0x13]!==0x8b||(code[i-0x12]&0xc7)!==0x05)return null;
 const lenReg=(code[i-0x12]>>3)&7;
 if(code[i-0xd]!==0x8b||code[i-0xc]!==0x15||code[i-7]!==0x8b||code[i-6]!==0x42)return null;
 if(code[i-4]!==0x8d||code[i-3]!==0x4c||code[i-2]!==(lenReg<<3)||code[i-1]!==0xff)return null;
 let p=i+12;
 if(code[p]!==0x8b||(code[p+1]&0xc7)!==0x05)return null;
 const srcReg=(code[p+1]>>3)&7,scriptGlobal=code.readUInt32LE(p+2);p+=6;
 if(code[p]!==0x8b||((code[p+1]>>3)&7)!==srcReg||(code[p+1]&7)!==srcReg)return null;
 let resOff;
 if(code[p+1]>>6===2){resOff=code.readUInt32LE(p+2);p+=6;}else if(code[p+1]>>6===1){resOff=code[p+2];p+=3;}else return null;
 if(code[p]!==0x03||code[p+1]!==(0x05|srcReg<<3))return null;
 const offGlobal=code.readUInt32LE(p+2);p+=6;
 if(code[p]!==0x8b||code[p+1]!==0x52||code[p+3]!==0x03||code[p+4]!==0xd0)return null;
 const textOff=code[p+2];p+=5;
 if(code[p]!==0x50+lenReg||code[p+1]!==0x50+srcReg||code[p+2]!==0x52||code[p+3]!==0xff||code[p+4]!==0x15)return null;
 if(code[p+9]!==0x83||code[p+10]!==0xc4||code[p+11]!==0x0c)return null;
 const tail=i-0x13;
 if(code[tail-21]!==0xb8||code[tail-16]!==0xe8||code[tail-11]!==0x0f||code[tail-10]!==0xbe||code[tail-9]!==0xc0||code[tail-8]!==0x85||code[tail-7]!==0xc0||code[tail-6]!==0x0f||code[tail-5]!==0x85)return null;
 const entry=entryBefore(code,va,table,tail-22,12);if(entry<0)return null;
 let q=entry,sub=false;
 while(q<tail-21){if(code[q]>=0x50&&code[q]<=0x57)q++;else if(code[q]===0x83&&code[q+1]===0xec&&!sub){q+=3;sub=true;}else return null;}
 if(q!==tail-21)return null;
 return {wordEntry:va+entry,wordTail:va+tail,prologue:tail-21-entry,op:code.readUInt32LE(tail-20),lenGlobal:code.readUInt32LE(i-0x11),ctxGlobal:code.readUInt32LE(i-0xb),
  lenOff:code[i-5],scriptGlobal,resOff,offGlobal,textOff};
}
function ret(code,va,table,i){
 if(i+40>code.length)return null;
 if(code[i]!==0x8b||code[i+3]!==0x8d||code[i+5]!==0x01||code[i+6]!==0x89||code[i+9]!==0x8b)return null;
 if(code[i+2]!==code[i+8]||code[i+12]!==0xc6||code[i+13]!==0x04||(code[i+14]!==0x01&&code[i+14]!==0x02)||code[i+15]!==0x45)return null;
 let p=i+16;
 if(code[p]===0x8b&&code[p+1]===0x35&&code[p+6]===0xc6&&code[p+7]===0x46&&code[p+8]===0x09&&code[p+9]===0x01)p+=10;
 else if(code[p]===0xa1&&code[p+5]===0x88&&code[p+6]===0x48&&code[p+7]===0x09)p+=8;
 else return null;
 if(code[p]!==0xb8||code.readUInt32LE(p+1)!==0xffffffff||code[p+5]<0x58||code[p+5]>0x5f||code[p+6]!==0xc3)return null;
 const entry=entryBefore(code,va,table,i,0x100);if(entry<0)return null;
 return {returnEntry:va+entry,countOff:code[i+2],sizesOff:code[i+11],store:i};
}
/* code: Buffer of the code section, va: its virtual address. {hit, words, returns}: hit is null unless there is exactly one of each */
function find(code,va){
 const table=handlers(code,va),words=[],returns=[];
 for(let i=code.indexOf(CMP,0x40);i>=0;i=code.indexOf(CMP,i+1)){const w=word(code,va,table,i);if(w)words.push(w);}
 for(let i=0x40;i+0x40<code.length;i++)if(code[i]===0x8b&&code[i+3]===0x8d&&code[i+15]===0x45){const r=ret(code,va,table,i);if(r)returns.push(r);}
 let hit=null;
 if(words.length===1&&returns.length===1){const w=words[0],r=returns[0],g=Buffer.alloc(4);g.writeUInt32LE(w.ctxGlobal);
  const at=code.indexOf(g,r.returnEntry-va);
  if(at>=0&&at+4<=r.store)hit={...w,returnEntry:r.returnEntry,countOff:r.countOff,sizesOff:r.sizesOff};}
 return {hit,words:words.length,returns:returns.length};
}
/* The call instruction (GOSUB) and its evaluated arguments: where the script hands a choice its option texts
   (GOSUB #="ES.SEL.SET" PSTR1="…" PSTR2="…"). After the handler's preamble
     push ..; sub esp, n; mov eax, <op>; call <evaluate arguments>; movsx eax, al; test eax, eax; jne <fail>      <- after
   one byte per parameter id says which evaluated value it got: T holds id 0 (the label) and the integers 1..N, T+N the floats,
   T+2N the strings (N = 10, or 16 from 0.5xx on); a string value is valueTable[that byte]:
     movzx r, byte [i+T] … movzx r, byte [i+T+N] … movzx r, byte [i+T+2N] … mov r, [r*4+valueTable]; call <copy string>
   RETURN reads the same tables one id lower (no label). Exactly these two handlers are wanted; the higher one is the call. */
/* The same optional integer reader as YurisCallSig::Integers. */
function integers(code,at,to,strings){
 const sib=0xc5|(code[at+2]&0x38);let table=0;
 for(let i=at+7;i+14<=to&&i<at+0x40;i++){
  if(code[i]!==0x8b||(code[i+1]&0xc7)!==4||code[i+2]!==sib||code[i+7]!==0x8b||(code[i+8]&0xc7)!==4||code[i+9]!==sib)continue;
  const lo=code.readUInt32LE(i+3);
  if(!lo||strings-lo<8*32||strings-lo>0x4000||code.readUInt32LE(i+10)!==lo+4)continue;
  if(table&&table!==lo)return 0;
  table=lo;
 }
 return table;
}
function callTables(code,from,to){
 const seen=[];
 for(let i=from;i+7<=to&&seen.length<96;i++)if(code[i]===0x0f&&code[i+1]===0xb6&&(code[i+2]&0xc0)===0x80&&(code[i+2]&7)!==4)seen.push({disp:code.readUInt32LE(i+3),at:i});
 const has=d=>seen.some(s=>s.disp===d);
 for(const a of seen)for(const n of [10,16]){const d=a.disp;if(!has(d+n)||!has(d+2*n))continue;
  for(const s of seen){if(s.disp!==d+2*n)continue;
   for(let i=s.at;i+8<=to&&i<s.at+0x60;i++)if(code[i]===0x8b&&(code[i+1]&0xc7)===0x04&&(code[i+2]&0xc7)===0x85&&code[i+7]===0xe8){
     const valueTable=code.readUInt32LE(i+3);
     const tables=new Set(seen.filter(v=>v.disp===d).map(v=>integers(code,v.at,to,valueTable)).filter(Boolean));
     return {typeTable:d,params:n,valueTable,intTable:tables.size===1?[...tables][0]:0};
    }
   }
  }
 return null;
}
function callHandler(code,va,entry,span){
 let q=entry,sub=false;
 while(q+21<code.length&&q<entry+12){if(code[q]>=0x50&&code[q]<=0x57)q++;else if(code[q]===0x83&&code[q+1]===0xec&&!sub){q+=3;sub=true;}else break;}
 if(q+21>=code.length||code[q]!==0xb8||code[q+5]!==0xe8||code[q+10]!==0x0f||code[q+11]!==0xbe||code[q+12]!==0xc0||code[q+13]!==0x85||code[q+14]!==0xc0||code[q+15]!==0x0f||code[q+16]!==0x85)return null;
 const t=callTables(code,q+21,Math.min(code.length,entry+span));
 return t&&{entry:va+entry,after:va+q+21,op:code.readUInt32LE(q+1),...t};
}
/* {hit, found}: hit is the call instruction's handler, null unless exactly two handlers read the tables one id apart */
function findCall(code,va){
 const hits=[];
 for(const v of handlers(code,va)){const h=callHandler(code,va,v-va,0x400);if(h)hits.push(h);}
 let hit=null;const all=hits.slice();
 if(hits.length===2&&hits[0].valueTable===hits[1].valueTable&&hits[0].params===hits[1].params){
  const [ret,call]=hits.sort((a,b)=>a.typeTable-b.typeTable);if(call.typeTable===ret.typeTable+1)hit={...call,intTable:call.intTable===ret.intTable?call.intTable:0};}
 return {hit,found:hits.length,all};
}
function scanFile(file){const t=textOf(require('node:fs').readFileSync(file));return {base:t.base,...find(t.code,t.va),call:findCall(t.code,t.va)};}
const hex=o=>o&&Object.fromEntries(Object.entries(o).map(([k,v])=>[k,k==='prologue'||k==='params'?v:'0x'+v.toString(16)]));

module.exports={find,findCall,scanFile,handlers,hex};
if(require.main===module)for(const f of process.argv.slice(2)){try{const r=scanFile(f);console.log(JSON.stringify({file:f,words:r.words,returns:r.returns,hit:hex(r.hit),call:hex(r.call.hit),callHandlers:r.call.found}));}catch(e){console.log(JSON.stringify({file:f,error:e.message}));}}
