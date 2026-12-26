// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* NScripter (nscr.exe): whether its text window is on screen, from the two globals the interpreter keeps itself. The reference for
   native/megulithook/NScripterWindow.h (same algorithm, docs/engine-nscripter-embed.md).
     shown   1 while the text window stands. The routine that takes it away (textoff, the right-click menu, the built-in backlog,
             save and load, a picture effect with erasetextwindow 1) begins with a test of it for 1 and writes 0.
     hidden  1 between the script's texthide and textshow: the window's text alone is away. Not in the oldest builds.
     lookback 1 while the built-in backlog (lookback) runs. It is a loop of its own that puts the text window up again for the old
             page it draws, so `shown` alone says the line is still there. The loop is the routine that reads the colour lookbackcolor
             sets; it writes 1 when it starts and 0 at each way out. The other routines read that global, or put 0 there for a new game.
     menu    1 while the right-click menu runs, with everything it opens (save, load, their questions). The option routine puts the text
             window up again for the menu's own rows, so `shown` is no help there either (menuIn).
   code, data: [{va,bytes}] -> {shown,hidden,lookback}, addresses; 0 = not found. */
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
/* where the routine around `at` starts and the next one does: an address some call names, after the padding or the end of another one */
function routineAt(starts,at,size){let from=0,to=size;for(const s of starts)if(s<=at)from=Math.max(from,s);else to=Math.min(to,s);return [from,to];}
function lookbackIn(code,colour){
 const found=new Set();
 if(colour)for(const w of code){const b=w.bytes,starts=new Set(),reads=[],done=new Set();
  for(let i=1;i+5<=b.length;i++){
   if(b[i-1]===0xe8){const t=i+4+b.readInt32LE(i);if(t>0&&t<b.length&&[0x90,0xcc,0xc3].includes(b[t-1]))starts.add(t);}
   if(b.readUInt32LE(i)===colour&&!storeOf(b,i)&&!(b[i-2]===0xc7&&b[i-1]===5))reads.push(i);}
  for(const at of reads){const [from,to]=routineAt(starts,at,b.length);if(done.has(from))continue;done.add(from);
   for(let i=from+2;i+8<=to;i++)if(storeOf(b,i)){const g=b.readUInt32LE(i);if(!found.has(g)&&onlyIn(code,w,from,to,g))found.add(g);}}}
 return found.size===1?[...found][0]:0;
}
const storeOf=(b,i)=>i>=2&&(b[i-1]===0xa3||b[i-2]===0x89&&(b[i-1]&0xc7)===5||b[i-2]===0xc7&&b[i-1]===5&&i+8<=b.length&&b.readUInt32LE(i+4)<=1);
/* written three times or more in this routine and never read there; read by another one, which writes nothing but 0 */
function onlyIn(code,w,from,to,g){
 let writes=0,reads=0;
 for(const c of code)for(let i=2;i+4<=c.bytes.length;i++){if(c.bytes.readUInt32LE(i)!==g)continue;
  const inside=c===w&&i>=from&&i<to,store=storeOf(c.bytes,i);
  if(inside?!store:store&&(c.bytes[i-2]!==0xc7||c.bytes.readUInt32LE(i+4)))return false;
  if(inside)writes++;else if(!store)reads++;}
 return writes>=3&&reads>0;
}
/* the first global a command writes without having read it: an older build keeps its place in the script in one it reads and writes on the way */
function ownStore(hit){
 if(hit)for(let q=hit.i+4;q+10<=hit.w.bytes.length&&q<hit.i+0x100;q++){const b=hit.w.bytes,g=absolute(b,q);if(!g)continue;
  let read=false;for(let k=hit.i+4;k<q&&!read;k++)read=b.readUInt32LE(k)===g;
  if(!read)return g;}
 return 0;
}
function find(code,data){
 const g=new Set(shownIn(code).map(h=>h.g)),off=firstStore(commandAt(code,data,'texthide'));
 return {shown:g.size===1?[...g][0]:0,hidden:off&&off===firstStore(commandAt(code,data,'textshow'))?off:0,lookback:lookbackIn(code,ownStore(commandAt(code,data,'lookbackcolor')))};
}
/* The option routine (nscripter-text.cjs choice.select) serves the script and the menu, and asks which again and again before it draws:
   of the globals its first instructions read, the one read three times or more. b: its bytes */
function menuIn(b){
 const times=new Map();if(b.length<0x150)return 0;
 for(let i=0;i<0x140;i++){
  const g=b[i]===0xa1?b.readUInt32LE(i+1):[0x8b,0x39,0x3b].includes(b[i])&&(b[i+1]&0xc7)===5||b[i]===0x83&&b[i+1]===0x3d&&!b[i+6]?b.readUInt32LE(i+2):0;
  if(g)times.set(g,(times.get(g)||0)+1);
 }
 const found=[...times].filter(([,n])=>n>=3);return found.length===1?found[0][0]:0;
}
module.exports={menuIn,find,shownIn,commandAt,ownStore,lookbackIn,routineAt};
