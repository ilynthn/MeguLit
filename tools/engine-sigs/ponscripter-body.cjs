// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* PONScripter (x86, SDL and FreeType inside the program): the calls that put the message on its own picture and take it away (draw.engineBody,
   docs/engine-nscripter-embed.md). The shape was read from the interpreter's public source (THIRD-PARTY.md, PONScripter) and checked on seven
   programs built by GCC 4.8 to 15. The reference for native/megulithook/PonscripterBodySig.h: both must find the same places in the same bytes
   (validation/engine-sig-ponscripter-body.test.cjs runs this one, native/megulithook/selftest/ponscripterbody.cpp the C++ one).
   image = {b: the program as it is loaded, base, lo, hi: the code section} -> addresses {glyph, char, blend, restore, fill, show} and offsets
   {mode, shows: display_mode and refresh_shadow_text_mode, buffer, language: the page's text (language 0: one language)}, or null.
     drawGlyph(surface, font, colour, character, x, y, shadow, picture, clip, box)   ret 28h
     drawChar(text, font, flush, lookback, surface, picture, clip)                   ret 1ch, the shadow and the character: drawGlyph twice
     blendText(surface, x, y, colour, clip, rotated)                                 ret 18h, called twice by drawGlyph
     restoreTextBuffer()   empties the picture (fill, ret 10h) and draws the page's text on it again
     textshowCommand(..)   ret 4, sets refresh_shadow_text_mode to 13 and draws everything */
const {imageOf}=require('./pe-image.cjs');
const LONG=0x4000;/* of one function, at most */
const word=v=>{const w=Buffer.alloc(4);w.writeUInt32LE(v>>>0);return w;};
function find({b,base,lo,hi}){
 /* called -> [calls]; functions start on 16 bytes in these builds */
 const calls=new Map();
 for(let i=b.indexOf(0xe8,lo);i>=0&&i+5<=hi;i=b.indexOf(0xe8,i+1)){const to=i+5+b.readInt32LE(i+1);if(to>=lo&&to<hi&&!(to&15)){const l=calls.get(to);if(l)l.push(i);else calls.set(to,[i]);}}
 const starts=[...calls.keys()].sort((x,y)=>x-y);
 const index=i=>{let l=0,h=starts.length;while(l<h){const m=(l+h)>>1;if(starts[m]<=i)l=m+1;else h=m;}return l-1;};
 const of=i=>{const k=index(i);return k<0?0:starts[k];};
 const end=s=>Math.min(starts[index(s)+1]??hi,s+LONG,hi);
 const pops=(s,n)=>{const at=b.indexOf(Buffer.from([0xc2,n,0]),s);return at>=0&&at<end(s);};
 const only=l=>l.length===1?l[0]:0;
 const pairs=[];
 for(const g of starts){
  if(!pops(g,0x28))continue;
  const n=new Map();for(const i of calls.get(g))n.set(of(i),(n.get(of(i))||0)+1);
  for(const [f,c] of n)if(f!==g&&c>=2&&pops(f,0x1c))pairs.push([g,f]);
 }
 if(pairs.length!==1)return null;
 const [glyph,char]=pairs[0],inside=(i,f)=>i>=f&&i<end(f);
 const blend=only(starts.filter(s=>pops(s,0x18)&&calls.get(s).filter(i=>inside(i,glyph)).length===2));
 if(!blend)return null;
 /* restoreTextBuffer: the only caller of either whose first call empties a picture with four zeros */
 const back=[];
 for(const s of new Set([...calls.get(glyph),...calls.get(char)].map(of))){
  const stop=Math.min(end(s),s+0x80);let i=b.indexOf(0xe8,s);while(i>=0&&i<stop&&!(calls.get(i+5+b.readInt32LE(i+1))?.includes(i)))i=b.indexOf(0xe8,i+1);
  if(i<0||i>=stop)continue;
  const fill=i+5+b.readInt32LE(i+1);let zeros=0;
  for(const z of ['c7042400000000','c744240400000000','c744240800000000','c744240c00000000']){const at=b.indexOf(Buffer.from(z,'hex'),s);if(at>=0&&at<i)zeros++;}
  if(zeros!==4||!pops(fill,0x10))continue;
  /* the page's text: mov r,[label+d] (one language), or mov r,[label+l]; mov r,[label+r*4+d]; then its length (+10h) and characters (+14h) */
  for(let k=i+5;k<i+0x200&&k<end(s);k++){
   if(b[k]!==0x8b||(b[k+1]&0xc0)!==0x40||b[k+2]!==0x14)continue;
   const r=b[k+1]&7;let len=false;for(let q=k-8;q<k+12;q++)if(b[q]===0x8b&&(b[q+1]&0xc7)===(0x40|r)&&b[q+2]===0x10)len=true;
   if(r===4||!len)continue;
   for(let q=k-1;q>k-16;q--){
    if(b[q]!==0x8b)continue;
    const m=b[q+1],s2=b[q+2];
    if((m&0xc7)===0x84&&(m>>3&7)===r&&(s2&0xc0)===0x80){/* [base+index*4+d] */
     const ix=s2>>3&7,bs=s2&7;let language=0;
     for(let w=q-1;w>q-24&&!language;w--)if(b[w]===0x8b&&(b[w+1]&0xc0)===0x80&&(b[w+1]>>3&7)===ix&&(b[w+1]&7)===bs)language=b.readUInt32LE(w+2);
     if(language)back.push({restore:s,fill,buffer:b.readUInt32LE(q+3),language});
     break;
    }
    if((m&0xc0)===0x80&&(m>>3&7)===r&&(m&7)!==4){back.push({restore:s,fill,buffer:b.readUInt32LE(q+2),language:0});break;}
   }
   break;
  }
 }
 if(back.length!==1)return null;
 /* textshowCommand: sets the mode, then calls refreshMode() (display_mode==1 ? refresh_shadow_text_mode : 1). No call names it, its command table does */
 const shows=[];
 for(let i=b.indexOf(Buffer.from([0x0d,0,0,0]),lo);i>=0&&i<hi;i=b.indexOf(Buffer.from([0x0d,0,0,0]),i+1)){
  const o=i-6;if(o<lo||b[o]!==0xc7||(b[o+1]&0xf8)!==0x80)continue;
  const at=b.readUInt32LE(o+2);let mode=0;
  for(let k=i+4;k<i+20&&!mode;k++){
   if(b[k]!==0xe8)continue;
   const r=k+5+b.readInt32LE(k+1);if(!calls.has(r))continue;
   const get=b.indexOf(Buffer.concat([Buffer.from([0x8b,0x81]),word(at),Buffer.from([0xc3])]),r);if(get<0||get>r+0x20)continue;
   for(let q=r;q<=r+6;q++)if(b[q]===0x83&&b[q+1]===0xb9&&b[q+6]===1)mode=b.readUInt32LE(q+2);
  }
  const pop=b.indexOf(Buffer.from([0xc2,4,0]),i);if(!mode||pop<0||pop>i+0x60)continue;
  for(let s=o&~15;s>o-0x60;s-=16)if(b.indexOf(word(base+s))>=0){shows.push({show:s,mode,shows:at});break;}
 }
 if(shows.length!==1)return null;
 const {restore,fill,buffer,language}=back[0],{show,mode,shows:shadow}=shows[0],va=o=>base+o;
 return {glyph:va(glyph),char:va(char),blend:va(blend),restore:va(restore),fill:va(fill),show:va(show),mode,shows:shadow,buffer,language};
}
module.exports={find};
if(require.main===module)for(const f of process.argv.slice(2)){const r=find(imageOf(require('node:fs').readFileSync(f)));console.log(f,JSON.stringify(r,(k,v)=>typeof v==='number'?v.toString(16):v));}
