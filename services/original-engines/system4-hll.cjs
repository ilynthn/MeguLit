// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* AliceSoft System4: the library functions a game's .ain declares (section HLL0), in the order the engine numbers them.
   The games from 2011 on carry their libraries inside the exe and call them by (library, function index); the index
   is the position in this section, so the draw observer (native/megulithook/AliceDraw.h) is handed the numbers it needs
   from here and never from a per-game table.

   Format knowledge: libsys4 src/ain.c and src/mt19937int.c (nunuhara, GPL-2.0-or-later; see THIRD-PARTY.md). An .ain is
   either "AI2\0\0\0\0\0" + inflated size + deflated size + a zlib stream, or the plain sections xored byte by byte with
   the low bytes of MT19937 seeded 0x5D3E3. Sections are tagged; HLL0 is
     int32 libraries, then per library: name\0, int32 functions, then per function: name\0, return type, int32 arguments,
     then per argument: name\0, type
   where a type is one int32 before version 14 and (data, struct, rank[, element type…]) from 14 on. */
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');

const MAX_FILE=256<<20;
function mtBytes(buf,seed){
 const mt=new Uint32Array(624);mt[0]=seed>>>0;
 /* the 1998 seeding (multiply by 69069), not the 2002 one */
 for(let i=1;i<624;i++)mt[i]=Math.imul(mt[i-1],69069)>>>0;
 let at=624;const out=Buffer.allocUnsafe(buf.length);
 for(let n=0;n<buf.length;n++){
  if(at>=624){
   for(let k=0;k<624;k++){const y=(mt[k]&0x80000000)|(mt[(k+1)%624]&0x7fffffff);mt[k]=(mt[(k+397)%624]^(y>>>1)^((y&1)?0x9908b0df:0))>>>0;}
   at=0;
  }
  let y=mt[at++];y^=y>>>11;y^=(y<<7)&0x9d2c5680;y^=(y<<15)&0xefc60000;y^=y>>>18;
  out[n]=buf[n]^(y&0xff);
 }
 return out;
}
/* the plain sections of an .ain file, or null when it is not a System4 one */
function plain(buf){
 if(!Buffer.isBuffer(buf)||buf.length<16)return null;
 if(buf.subarray(0,8).equals(Buffer.from('AI2\0\0\0\0\0','latin1'))){
  const size=buf.readUInt32LE(8);if(!size||size>MAX_FILE)return null;
  try{const out=zlib.inflateSync(buf.subarray(16),{maxOutputLength:size});return out.toString('latin1',0,4)==='VERS'?out:null;}catch{return null;}
 }
 /* the first tag of an encrypted file is VERS once decoded */
 const head=mtBytes(buf.subarray(0,8),0x5D3E3);
 if(head.toString('latin1',0,4)!=='VERS')return null;
 return mtBytes(buf,0x5D3E3);
}
const NAME=/^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
function readLibraries(b,at,version){
 let p=at;
 const int=()=>{if(p+4>b.length)throw Error('AIN_END');const v=b.readInt32LE(p);p+=4;return v;};
 const str=()=>{const e=b.indexOf(0,p);if(e<0||e-p>256)throw Error('AIN_STRING');const s=b.toString('latin1',p,e);p=e+1;return s;};
 const type=depth=>{
  if(version<14)return int();
  const data=int();int();const rank=int();
  if(version>=11&&rank){if(rank!==1||depth>8)throw Error('AIN_TYPE');type(depth+1);}
  return data;
 };
 const count=int();if(count<1||count>512)throw Error('AIN_LIBRARIES');
 const libs=new Map();
 for(let i=0;i<count;i++){
  const name=str();if(!NAME.test(name))throw Error('AIN_LIBRARY_NAME');
  const n=int();if(n<0||n>8192)throw Error('AIN_FUNCTIONS');
  const fns=[];
  for(let k=0;k<n;k++){
   const fn=str();if(!NAME.test(fn))throw Error('AIN_FUNCTION_NAME');
   const ret=type(0);
   const argc=int();if(argc<0||argc>100)throw Error('AIN_ARGUMENTS');
   const args=[];
   for(let a=0;a<argc;a++){str();args.push(type(0));}
   fns.push({name:fn,ret,args});
  }
  libs.set(name,fns);
 }
 return libs;
}
/* Map(library name -> [{name, ret, args}, …] in the file's order: a function's place is the number the game calls it by;
   ret and args are the .ain type codes, 10 int, 11 float, 12 string, 47 bool) of an .ain buffer; null when the file has no
   readable library section */
function libraries(buf){
 const b=plain(buf);if(!b)return null;
 const version=b.readInt32LE(4);
 const tag=Buffer.from('HLL0','latin1');
 /* the tag can also occur inside the code section: the section is the occurrence that reads as a whole */
 for(let at=b.indexOf(tag);at>=0;at=b.indexOf(tag,at+1)){
  try{const libs=readLibraries(b,at+4,version);if(libs.size)return libs;}catch{}
 }
 return null;
}
/* the game folder's System4 .ain (the one the ini names, else the only one) */
function ainOf(dir){
 let names;try{names=fs.readdirSync(dir).filter(n=>/\.ain$/i.test(n));}catch{return null;}
 if(!names.length)return null;
 let wanted=null;
 for(const ini of ['System40.ini','AliceStart.ini']){
  let text;try{text=fs.readFileSync(path.join(dir,ini));}catch{continue;}
  const m=/^\s*CodeName\s*=\s*"([^"\r\n]{1,200})"/m.exec(new TextDecoder('shift_jis').decode(text));
  if(m){wanted=names.find(n=>n.toLowerCase()===m[1].toLowerCase())||null;break;}
 }
 const name=wanted||(names.length===1?names[0]:null);
 return name?path.join(dir,name):null;
}
/* how many texts the scenario hands over with the script machine's message instruction (section MSG0, or MSG1 with a second
   number after the count): 0 when the game passes its messages some other way */
function messages(buf){
 const b=plain(buf);if(!b)return 0;
 for(const tag of ['MSG0','MSG1'])for(let at=b.indexOf(tag,0,'latin1');at>=0&&at+8<=b.length;at=b.indexOf(tag,at+1,'latin1')){
  const n=b.readUInt32LE(at+4);if(n>0&&n<b.length-at)return n;
 }
 return 0;
}
const memo=new Map();
function read(dir){
 const file=ainOf(dir);if(!file)return null;
 let st;try{st=fs.statSync(file);}catch{return null;}
 if(st.size>MAX_FILE)return null;
 const key=file+'|'+st.size+'|'+st.mtimeMs,hit=memo.get(dir);
 if(hit&&hit.key===key)return hit;
 const got={key,libs:null,messages:0};
 try{const buf=fs.readFileSync(file);got.libs=libraries(buf);got.messages=messages(buf);}catch{}
 memo.set(dir,got);
 return got;
}
const librariesOf=dir=>read(dir)?.libs||null;
const messagesOf=dir=>read(dir)?.messages||0;
/* the view the game was authored for: ViewWidth / ViewHeight of System40.ini or AliceStart.ini */
function viewOf(dir){
 for(const ini of ['System40.ini','AliceStart.ini']){
  let text;try{text=new TextDecoder('shift_jis').decode(fs.readFileSync(path.join(dir,ini)));}catch{continue;}
  const w=/^\s*ViewWidth\s*=\s*(\d{3,5})\s*$/m.exec(text),h=/^\s*ViewHeight\s*=\s*(\d{3,5})\s*$/m.exec(text);
  if(w&&h)return [Number(w[1]),Number(h[1])];
 }
 return null;
}
module.exports={plain,libraries,librariesOf,messages,messagesOf,ainOf,viewOf,mtBytes};
