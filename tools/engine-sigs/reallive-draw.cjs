// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* engine-draw signature, RealLive (docs/engine-reallive-embed.md). The reference for the native matcher in
   native/megulithook/RealliveDrawSig.h: both must find the same routine and call sites in the same bytes.

   Static reverse engineering of RealLive 1.3.5.4 (智代アフター, RealLive.exe) and 1.4.8.8 (鬼畜眼鏡), owner's exes, read
   only. The names are ours (the exes have no symbols):
     drawChar(dst, 0, w, h, ch, x, y, ...)   cdecl, no frame pointer: the one routine every text area draws a character
        with (glyph cache lookup, GetGlyphOutlineA when the glyph is not cached yet, blit into dst). ch is the character
        as a big-endian Shift-JIS number, x / y the pen in dst. Its head is the same in both builds:
          sub esp,10h; push A; push B; call changed?; add esp,8; test eax,eax; jz +17h; call refresh; push A; push B;
          call copy; add esp,8; push ebx; push ebp; push esi; lea eax,[esp+18h]; push edi; mov edi,[esp+34h]
        LunaHook's "RealLive" text hook sits on its first instruction; the draw hook goes 0x30 bytes in (push ebx), where
        the caller's return address is [esp+10h] and ch / x / y are [esp+24h] / +28h / +2Ch, dst [esp+14h].
     sites    every `call drawChar`: one text layout each (11 in both builds). What a caller draws into tells the message
        window's typewriter, its page drawn again, a string drawn into it and the name window apart (roleOfTail, kindOf);
        the others are data of the build (the version diff's draw.viaRoles "<site rva>=<role>").
   Nothing is an absolute address; a build whose routine has another shape matches nothing and the hook stays off. */
const HEAD=/\x83\xec\x10\x68[\s\S]{4}\x68[\s\S]{4}\xe8[\s\S]{4}\x83\xc4\x08\x85\xc0\x74\x17\xe8[\s\S]{4}\x68[\s\S]{4}\x68[\s\S]{4}\xe8[\s\S]{4}\x83\xc4\x08\x53\x55\x56\x8d\x44\x24\x18\x57\x8b\x7c\x24\x34/g;
const HOOK_OFFSET=0x30,TAIL=40,PEN=72;
/* the surface a caller draws into, from the 40 bytes before its call:
     line  the message window's surface [obj+14h] with its size [obj+368h] / [obj+36Ch]
     name  the name window's surface [obj+1Ch] with [obj+20h] / [obj+24h] (a two-byte and a one-byte character, live and drawn again)
   null = neither (never touched) */
function roleOfTail(t){
 const has4=(a,b)=>{for(let k=0;k+4<=t.length;k++)if(t[k]===a&&t[k+1]===b&&!t[k+2]&&!t[k+3])return true;return false;};
 const load8=d=>{for(let k=0;k+3<=t.length;k++)if(t[k]===0x8b&&[0x46,0x47,0x4e,0x4f,0x56,0x57].includes(t[k+1])&&t[k+2]===d)return true;return false;};
 if(has4(0x6c,0x03)&&has4(0x68,0x03))return 'line';
 if(load8(0x24)&&load8(0x20)&&load8(0x1c))return 'name';
 return null;
}
/* a message window caller's kind: page = the character is a word read from a record (mov r16,[reg+4]: the page drawn again); type = the window's
   pen [reg+90h] / [reg+94h] is loaded in the 72 bytes before the call (the live typewriter); string otherwise. p = those 72 bytes, or null */
function kindOf(role,t,p){
 if(role==='name')return 'name';if(role!=='line')return null;
 for(let k=0;k+4<=t.length;k++)if(t[k]===0x66&&t[k+1]===0x8b&&(t[k+2]&0xc0)===0x40&&t[k+3]===4)return 'page';
 const pen=d=>{for(let k=0;p&&k+6<=p.length;k++)if(p[k]===0x8b&&(p[k+1]&0xc0)===0x80&&p[k+2]===d&&!p[k+3]&&!p[k+4]&&!p[k+5])return true;return false;};
 return pen(0x90)&&pen(0x94)?'type':'string';
}
/* segs: [{va, code: Buffer}] */
function find(segs){
 const r={ok:false,why:'',sites:[]};const heads=[];
 for(const s of segs){const t=s.code.toString('latin1');HEAD.lastIndex=0;let m;while((m=HEAD.exec(t))){heads.push(s.va+m.index);HEAD.lastIndex=m.index+1;}}
 if(heads.length!==1){r.why=heads.length?'several character routines':'no character routine';return r;}
 r.draw=heads[0];r.hook=r.draw+HOOK_OFFSET;r.roles={};r.kinds={};
 for(const s of segs){const c=s.code;for(let i=0;i+5<=c.length;i++)if(c[i]===0xe8&&((s.va+i+5+c.readInt32LE(i+1))>>>0)===r.draw){r.sites.push(s.va+i);const role=i>=TAIL?roleOfTail(c.subarray(i-TAIL,i)):null;
  /* type and page are the dialogue (role line); a string drawn into the message window has no role of its own */
  if(role)r.kinds[s.va+i]=kindOf(role,c.subarray(i-TAIL,i),i>=PEN?c.subarray(i-PEN,i):null);}}
 if(r.sites.length>32){r.why='too many callers';return r;}
 if(!r.sites.length){r.why='no caller of the character routine';return r;}
 {const type=Object.values(r.kinds).filter(k=>k==='type').length;if(type!==1){r.why=type?'several typewriter callers':'no typewriter caller';return r;}}
 /* a name window caller beside the page drawn again draws that page's name (pgname); only the typewriter is the line and the live name the name:
    the page and its name also draw the backlog page, which is never left undrawn (docs/engine-reallive-embed.md) */
 {const at=k=>Number(Object.keys(r.kinds).find(s=>r.kinds[s]===k)),typeAt=at('type'),pageAt=at('page');
  for(const s of Object.keys(r.kinds)){const v=Number(s);if(r.kinds[s]==='name'&&pageAt&&Math.abs(v-pageAt)<Math.abs(v-typeAt))r.kinds[s]='pgname';
   if(r.kinds[s]==='type')r.roles[s]='line';else if(r.kinds[s]==='name')r.roles[s]='name';}}
 r.ok=true;return r;
}
/* the .text section of a PE file (x86 only) */
function textOf(buf){
 const pe=buf.readUInt32LE(0x3c);if(buf.toString('latin1',pe,pe+4)!=='PE\0\0')throw Error('not a PE file');
 if(buf.readUInt16LE(pe+4)!==0x14c)throw Error('not x86');
 const n=buf.readUInt16LE(pe+6),opt=buf.readUInt16LE(pe+20),base=buf.readUInt32LE(pe+24+28),sec=pe+24+opt;
 for(let i=0;i<n;i++){const o=sec+i*40,ch=buf.readUInt32LE(o+36);if(!(ch&0x20000000))continue;
  const vsize=buf.readUInt32LE(o+8),rva=buf.readUInt32LE(o+12),raw=buf.readUInt32LE(o+16),rawPtr=buf.readUInt32LE(o+20);
  return {code:buf.subarray(rawPtr,rawPtr+Math.min(raw,vsize||raw)),va:base+rva,base};}
 throw Error('no code section');
}
function scanFile(file){const t=textOf(require('node:fs').readFileSync(file));return {base:t.base,...find([{va:t.va,code:t.code}])};}
/* the windows a fixture keeps of one exe: the routine's head and every call site */
function windows(segs,r){
 const at=va=>segs.find(s=>va>=s.va&&va<s.va+s.code.length),w=[[r.draw-0x10,r.draw+0x50]];
 for(const s of r.sites)w.push([s-0x50,s+8]); /* the 72 bytes before each call decide its role and kind */
 w.sort((a,b)=>a[0]-b[0]);const merged=[];
 for(const x of w){const last=merged[merged.length-1];if(last&&x[0]<=last[1])last[1]=Math.max(last[1],x[1]);else merged.push(x.slice());}
 return merged.map(([a,b])=>{const s=at(a);return {va:a,code:s.code.subarray(a-s.va,b-s.va)};});
}
const hex=v=>'0x'+v.toString(16);
function describe(r,base=0){if(!r.ok)return {ok:false,why:r.why};const by=kind=>r.sites.filter(s=>(r.kinds[s]||null)===kind).map(hex);
 return {ok:true,draw:hex(r.draw),hook:hex(r.hook),sites:r.sites.map(hex),type:by('type'),page:by('page'),string:by('string'),name:by('name'),pgname:by('pgname'),none:by(null),...(base?{rva:r.sites.map(s=>(s-base).toString(16))}:{})};}
module.exports={find,textOf,scanFile,windows,describe,roleOfTail,kindOf,HOOK_OFFSET};
if(require.main===module)for(const f of process.argv.slice(2)){try{const r=scanFile(f);console.log(JSON.stringify({file:f,...describe(r,r.base)}));}catch(e){console.log(JSON.stringify({file:f,error:e.message}));}}
