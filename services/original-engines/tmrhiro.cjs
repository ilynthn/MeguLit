// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E585 Tmr-Hiro ADV System (Tmr-Hiro / HuneX-like small brands; ~40 company releases). Format references (read, not
   copied): GARbro ArcFormats/Tmr-Hiro/ArcPAC.cs (morkt, MIT) for the archive, VNTextPatch-net8
   Scripts/TmrHiroAdvSystem/TmrHiroAdvSystemCodeScript.cs (MIT) for the instruction stream, SExtractor extract_TmrHiro
   (GPL-3.0) for the "name,text,voice" message form.
     *.pac   no magic. i16 count, u8 name length, u32 data offset; entries {char name[n], offset, size} with u32 offsets
             (data offset == 7 + (n + 8) * count) or i64 offsets (n + 12); offsets are relative to the data offset
     script  an entry whose i16 at +4 is 6 and u32 at +6 is 0x00140050 (srp.pac): i32 record count, then records
             {u16 length (opcode + payload), u32 opcode, payload}; inside the archive every payload byte is nibble-swapped
             (rol 4), a loose .srp from a patch is plain
     text    message: opcode 0x00150050 or (opcode & 0xFFFF) == 0, payload = "name,text" / "text" / "name,text,voice",
             a literal \n is a line break; choice: opcode 0x00140010, payload = 3 bytes then repeated " d<choice>,<label>"
   Lines come in instruction order (name before its message), so a Chinese patch's .srp pairs 1:1. */
const kit=require('./kit.cjs');
const OP_CHOICE=0x00140010,OP_HEADER=0x00140050,OP_MSG=0x00150050;

// TextScript has no magic or opcodes. Require a scenario location, exact
// record boundaries and strict CP932. Retain lengths and inline tags in read().
const scenario=/^(?!(?:menu|sys(?:tem)?|ui|config|title|settings?|readme)$)[^./\\]+$/i;
const sjis=new TextDecoder('shift_jis',{fatal:true});
function textScript(buf){
 const lines=[];
 try{
  for(let p=0;p<buf.length;){
   const n=buf.readInt16LE(p);p+=2;
   if(n<0||p+n>buf.length||lines.length>=65536)return null;
   const s=sjis.decode(buf.subarray(p,p+n));p+=n;
   if(/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(s))return null;
   if(s.trim())lines.push(s);
  }
 }catch{return null;}
 return lines.some(kit.hasKana)?lines:null;
}
function looseText(dir){
 return kit.files(dir,{name:scenario,subs:['TextScript','srp'],max:4096}).filter(f=>kit.size(f)<=4<<20);
}
/* [{name, offset, size}] of the script entries of a no-magic .pac, or null */
const list=file=>directory(file,false);
function directory(file,semantic){const fsz=kit.size(file);if(fsz<16)return null;const h=kit.head(file,7);if(h.length<7)return null;
 const count=h.readInt16LE(0),nameLen=h[2],data=h.readUInt32LE(3);if(count<=0||count>100000||!nameLen||data>=fsz)return null;
 const idx7=7+(nameLen+8)*count,v=data===idx7?1:data===idx7+4*count?2:0;
 if(!v)return semantic?lineEntries(file,count,nameLen,data,fsz):null;
 const idx=kit.readAt(file,7,data-7),rec=nameLen+(v===1?8:12),out=[];
 for(let i=0;i<count;i++){const p=i*rec,nb=idx.subarray(p,p+nameLen),z=nb.indexOf(0),name=kit.cname(nb);
  const offset=data+(v===1?idx.readUInt32LE(p+nameLen):Number(idx.readBigInt64LE(p+nameLen))),size=idx.readUInt32LE(p+nameLen+(v===1?4:8));
  if(!name||offset<data||offset+size>fsz)return null;out.push({name,offset,size});}
 const scripts=[];
 let remaining=32<<20;
 const textPack=/(?:^|[\\/])(?:srp|text(?:script)?|script)\d*\.pac$/i.test(file);
 for(const e of out){
  if(semantic&&/\.sct$/i.test(e.name)){scripts.push({...e,format:'sct'});continue;}
  if(e.size>=10){
   const b=kit.readAt(file,e.offset,10);
   if(b.readInt16LE(4)===6&&b.readUInt32LE(6)===OP_HEADER){
    scripts.push({...e,name:/\.srp$/i.test(e.name)?e.name:e.name+'.srp'});continue;
   }
  }
  if(!textPack||!scenario.test(e.name)||e.size<4||e.size>4<<20)continue;
  if((remaining-=e.size)<0)return null;
  if(textScript(kit.entryRead(file,e)))scripts.push({...e,text:true});
 }
 return scripts.length?scripts:null;}
const isPac=file=>{try{return !!list(file);}catch{return false;}};

/* walk the records: [{op, at (payload start), end}] */
function walk(buf){if(buf.length<10)return [];const n=buf.readInt32LE(0);if(n<=0||n>2e6)return [];
 return kit.records(buf,4,(b,p)=>{if(p+6>b.length)return null;const len=b.readUInt16LE(p);if(len<4)return null;const end=p+2+len;if(end>b.length)return null;return {next:end,op:b.readUInt32LE(p+2),at:p+6,end};},n);}
/* archive entries are decoded when read (swap every payload back); parse takes decoded bytes, as a loose patch file has them */
function swapped(buf,recs){const b=Buffer.from(buf);for(const r of recs)for(let i=r.at;i<r.end;i++)b[i]=((b[i]<<4)|(b[i]>>>4))&255;return b;}
const texts=(buf,recs)=>{const out=[];for(const r of recs){const body=buf.subarray(r.at,r.end);
 if(r.op===OP_MSG||(r.op&0xffff)===0)out.push({kind:'msg',body});else if(r.op===OP_CHOICE)out.push({kind:'choice',body:body.subarray(3)});}return out;};
/* a decoded message payload is Japanese (or Chinese) text, not binary: no control bytes */
const clean=t=>/^[\x20-\x7e　-鿿＀-￯ -⯿\s]*$/.test(t);
function decode(buf){const recs=walk(buf);if(!recs.length)return null;
 {const list=texts(buf,recs);if(!list.length)return null;
  const dec=kit.decoder(list.map(x=>x.body)),lines=[];let ok=0,bad=0;
  for(const x of list){const t=dec.decode(x.body);
   if(x.kind==='choice'){for(const m of t.matchAll(/ d(.+?),(\w+)/g))lines.push(m[1]);continue;}
   if(!clean(t)){bad++;continue;}ok++;
   const parts=t.split(',');let name=null,text=t;if(parts.length>1){name=parts[0];text=parts[1];}
   text=kit.trimBoth(text.replace(/\\n/g,'\n'));if(name&&name.trim())lines.push(name.trim());if(text)lines.push(text);}
  if(ok&&bad<=ok)return lines;}
 return null;}
const parse=buf=>({lines:decode(buf)||textScript(buf)||[],anchors:[]});

const base=kit.engine({id:'tmrhiro',hint:'srp.pac（*.srp）',
 archives:{name:/\.pac$/i,list,read:(f,e)=>{if(e.text)return kit.entryRead(f,e);const b=kit.readAt(f,e.offset,e.size),recs=walk(b);return recs.length?swapped(b,recs):b;}},
 loose:{name:/\.srp$/i,subs:['','srp']},parse,test:n=>/\.srp$/i.test(n)});
const engine={...base,sources:dir=>base.sources(dir).concat(looseText(dir)),scenes(dir){
 const out=base.scenes(dir),seen=new Set(out.map(s=>s.name.toLowerCase()));
 let left=32<<20;
 for(const f of looseText(dir)){
  const name=require('node:path').basename(f),size=kit.size(f);
  if(seen.has(name.toLowerCase())||size<4)continue;
  if((left-=size)<0)throw Error('TMR_TEXT_BUDGET');
  const data=kit.readAt(f,0,size);
  if(textScript(data))out.push({name,read:()=>data});
 }
 return out;
}};

// The older SRP directory stores relative offsets only (SExtractor
// tools/TmrHiro/pac_analysis.md). Keep this dialect out of detection.
function lineEntries(file,count,nameLen,start,size){
 if(start!==7+count*(nameLen+4)||!/(?:^|[\\/])srp(?:_2)?\.pac$/i.test(file))return null;
 const index=kit.readAt(file,7,start-7),entries=[],seen=new Set();
 if(index.length!==start-7)return null;
 for(let i=0;i<count;i++){
  const p=i*(nameLen+4),field=index.subarray(p,p+nameLen);
  const name=kit.cname(field),offset=start+index.readUInt32LE(p+nameLen);
  if(!/^[\w.-]+$/.test(name)||field.subarray(name.length).some(Boolean)||seen.has(name.toLowerCase()))return null;
  if(offset>=size||(!i&&offset!==start)||(i&&offset<=entries[i-1].offset))return null;
  seen.add(name.toLowerCase());
  if(i)entries[i-1].size=offset-entries[i-1].offset;
  entries.push({name,offset,size:size-offset,format:'line'});
 }
 return entries;
}

const path=require('node:path');
const rows=require('./tmrhiro-rows.cjs');
function semanticEntries(dir){
 const entries=new Map(),sources=new Set();
 function keep(file,name,size,format,offset=0){
  if(size<2||size>16<<20)return;
  sources.add(file);
  const key=name.toLowerCase();
  entries.set(key,{name,format,read:()=>kit.readAt(file,offset,size)});
 }
 for(const file of kit.files(dir,{name:/\.pac$/i})){
  for(const e of directory(file,true)||[]){
   keep(file,path.win32.basename(e.name),e.size,e.format||(e.text?'text':'pac'),e.offset);
  }
 }
 for(const file of kit.files(dir,{name:/\.srp$/i,subs:['','srp']})){
  keep(file,path.basename(file),kit.size(file),'srp');
 }
 for(const file of looseText(dir))keep(file,path.basename(file),kit.size(file),'text');
 for(const file of kit.files(dir,{name:/\.sct$/i,subs:['','srp','script']})){
  keep(file,path.basename(file),kit.size(file),'sct');
 }
 for(const file of kit.files(dir,{name:/\.txt$/i,subs:['script']})){
  const header=kit.head(file,5);
  if(header.length===5&&header[4]===0)keep(file,path.basename(file),kit.size(file),'line');
 }
 return {entries,sources:[...sources]};
}
function semanticScenes(dir){
 const out=[],reader={textScript,walk,swapped,OP_HEADER,OP_MSG,OP_CHOICE};
 for(const {name,format,read} of semanticEntries(dir).entries.values()){
  const model=rows.parse(name,format,read(),reader);
  if(model)out.push(model);
 }
 return out;
}
module.exports={engine,parse,list,isPac,walk,semanticScenes,semanticSources:dir=>semanticEntries(dir).sources};
