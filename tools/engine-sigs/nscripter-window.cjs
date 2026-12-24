// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* NScripter (nscr.exe): whether its text window is on screen, from the two globals the interpreter keeps itself. The reference for
   native/megulithook/NScripterWindow.h (same algorithm, docs/engine-nscripter-embed.md).
     shown   1 while the text window stands. The routine that takes it away (textoff, the right-click menu, the built-in backlog,
             save and load, a picture effect with erasetextwindow 1) begins with a test of it for 1 and writes 0.
     hidden  1 between the script's texthide and textshow: the window's text alone is away. Not in the oldest builds.
   code, data: [{va,bytes}] -> {shown,hidden}, addresses; 0 = not found. */
const absolute=(b,q)=>b[q]===0xa3?b.readUInt32LE(q+1):b[q]===0x89&&(b[q+1]&0xc7)===5||b[q]===0xc7&&b[q+1]===5&&b.readUInt32LE(q+6)<=1?b.readUInt32LE(q+2):0;
function shownIn(code){
 const hits=[];
 for(const {va,bytes:b} of code)for(let i=0;i+0x50<=b.length;i++){
  let j,g;
  if(b[i]===0x83&&b[i+1]===0x3d&&b[i+6]===1){g=b.readUInt32LE(i+2);j=i+7;}
  else if(b[i]===0xa1){g=b.readUInt32LE(i+1);for(j=i+5;j<i+9&&!(b[j]===0x83&&b[j+1]===0xf8&&b[j+2]===1);j++);if(j===i+9)continue;j+=3;}
  else continue;
  let jumps=false,clears=false;
  for(let q=j;q<j+5;q++)jumps||=b[q]===0x75||b[q]===0x0f&&b[q+1]===0x85;
  if(!jumps)continue;
  for(let q=j;q+10<=i+0x50;q++)clears||=(b[q]===0xa3||b[q]===0x89&&(b[q+1]===0x0d||b[q+1]===0x15)||b[q]===0xc7&&b[q+1]===5&&!b.readUInt32LE(q+6))&&absolute(b,q)===g;
  if(clears)hits.push({at:va+i,g});
 }
 return hits;
}
function commandAt(code,data,name){
 const text=Buffer.from('\0'+name+'\0'),want=new Set();
 for(const {va,bytes} of data)for(let i=-1;(i=bytes.indexOf(text,i+1))>=0;){want.add(va+i+1);want.add(va+i+2);}
 const at=[];
 if(want.size)for(const w of code)for(let i=0;i+4<=w.bytes.length;i++)if(want.has(w.bytes.readUInt32LE(i)))at.push({w,i});
 return at.length===1?at[0]:null;
}
function firstStore(hit){if(hit)for(let q=hit.i;q+10<=hit.w.bytes.length&&q<hit.i+0x100;q++){const g=absolute(hit.w.bytes,q);if(g)return g;}return 0;}
function find(code,data){
 const g=new Set(shownIn(code).map(h=>h.g)),off=firstStore(commandAt(code,data,'texthide'));
 return {shown:g.size===1?[...g][0]:0,hidden:off&&off===firstStore(commandAt(code,data,'textshow'))?off:0};
}
module.exports={find,shownIn,commandAt};
