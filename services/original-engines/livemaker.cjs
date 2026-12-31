// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// VF/LSB layout derived from Peter Rowlands and tinfoil's pylivemaker, GPL-3.0-or-later,
// commit ceeb12911c571fe6da77107bb0eaf7eb29594612. See docs/re-livemaker-reader.md.
const fs=require('node:fs'),zlib=require('node:zlib');
/* 2026-12-31 (1225 row 39 A): commands, glyphs and a scene's decorator, condition and link tables are bounded by the bytes the script
   still holds (Cursor.count's smallest size), not by a guess of how long a scene is: one LiveNovel node is one TpWord, and a long
   node with ruby on many words holds thousands of decorators. glyphs is for the whole script: a character takes 15 bytes or more,
   so 8 MiB of text stays under it, while a broken file of one-byte glyphs cannot fill the memory */
const LIMITS=Object.freeze({file:2**31,index:1<<20,entries:4096,name:1024,packed:8<<20,expanded:16<<20,totalRead:64<<20,totalExpanded:64<<20,script:8<<20,commands:1<<20,glyphs:1<<20,chunks:1<<16,items:4096,string:65536});
function fail(code,at,extra){const e=new Error('LIVEMAKER_'+code);e.code=e.message;if(at!==undefined)e.at=at;if(extra)Object.assign(e,extra);throw e;}
function limits(opts={}){if(!opts||typeof opts!=='object'||Array.isArray(opts))fail('BAD_LIMIT');const out={...LIMITS};for(const [k,v] of Object.entries(opts)){if(!Object.hasOwn(out,k)||!Number.isSafeInteger(v)||v<1||v>out[k])fail('BAD_LIMIT');out[k]=v;}return out;}
const decoder=new TextDecoder('shift_jis',{fatal:true});
function text(b,at,other){if(other)return other.decode(b);try{return decoder.decode(b);}catch{fail('INVALID_CP932',at);}}
class Cursor{
 constructor(b,l,at=0,decode=null){this.b=b;this.l=l;this.at=at;this.decode=decode;}
 take(n){if(!Number.isSafeInteger(n)||n<0||n>this.b.length-this.at)fail('TRUNCATED',this.at);const b=this.b.subarray(this.at,this.at+n);this.at+=n;return b;}
 u8(){return this.take(1)[0];}u32(){return this.take(4).readUInt32LE();}i32(){return this.take(4).readInt32LE();}
 count(max=this.l.items,min=0){const n=this.u32();if(n>max||n*min>this.b.length-this.at)fail('COUNT',this.at-4,{count:n,limit:max});return n;}
 string(){const n=this.count(this.l.string),at=this.at;return text(this.take(n),at,this.decode);}
 end(){if(this.at!==this.b.length)fail('TRAILING_BYTES',this.at);}
}
function obfuscator(){let key=0;const next=()=>key=(Math.imul(key,5)+0x75d6ee39)>>>0;return {decodeBytes(b){const o=Buffer.alloc(b.length);for(let i=0;i<b.length;i++)o[i]=b[i]^(next()&255);return o;},integer(b){return (b.readUInt32LE()^next())>>>0;}};}
function entryPath(s){
 const name=s.replace(/\\/g,'/');if(!name||name.startsWith('/')||/[\x00-\x1f\x7f:<>"|?*]/.test(name))fail('ENTRY_PATH');
 const parts=name.split('/');if(parts.some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))fail('ENTRY_PATH');return name;
}
const CRC=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?(n>>>1)^0xedb88320:n>>>1;return n>>>0;});
/* 2026-12-31 (#2878): LiveMaker 3 Pro can store an entry scrambled (compression 2, or 3 with zlib inside): i32 chunk size, u32 seed,
   then the chunks in an order the seed gives. Port of pylivemaker scramble.py (TScrambleInts / TGetRandom, GPL-3.0-or-later) */
const SCRAMBLE_KEY=0xf8ea,FACTORS=[0x7dd4ffc7n,0x5d4n,0x6f0n,0x13fbn];
function scrambleOrder(count,seed){
 seed=seed>>>0||0xffffffff;const state=[];
 for(let i=0;i<5;i++){seed=(seed^seed<<13)>>>0;seed=(seed^seed>>>17)>>>0;seed=(seed^seed<<5)>>>0;state.push(BigInt(seed));}
 const next=()=>{const x=state[3]*FACTORS[0]+state[2]*FACTORS[1]+state[1]*FACTORS[2]+state[0]*FACTORS[3]+state[4];
  state[4]=x>>32n&0xffffffffn;state[3]=state[2];state[2]=state[1];state[1]=state[0];state[0]=x&0xffffffffn;return Number(state[0]);};
 for(let i=0;i<19;i++)next();
 const left=Array.from({length:count},(_,i)=>i),order=new Array(count);
 for(let i=0;left.length;i++)order[left.splice(left.length===1?0:Math.floor(next()/0x100000000*(left.length-1)),1)[0]]=i;
 return order;
}
function unscramble(b,l){
 if(b.length<8)fail('SCRAMBLE');const size=b.readInt32LE(0),body=b.subarray(8);if(size<1)fail('SCRAMBLE');
 const count=Math.ceil(body.length/size);if(count>l.chunks)fail('SCRAMBLE');
 const out=Buffer.concat(scrambleOrder(count,b.readUInt32LE(4)^SCRAMBLE_KEY).map(i=>body.subarray(i*size,(i+1)*size)));
 if(out.length!==body.length)fail('SCRAMBLE');return out;
}
function checksum(b){let c=0xffffffff;for(const x of b)c=(c>>>8)^CRC[(c^x)&255];return (c^0xffffffff)>>>0;}
// names: only list the directory's names, as stored, without the path checks an entry gets before it can be read. A LiveMaker save
// (save.dat beside the game) is a VF archive too, and its entries are named like save:__savescr0.gal; the reader uses this to tell an
// archive that holds scripts from one that cannot, without refusing the whole game over a file it never reads.
function archive(source,opts,{names:namesOnly=false}={}){
 const l=limits(opts);let fd=null,closed=false,readBytes=0,expanded=0;
 let size,stamp,buffer;
 const close=()=>{if(!closed){closed=true;if(fd!==null)fs.closeSync(fd);}};
 const read=(at,n)=>{
  if(closed)fail('CLOSED');if(!Number.isSafeInteger(at)||!Number.isSafeInteger(n)||at<0||n<0||at>size||n>size-at||n>l.totalRead-readBytes)fail('READ_BUDGET');readBytes+=n;
  if(buffer)return Buffer.from(buffer.subarray(at,at+n));
  const s=fs.fstatSync(fd);if([s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join('|')!==stamp)fail('SOURCE_CHANGED');
  const b=Buffer.alloc(n);let got=0;while(got<n){const k=fs.readSync(fd,b,got,n-got,at+got);if(!k)fail('TRUNCATED');got+=k;}return b;
 };
 try{
  if(Buffer.isBuffer(source)){buffer=source;size=source.length;}else{if(typeof source!=='string')fail('SOURCE');fd=fs.openSync(source,'r');const s=fs.fstatSync(fd);size=s.size;stamp=[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join('|');}
  if(!Number.isSafeInteger(size)||size<10||size>l.file)fail('FILE_BUDGET');
  const head=read(0,2),embedded=head.equals(Buffer.from('MZ'));let offset=0,footer=0;
  if(embedded){const tail=read(size-6,6);if(tail.toString('ascii',4)!=='lv')fail('EXE_FOOTER');offset=tail.readUInt32LE();footer=6;if(offset<2||offset>size-footer-10)fail('EXE_OFFSET');}
  const c=new Cursor(read(offset,Math.min(l.index,size-offset-footer)),l);
  if(c.take(2).toString('ascii')!=='vf')fail('MAGIC');const version=c.u32();if(![100,101,102].includes(version))fail('UNSUPPORTED_ARCHIVE_VERSION');
  const count=c.count(l.entries),names=[],seen=new Set(),nameKeys=obfuscator();
  for(let i=0;i<count;i++){const n=c.count(l.name),raw=text(nameKeys.decodeBytes(c.take(n)));if(namesOnly){names.push(raw);continue;}const name=entryPath(raw),key=name.normalize('NFC').toLowerCase();if(seen.has(key))fail('DUPLICATE_PATH');seen.add(key);names.push(name);}
  if(namesOnly){close();return Object.freeze(names);}
  const lows=obfuscator(),highs=obfuscator(),offsets=[];
  for(let i=0;i<=count;i++){const low=lows.integer(c.take(4)),raw=c.take(4),high=version>=101?highs.integer(raw):raw.readUInt32LE();if(version===100&&high)fail('OFFSET_HIGH');if(high&0x80000000)fail('UNSUPPORTED_SPLIT_ARCHIVE');offsets.push(low);}
  const modes=Array.from(c.take(count)),unknown=Array.from({length:count},()=>c.u32()),sums=Array.from({length:count},()=>c.u32()),encrypt=Array.from(c.take(count));
  for(let i=0;i<offsets.length;i++)if(offsets[i]<c.at||offsets[i]>size-offset-footer||(i&&offsets[i]<offsets[i-1]))fail('ENTRY_OFFSET');
  const end=offset+(offsets.at(-1)??c.at),extra=size-end;
  if(embedded){if(extra!==6)fail('TRAILING_ARCHIVE_BYTES');}else if(extra!==0){if(extra!==6)fail('TRAILING_ARCHIVE_BYTES');const tail=read(end,6);if(tail.readUInt32LE()!==offset||tail.toString('ascii',4)!=='lv')fail('TRAILING_ARCHIVE_BYTES');}
  const entries=names.map((name,i)=>{
   const at=offset+offsets[i],packed=offsets[i+1]-offsets[i],mode=modes[i];if(mode>3||encrypt[i]>1)fail('UNSUPPORTED_COMPRESSION');
   return Object.freeze({name,offset:at,packed,mode,checksum:sums[i],encrypted:!!encrypt[i],unknown:unknown[i],read(){
    if(closed)fail('CLOSED');if(packed>l.packed)fail('PACKED_BUDGET');const cap=Math.min(l.expanded,l.totalExpanded-expanded);if(cap<1)fail('EXPANDED_BUDGET');
    // the checksum is of the stored bytes; of the final ones in an entry with the encrypt flag (pylivemaker archive.py)
    let raw=read(at,packed),out;if(!encrypt[i]&&checksum(raw)!==sums[i])fail('CHECKSUM');
    if(mode>1)raw=unscramble(raw,l);
    if(mode===1||mode===2){if(raw.length>cap)fail('EXPANDED_BUDGET');out=raw;}else try{const inflated=zlib.inflateSync(raw,{maxOutputLength:cap,info:true});if(inflated.engine.bytesWritten!==raw.length)fail('DECOMPRESSION_TRAILING');out=inflated.buffer;}catch{expanded+=cap;fail('DECOMPRESSION');}
    if(encrypt[i]&&checksum(out)!==sums[i])fail('CHECKSUM');
    expanded+=out.length;return out;
   }});
  });
  return Object.freeze({version,embedded,offset,entries:Object.freeze(entries),close});
 }catch(e){close();throw e;}
}

// Preserve only a direct result or a chain of local To assignments to
// ____arg. A variable from the running VM is never a literal window name.
function expression(c,resolve=false){
 const count=c.count(),locals=resolve?new Map():null;
 for(let i=0;i<count;i++){
  const op=c.u8();if(op>20)fail('UNSUPPORTED_EXPRESSION',c.at-1);
  const name=c.string(),n=c.count();if(op===11&&c.u8()>170)fail('UNSUPPORTED_FUNCTION');
  let value;
  for(let j=0;j<n;j++){
   const type=c.u8();
   if(type===0){const key=c.string();value=locals?.get(key);}
   else if(type===4)value=c.string();
   else if(type===3){const flag=c.u8();if(flag<=1)value=!!flag;}
   else if(type===1)c.take(4);
   else if(type===2)c.take(10);
   else fail('UNSUPPORTED_PARAMETER');
  }
  if(!locals)continue;
  if(op!==1||n!==1)value=undefined;
  if(/^____[0-9]+$/.test(name))locals.set(name,value);
  if(i===count-1&&name==='____arg')return value;
 }
}
/* 2026-12-31 (1225 row 39 A): TpWord 100 to 105 as pylivemaker lsb/novel.py lays them out. 104 adds a condition to each glyph and the
   condition table; 105 gives links by index instead of by name, the div paddings and the picture margins. Below 100 the decorator
   differs and no sample or source shows the rest: refused. */
function tpword(buf,opts,fields=false,decode=null){
 const l=limits(opts);if(!Buffer.isBuffer(buf)||buf.length>l.script)fail('SCRIPT_BUDGET');const c=new Cursor(buf,l,0,decode);
 if(c.take(6).toString('latin1')!=='TpWord')fail('UNSUPPORTED_TPWORD');
 const version=Number(c.take(3).toString('latin1'));if(!(version>=100&&version<=105))fail('UNSUPPORTED_TPWORD',6);
 const decorators=[];for(let i=0,n=c.count(l.glyphs,38);i<n;i++){const count=c.u32();c.take(18);const font=c.string(),ruby=c.string();c.take(8);decorators.push({count,font,ruby});}
 const conditions=[];for(let i=0,n=version>=104?c.count(l.glyphs,8):0;i<n;i++)conditions.push({count:c.u32(),target:c.string()});
 const links=[];for(let i=0,n=version===105?c.count(l.glyphs,12):0;i<n;i++)links.push({count:c.u32(),event:c.string(),extra:c.string()});
 const blocks=[],events=[],glyphs=[],glyphCount=c.count(l.glyphs,version>=104?5:1);let chars=[],start=0,nameLabel=null;
 const flush=()=>{const s=chars.join('').replace(/\n+$/,'');if(s)blocks.push({text:s,start,end:glyphs.length,nameLabel});chars=[];};
 for(let i=0;i<glyphCount;i++){
  const type=c.u8(),condition=version>=104?c.i32():-1;if(condition< -1||condition>=conditions.length)fail('CONDITION_INDEX');const g={type,condition};
  if(type===1){if(version<105){g.linkName=c.string();g.link=-1;}else g.link=c.i32();g.speed=c.u32();const ch=c.take(2).readUInt16LE(),raw=Buffer.from([ch>>>8,ch&255]);g.ch=text(raw[0]?raw:raw.subarray(1),c.at-2,decode);g.decorator=c.i32();if(!g.ch||g.ch.includes('\0')||g.decorator< -1||g.decorator>=decorators.length||g.link< -1||g.link>=links.length)fail('GLYPH_INDEX');if(!chars.length)start=i;chars.push(g.ch);}
  else if(type===2){
   flush();
   if(!fields)c.take(version<105?1:10);
   else{
    g.align=c.u8();
    if(version===105){g.paddingLeft=c.i32();g.paddingRight=c.i32();g.noHeight=c.u8();}
   }
  }
  else if(type===3){g.breakType=c.u8();if(g.breakType>3)fail('UNSUPPORTED_BREAK');if(g.breakType===0&&chars.length)chars.push('\n');else flush();}
  else if(type===4||type===5)flush();
  else if(type===6){flush();g.event=c.string();const [event,...args]=g.event.split('\r\n');if(event.replace(/^\x01/,'')==='NAMELABEL')nameLabel=event.startsWith('\x01')?null:args[0]??null;events.push({glyph:i,event:g.event});}
  else if(type===7||type===10){
   // 10: a variable shown only in the history, so the sentence on screen goes on across it
   g.decorator=c.i32();if(version>100)g.speed=c.u32();if(version>100&&version<105)g.linkName=c.string();else g.link=version<105?-1:c.i32();
   if(version<102)expression(c);else g.variable=c.string();
   if(g.decorator< -1||g.decorator>=decorators.length||g.link< -1||g.link>=links.length)fail('GLYPH_INDEX');
   // The runtime value is unknown. Do not join text across a variable or emit its identifier.
   if(type===7)flush();
  }
  else if(type===9){
   // A picture inside the line: link, speed, file, alignment, the file shown under the pointer (103), four margins and the file
   // shown while pressed (105)
   if(version<105){g.linkName=c.string();g.link=-1;}else g.link=c.i32();g.speed=c.u32();g.image=c.string();g.align=c.u8();
   if(version>=103)g.hover=c.string();if(version>=105){c.take(16);g.down=c.string();}
   if(g.link< -1||g.link>=links.length)fail('GLYPH_INDEX');
  }
  else fail('UNSUPPORTED_GLYPH',c.at-(version<104?1:5));
  glyphs.push(g);
 }
 flush();c.end();return {version,blocks,glyphs,decorators,conditions,links,events};
}
/* 2026-12-31 (1225 row 39 A): LSB 103 (the oldest the public pylivemaker sources lay out, LiveMaker 2) to 117 (LiveMaker 3). The
   command table's size comes from the file; a few commands gained a field over the versions (pylivemaker lsb/command.py). Older
   or newer numbers, and scripts saved as text, are refused with the version found (error.version). */
const LSB_VERSIONS=Object.freeze({min:103,max:117});
// decode: another TextDecoder than CP932's, for a script known not to be in it (livemaker-reader.cjs chineseText)
function parse(buf,opts,fields=false,decode=null){
 const l=limits(opts);if(!Buffer.isBuffer(buf)||buf.length>l.script)fail('SCRIPT_BUDGET');const c=new Cursor(buf,l,0,decode);
 const v=c.u32();if(v<LSB_VERSIONS.min||v>LSB_VERSIONS.max)fail('UNSUPPORTED_LSB_VERSION',0,{version:v});
 const flags=c.u8();if(flags>4)fail('UNSUPPORTED_FLAGS');const types=c.count(64),stride=c.count(64);if(!types||!stride)fail('UNSUPPORTED_COMMAND_TABLE');const params=c.take(types*stride);
 const after=(min,n=1)=>v>min?n:0; // a field only versions newer than min have
 const expressions=n=>{for(let j=0;j<n;j++)expression(c);};
 const components=type=>{
  // Each enabled property in this command's bitset serializes one expression.
  if(type>=types)fail('UNSUPPORTED_COMMAND_TABLE');
  for(const byte of params.subarray(type*stride,(type+1)*stride)){
   for(let bits=byte;bits;bits&=bits-1)expression(c);
  }
 };
 const commands=[],scenarios=[];let glyphs=0;for(let i=0,n=c.count(l.commands,11);i<n;i++){
  const at=c.at,type=c.u8(),indent=c.u32(),mute=c.u8(),notUpdate=c.u8(),line=c.u32();if(indent>l.commands||mute>1||notUpdate>1)fail('COMMAND_HEADER');const cmd={at,type,line,indent,mute:!!mute};
  if(type===3)cmd.name=c.string();
  else if(type===4||type===5){
   cmd.page=c.string();cmd.label=c.u32();if(type===5)c.string();
   const when=expression(c,fields);
   if(fields&&typeof when==='boolean')cmd.enabled=when;
   if(type===5)for(let j=0,k=c.count();j<k;j++)expression(c);
  }
  else if(type===0||type===1||type===6||type===14)expression(c);
  else if(type===2){}
  else if(type===7)expressions(2+after(106)); // Wait: StopEvent
  else if(type===15){c.string();if(c.u8()>4)fail('UNSUPPORTED_PARAMETER');expression(c);c.u8();}
  else if([8,9,10,11,12,23,24,25,30,36,37,42,43,44,48,49,50,51,52,53,54,56].includes(type))components(type);
  else if(type===13){expressions(4);expressions(c.count());expressions(4+after(106)+after(116));} // Flip: StopEvent, DifferenceOnly
  else if(type===16||type===27)c.string();
  else if(type===17){expressions(2);c.string();}
  else if(type===18)expressions(3);
  else if([19,26,28,32,39,55].includes(type))expression(c);
  else if(type===21)expressions(3+after(106)); // MovieStop: StopEvent
  else if([22,45,46,47,61,62,63].includes(type)){}
  else if(type===29)expressions(4+after(110)); // CallHist: FormatName
  else if([31,33,34,35].includes(type)){expression(c);c.u32();}
  else if(type===38){expression(c);c.string();if(v>104)c.u32();expression(c);} // GameSave: Label
  else if(type===40||type===41){c.string();c.u32();c.u8();}
  else if(type===57)expressions(6+after(107)); // PropMotion: Paused
  else if(type===58)expressions(1+after(110)); // FormatHist: Target
  else if(type===59||type===60){components(type);expression(c);expressions(c.count());}
  else if(type===20){
   const size=c.count(l.script),base=c.at;let scenario;try{scenario=tpword(c.take(size),opts,fields,decode);}catch(e){if(Number.isSafeInteger(e.at))e.at+=base;throw e;} // a place in the whole script
   if((glyphs+=scenario.glyphs.length)>l.glyphs)fail('COUNT',base,{count:glyphs,limit:l.glyphs});
   const [target,hist,wait,stop]=Array.from({length:3+after(106)},()=>expression(c,fields));
   if(!mute)scenarios.push({command:i,line,scenario,...(fields&&{target,hist,wait,stop})});
  }
  else fail('UNSUPPORTED_COMMAND',at);
  cmd.end=c.at; // [at,end) spans the full original command, including parameters.
  commands.push(cmd);
 }
 c.end();const blocks=scenarios.flatMap(s=>s.scenario.blocks.map(b=>({...b,command:s.command,line:s.line})));return {lines:blocks.map(b=>b.text),anchors:[],blocks,commands,scenarios};
}
module.exports={archive,parse,tpword,checksum,LIMITS,LSB_VERSIONS};
