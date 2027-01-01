// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* BGI / Ethornell: where the message window draws its dialogue (draw.engineBody, docs/engine-bgi-embed.md). The reference for the native
   matcher in native/megulithook/BgiBodySig.h: both must find the same places in the same bytes (validation/engine-sig-bgi-body.test.cjs
   runs this one, native/megulithook/selftest/bgibody.cpp the C++ one).

   A dialogue message keeps its glyph chain (bgi-draw.cjs) and a typewriter puts the nodes into the window one after another; names,
   options, menus and the backlog draw their chain in one go and free it. The typewriter calls, for each node:
     push 1 ; push 40h ; lea r,[node+20h] ; push r ; ...   call Draw      puts the background back under the glyph
     push <0..100h, 0 = opaque> ; push 1 ; ...             call Draw      draws the glyph
   Draw(window, RECT *out, x, y, image, mode, transparency) (stdcall) adds the text layer's own place to out, so one drawn glyph gives
   the place of the whole chain on the game's screen. The window's text layer is the first field Draw reads: mov r,[window+LAYER].
   The page's end: the engine empties the layer:  lea r,[window+LAYER] ; xor edx,edx ; call Fill.
   The screen: after a glyph the typewriter reports the changed rectangle to the display object:
     mov r,[vtable+PLANE] ; call r ; mov ecx,eax ; mov eax,[DISPLAY] ; push eax ; lea eax,[rect] ; call Update
   Drawing kept glyphs once more and reporting them the same way brings a hidden page back at once. */
/* the function a call at `at` goes to, or -1: a displacement byte can be E8 too, so the target has to begin with a frame */
function called(b,at){
 if(b[at]!==0xe8||at+5>b.length)return -1;
 const t=at+5+b.readInt32LE(at+1);
 return t>=0&&t+3<b.length&&b[t]===0x55&&b[t+1]===0x8b&&b[t+2]===0xec?t:-1;
}

/* how the typewriter reports the changed rectangle, `j` = its mov eax,[DISPLAY] -> {update, plane}, or null */
function updateAt(b,j){
 if(b[j-7]!==0x8b||b[j-6]>>6!==1||b[j-5]&3||b[j-4]!==0xff||(b[j-3]&0xf8)!==0xd0||b[j-2]!==0x8b||b[j-1]!==0xc8)return null;
 const update=b[j+6]===0x8d&&b[j+7]===0x45?called(b,j+9):-1;if(update<0)return null;
 for(let i=update;i<update+0x20;i++)if(b[i]===0xc2&&b[i+1]===4&&b[i+2]===0)return {update,plane:b[j-5]};
 return null;
}
/* the typewriter's two Draw calls at `i` (the 6a 01 6a 40 of the first one): {draw, display, calls, update, plane} as offsets / absolute address, or null */
function glyphAt(b,i){
 if(b[i]!==0x6a||b[i+1]!==1||b[i+2]!==0x6a||b[i+3]!==0x40)return null;
 let image=false,at=i+4,draw=-1;
 for(;at<i+0x24&&(draw=called(b,at))<0;at++)if(b[at]===0x8d&&(b[at+1]>>6)===1&&(b[at+1]&7)!==4&&b[at+2]===0x20)image=true;
 if(!image||draw<0)return null;
 for(let k=at+5,mode=false;k<at+0x48&&k+0x40<b.length;k++){
  if(b[k]===0x6a&&b[k+1]===1){mode=true;k++;continue;}
  if(!mode||called(b,k)!==draw)continue;
  for(let j=k+5;j<k+0x28;j++){
   if(b[j]!==0xa1||b[j+5]!==0x50)continue;
   const u=updateAt(b,j);return u&&{draw,display:b.readUInt32LE(j+1),calls:[at,k],...u};
  }
  return null;
 }
 return null;
}
/* Draw's own shape: a frame, every argument on the stack (ret 1Ch), the text layer's offset inside the window object; -1 = not it */
function layerOf(b,at){
 if(at+0x200>b.length)return -1;
 let ret=false;for(let i=at;i<at+0x180;i++)if(b[i]===0xc2&&b[i+1]===0x1c&&b[i+2]===0){ret=true;break;}
 if(!ret)return -1;
 for(let i=at+3;i<at+0x20;i++){
  if(b[i]!==0x8b||(b[i+1]&0xc7)!==0x45||b[i+2]!==8)continue;/* mov window,[ebp+8] */
  const window=b[i+1]>>3&7;
  for(let j=i+3;j<i+0x10;j++)if(b[j]===0x8b&&(b[j+1]>>6)===2&&(b[j+1]&7)===window&&window!==4){const layer=b.readInt32LE(j+2);return layer>=0x40&&layer<0x1000&&!(layer&3)?layer:-1;}
 }
 return -1;
}
/* the places that empty a whole text layer: lea r,[window+LAYER] ; xor edx,edx (xor ecx,ecx in the 2015 build) ; call -> offsets of the lea */
function clears(b,layer){
 const by=colour=>{const out=[];
  for(let i=0;i+13<b.length;i++)if(b[i]===0x8d&&(b[i+1]>>6)===2&&(b[i+1]&7)!==4&&b.readInt32LE(i+2)===layer&&(b[i+6]===0x33||b[i+6]===0x31)&&b[i+7]===colour&&b[i+8]===0xe8)out.push(i);
  return out;};
 const edx=by(0xd2);return edx.length?edx:by(0xc9);
}
/* the engine's own question whether a window is on the screen (a method of the window): linked, switched on, not held back, not fully
   transparent, not scaled to nothing -> {at, seen: the five fields it reads}, or null when no place or more than one looks like it */
const bytes=text=>text.split(' ').map(x=>x==='??'?-1:parseInt(x,16));
const SHOWN=bytes('83 79 ?? 00 74 ?? 83 79 ?? 00 74 ?? 83 79 ?? 00 75 ?? 81 b9 ?? ?? 00 00 00 01 00 00 73 ?? 83 b9 ?? ?? 00 00 00 76 ?? b8 01 00 00 00 c3 33 c0 c3');
/* the early generation (2007, 2011) asks for the first two and the transparency; -1 = not asked */
const EARLY_SHOWN=bytes('8b 41 ?? 85 c0 74 ?? 8b 41 ?? 85 c0 74 ?? 81 b9 ?? ?? 00 00 00 01 00 00 73 ?? b8 01 00 00 00 c3 33 c0 c3');
function only(b,p){
 let at=-1;
 for(let i=0;i+p.length<=b.length;i++)if(b[i]===p[0]&&p.every((x,k)=>x<0||b[i+k]===x)){if(at>=0)return -1;at=i;}
 return at;
}
function shown(b){
 let at=only(b,SHOWN);if(at>=0)return {at,seen:[b[at+2],b[at+8],b[at+14],b.readInt32LE(at+20),b.readInt32LE(at+32)]};
 at=only(b,EARLY_SHOWN);return at<0?null:{at,seen:[b[at+2],b[at+9],-1,b.readInt32LE(at+16),-1]};
}
/* where the list of changed rectangles ([display+14h]) keeps the screen's picture, from the function Update hands its rectangle to:
   mov ecx,[list+SCREEN] ; ... ; add ecx,18h ; 54h where it is not read this way */
function screen(b,update){
 for(let i=update;i<update+0x18&&i+5<b.length;i++){
  if(b[i]!==0xe8&&b[i]!==0xe9)continue;
  const t=i+5+b.readInt32LE(i+1);if(t<0||t+0x60>b.length)continue;
  for(let k=t;k<t+0x50;k++){
   if(b[k]!==0x83||b[k+1]!==0xc1||b[k+2]!==0x18)continue;
   for(let j=k-3;j>=k-10&&j>=t;j--)if(b[j]===0x8b&&(b[j+1]&0xf8)===0x48&&(b[j+1]&7)!==4&&!(b[j+2]&3))return b[j+2];
   break;
  }
  break;
 }
 return 0x54;
}
/* the engine's list of the words the script gave a reading: the layout's walk over it (a build each), and the callers that name the list
   themselves -> its address in memory, 0 when not found or named in two ways (WordsAt in BgiBodySig.h) */
const WORDS_WALK=['8b 70 24 33 db 85 f6 74 1e 8b ff 8b 06 50 57 e8 ?? ?? ?? ?? 83 c4 08 3b c7 75 05 39 5e 20 74',
 '8b 76 24 85 f6 74 1e 8b 16 8b cf 53 e8 ?? ?? ?? ?? 83 c4 04 3b c7 75 06 83 7e 20 00 74',
 '8b 70 24 57 85 f6 74 22 8b 7c 24 14 8b 0e 51 57 e8 ?? ?? ?? ?? 83 c4 08 3b c7 75 07 8b 46 20 85 c0 74'];
function words(b,low,high){
 const found=WORDS_WALK.map(p=>only(b,bytes(p))).filter(at=>at>=0);if(found.length!==1)return 0;
 const walk=found[0];let list=0;
 for(let i=16;i+5<=b.length;i++){
  if(b[i]!==0xe8)continue;
  const t=i+5+b.readInt32LE(i+1);if(t>walk||t<walk-0x28)continue;
  for(let k=i-5;k>=i-16;k--){
   if(b[k]!==0xb8&&b[k]!==0x68)continue;
   const v=b.readUInt32LE(k+1);if(v&3||v<low||v>=high)continue;
   if(list&&list!==v)return 0;
   list=v;break;
  }
 }
 return list;
}
/* code: Buffer of the code section, va: its address -> {draw, layer, display, clears:[va], calls:[va] of the typewriters' calls of Draw, update, plane, shown: va or null, seen, screen}; null unless one Draw serves every typewriter */
function find(code,va){
 let hit=null;const calls=[];
 for(let i=0;i+0x80<code.length;i++){
  const g=glyphAt(code,i);if(!g)continue;
  if(hit&&['draw','display','update','plane'].some(k=>hit[k]!==g[k]))return null;
  hit=g;calls.push(...g.calls);
 }
 const layer=hit?layerOf(code,hit.draw):-1,window=shown(code);
 return layer<0?null:{draw:va+hit.draw,layer,display:hit.display,clears:clears(code,layer).map(o=>va+o),calls:calls.map(o=>va+o),update:va+hit.update,plane:hit.plane,shown:window?va+window.at:null,seen:window?.seen||null,screen:screen(code,hit.update)};
}
module.exports={find,glyphAt,layerOf,clears,shown,screen,words,WORDS_WALK};
if(require.main===module)for(const f of process.argv.slice(2)){const t=require('./bgi-draw.cjs').textOf(require('node:fs').readFileSync(f)),r=find(t.code,t.va);console.log(f,JSON.stringify(r,(k,v)=>typeof v==='number'?v.toString(16):v));}
