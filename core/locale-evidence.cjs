// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (task 1225, row 29: an old game outside the engine list came up garbled on Chinese Windows at its first start, because the
   Japanese locale was only recommended for engines on the list in core/locale-emulator.cjs). What the program itself says, from its
   own file only (nothing runs):
   - 32-bit, not packed (a packer's import table says nothing about the program inside);
   - ANSI: it imports a window or text function in its A form (CreateWindowExA, TextOutA ...) and none of them in the W form, and
     imports nothing from user32 or gdi32 by number alone (such an import could be either form);
   - Japanese: version resource language 0x0411, or Shift-JIS text with kana in the file, or kana in the file name;
   - not Chinese: no version resource language of Chinese, and no GBK text with simplified-only characters (a Chinese patch can
     keep the Japanese version resource and replace only the text).
   Anything that cannot be read cleanly (a cut or damaged header, a file over the size limit) gives clear:false, and then nothing is
   recommended. Results are kept per path, size and modification time. */
const fs=require('node:fs'),path=require('node:path');
const LIMIT=32<<20,KEEP=2000;
const PAIRS=['CreateWindowEx','RegisterClass','RegisterClassEx','DefWindowProc','TextOut','ExtTextOut','DrawText','DrawTextEx','CreateFont','CreateFontIndirect','SetWindowText','MessageBox'];
const A=new Set(PAIRS.map(n=>n+'A')),W=new Set(PAIRS.map(n=>n+'W'));
const TEXT_DLLS=/^(user32|gdi32)(\.dll)?$/i;
const PACKER=/^(upx\d?|\.?aspack|\.adata|\.?mpress\d|\.?nsp\d|\.petite|\.packed|\.themida|\.winlice|\.vmp\d|\.enigma\d|\.boom|pec\d|\.pelock|\.yp|\.svkp|\.perplex|kkrunchy|\.mew|\.fsg)$/i;
// characters that only simplified Chinese writes this way: Japanese text, in Shift-JIS or not, has none of them
const SIMPLIFIED=new Set([...'这们个说么还对过发现开关问题从实应该样设读档继续确认选择请为时进']);
const cache=new Map();

function parse(buf){
 const u16=o=>{if(o<0||o+2>buf.length)throw RangeError('cut');return buf.readUInt16LE(o);},u32=o=>{if(o<0||o+4>buf.length)throw RangeError('cut');return buf.readUInt32LE(o);};
 if(u16(0)!==0x5a4d)throw RangeError('not MZ');
 const pe=u32(0x3c);if(u32(pe)!==0x4550)throw RangeError('not PE');
 const machine=u16(pe+4),count=u16(pe+6),optSize=u16(pe+20),opt=pe+24;
 if(machine!==0x14c||u16(opt)!==0x10b||count<1||count>96)return {machine};
 const base=u32(opt+28),dirCount=Math.min(u32(opt+92),16),dir=i=>i<dirCount?{rva:u32(opt+96+i*8),size:u32(opt+100+i*8)}:{rva:0,size:0};
 const sections=[];for(let i=0,s=opt+optSize;i<count;i++,s+=40){u32(s+36);
  sections.push({name:buf.toString('latin1',s,s+8).replace(/\0+$/,''),vsize:u32(s+8),va:u32(s+12),raw:u32(s+20),rawSize:u32(s+16),flags:u32(s+36)});}
 const code=sections.filter(s=>s.flags&0x20000000).map(s=>[s.raw,s.raw+s.rawSize]);
 const packed=sections.some(s=>PACKER.test(s.name)||(s.flags&0x20000000)&&s.rawSize===0&&s.vsize>0);
 const off=rva=>{const s=sections.find(x=>rva>=x.va&&rva<x.va+Math.max(x.vsize,x.rawSize));if(!s||rva-s.va>=s.rawSize)throw RangeError('rva');const o=s.raw+rva-s.va;if(o>=buf.length)throw RangeError('cut');return o;};
 const str=o=>{const end=buf.indexOf(0,o);if(end<0||end-o>512)throw RangeError('name');return buf.toString('latin1',o,end);};
 const names=new Map(),byNumber=new Set();
 const thunks=(dll,at)=>{for(let n=0;;n++,at+=4){if(n>8192)throw RangeError('thunks');const t=u32(at);if(!t)break;
  if(t&0x80000000){byNumber.add(dll.toLowerCase());continue;}names.set(str(off(t)+2),dll);}};
 const imp=dir(1);if(imp.rva)for(let d=off(imp.rva),n=0;;n++,d+=20){if(n>1024)throw RangeError('imports');const name=u32(d+12),first=u32(d),iat=u32(d+16);
  if(!name&&!first&&!iat)break;thunks(str(off(name)),off(first||iat));}
 // delay-loaded imports (attribute bit 0: RVAs, else addresses with the image base)
 const delay=dir(13);if(delay.rva)for(let d=off(delay.rva),n=0;;n++,d+=32){if(n>1024)throw RangeError('delay');const attr=u32(d),name=u32(d+4),int=u32(d+16);
  if(!name)break;const rva=v=>attr&1?v:v-base;thunks(str(off(rva(name))),off(rva(int)));}
 // the version resource's languages: type 16 (RT_VERSION), any name, every language under it
 const languages=[],res=dir(2);
 if(res.rva){const root=off(res.rva),entries=o=>{const n=u16(o+12)+u16(o+14);if(n>4096)throw RangeError('res');return Array.from({length:n},(_,i)=>({id:u32(o+16+i*8),to:u32(o+20+i*8)}));};
  for(const t of entries(root))if(t.id===16&&t.to&0x80000000)for(const nm of entries(root+(t.to&0x7fffffff)))if(nm.to&0x80000000)for(const lang of entries(root+(nm.to&0x7fffffff)))languages.push(lang.id&0xffff);}
 return {machine,packed,names,byNumber,languages,code};
}
/* GBK byte pairs (GB2312's characters, leads B0..F7) of the simplified-only characters, found once from the decoder itself */
let pairs;const simplifiedPairs=()=>{if(pairs)return pairs;pairs=new Set();const all=[];for(let l=0xb0;l<=0xf7;l++)for(let t=0xa1;t<=0xfe;t++)all.push(l,t);
 const chars=new TextDecoder('gbk').decode(Buffer.from(all));for(let i=0;i<chars.length;i++)if(SIMPLIFIED.has(chars[i]))pairs.add(all[2*i]<<8|all[2*i+1]);return pairs;};
/* one run of text bytes, walked as Shift-JIS and as GBK by byte values alone (no decoder: a program holds millions of such runs) */
function walk(b,s,e,out){
 let wide=0,half=0,kana=0,ok=true;
 for(let i=s;i<e;i++){const c=b[i];if(c<0x80)continue;if(c>=0xa1&&c<=0xdf){half++;continue;}
  const t=b[i+1];if(i+1<e&&(c>=0x81&&c<=0x9f||c>=0xe0&&c<=0xfc)&&(t>=0x40&&t<=0x7e||t>=0x80&&t<=0xfc)){wide++;if(c===0x82&&t>=0x9f&&t<=0xf1||c===0x83&&t>=0x40&&t<=0x96)kana++;i++;continue;}
  ok=false;break;}
 if(ok&&kana>=2&&kana>=wide*0.25&&half<=(wide+half)*0.1){out.kana+=kana;return;}
 let han=0,common=0;const found=[],simple=simplifiedPairs();
 for(let i=s;i<e;i++){const c=b[i];if(c<0x80)continue;const t=b[i+1];if(i+1>=e||c<0x81||c>0xfe||t<0x40||t>0xfe||t===0x7f)return;i++;
  if(c>=0xa1&&c<=0xa9)continue;han++;if(c>=0xb0&&c<=0xf7&&t>=0xa1){common++;if(simple.has(c<<8|t))found.push(c<<8|t);}}
 if(han>=3&&common>=han*0.8)for(const p of found)out.simplified.add(p);
}
/* the text in the file outside its code: NUL-ended runs of non-control bytes with four or more high bytes */
function text(buf,code){
 const out={kana:0,simplified:new Set()};
 for(let i=0;i<buf.length;){
  const skip=code.find(([a,z])=>i>=a&&i<z);if(skip){i=skip[1];continue;}
  if(buf[i]<0x80){i++;continue;}
  let s=i;while(s>0&&buf[s-1]>=0x20&&buf[s-1]<0x7f)s--;
  let e=i,high=0;while(e<buf.length&&(buf[e]>=0x80||buf[e]>=0x20&&buf[e]<0x7f||buf[e]===9||buf[e]===10||buf[e]===13)){if(buf[e]>=0x80)high++;e++;}
  // a C string: NUL on both sides (random bytes in tables and pictures rarely are)
  if(high>=4&&e-s<=4096&&buf[e]===0&&(s===0||buf[s-1]===0))walk(buf,s,e,out);i=Math.max(e,i+1);
 }
 return {kana:out.kana,simplified:out.simplified.size};
}
function read(exe){
 const st=fs.statSync(exe);if(!st.isFile()||st.size>LIMIT)return {clear:false,reason:'size'};
 const buf=fs.readFileSync(exe);let pe;try{pe=parse(buf);}catch(e){return {clear:false,reason:'header'};}
 if(pe.machine!==0x14c)return {clear:false,reason:'not-x86'};
 if(pe.packed)return {clear:false,reason:'packed'};
 const imported=[...pe.names.keys()],a=imported.filter(n=>A.has(n)),w=imported.filter(n=>W.has(n));
 if([...pe.byNumber].some(d=>TEXT_DLLS.test(d)))return {clear:false,reason:'by-number'};
 const ansi=a.length>0&&w.length===0,t=text(buf,pe.code),name=/[\u3041-\u3096\u30a1-\u30fa]/.test(path.basename(exe));
 const chinese=pe.languages.some(l=>(l&0x3ff)===0x04)||t.simplified>=3;
 const japanese=pe.languages.includes(0x0411)||t.kana>=4||name;
 return {clear:true,ansi,japanese,chinese,languages:pe.languages,kana:t.kana,simplified:t.simplified,reason:!ansi?'unicode':chinese?'chinese':!japanese?'no-japanese':''};
}
/* what the program says about itself, kept per path, size and modification time */
function evidence(exe){
 let st;try{st=fs.statSync(exe);}catch{return {clear:false,reason:'missing'};}
 const key=path.resolve(exe)+'|'+st.size+'|'+st.mtimeMs,hit=cache.get(key);if(hit)return hit;
 let value;try{value=read(exe);}catch{value={clear:false,reason:'read'};}
 for(const k of cache.keys())if(k.startsWith(path.resolve(exe)+'|'))cache.delete(k);
 cache.set(key,value);if(cache.size>KEEP)cache.delete(cache.keys().next().value);
 return value;
}
const wantsJapanese=exe=>{const e=evidence(exe);return e.clear&&e.ansi&&e.japanese&&!e.chinese;};
module.exports={evidence,wantsJapanese,LIMIT,_cache:cache};
