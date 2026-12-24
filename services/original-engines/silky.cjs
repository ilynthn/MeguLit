// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E576 Silky's family: Silky Engine (Silky's, Silky's Plus), AI6WIN and AI5WIN (elf / Silky's). One reader for the family,
   built on kit.cjs (E573): the archive layouts are kit tables, the scripts one opcode walk with a table per version.
   Format references (read, not copied): GARbro ArcFormats/Silky/{ArcARC,ArcIFL,ArcAi6Win}.cs and elf/ArcAi5Win.cs
   (morkt, MIT); TesterTesterov mesScriptAsseAndDisassembler (silky_mes.py), AI6WINScriptTool (ai6win_mes.py) and
   AI5WINScriptTool (ai5win_mes.py) (GPL-2.0 / GPL-3.0) for the .mes layout and opcode tables.
     Silky .arc    i32 count, count × {char name[32], u32 offset, u32 size}
     IFL           "IFLS", u32 data offset, i32 count, count × {char name[16], u32 offset, u32 size}; "CMP_" entries are
                   u32 unpacked at +4 and LZSS from +12 (window filled with 0x20)
     AI6WIN .arc   i32 count, count × {name[0x104] (byte j minus (length + 1 - j)), u32be size, u32be unpacked, u32be
                   offset}; packed entries LZSS
     AI5WIN .arc   i32 count, count × {name[n] XOR k, u32 size ^ a, u32 offset ^ b}; n is 0x14 / 0x1E / 0x20 / 0x100 and
                   k / a / b are recovered from the first two entries (GARbro GuessSchemes); .mes entries LZSS
     indexed .arc  the programs with Unicode scripts (E701): u32 index length, entries with names of their own length, see
                   indexedList; packed entries LZSS
     .mes          Silky: u32 n1, u32 n2, (n1 + n2) offsets, then code; AI6WIN: u32 n, n offsets, then code. One-byte
                   opcodes; 0x0A / 0x0B carry the text as C strings (Silky's 0x0A packs hiragana: a byte below 0x81 is the
                   Shift-JIS code 0x829E + byte), 0x33 pushes a string (choices, names and file names).
   E644 AI5WIN scripts (TesterTesterov AI5WINScriptTool ai5win_mes.py, GPL-2.0, read for the layout): three versions.
     v0 (~1999)  u16 code offset + a header string; v1 (~2000) no header; v2 (~2005) u32 n + n offsets, like AI6WIN
     operands    B / H / I fixed, S a C string, C an expression: bytes until 0xFF where 0x80 / 0xA0 / 0xC0 / 0xF5-0xF8
                 take one more byte, 0xF1 / 0xF3 two, 0xF2 four (any other byte stands alone); V a list of {1 S | 2 C}
                 ending 0; G a list of {non-zero, C} ending 0; F a byte consumed only when it is 0
     0x01 TEXT carries the shown text (0x02 SYSTEM_TEXT from v1 on); EB A1-EB AF are inline markers
   The version is the one whose table walks the code to its last byte. AI5WIN .dat archives (GARbro elf/ArcAi5DAT.cs:
   u32 count ^ key, u32 key, entries {u32 size ^ key, u32 offset ^ key, name[0x14] ^ the first name's last byte}) are
   listed too. */
const fs=require('node:fs'),path=require('node:path'),kit=require('./kit.cjs');

/* ---- archives --------------------------------------------------------------------------------------------------- */
const SILKY_ARC={count:{at:0,type:'i32le'},entries:4,fields:[{name:'name',type:'cstr',size:32},{name:'offset',type:'u32le'},{name:'size',type:'u32le'}],
 validate:(e,size)=>/^[\x20-\x7e]+$/.test(e.name)};
const IFL={magic:'IFLS',count:{at:8,type:'i32le'},entries:12,fields:[{name:'name',type:'cstr',size:16},{name:'offset',type:'u32le'},{name:'size',type:'u32le'}]};
function ai6List(file){const size=kit.size(file),h=kit.head(file,4);if(h.length<4)return null;const count=h.readInt32LE(0);if(count<=0||count>100000||4+count*0x110>size)return null;
 const idx=kit.readAt(file,4,count*0x110),out=[];
 for(let i=0;i<count;i++){const p=i*0x110,raw=Buffer.from(idx.subarray(p,p+0x104));let n=raw.indexOf(0);if(n===0)return null;if(n<0)n=0x104;let key=(n+1)&255;
  for(let j=0;j<n;j++){raw[j]=(raw[j]-key)&255;key=(key-1)&255;if(raw[j]<0x20&&raw[j]!==0)return null;}
  const sz=idx.readUInt32BE(p+0x104),unpacked=idx.readUInt32BE(p+0x108),offset=idx.readUInt32BE(p+0x10c);if(offset<4+count*0x110||offset+sz>size)return null;
  out.push({name:kit.SJIS.decode(raw.subarray(0,n)),offset,size:sz,unpacked,packed:sz!==unpacked});}
 return out;}
/* the later programs: u32le length of the index, entries {u8 n, name[n] (byte j minus (n - j)), u32be size, u32be unpacked, u32be offset} */
function indexedList(file){const size=kit.size(file),h=kit.head(file,5);if(h.length<5)return null;const length=h.readUInt32LE(0);if(length<14||length>0x4000000||4+length>size||!h[4])return null;
 const idx=kit.readAt(file,4,length),out=[];
 for(let p=0;p<length;){const n=idx[p++];if(!n||p+n+12>length)return null;const raw=Buffer.from(idx.subarray(p,p+n));for(let j=0;j<n;j++){raw[j]=(raw[j]+n-j)&255;if(raw[j]<0x20)return null;}p+=n;
  const sz=idx.readUInt32BE(p),unpacked=idx.readUInt32BE(p+4),offset=idx.readUInt32BE(p+8);p+=12;if(offset<4+length||offset+sz>size)return null;
  out.push({name:kit.SJIS.decode(raw),offset,size:sz,unpacked,packed:sz!==unpacked});}
 return out;}
function ai5List(file){const size=kit.size(file),h=kit.head(file,4);if(h.length<4)return null;const count=h.readInt32LE(0);if(count<2||count>100000)return null;
 for(const nl of [0x14,0x1e,0x20,0x100]){const dataAt=(nl+8)*count+4;if(dataAt>size)continue;const idx=kit.readAt(file,4,dataAt-4);
  const nameKey=idx[nl-1],firstSize=idx.readUInt32LE(nl),firstOff=idx.readUInt32LE(nl+4),offKey=(dataAt^firstOff)>>>0;if(nl+8+nl+8>idx.length)continue;
  const second=(idx.readUInt32LE((nl+8)+nl+4)^offKey)>>>0;if(second<dataAt||second>=size)continue;const sizeKey=((second-dataAt)^firstSize)>>>0;if(!offKey||!sizeKey)continue;
  const out=[];let ok=true;for(let i=0;i<count&&ok;i++){const p=i*(nl+8),nb=Buffer.from(idx.subarray(p,p+nl));let n=0;for(;n<nl;n++){nb[n]^=nameKey;if(!nb[n])break;if(nb[n]<0x20){ok=false;break;}}
   const sz=(idx.readUInt32LE(p+nl)^sizeKey)>>>0,off=(idx.readUInt32LE(p+nl+4)^offKey)>>>0;if(!ok||!n||off<dataAt||off+sz>size){ok=false;break;}out.push({name:kit.SJIS.decode(nb.subarray(0,n)),offset:off,size:sz,packed:/\.(mes|lib|a6?|msk|x)$/i.test(kit.SJIS.decode(nb.subarray(0,n)))});}
  if(ok)return out.map(e=>({...e,ai5:true}));}
 return null;}
function ai5DatList(file){const size=kit.size(file),h=kit.head(file,0x24);if(h.length<0x24)return null;const key=h.readUInt32LE(4),count=(h.readUInt32LE(0)^key)>>>0;if(!count||count>100000)return null;
 const nk=h[0x23],idx=kit.readAt(file,8,count*0x1c);if(idx.length<count*0x1c)return null;const out=[];
 for(let i=0;i<count;i++){const p=i*0x1c,sz=(idx.readUInt32LE(p)^key)>>>0,off=(idx.readUInt32LE(p+4)^key)>>>0;if(off<count*0x1c+8||off+sz>size)return null;const nb=Buffer.from(idx.subarray(p+8,p+0x1c));let n=0;for(;n<nb.length;n++){nb[n]^=nk;if(!nb[n])break;if(nb[n]<0x20)return null;}if(!n)return null;
  const name=kit.SJIS.decode(nb.subarray(0,n));out.push({name,offset:off,size:sz,packed:/\.(mes|lib|a6?|msk|x)$/i.test(name),ai5:true});}
 return out;}
/* every archive kind of the family, tried in order: [{kind, list}] */
function listAny(file){const head=kit.head(file,4).toString('latin1');
 if(head==='IFLS'){const l=kit.table(file,IFL);return l?{kind:'ifl',list:l}:null;}
 for(const [kind,fn] of [['ai6',ai6List],['indexed',indexedList],['silky',f=>kit.table(f,SILKY_ARC)],['ai5',ai5List],['ai5',ai5DatList]]){let l=null;try{l=fn(file);}catch{l=null;}if(l&&l.length)return {kind,list:l};}
 return null;}
function readEntry(file,kind,e){const b=kit.readAt(file,e.offset,e.size);
 if(kind==='ifl'){if(b.length>12&&b.toString('latin1',0,4)==='CMP_'&&!/\.grd$/i.test(e.name))return kit.lzss(b.subarray(12),b.readUInt32LE(4),{fill:0x20});return b;}
 if(kind==='ai6'||kind==='indexed')return e.packed?kit.lzss(b,e.unpacked):b;
 if(kind==='ai5')return e.packed?kit.lzss(b):b;
 return b;}

/* ---- scripts ---------------------------------------------------------------------------------------------------- */
/* operand widths per opcode: 'z' a C string, numbers fixed bytes */
const t=entries=>new Map(entries.map(([op,e])=>[op,e]));
const COMMON=[[0x0a,'z'],[0x0b,'z'],[0x14,4],[0x15,4],[0x16,4],[0x17,0],[0x18,0],[0x19,4],[0x1a,4],[0x32,4],[0x33,'z'],...[0x34,0x35,0x37,0x38,0x39,0x3a,0x3b,0x3c,0x3d,0x3e,0x3f,0x40,0x41,0x42,0x43,0xfa,0xfb,0xfc,0xfd,0xfe,0xff].map(o=>[o,0])];
const {ai6Scene,messageSerial}=require('./ai6-rows.cjs');
const TABLES={
 silky:t([[0x00,0],[0x01,4],[0x02,0],[0x03,0],[0x04,0],[0x05,0],[0x06,0],[0x0c,0],[0x0d,0],[0x0e,0],[0x0f,0],[0x10,1],[0x11,0],[0x1b,4],[0x1c,1],[0x36,1],...COMMON]),
 ai6v1:t([...[0,1,2,3,4,5,6,7,8,9,0x0c,0x0d,0x0e,0x0f,0x11,0x12,0x13].map(o=>[o,0]),[0x10,1],[0x1b,1],[0x1d,0],[0x36,1],...COMMON]),
 ai6v0:t([...[0,1,2,3,4,5,6,7,8,9,0x0c,0x0d,0x0e,0x0f,0x10,0x11,0x12,0x13].map(o=>[o,0]),[0x1b,1],[0x1d,0],[0x36,0],...COMMON])};
/* where the code starts: Silky (two offset lists) or AI6WIN (one) */
function starts(b){const out=[];if(b.length<8)return out;const n1=b.readUInt32LE(0),n2=b.readUInt32LE(4);
 if(n1<100000&&n2<100000&&8+4*(n1+n2)<=b.length)out.push({at:8+4*(n1+n2),hdr:'silky'});if(n1<100000&&4+4*n1<=b.length)out.push({at:4+4*n1,hdr:'ai6'});return out;}
/* the version whose table walks the code to its end (a table that stops early on an unknown opcode is the wrong one) */
function walk(b,strict=false){let best=null;
 for(const s of starts(b))for(const [name,table] of Object.entries(TABLES)){if(s.hdr==='silky'&&name!=='silky'||s.hdr==='ai6'&&name==='silky')continue;
  if(strict){
   // An AI6 first offset of zero can look like the second Silky count.
   // Header offsets are relative to the code, never decoded text bytes.
   let valid=true;
   for(let i=s.hdr==='silky'?8:4;i<s.at;i+=4)if(b.readUInt32LE(i)>b.length-s.at){valid=false;break;}
   if(!valid)continue;
  }
  const strs=[],actions=[];
  let complete=s.at;
  const end=kit.opcodeWalk(b,op=>{const e=table.get(op);return e===undefined?undefined:[e];},(op,s2)=>{
   // opcodeWalk also returns the buffer length on a truncated operand.
   // Only an emitted instruction can advance the verified boundary.
   if(strict){
    const at=complete;
    complete+=1+(s2.length?s2[0].length+1:table.get(op));
    actions.push({op,at,end:complete});
   }
   for(const x of s2)strs.push({op,bytes:x});
  },{opWidth:1,start:s.at});
  if(strict&&(complete!==b.length||!strs.some(x=>x.op===0x0a||x.op===0x0b)&&
     !(s.hdr==='ai6'&&actions.some(a=>a.op===0x1a)&&strs.length)))continue;
  const score=end>=b.length?2:end/b.length;
  // In a tie prefer an opcode and message table that agree with one
  // another. Keep the physical indexer's version priority unchanged.
  const verified=strict&&actions.some(a=>messageSerial(b,a,s.at,s.hdr==='silky')!=null);
  if(!best||score>best.score||verified&&!best.verified)best={score,name,strs,...(strict&&{actions,verified})};}
 return best&&best.score===2?best:null;}
/* Silky's packed hiragana: a byte below 0x81 stands for the two-byte Shift-JIS code 0x829E + byte */
function unpackHiragana(b){const out=[];for(let i=0;i<b.length;i++){const c=b[i];if(c<0x81){const code=(c+0x829e)&0xffff;out.push(code>>8,code&255);}else{out.push(c);if(i+1<b.length)out.push(b[++i]);}}return Buffer.from(out);}
/* E644 AI5WIN: operand strings per version (ai5win_mes.py command_library) */
const AI5={
 0:{0:'',1:'S',2:'C',3:'BCG',4:'BCG',5:'CCG',6:'CBCG',7:'CBCG',8:'CBCG',9:'CI',0x0a:'I',0x0b:'C',0x0c:'',0x0d:'',0x0e:'CGI',0x0f:'CG',0x10:'',0x11:'V',0x12:'CI',0x13:'',0x14:'CG',0x15:'',0x16:'BCG',0x51:'H'},
 1:{0:'',1:'S',2:'S',3:'HCG',4:'BCG',5:'CCG',6:'CBCG',7:'CBCG',8:'CFCG',9:'CBCG',0x0a:'CBCG',0x0b:'CI',0x0c:'I',0x0d:'CV',0x0e:'V',0x0f:'V',0x10:'VI',0x11:'V',0x12:'V',0x13:'B',0x14:'CI',0x15:'',0x16:'BCG'}};
AI5[2]={...AI5[1],0x15:'CG',0x17:'I',0x18:'',0x1b:'CG',0x1c:'CI',0x1d:'CG',0x1f:'I'};
const AI5_STRUCT={0x80:1,0xa0:1,0xc0:1,0xf5:1,0xf6:1,0xf7:1,0xf8:1,0xf1:2,0xf3:2,0xf2:4};
function ai5Walk(b,version,actions){let p;if(version===0){if(b.length<2)return null;p=b.readUInt16LE(0);if(p<2||p>b.length)return null;}else if(version===1)p=0;else{if(b.length<4)return null;const n=b.readUInt32LE(0);if(n>100000||4+4*n>b.length)return null;p=4+4*n;}
 const T=AI5[version],out=[],need=k=>{if(p+k>b.length)throw 0;};
 const C=()=>{for(;;){need(1);const c=b[p++];if(c===0xff)return;const w=AI5_STRUCT[c];if(w){need(w);p+=w;}}};
 const S=()=>{const z=b.indexOf(0,p);if(z<0)throw 0;const s=b.subarray(p,z);p=z+1;return s;};
 try{while(p<b.length){const at=p,op=b[p++],e=T[op];if(e===undefined)return null;let text=null;
  for(const c of e){if(c==='B'){need(1);p+=1;}else if(c==='H'){need(2);p+=2;}else if(c==='I'){need(4);p+=4;}else if(c==='S'){const s=S();if(op===1||op===2)text=s;}else if(c==='C')C();
   else if(c==='V'){for(;;){need(1);const d=b[p++];if(d===0)break;if(d===1)S();else if(d===2)C();else return null;}}
   else if(c==='G'){for(;;){need(1);if(!b[p++])break;C();}}
   else if(c==='F'){need(1);if(!b[p])p++;}}
  actions?.push({op,at,end:p});
  if(text&&text.length)out.push({op,bytes:text});}}catch{return null;}
 return p===b.length?out:null;}
/* drop the EB A1-EB AF markers of a Shift-JIS string */
function ai5Markers(y){const o=[];for(let i=0;i<y.length;i++){const c=y[i];if(c===0xeb&&y[i+1]>=0xa1&&y[i+1]<=0xaf){i++;continue;}o.push(c);if((c>=0x81&&c<=0x9f||c>=0xe0&&c<=0xfc)&&i+1<y.length)o.push(y[++i]);}return Buffer.from(o);}
function ai5Strings(b,semantic=false){
 for(const version of [2,0,1]){
  const actions=semantic?[]:undefined,raw=ai5Walk(b,version,actions);
  if(raw?.length)return {version,raw,...(actions&&{actions}),text:raw.map(x=>({...x,bytes:ai5Markers(x.bytes)}))};
 }
 return null;
}
function ai5Parse(b){
 const script=ai5Strings(b);
 if(!script)return null;
 const {version,text}=script,dec=kit.decoder(text.map(x=>x.bytes)),lines=[],anchors=[];
 for(const {bytes:y} of text){if(!y.some(c=>c>=0x80)){anchors.push(y.toString('latin1'));continue;}const t=kit.trimBoth(dec.decode(y));if(t)lines.push(t);}
 return {lines,anchors,version};
}
function mesStrings(w){
 return w.strs.map(x=>({...x,bytes:w.name==='silky'&&x.op===0x0a?unpackHiragana(x.bytes):x.bytes}));
}
/* the text of a program with Unicode scripts stands beside the script, a table per scene and language (<scene>_J.MAP): u32 count,
   count × {u32 id, u32 offset}, UTF-16 strings that end in 0. "\\n" breaks the line, "\\r" stands on both sides of a reading, "\\i" turns italics on and off */
function mapLines(b){if(b.length<12)return null;const n=b.readUInt32LE(0),from=4+n*8;if(!n||n>100000||from+2>b.length||b.readUInt32LE(8)!==from)return null;
 const out=[];for(let i=0;i<n;i++){const at=b.readUInt32LE(8+i*8);let end=at;if(at<from||at>=b.length||at&1)return null;while(end+1<b.length&&b.readUInt16LE(end))end+=2;
  const line=b.toString('utf16le',at,end).replace(/\\r.*?\\r/g,'').replace(/\\n/g,'\n').replace(/\\i/g,'').trim();if(line)out.push(line);}
 return out;}
function parse(buf){const b=Buffer.isBuffer(buf)?buf:Buffer.from(buf),told=mapLines(b);if(told)return {lines:told,anchors:[]};
 const w=walk(b);
 if(!w){const a=ai5Parse(b);return a?{lines:a.lines,anchors:a.anchors}:{lines:kit.decodeRuns(b),anchors:[]};}/* AI5WIN, then unknown versions: the generic scan */
 const strs=mesStrings(w),dec=kit.decoder(strs.map(x=>x.bytes)),lines=[],anchors=[];
 for(const x of strs){if(!x.bytes.length)continue;if(!x.bytes.some(c=>c>=0x80)){anchors.push(x.bytes.toString('latin1'));continue;}const s=kit.trimBoth(dec.decode(x.bytes));if(s)lines.push(s);}
 return {lines,anchors};}

function mesScene(b,name){
 if(mapLines(b))return null;/* a table of texts: who speaks and what follows is in the script, by number */
 const {add}=require('./semantic-rows.cjs'),model={name,records:[],choices:[]};
 const w=walk(b,true),script=w?{raw:w.strs,text:mesStrings(w),actions:w.actions}:ai5Strings(b,true);
 if(!script)return null;
 const {raw,text,actions}=script,display=new Map();
 // The later AI6 encoding gives STLOC_VAR and MUL an extra byte.
 // Restrict field semantics to streams compatible with the older VM.
 if(w&&w.name!=='silky'&&!actions.some(a=>(a.op===0x10||a.op===0x36)&&a.end!==a.at+1)){
  return ai6Scene(b,name,actions,raw);
 }
 for(let i=0;i<raw.length;i++){
  if(w&&raw[i].op!==0x0a&&raw[i].op!==0x0b)continue;
  display.set(raw[i].bytes.byteOffset-b.byteOffset-1,text[i].bytes);
 }
 const dec=kit.decoder([...display.values()]);
 if(!w&&script.version>0){
  const decoded=new Map([...display].map(([pos,bytes])=>[pos,kit.trimBoth(dec.decode(bytes))]));
  return require('./ai5-rows.cjs').ai5Scene(b,model,actions,script.version,decoded);
 }
 // Silky TO_NEW_STRING and AI6 ESCAPE only join on a literal zero.
 // AI5 v0 has its own control grammar. Leave its strings separate.
 const newline=w?.name==='silky'?0x1c:w?0x1b:null;
 let line,join=false;
 function flush(){
  if(line)add(model,line.pos,'unknown','',{text:line.text.trimEnd(),role:'body',
   ...(line.messageSerial!=null&&{messageSerial:line.messageSerial})});
  line=undefined;join=false;
 }
 for(let i=0;i<actions.length;i++){
  const {op,at}=actions[i],bytes=display.get(at);
  if(bytes){
   if(!join)flush();
   const value=kit.trimBoth(dec.decode(bytes));
   if(!value)continue;
   line??={pos:at,text:'',messageSerial:w&&messageSerial(b,actions[i-1],actions[0].at,w.name==='silky')};
   line.text+=value;join=false;
  }else if(op===newline&&b[at+1]===0&&line){
   line.text+='\n';join=true;
  }else flush();
 }
 flush();
 return model;
}

/* ---- engine ----------------------------------------------------------------------------------------------------- */
const MES=/\.mes$|^(?!name_|font_).+_j\.map$/i;
function archives(dir){return kit.files(dir,{name:/\.(arc|ifl|dat)$/i}).filter(f=>{const a=listAny(f);return a&&a.list.some(e=>MES.test(e.name));});}
function scenes(dir){const out=new Map();
 for(const a of archives(dir)){const {kind,list}=listAny(a);for(const e of list)if(MES.test(e.name)){const n=path.posix.basename(e.name.replace(/\\/g,'/'));out.set(n.toLowerCase(),{name:n,read:()=>readEntry(a,kind,e)});}}
 for(const f of kit.files(dir,{name:MES,subs:['','mes'],max:20000}))out.set(path.basename(f).toLowerCase(),{name:path.basename(f),read:()=>fs.readFileSync(f)});
 return [...out.values()].sort((a,b)=>a.name.localeCompare(b.name));}
function archiveEntries(file){const a=listAny(file);if(!a)return null;const out=[];
 for(const e of a.list)if(MES.test(e.name))out.push({name:path.posix.basename(e.name.replace(/\\/g,'/')),read:()=>readEntry(file,a.kind,e)});
 return out.length?out:null;}
/* a folder of the programs with Unicode scripts (services/original-engines/registry.cjs) */
const indexed=dir=>kit.files(dir,{name:/^script\.arc$/i}).some(f=>{try{return !!indexedList(f)?.some(e=>/\.mes$/i.test(e.name));}catch{return false;}});
const engine={id:'silky',hint:'mes.arc（*.mes）',scenes,archiveEntries,archives:scenes,sources:dir=>[...archives(dir),...kit.files(dir,{name:MES,subs:['','mes'],max:20000})],parse,test:n=>MES.test(n)};
module.exports={...require('./scenario-events.cjs').semanticReader(engine,mesScene),engine,parse,listAny,readEntry,walk,unpackHiragana,TABLES,ai5Walk,ai5Parse,ai5DatList,indexedList,indexed,mapLines,AI5};
