// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* NScripter (the original nscr.exe builds, 2001 to 2026): the interpreter's text display routine, the reference for
   native/megulithook/NScripterTextSig.h (same algorithm, docs/engine-nscripter-embed.md).

   The interpreter collects one piece of a text line (up to a click wait, with $ % ? already expanded) and hands it to one
   routine, __thiscall show(this, const char *piece, int noWait). That routine walks the piece with a switch over its first
   byte, `cmp eax,range / ja / movzx r,byte [eax+classes] / jmp [r*4+targets]`: the class table says which bytes are commands
   of the text line (@ \ ! # / < > _ and blanks in every build; ( ) & { in the later ones), everything else is a two-byte
   character that is written to the log and drawn with TextOutA into a glyph bitmap. The signature is that switch with a known
   command set. What is needed from the routine is read from what it computes (x86-flow.cjs), not from one compiler's bytes:
   Visual C++ 6, 2003, 2008 and 2026 builds place the same computation differently. Nothing here is an address of one build,
   and a routine that lacks any part of what hiding needs is refused as a whole: nothing is hooked, the game draws its text. */
const fs=require('node:fs'),{pe}=require('./draw-sites.cjs'),X=require('./x86-flow.cjs'),{V}=X;

/* the bytes that can be commands inside a text piece, and those every build has; a build with any other set is not this routine */
const CONTROLS=[0x00,0x09,0x20,0x21,0x23,0x26,0x28,0x29,0x2f,0x3c,0x3e,0x40,0x5c,0x5f,0x7b];
const CORE=[0x00,0x09,0x20,0x21,0x23,0x2f,0x3c,0x3e,0x40,0x5c,0x5f];
const TABLE=0x7c,BACK=0x1000,SPAN=0x4000,RUBY_SPAN=0x900,CELL_SPAN=0x600,SELECT_SPAN=0x2000;

/* image: {code:[{va,bytes}], read(va,n) -> Buffer|null, slots:[uint32]}; a fixture is the same thing made of windows */
function windowsImage(base,slots,windows){const code=windows.map(w=>({va:w.va,bytes:Buffer.from(w.hex,'hex')}));
 return {base,slots,code,read:(va,n)=>{for(const c of code)if(va>=c.va&&va+n<=c.va+c.bytes.length)return c.bytes.subarray(va-c.va,va-c.va+n);return null;}};}
function imageOf(buf){const p=pe(buf);
 const off=r=>{for(const s of p.secs)if(r>=s.rva&&r<s.rva+s.raw)return s.ptr+r-s.rva;return -1;};
 return {base:p.base,code:p.code,slots:p.slots('TextOutA'),read:(va,n)=>{const o=off(va-p.base);return o<0||o+n>buf.length?null:buf.subarray(o,o+n);}};}
const window=(image,va)=>image.code.find(c=>va>=c.va&&va<c.va+c.bytes.length)||null;
const u32=(b,i)=>b.readUInt32LE(i);

/* a routine with an exception frame starts here: [push ebp / mov ebp,esp [/ and esp,-8]] push -1, push the handler, read fs:[0].
   Every compiler puts routines on 16-byte boundaries. */
function prologue(b,va,k){
 if((va+k)&15||k+20>b.length)return false;
 if(b[k]===0x55&&b[k+1]===0x8b&&b[k+2]===0xec){k+=3;if(b[k]===0x83&&b[k+1]===0xe4)k+=3;}
 return b[k]===0x6a&&b[k+1]===0xff&&b[k+2]===0x68&&b[k+7]===0x64&&b[k+8]===0xa1&&u32(b,k+9)===0;
}
/* how a routine uses TextOutA in [from,to): {at,reg} for `mov r32,[TextOutA]` (at: the instruction after it, where the register
   can be exchanged), {at,reg:-1} for a direct `call [TextOutA]`; null when it is used in a way this does not know */
function drawsIn(b,va,from,to,slots){
 const out=[];
 for(let i=from;i<to;){const d=X.decode(b,i);if(!d)return null;
  if(d.abs&&slots.includes(d.disp>>>0)){if(d.op===0xff&&d.reg===2)out.push({at:va+i,reg:-1});else if((d.op===0x8b&&!d.w16||d.op===0xa1)&&d.reg!==4)out.push({at:va+i+d.n,reg:d.op===0xa1?0:d.reg});else return null;}
  i+=d.n;}
 return out;
}
/* every value a routine makes, as lists by kind, in order */
function facts(b,va,from,to){
 const out={tri:[],stride:[],dec:[],sub:[],pos:[],grid:[],zero:[],store:[],piece:new Set()};
 const names=Object.fromEntries(Object.entries(V).map(([k,v])=>[v,k]));
 const ok=X.flow(b,va,from,to,e=>{
  if(e.t==='value'){const l=out[names[e.v.k]];if(l)l.push({at:e.at,...e.v});}
  else if(e.t==='zero')out.zero.push(e);
  else if(e.t==='store'){if(e.v&&e.v.k===V.load)out.store.push(e);}
  else if(e.t==='byte')out.piece.add(X.source(e.v));
  return false;});
 return ok?out:null;
}
/* the game's canvas: its width is the global a 24-bit row is computed from, its height the next global that is used less one
   (the clip against the last line follows the clip against the last column) */
function canvasOf(f){
 const w=[...new Set(f.stride.map(s=>s.a))];if(w.length!==1)return null;
 const i=f.dec.findIndex(d=>d.a===w[0]);if(i<0)return null;const h=f.dec.slice(i).find(d=>d.a!==w[0]);
 return h?{canvasW:w[0],canvasH:h.a}:null;
}
/* ---- where the routine starts drawing a piece (horizontal text) ----
   x = column * pitchX + originX, y = row * pitchY + originY, all globals. With vertical text (tate) the column runs along y:
   y = column * pitchY + originY. The pending vertical flag becomes the live one when column and row are both 0, which names
   all three; a build without vertical text has one x and one y, told apart by the choice routine's grid. The font's height is
   the second of the two globals that are tripled for the oversized glyph (width, height). */
function penOf(f,grid){
 const canvas=canvasOf(f);if(!canvas)return null;
 const sizes=[...new Set(f.tri.map(t=>t.a))].filter(g=>g!==canvas.canvasW);if(sizes.length<2)return null;const fontH=sizes[1];
 const has=(p,g,o)=>f.pos.some(v=>v.c===o&&(v.a===p&&v.b===g||v.a===g&&v.b===p));
 const tates=new Set();let flag=null;
 for(const s of f.store){const z=f.zero.filter(e=>e.to===s.next&&e.at<s.at).map(e=>e.g);if(z.length===2&&z[0]!==z[1]){tates.add(s.g);flag={tate:s.g,cells:z};}}
 if(tates.size>1)return null;
 const found=[];
 if(flag){
  for(const [col,row] of [flag.cells,[flag.cells[1],flag.cells[0]]])
   for(const x of f.pos)for(const y of f.pos){const pitchX=x.a===col?x.b:x.b===col?x.a:0,pitchY=y.a===row?y.b:y.b===row?y.a:0;
    if(!pitchX||!pitchY||x.c===y.c||!has(pitchY,col,y.c)||has(pitchX,row,x.c))continue;
    found.push({tate:flag.tate,col,row,pitchX,originX:x.c,pitchY,originY:y.c});}
 }else if(grid){
  for(const x of f.pos)for(const y of f.pos){if(x.c!==grid.originX||y.c!==grid.originY)continue;
   const col=x.a===grid.pitchX?x.b:x.b===grid.pitchX?x.a:0,row=y.a===grid.pitchY?y.b:y.b===grid.pitchY?y.a:0;
   if(!col||!row||col===row||has(grid.pitchY,col,grid.originY))continue;
   found.push({tate:0,col,row,pitchX:grid.pitchX,originX:grid.originX,pitchY:grid.pitchY,originY:grid.originY});}
 }
 const one=new Map(found.map(v=>[Object.values(v).join(),v]));if(one.size!==1)return null;
 const pen=[...one.values()][0];
 /* the ruby line's offset is the line height less the font height: where it is computed it has to be the same font */
 if(f.sub.some(s=>s.a===pen.pitchY&&s.b!==fontH&&sizes.slice(0,2).includes(s.b)))return null;
 return {...pen,...canvas,fontH};
}

/* with room for ruby above the text (the script's rubyon) a character stands at the bottom of its row: `raise` runs then and only
   then, `sub r32,[fontH]` after pitchY was loaded, jumped over by a short je. grow: the global that also makes the rows taller (not
   in every build). 0: the build has none. null: done in another way, the row alone does not say where a character is. */
function raiseOf(image,f,fontH){
 const w=window(image,f.show),b=w.bytes,from=f.show-w.va,end=f.end-w.va;let last=0,lastOp=0;
 for(let i=from,d;i<end&&(d=X.decode(b,i));last=i,lastOp=d.op,i+=d.n){
  if(d.op!==0x2b||!d.abs||d.disp>>>0!==fontH)continue;
  const past=i+b[last+1];if(lastOp!==0x74||past<=i||past>i+0x30||!X.hookable(b,w.va,from,end,i))return null;
  let grow=0;for(let k=i+d.n,q;k<past&&(q=X.decode(b,k));k+=q.n)if(q.abs){grow=q.disp>>>0;break;}
  return {raise:w.va+i,grow};}
 return {raise:0,grow:0};
}

function find(image){
 const hits=[],why=[];
 for(const c of image.code){const b=c.bytes;
  for(let i=0;i+24<=b.length;i++){
   if(b[i]!==0x83||b[i+1]!==0xf8||b[i+2]!==0x7b&&b[i+2]!==0x5f)continue;
   const range=b[i+2]+1;
   let j=i+3;if(b[j]===0x77)j+=2;else if(b[j]===0x0f&&b[j+1]===0x87)j+=6;else continue;
   /* movzx r32,byte [eax+classes], or the older xor r32,r32 / mov r8,[eax+classes] */
   let d=X.decode(b,j),clean=-1;if(d&&d.op===0x33&&d.mod===3&&d.reg===d.rm){clean=d.reg;j+=d.n;d=X.decode(b,j);}
   if(!d||d.base!==0||d.index>=0||d.mod!==2||!(clean<0?d.op===0x0fb6:d.op===0x8a&&d.reg===clean))continue;
   const index=d.reg,classes=d.disp>>>0;j+=d.n;const jump=X.decode(b,j);
   if(!jump||jump.op!==0xff||jump.reg!==4||jump.base>=0||jump.index!==index||jump.scale!==4)continue;
   const targets=jump.disp>>>0,table=image.read(classes,range);
   if(!table){why.push('class table unreadable');continue;}
   const controls=[];for(let k=0;k<range;k++)if(table[k]!==table[0x41])controls.push(k);
   if(CORE.some(v=>!controls.includes(v))||controls.some(v=>!CONTROLS.includes(v))){why.push('command set '+controls.map(v=>v.toString(16)).join(','));continue;}
   let start=-1;for(let k=i;k>=0&&k>i-BACK;k--)if(prologue(b,c.va,k)){start=k;break;}
   if(start<0){why.push('no prologue before the switch');continue;}
   const end=targets-c.va;if(end<=i||end>start+SPAN||end>b.length){why.push('jump table out of range');continue;}
   const f=facts(b,c.va,start,end);if(!f){why.push('routine unreadable');continue;}
   /* where the piece comes in: the argument whose bytes the routine reads. (piece, noWait) on the stack; the 2001 build has no
      noWait; a link-time optimized build passes the piece in ecx and this on the stack. */
   const rets=new Set();const calls=[];
   for(let k=start;k<end;){const q=X.decode(b,k);if(X.isRet(q))rets.add(q.op===0xc2?q.imm:0);if(q.op===0xe8)calls.push({at:c.va+k,to:(c.va+k+5+q.imm)>>>0});k+=q.n;}
   const ret=rets.size===1?[...rets][0]:-1;
   const pieceInEcx=f.piece.has(1);
   if(!(pieceInEcx?ret===4&&!f.piece.has(4):f.piece.has(4)&&(ret===4||ret===8))){why.push('calling convention (ret '+[...rets].join()+', bytes of '+[...f.piece].join()+')');continue;}
   const draws=drawsIn(b,c.va,start,end,image.slots);
   if(!draws||!draws.length||draws.length>MAX_DRAWS||draws.some((g,k)=>!X.hookable(b,c.va,start,end,g.at-c.va)||k&&g.at<draws[k-1].at+5)){why.push('glyph draws '+(draws?draws.length:'unknown'));continue;}
   const ruby=new Map();
   for(const k of calls){const t=k.to;if(t>=c.va+start&&t<c.va+end)continue;if(ruby.has(t)){ruby.get(t).calls.push(k.at);continue;}
    const w=window(image,t);if(!w)continue;const from=t-w.va,to=X.routineEnd(w.bytes,w.va,from,RUBY_SPAN);if(to<0)continue;
    const r=drawsIn(w.bytes,w.va,from,to,image.slots);if(!r||r.length!==1||r[0].reg>=0||!X.hookable(w.bytes,w.va,from,to,r[0].at-w.va))continue;
    ruby.set(t,{va:t,glyph:r[0].at,calls:[k.at]});}
   if(ruby.size>1||!ruby.size&&controls.includes(0x28)){why.push('ruby routines '+ruby.size);continue;}
   hits.push({show:c.va+start,end:c.va+end,switchAt:c.va+i,classes,targets,range,pieceInEcx,glyph:draws[0],draws,ruby:[...ruby.values()][0]||null,controls,facts:f});
  }}
 if(hits.length!==1)return {ok:false,reason:hits.length?hits.length+' text routines':(why[0]||'no text switch')};
 const {facts:f,...hit}=hits[0],choice=findChoice(image);
 const pen=penOf(f,choice.ok?choice:null),raise=pen&&raiseOf(image,hit,pen.fontH);
 return {ok:true,...hit,pen:raise?pen:null,raise:0,grow:0,...raise};
}
/* ---- the choice routines ----
   cell(this, text, int *x, int *y, colour) draws a string at a cell of the text window: a coordinate below zero is pixels (`neg`),
   otherwise `x * pitchX + originX`, then the same for y. select(this, count, x, y, char **texts) is the one routine that calls
   cell at least three times and returns with ret 10h. A link-time optimized build has another convention for both: cell(text,
   x, colour) with y in ecx and this in edx (ret 0Ch), select(this, count, x, y, texts) all on the stack (ret 14h). */
function cellAt(b,va,from){
 const end=X.routineEnd(b,va,from,0x3000),to=Math.min(end<0?from+CELL_SPAN:end,from+CELL_SPAN,b.length);let neg=0;
 for(let i=from;i<to;){const d=X.decode(b,i);if(!d)break;if(i+d.n>to)break;if(d.op===0xf7&&d.reg===3&&d.mod===3)neg++;i+=d.n;}
 if(neg<2)return null;
 let stop=from;for(let i=from;i<to;){const d=X.decode(b,i);if(!d||i+d.n>to)break;i+=d.n;stop=i;}
 const f=facts(b,va,from,stop);if(!f||f.grid.length<2)return null;
 const [x,y]=f.grid,canvas=canvasOf(f);
 if(x.a===y.a||x.b===y.b||!canvas)return null;
 /* x is the pointer after the text; y the next one, or ecx */
 if(x.c!==8||y.c!==12&&y.c!==1)return null;
 return {cell:va+from,registers:y.c===1,pitchX:x.a,originX:x.b,pitchY:y.a,originY:y.b,...canvas};
}
function findChoice(image){
 /* every routine that is called directly, with its call sites */
 const called=new Map();
 for(const c of image.code){const b=c.bytes;for(let k=0;k+5<=b.length;k++){if(b[k]!==0xe8)continue;const t=(c.va+k+5+b.readInt32LE(k+1))>>>0;if(t&15||!window(image,t))continue;const l=called.get(t);if(l)l.push(c.va+k);else called.set(t,[c.va+k]);}}
 const starts=[...called.keys()].sort((a,b)=>a-b),hits=[];let cells=0;
 for(const [t,sites] of called){if(sites.length<3)continue;const w=window(image,t),cell=cellAt(w.bytes,w.va,t-w.va);if(!cell)continue;cells++;
  const owners=new Map();
  for(const s of sites){const o=window(image,s);/* the routine the call is in: the nearest one before it that reaches it */
   for(let k=starts.length-1;k>=0;k--){const v=starts[k];if(v>s)continue;if(v<o.va||s-v>SELECT_SPAN)break;const e=X.routineEnd(o.bytes,o.va,v-o.va,SELECT_SPAN);if(e>0&&o.va+e>s){const q=owners.get(v)||{end:o.va+e,calls:0};q.calls++;owners.set(v,q);break;}}}
  for(const [v,o] of owners){if(o.calls<3)continue;const r=image.read(o.end-3,3);if(!r||r[0]!==0xc2||r[2]!==0||r[1]!==(cell.registers?0x14:0x10))continue;hits.push({...cell,select:v,selectEnd:o.end,calls:o.calls});}}
 if(hits.length!==1)return {ok:false,reason:hits.length?hits.length+' select routines':cells?'no select routine':'no cell routine'};
 const {canvasH,...hit}=hits[0];return {ok:true,...hit,screenH:canvasH};
}
/* who called select, from the bytes up to the return address: the script's commands hand it the text cursor (column and row, loaded
   right before the call), the right-click menu 0, 0 and its own list */
const CALL_SPAN=0x1d;
function scriptCall(bytes,pen){const b=bytes.subarray(-CALL_SPAN);if(b.length<CALL_SPAN||b[b.length-5]!==0xe8)return false;
 const has=v=>{for(let k=0;k+4<=b.length-5;k++)if(b.readUInt32LE(k)===v)return true;return false;};return has(pen.col)&&has(pen.row);}
const MAX_DRAWS=8;
const CHOICE_KEYS=['cell','select','selectEnd','pitchX','originX','pitchY','originY','canvasW','screenH'];
const rvaChoice=(image,f)=>({registers:f.registers,...Object.fromEntries(CHOICE_KEYS.map(k=>[k,f[k]-image.base]))});
const PEN_KEYS=['tate','col','row','pitchX','originX','pitchY','originY','canvasW','canvasH','fontH'];
/* 0 stays 0: a build without vertical text has no such flag, one without ruby no such routine */
const rva=(image,f)=>({show:f.show-image.base,end:f.end-image.base,range:f.range,pieceInEcx:f.pieceInEcx,controls:f.controls.map(v=>v.toString(16)).join(' '),
 glyph:f.glyph.at-image.base,glyphReg:f.glyph.reg,draws:f.draws.map(g=>[g.at-image.base,g.reg]),ruby:f.ruby?f.ruby.va-image.base:0,rubyGlyph:f.ruby?f.ruby.glyph-image.base:0,
 ...(f.pen?{pen:Object.fromEntries(PEN_KEYS.map(k=>[k,f.pen[k]?f.pen[k]-image.base:0])),raise:f.raise?f.raise-image.base:0,grow:f.grow?f.grow-image.base:0}:{})});
function scanFile(file){const image=imageOf(fs.readFileSync(file)),f=find(image);if(!f.ok)return f;const c=findChoice(image);return {ok:true,base:image.base,...rva(image,f),choice:c.ok?rvaChoice(image,c):{ok:false,reason:c.reason}};}

/* ---- one piece of a text line -> what the player reads, and the piece again with other characters ----
   tokens: {t:'c',at,n:2} a two-byte character; {t:'x',at,n} a command kept byte for byte. `ruby` marks characters of a
   reading (between / and ) of a ruby group): they are not part of the line's text. controls: the command set of the build (a
   2001 build has no ruby and no {...}, so ( / ) are not commands of its text). */
function tokens(piece,controls=CONTROLS){
 const out=[];let i=0,ruby=0;const n=piece.length,digits=k=>{while(k<n&&piece[k]>=0x30&&piece[k]<=0x39)k++;return k;};
 while(i<n){const c=piece[i];let e=i+1;
  if(!controls.includes(c)){e=Math.min(n,i+2);out.push({t:'c',at:i,n:e-i,reading:ruby===2});i=e;continue;}
  if(c===0x21){const d=piece[i+1];if(d===0x73&&piece[i+2]===0x64)e=i+3;else if(d===0x73||d===0x64||d===0x77)e=digits(i+2);}
  else if(c===0x23)e=Math.min(n,i+7);
  else if(c===0x26||c===0x3c)e=digits(i+1);
  else if(c===0x28)ruby=1;
  else if(c===0x2f){if(ruby===1)ruby=2;}
  else if(c===0x29)ruby=0;
  else if(c===0x5f){if(piece[i+1]===0x40||piece[i+1]===0x5c)e=i+2;}
  else if(c===0x7b){let k=i+1;while(k<n&&piece[k]!==0x7d)k++;e=Math.min(n,k+1);}
  out.push({t:'x',at:i,n:e-i});i=e;}
 return out;
}
/* the text of the piece: its characters without commands and without ruby readings (Shift-JIS bytes) */
function textOf(piece,controls=CONTROLS){return Buffer.concat(tokens(piece,controls).filter(t=>t.t==='c'&&!t.reading).map(t=>piece.subarray(t.at,t.at+t.n)));}

module.exports={CALL_SPAN,scriptCall,CONTROLS,CORE,TABLE,RUBY_SPAN,CELL_SPAN,PEN_KEYS,CHOICE_KEYS,findChoice,rvaChoice,find,imageOf,windowsImage,scanFile,rva,tokens,textOf};
if(require.main===module)for(const f of process.argv.slice(2))console.log(JSON.stringify({file:f,...scanFile(f)}));
