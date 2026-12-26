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
/* The captions of the game's choices: the texts its scenario hands to the function every one of these games registers a choice
   with: 選択肢, in Rance X ■選択肢, in ランス01（兰斯01） and ランス03（兰斯03） 制御／選択肢, in some 選択肢登録 or ＣＧ選択肢 as well, so
   any name that ends so. A caption the scenario puts together while it runs is not among them. A caption with line breaks counts row
   by row, as it is drawn. */
const CHOICE=['選択肢','選択肢登録'];
/* ランスIX（兰斯9） and ランス・クエスト（兰斯任务）: 選択_項目追加(値, 見出し, 数, 数, 数, 補助, 数), the caption with other arguments behind it */
const ITEM=['選択_項目追加','選択_拡張項目追加'],ITEM_ARGS=8;
/* What the characters say in a battle: not messages, a box of its own that goes after two seconds. 戦国ランス（战国兰斯） hands them to
   Ｐ合戦会話 with `@` between the rows, ランス・クエスト（兰斯任务） to セリフ登録 and 敵台詞登録 with `r`. */
const TALK=['合戦会話','合戦会話２','セリフ登録','敵台詞登録'],ROW_END=/[@r\n]|\\n/;
const OP={push:0,callfunc:48,string:65,func:97,aref:121};
const section=(b,tag,from)=>{for(let at=b.indexOf(tag,from,'latin1');at>=0&&at+8<=b.length;at=b.indexOf(tag,at+1,'latin1')){const n=b.readUInt32LE(at+4);if(n>0&&n<b.length-at)return {at:at+8,n};}return null;};
/* half-width katakana lead no pair, so a search in the bytes needs the name whole: NUL behind it, the function's address before it */
const sjis=(()=>{let table=null;return text=>{
 if(!table){table=new Map();const d=new TextDecoder('shift_jis');for(let hi=0x81;hi<0xfd;hi++)if(hi<0xa0||hi>=0xe0)for(let lo=0x40;lo<0xfd;lo++){const c=d.decode(Uint8Array.of(hi,lo));if(c.length===1&&c!=='\ufffd'&&!table.has(c))table.set(c,[hi,lo]);}}
 return Buffer.from([...text].flatMap(c=>table.get(c)||[c.charCodeAt(0)&255]));};})();
/* the texts the script hands as constants to the functions whose name ends in one of `names` */
function handed(b,names,all=false){
 const code=section(b,'CODE',0),strings=code&&section(b,'STR0',code.at+code.n);if(!strings)return [];
 const op=at=>b.readUInt16LE(code.at+at),arg=at=>b.readInt32LE(code.at+at+2);
 const starts=[];let p=strings.at;for(let i=0;i<strings.n;i++){const e=b.indexOf(0,p);if(e<0)return [];starts.push(p);p=e+1;}
 const wanted=new Set();
 for(const name of names){const bytes=Buffer.concat([sjis(name),Buffer.from([0])]);
  for(let q=b.indexOf(bytes,code.at+code.n);q>=0;q=b.indexOf(bytes,q+1))
   for(let from=q;from>=q-40&&from>=code.at+code.n+4;from--){const a=b.readInt32LE(from-4);if(a>=6&&a<code.n&&op(a-6)===OP.func){wanted.add(arg(a-6));break;}if(from<q&&!b[from])break;}}
 const found=new Set(),decode=new TextDecoder('shift_jis');
 for(const index of wanted){const call=Buffer.alloc(6);call.writeUInt16LE(OP.callfunc);call.writeInt32LE(index,2);
  for(let k=b.indexOf(call,code.at);k>=0&&k<code.at+code.n;k=b.indexOf(call,k+1)){const at=k-code.at;
   /* the caption is the last argument, or the one before a number; a reference is turned into a value in between */
   if(all){
    /* every constant among the arguments, as far back as nothing but constants is handed over */
    for(let back=6,k=0;k<ITEM_ARGS&&at>=back;back+=6,k++){
     if(op(at-back)===OP.push)continue;
     if(op(at-back)!==OP.string)break;
     const s=starts[arg(at-back)];if(s===undefined)break;
     const text=decode.decode(b.subarray(s,b.indexOf(0,s)));if(text&&!text.includes('@'))found.add(text);   // with `@` between its rows: the note under the choices
    }
    continue;
   }
   for(const [back,ok] of [[6,true],[12,at>=6&&op(at-6)===OP.push],[8,at>=2&&op(at-2)===OP.aref]])if(ok&&at>=back&&op(at-back)===OP.string){
    const s=starts[arg(at-back)];if(s===undefined)break;
    found.add(decode.decode(b.subarray(s,b.indexOf(0,s))));
    break;}
  }}
 return [...found];
}
const rowsOf=(text,end)=>text.split(end).map(r=>r.replace(/^[ \u3000]+|[ \u3000]+$/g,'')).filter(Boolean);
function choices(buf){const b=plain(buf);return b?[...new Set([...handed(b,CHOICE),...handed(b,ITEM,true)].flatMap(t=>rowsOf(t,/\\n|\n/)))]:[];}
/* the battle lines, each as its rows */
function talk(buf){const b=plain(buf);return b?handed(b,TALK).map(t=>rowsOf(t,ROW_END)).filter(r=>r.length&&r.length<=4&&/[\u3041-\u30ff\u4e00-\u9fff]/.test(r.join(''))):[];}
const memo=new Map();
function read(dir){
 const file=ainOf(dir);if(!file)return null;
 let st;try{st=fs.statSync(file);}catch{return null;}
 if(st.size>MAX_FILE)return null;
 const key=file+'|'+st.size+'|'+st.mtimeMs,hit=memo.get(dir);
 if(hit&&hit.key===key)return hit;
 const got={key,libs:null,messages:0,choices:[],talk:[]};
 try{const buf=fs.readFileSync(file);got.libs=libraries(buf);got.messages=messages(buf);got.choices=choices(buf);got.talk=talk(buf);}catch{}
 memo.set(dir,got);
 return got;
}
const librariesOf=dir=>read(dir)?.libs||null;
const messagesOf=dir=>read(dir)?.messages||0;
const choicesOf=dir=>read(dir)?.choices||[],talkOf=dir=>read(dir)?.talk||[];
/* the view the game was authored for: ViewWidth / ViewHeight of System40.ini or AliceStart.ini */
function viewOf(dir){
 for(const ini of ['System40.ini','AliceStart.ini']){
  let text;try{text=new TextDecoder('shift_jis').decode(fs.readFileSync(path.join(dir,ini)));}catch{continue;}
  const w=/^\s*ViewWidth\s*=\s*(\d{3,5})\s*$/m.exec(text),h=/^\s*ViewHeight\s*=\s*(\d{3,5})\s*$/m.exec(text);
  if(w&&h)return [Number(w[1]),Number(h[1])];
 }
 return null;
}
module.exports={plain,libraries,librariesOf,messages,messagesOf,choices,choicesOf,talk,talkOf,sjis,ainOf,viewOf,mtBytes};
