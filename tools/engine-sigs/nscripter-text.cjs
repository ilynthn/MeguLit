// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* NScripter (the original nscr.exe builds): the interpreter's text display routine, the reference for
   native/megulithook/NScripterTextSig.h (same algorithm, docs/engine-nscripter-embed.md).

   The interpreter collects one piece of a text line (up to a click wait, with $ % ? already expanded) and hands it to one
   routine: __thiscall show(this, const char *piece, int noWait). That routine walks the piece with a switch over its first
   byte, `cmp eax,7Bh / ja / movzx ecx,byte [eax+classes] / jmp [ecx*4+targets]`: the class table says which bytes are
   commands of the text line (@ \ ! # & ( ) / < > _ { and blanks), everything else is a two-byte character that is written
   to the log and drawn with TextOutA into a glyph bitmap. The signature is that switch with exactly that command set; the
   routine's start is the SEH prologue before it, its end the jump table after it. Its glyph draws (the glyph and its bold
   copy) call TextOutA through one register loaded once, `mov r32,[TextOutA]`; the ruby routine is the one routine it calls
   that takes seven stack arguments (`ret 1Ch`) and has exactly one `call [TextOutA]`. Nothing here is an address of one build. */
const fs=require('node:fs'),{pe}=require('./draw-sites.cjs');

/* the bytes that are commands inside a text piece; a build with another set is not this routine */
const CONTROLS=[0x00,0x09,0x20,0x21,0x23,0x26,0x28,0x29,0x2f,0x3c,0x3e,0x40,0x5c,0x5f,0x7b];
const SEH=[0x6a,0xff,0x68,null,null,null,null,0x64,0xa1,0,0,0,0,0x50,0x64,0x89,0x25,0,0,0,0];
const TABLE=0x7c,BACK=0x1000,SPAN=0x4000,RUBY_SPAN=0x900;

/* image: {code:[{va,bytes}], read(va,n) -> Buffer|null, slots:[uint32]}; a fixture is the same thing made of windows */
function windowsImage(base,slots,windows){const code=windows.map(w=>({va:w.va,bytes:Buffer.from(w.hex,'hex')}));
 return {base,slots,code,read:(va,n)=>{for(const c of code)if(va>=c.va&&va+n<=c.va+c.bytes.length)return c.bytes.subarray(va-c.va,va-c.va+n);return null;}};}
function imageOf(buf){const p=pe(buf);
 const off=r=>{for(const s of p.secs)if(r>=s.rva&&r<s.rva+s.raw)return s.ptr+r-s.rva;return -1;};
 return {base:p.base,code:p.code,slots:p.slots('TextOutA'),read:(va,n)=>{const o=off(va-p.base);return o<0||o+n>buf.length?null:buf.subarray(o,o+n);}};}
const seh=(b,i)=>i>=0&&i+SEH.length<=b.length&&SEH.every((v,k)=>v===null||b[i+k]===v);
function sitesIn(b,from,to,slots){const out=[];for(let i=from;i+6<=to;i++)if(b[i]===0xff&&b[i+1]===0x15&&slots.includes(b.readUInt32LE(i+2)))out.push(i);return out;}

function find(image){
 const hits=[],why=[];
 for(const c of image.code){const b=c.bytes;
  for(let i=0;i+24<=b.length;i++){
   if(b[i]!==0x83||b[i+1]!==0xf8||b[i+2]!==0x7b)continue;
   let j=i+3;if(b[j]===0x77)j+=2;else if(b[j]===0x0f&&b[j+1]===0x87)j+=6;else continue;
   if(b[j]!==0x0f||b[j+1]!==0xb6||b[j+2]!==0x88||b[j+7]!==0xff||b[j+8]!==0x24||b[j+9]!==0x8d)continue;
   const classes=b.readUInt32LE(j+3),targets=b.readUInt32LE(j+10),table=image.read(classes,TABLE);
   if(!table){why.push('class table unreadable');continue;}
   const controls=[];for(let k=0;k<TABLE;k++)if(table[k]!==table[0x41])controls.push(k);
   if(controls.length!==CONTROLS.length||controls.some((v,k)=>v!==CONTROLS[k])){why.push('command set '+controls.map(v=>v.toString(16)).join(','));continue;}
   let start=-1;for(let k=i;k>=0&&k>i-BACK;k--)if(seh(b,k)&&b[k+SEH.length]===0x81&&b[k+SEH.length+1]===0xec){start=k;break;}
   if(start<0){why.push('no prologue before the switch');continue;}
   const end=targets-c.va;if(end<=i||end>start+SPAN||end>b.length){why.push('jump table out of range');continue;}
   let ret8=false;for(let k=i;k+3<=end;k++)if(b[k]===0xc2&&b[k+1]===0x08&&b[k+2]===0x00){ret8=true;break;}
   if(!ret8){why.push('no ret 8');continue;}
   /* the glyph draws go through one register: `mov r32,[TextOutA]` then `mov [esp+disp32],r32'` (7 bytes, where the hook sits) */
   const loads=[];for(let k=start;k+13<=end;k++)if(b[k]===0x8b&&(b[k+1]&0xc7)===0x05&&image.slots.includes(b.readUInt32LE(k+2))&&b[k+6]===0x89&&(b[k+7]&0xc7)===0x84&&b[k+8]===0x24)loads.push(k);
   if(loads.length!==1){why.push('glyph draws '+loads.length);continue;}
   const glyph={at:c.va+loads[0]+6,reg:(b[loads[0]+1]>>3)&7};
   const ruby=new Map();
   for(let k=start;k+5<=end;k++){if(b[k]!==0xe8)continue;const t=(c.va+k+5+b.readInt32LE(k+1))>>>0;if(t>=c.va+start&&t<c.va+end)continue;
    const r=image.read(t,RUBY_SPAN);if(!r||r[0]!==0x81||r[1]!==0xec)continue;
    let stop=-1;for(let q=0;q+3<=RUBY_SPAN;q++)if(r[q]===0xc2&&r[q+1]===0x1c&&r[q+2]===0x00){stop=q;break;}
    if(stop<0)continue;const s=sitesIn(r,0,stop,image.slots);if(s.length!==1)continue;
    if(!ruby.has(t))ruby.set(t,{va:t,glyph:t+s[0],calls:[]});ruby.get(t).calls.push(c.va+k);}
   if(ruby.size!==1){why.push('ruby routines '+ruby.size);continue;}
   hits.push({show:c.va+start,end:c.va+end,switchAt:c.va+i,classes,targets,glyph,ruby:[...ruby.values()][0],controls,pen:penOf(b,start,end)});
  }}
 if(hits.length!==1)return {ok:false,reason:hits.length?hits.length+' text routines':(why[0]||'no text switch')};
 return {ok:true,...hits[0]};
}
/* ---- the choice routines ----
   cell(this, text, int *x, int *y, colour) draws a string at a cell of the text window: a coordinate below zero is pixels,
   otherwise `x * pitchX + originX`. That conversion, for x then y, is the signature (the same bytes in every build but the
   five globals): it gives the routine (the SEH prologue before it) and where the window's grid is kept. select(this, count,
   x, y, char **texts) is the one routine that calls cell at least three times and returns with `ret 10h`. */
const GRID=[0x8b,0x02,0x3b,0xc7,0x7d,0x04,0xf7,0xd8,0xeb,0x0d,0x0f,0xaf,0x05,'pitchX',0x03,0x05,'originX',0x89,0x44,0x24,null,0x8b,0x84,0x24,null,null,null,null,
 0x8b,0x28,0x3b,0xef,0x7d,0x04,0xf7,0xdd,0xeb,0x0d,0x0f,0xaf,0x2d,'pitchY',0x03,0x2d,'originY',0x39,0x3d,null,null,null,null,0xa1,'screenH'];
const GRID_SIZE=GRID.reduce((n,v)=>n+(typeof v==='string'?4:1),0),CELL_BACK=0x400,SELECT_BACK=0x1000,SELECT_TAIL=0x400;
function grid(b,i){const out={};let k=i;for(const v of GRID){if(typeof v==='string'){out[v]=b.readUInt32LE(k);k+=4;}else{if(v!==null&&b[k]!==v)return null;k++;}}return out;}
const prologue=(b,from,back)=>{for(let k=from;k>=0&&k>from-back;k--)if(seh(b,k)&&b[k+SEH.length]===0x81&&b[k+SEH.length+1]===0xec)return k;return -1;};
function findChoice(image){
 const grids=[];
 for(const c of image.code){const b=c.bytes;for(let i=0;i+GRID_SIZE<=b.length;i++){if(b[i]!==0x8b||b[i+1]!==0x02)continue;const g=grid(b,i);if(!g)continue;const start=prologue(b,i,CELL_BACK);if(start<0)continue;grids.push({cell:c.va+start,gridAt:c.va+i,...g});}}
 if(grids.length!==1)return {ok:false,reason:grids.length?grids.length+' cell routines':'no cell routine'};
 const g=grids[0],callers=new Map();
 /* a caller without an exception frame starts `sub esp,imm32` (a frame under 64 KB) on a 16-byte boundary */
 const plain=(b,va,from,back)=>{for(let k=from-((va+from)&15);k>=0&&k>from-back;k-=16)if(b[k]===0x81&&b[k+1]===0xec&&b[k+4]===0&&b[k+5]===0)return k;return -1;};
 for(const c of image.code){const b=c.bytes;for(let k=0;k+5<=b.length;k++){if(b[k]!==0xe8||((c.va+k+5+b.readInt32LE(k+1))>>>0)!==g.cell)continue;const a=prologue(b,k,SELECT_BACK),p=plain(b,c.va,k,SELECT_BACK),start=Math.max(a,p);if(start<0)continue;const e=callers.get(c.va+start)||{start,calls:[],b,va:c.va};e.calls.push(k);callers.set(c.va+start,e);}}
 const selects=[];
 for(const [va,e] of callers){if(e.calls.length<3)continue;const last=e.calls[e.calls.length-1];/* the routine's own return: the first one followed by padding */
  let end=-1;for(let q=last;q+4<=Math.min(e.b.length,last+SELECT_TAIL);q++){if(e.b[q]===0xc2&&e.b[q+2]===0x00&&e.b[q+3]===0xcc){if(e.b[q+1]===0x10)end=q+3;break;}if(e.b[q]===0xc3&&e.b[q+1]===0xcc)break;}
  if(end>0)selects.push({select:va,selectEnd:e.va+end,calls:e.calls.length});}
 if(selects.length!==1)return {ok:false,reason:selects.length?selects.length+' select routines':'no select routine'};
 return {ok:true,...g,...selects[0]};
}
const rvaChoice=(image,f)=>({cell:f.cell-image.base,select:f.select-image.base,selectEnd:f.selectEnd-image.base,pitchX:f.pitchX-image.base,originX:f.originX-image.base,pitchY:f.pitchY-image.base,originY:f.originY-image.base,screenH:f.screenH-image.base});
/* ---- where the routine starts drawing a piece (horizontal text) ----
   x = column * pitchX + originX, y = row * pitchY + originY, all globals; the branch is taken when the vertical-text flag is 0.
   Before it the routine reads the canvas width (the height is the int after it) and loads originY; before CreateFontA it
   reads the font's width and height and tests the same flag. Every address comes from these bytes; a build without them is
   still read and hidden, only without positions. */
const PEN=[0xa1,'pitchX',0x0f,0xaf,0x05,'col',0x8b,0x3d,'originX',0x8a,0x54,0x24,0x17,0x03,0xc7,0x89,0x44,0x24,0x18,0xa1,'pitchY',0x8b,0xd8,0x0f,0xaf,0x1d,'row',0x03,0xde];
const CANVAS=[0x8b,0x0d,'canvasW',0x2b,0xc2,0xd1,0xe8,0xa3,null,null,null,null,0x8b,0x35,'originY',0x8d,0x04,0x49];
const FONT=[0x8b,0x35,null,null,null,null,0x8b,0x0d,'fontH',0xa1,'tate2',0x85,0xc0,0x75];
function pattern(b,i,pat){const out={};let k=i;for(const v of pat){if(typeof v==='string'){if(k+4>b.length)return null;out[v]=b.readUInt32LE(k);k+=4;}else{if(k>=b.length||v!==null&&b[k]!==v)return null;k++;}}return out;}
function once(b,from,to,pat){let hit=null,n=0;for(let i=from;i<to;i++){const m=pattern(b,i,pat);if(m){n++;hit={at:i,...m};}}return n===1?hit:null;}
function penOf(b,start,end){
 const pen=once(b,start,end,PEN),canvas=once(b,start,end,CANVAS),font=once(b,start,end,FONT);if(!pen||!canvas||!font)return null;
 let tate=0;for(let k=pen.at-2;k>=pen.at-0x60&&k>=start;k--)if(b[k]===0x39&&b[k+1]===0x2d&&b[k+6]===0x74&&k+8+b[k+7]===pen.at){tate=b.readUInt32LE(k+2);break;}
 if(!tate||font.tate2!==tate)return null;
 return {tate,col:pen.col,row:pen.row,pitchX:pen.pitchX,originX:pen.originX,pitchY:pen.pitchY,originY:canvas.originY,canvasW:canvas.canvasW,fontH:font.fontH};
}
const PEN_KEYS=['tate','col','row','pitchX','originX','pitchY','originY','canvasW','fontH'];
const rva=(image,f)=>({show:f.show-image.base,end:f.end-image.base,glyph:f.glyph.at-image.base,glyphReg:f.glyph.reg,ruby:f.ruby.va-image.base,rubyGlyph:f.ruby.glyph-image.base,...(f.pen?{pen:Object.fromEntries(PEN_KEYS.map(k=>[k,f.pen[k]-image.base]))}:{})});
function scanFile(file){const image=imageOf(fs.readFileSync(file)),f=find(image);if(!f.ok)return f;const c=findChoice(image);return {ok:true,base:image.base,...rva(image,f),choice:c.ok?rvaChoice(image,c):{ok:false,reason:c.reason}};}

/* ---- one piece of a text line -> what the player reads, and the piece again with other characters ----
   tokens: {t:'c',at,n:2} a two-byte character; {t:'x',at,n} a command kept byte for byte. `ruby` marks characters of a
   reading (between / and ) of a ruby group): they are not part of the line's text. */
function tokens(piece){
 const out=[];let i=0,ruby=0;const n=piece.length,digits=k=>{while(k<n&&piece[k]>=0x30&&piece[k]<=0x39)k++;return k;};
 while(i<n){const c=piece[i];let e=i+1;
  if(c===0x21){const d=piece[i+1];if(d===0x73&&piece[i+2]===0x64)e=i+3;else if(d===0x73||d===0x64||d===0x77)e=digits(i+2);}
  else if(c===0x23)e=Math.min(n,i+7);
  else if(c===0x26||c===0x3c)e=digits(i+1);
  else if(c===0x28)ruby=1;
  else if(c===0x2f){if(ruby===1)ruby=2;}
  else if(c===0x29)ruby=0;
  else if(c===0x5f){if(piece[i+1]===0x40||piece[i+1]===0x5c)e=i+2;}
  else if(c===0x7b){let k=i+1;while(k<n&&piece[k]!==0x7d)k++;e=Math.min(n,k+1);}
  else if(!CONTROLS.includes(c)){e=Math.min(n,i+2);out.push({t:'c',at:i,n:e-i,reading:ruby===2});i=e;continue;}
  out.push({t:'x',at:i,n:e-i});i=e;}
 return out;
}
/* the text of the piece: its characters without commands and without ruby readings (Shift-JIS bytes) */
function textOf(piece){return Buffer.concat(tokens(piece).filter(t=>t.t==='c'&&!t.reading).map(t=>piece.subarray(t.at,t.at+t.n)));}

module.exports={CONTROLS,TABLE,RUBY_SPAN,PEN_KEYS,GRID_SIZE,SELECT_TAIL,findChoice,rvaChoice,find,imageOf,windowsImage,scanFile,rva,tokens,textOf};
if(require.main===module)for(const f of process.argv.slice(2))console.log(JSON.stringify({file:f,...scanFile(f)}));
