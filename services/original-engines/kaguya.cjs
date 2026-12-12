// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E594 KaGuYa — アトリエかぐや's engine (Atelier KAGUYA, BARE&BUNNY, Honky-Tonk, CHERRY …; ~124 company releases, 54 since
   2016). Family A (string pool, docs/engine-families.md).
   Format references: VNTextPatch Scripts/KaguyaScript.cs (arcusmaximus, MIT) for message.dat ver4; GalTransl-GalGameReverse-
   Skill engines/kaguya.md + kaguya_early.py (GPL-3.0, after SExtractor extract_Kaguya_dat.py, GPL-3.0) for the early
   format; GARbro ArcFormats/Kaguya ArcKaguya.cs / ArcLINK.cs (morkt, MIT) for the archives. Research: engine-readers-e.
     message.dat "[SCR-MESSAGE]ver4.0" (21-byte header; byte 0x13 ≠ 0 → every string / message block is XOR'd with
                 byte 0x14): names {i32 n, n × (i16 len, bytes)}, choices (same), messages {i32 n, n × (i32 block length,
                 block = i32 text length, text, u8 voice count, UTF-16 voice names)}, groups {i32 n, n × (i32 name index |
                 -1, u8 m, m × i32 message index)}. Lines: per group, the name then each message; then every choice.
                 F0 40 is "％" in this format.
     message.dat early ("[SCR-MESSAGE]" + version; 1 or 2 more header bytes): blocks {u32 length, payload XOR 0xFF}
                 until length 0; payload = first C string, u8 count; count > 0: the first string is the speaker and the
                 text strings follow from 2 bytes after its NUL; count = 0: the first string is a choice.
     *.arc       "WFL1" (records {i32 name length, name XOR 0xFF, u16 mode, u32 size, [u32 unpacked when mode 1]}, data)
                 and "LINK3".."LINK6" (records {u32 record size, u16 flags, 7 bytes, name, data}) are listed so a
                 message.dat stored inside one is found; packed (mode 1, BMR) and encrypted members are images. */
const kit=require('./kit.cjs');
const MAGIC='[SCR-MESSAGE]';
/* ---- message.dat ------------------------------------------------------------------------------------------------ */
function ver4(b,semantic=false){if(b.toString('latin1',0,19)!=='[SCR-MESSAGE]ver4.0'||b.length<0x15)return null;const key=b[0x13]?b[0x14]:0;let p=0x15;
 const i32=()=>{const v=b.readInt32LE(p);p+=4;return v;},str=()=>{const n=b.readInt16LE(p);p+=2;if(n<0||p+n>b.length)throw Error('kaguya');const s=kit.xor(b.subarray(p,p+n),key);p+=n;return s;};
 const table=()=>{
  const n=i32();
  if(semantic&&(n<0||n>(b.length-p)/2))throw Error('kaguya table');
  return Array.from({length:n},str);
 };
 const names=table(),choices=table(),count=i32();if(count<0||count>1e6)return null;const msgs=[],tracks=[];
 for(let i=0;i<count;i++){const n=i32();if(n<4||p+n>b.length)return null;const blk=kit.xor(b.subarray(p,p+n),key);p+=n;const tl=blk.readInt32LE(0);if(tl<0||4+tl>blk.length)return null;msgs.push(blk.subarray(4,4+tl));
  if(semantic)tracks.push(blockVoices(blk,4+tl));}
 const groups=i32(),out=[];if(groups<0||groups>1e6)return null;
 for(let g=0;g<groups;g++){
  const ni=i32(),m=b[p++];
  if(semantic&&(ni< -1||ni>=names.length||m===undefined||p+4*m>b.length))return null;
  for(let k=0;k<m;k++){
   const mi=i32();
   if(semantic&&!msgs[mi])return null;
   if(ni>=0&&names[ni])out.push({kind:'name',bytes:names[ni]});
   if(msgs[mi])out.push({kind:'say',bytes:msgs[mi],actor:names[ni],speakerId:ni,...(semantic&&{tracks:tracks[mi],messageSerial:mi})});
  }
 }
 for(const c of choices)out.push({kind:'choice',bytes:c});
 return out;}
function early(b,semantic=false){if(b.toString('latin1',0,13)!==MAGIC||b.length<17)return null;const v=b[16];if(v>=0x34)return null;let p=17+(v>=3?2:1);const out=[];
 if(semantic&&p>b.length)return null;
 while(p<b.length){if(p+4>b.length){if(semantic)return null;break;}const n=b.readUInt32LE(p);p+=4;if(!n)break;if(p+n>b.length)return null;const d=kit.xor(b.subarray(p,p+n),0xff);p+=n;
  const z=d.indexOf(0);if(z<0||z+1>=d.length){if(semantic)return null;continue;}const first=d.subarray(0,z),count=d[z+1];
  if(count===0){
   // Most blocks store the option in the first slot. The empty-name
   // layout uses NUL, 0, label, NUL. Its suffix is opaque, not a jump.
   if(first.length)out.push({kind:'choice',bytes:first});
   else if(semantic&&z+2<d.length){
    const end=d.indexOf(0,z+2);
    if(end<0)return null;
    if(end>z+2)out.push({kind:'choice',bytes:d.subarray(z+2,end)});
   }
   continue;
  }
  if(first.length)out.push({kind:'name',bytes:first});
  let q=z+2,seen=0;
  // An initial NUL can be an empty first item or an extra delimiter.
  // Count complete strings first, retaining the declared empty slots.
  if(semantic&&d[q]===0){
   let cursor=q+1,extra=0;
   while(cursor<d.length&&extra<count){
    const end=d.indexOf(0,cursor);
    if(end<0)return null;
    cursor=end+1;extra++;
   }
   if(extra===count)q++;
  }
  while(q<d.length&&(!semantic||seen<count)){
   const e=d.indexOf(0,q),s=d.subarray(q,e<0?d.length:e);
   if(semantic&&e<0)return null;
   if(s.length||semantic)out.push({kind:'say',bytes:s,actor:first});
   if(e<0)break;
   q=e+1;seen++;
  }
  if(semantic&&seen!==count)return null;
 }
 return out;}
const clean=t=>kit.trimBoth(t.replace(//g,'％').replace(/\r\n|\r/g,'\n'));
function parse(buf){let list=null;try{list=ver4(buf)||early(buf);}catch{list=null;}if(!list)return {lines:[],anchors:[]};
 const dec=kit.decoder(list.map(x=>x.bytes)),lines=[];for(const x of list){const t=clean(dec.decode(x.bytes));if(t)lines.push(t);}return {lines,anchors:[]};}

/* ---- archives --------------------------------------------------------------------------------------------------- */
/* sequential records read one header at a time (the archives hold large images; never read them whole) */
function walkRecords(file,first,read){const size=kit.size(file);let fd;try{fd=require('node:fs').openSync(file,'r');}catch{return null;}
 try{const out=[],buf=Buffer.alloc(0x220);let p=first;
  for(let n=0;n<200000&&p+8<size;n++){const got=require('node:fs').readSync(fd,buf,0,buf.length,p),r=read(buf.subarray(0,got),p,size);if(!r)break;out.push(r);if(!(r.next>p))break;p=r.next;}
  return out.length?out:null;}finally{require('node:fs').closeSync(fd);}}
function wfl(file){if(kit.head(file,4).toString('latin1')!=='WFL1')return null;
 return walkRecords(file,4,(v,p,size)=>{if(v.length<4)return null;const n=v.readInt32LE(0);if(n<=0||n>0x100||4+n+6>v.length)return null;const name=kit.SJIS.decode(kit.xor(v.subarray(4,4+n),0xff)).replace(/^\\+/,'');
  let q=4+n;const mode=v.readUInt16LE(q),sz=v.readUInt32LE(q+2);q+=6;if(mode===1)q+=4;if(p+q+sz>size)return null;return {next:p+q+sz,name,offset:p+q,size:sz,mode};});}
function link(file){const h=kit.head(file,16);if(h.toString('latin1',0,4)!=='LINK')return null;const v=h[4]-48;if(v<3||v>6)return null;
 return walkRecords(file,v===3?8:v<6?0xA:8+h[7],(d,p,size)=>{if(d.length<0x10)return null;const len=d.readUInt32LE(0);if(!len||len<0x10||p+len>size)return null;const flags=d.readUInt16LE(4);let q=13,name;
  if(v<6){const n=d[q],nb=d.subarray(q+3,q+3+n),z=nb.indexOf(0);name=kit.cname(nb);q+=3+n;}
  else{const n=d.readUInt16LE(q);name=d.subarray(q+2,q+2+n).toString('utf16le').replace(/\0+$/,'');q+=2+n;}
  return {next:p+len,name,offset:p+q,size:len-q,packed:!!(flags&3),encrypted:!!(flags&4)};});}
const archiveList=f=>{const l=wfl(f)||link(f);return l&&l.filter(e=>!e.packed&&!e.encrypted&&e.mode!==1);};
const engine=kit.engine({id:'kaguya',hint:'message.dat',
 archives:{name:/\.arc$/i,list:f=>{const l=archiveList(f);return l&&l.some(e=>/^message\.dat$/i.test(e.name.split(/[\\/]/).pop()))?l:null;},entry:/(^|[\\/])message\.dat$/i},
 loose:{name:/^message\.dat$/i,subs:['','data','patch']},parse,test:n=>/^message\.dat$/i.test(n)});
// The ver4 block may contain several voice names. Read complete UTF-16LE
// units because an ASCII high byte is also zero. A truncated list cannot
// establish which voice is unique.
function blockVoices(block,at){
 if(at>=block.length)return [];
 const count=block[at++],tracks=[];
 for(let i=0;i<count;i++){
  const start=at;
  while(at+2<=block.length&&block.readUInt16LE(at)!==0)at+=2;
  if(at+2>block.length)return [];
  const voice=require('./voice-ref.cjs').clean(block.toString('utf16le',start,at));
  if(!voice)return [];
  tracks.push({voice});at+=2;
 }
 return at===block.length?tracks:[];
}
// Some v4 titles use F040 and F041 for editable first and last names.
// Other titles use F040 for ％. Only a referenced full-name plate carrying
// both tokens enables the name syntax; a body occurrence is not evidence.
function slots(raw,dynamic,defaults){
 const source=raw.replace(/\r\n?/g,'\n'),trimmed=source.trim();
 if(!trimmed)return {text:''};
 const refs=[],controls=[];
 let text='',cursor=0;
 if(dynamic){
  // With no intervening literal, an observed full name cannot be split
  // safely. Keep that one slot intact and never infer family-name length.
  for(const m of trimmed.matchAll(/\ue001\ue000|[\ue000\ue001]/g)){
   text+=trimmed.slice(cursor,m.index);
   const ref=m[0].length===2?'LN+FN':m[0]==='\ue001'?'LN':'FN';
   const start=text.length,defaultValue=defaults?.get(ref);
   refs.push({start,end:start,ref,...(defaultValue&&{defaultValue})});
   cursor=m.index+m[0].length;
  }
  text+=trimmed.slice(cursor);
 }else text=trimmed.replace(/\ue000/g,'％');
 // Literal intra-line LF stays in text. Preserve explicit leading or
 // trailing breaks too, without changing the line used for matching.
 const first=source.indexOf(trimmed);
 for(const c of source.slice(0,first))if(c==='\n')controls.push({at:0,type:'break',...(refs[0]?.start===0&&{beforeRef:true})});
 for(const c of source.slice(first+trimmed.length))if(c==='\n')controls.push({at:text.length,type:'break'});
 return {text,...(refs.length&&{refs}),...(controls.length&&{controls})};
}
function nameFields(plate){
 if(!plate.refs)return plate.text?{speaker:plate.text}:{};
 const {text,refs}=plate;
 const fields=!text&&refs.length===1?{speakerRef:refs[0].ref}:{speakerTemplate:{text,refs}};
 if(refs.every(r=>r.defaultValue)){
  const parts=[];
  let cursor=0;
  for(const r of refs){
   parts.push(text.slice(cursor,r.start),r.defaultValue);
   cursor=r.end;
  }
  fields.speakerDefault=parts.join('')+text.slice(cursor);
 }
 return fields;
}
function semanticScript(buf,name,defaults){
 const v4=buf.toString('latin1',0,19)==='[SCR-MESSAGE]ver4.0';
 let list;
 try{list=v4?ver4(buf,true):early(buf,true);}catch{return null;}
 if(!list)return null;
 const {add,addGroup}=require('./semantic-rows.cjs');
 const model={name,records:[],choices:[]},dec=kit.decoder(list.map(x=>x.bytes));
 const dynamic=v4&&dec.encoding==='shift_jis'&&list.some(x=>x.kind==='name'&&/^\ue001[ 　]?\ue000$/.test(dec.decode(x.bytes)));
 const value=bytes=>slots(dec.decode(bytes),dynamic,defaults);
 let after=-1;
 for(let i=0;i<list.length;){
  const pos=i,x=list[i++];
  if(x.kind==='choice'){
   // Only the older stream interleaves option blocks with messages. The
   // separate ver4 choice dictionary has no corresponding insertion sites.
   if(v4)break;
   const options=[x],rows=[];
   while(list[i]?.kind==='choice')options.push(list[i++]);
   for(const [j,option] of options.entries()){
    const label=value(option.bytes);
    if(label.text&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(label.text))rows.push(add(model,pos+'.'+j,'choice','',label));
   }
   addGroup(model,after,rows);
   continue;
  }
  if(x.kind!=='say')continue;
  const body=value(x.bytes);
  if(!body.text&&!body.refs)continue;
  const plate=x.actor?.length?value(x.actor):{text:''},tracks=x.tracks||[];
  const named=!!(plate.text||plate.refs);
  if(plate.text&&!plate.refs)add(model,pos+'.name','speaker-name','',plate);
  const kind=!body.text?'template':named?'dialogue':'narration';
  const row=add(model,pos,kind,'',{
   ...body,...nameFields(plate),
   ...(named&&x.speakerId>=0&&{speakerId:String(x.speakerId)}),
   ...(x.messageSerial!=null&&{messageSerial:x.messageSerial}),
   ...(tracks.length===1&&{voice:tracks[0].voice}),
   ...(tracks.length>1&&{voiceTracks:tracks}),
  });
  if(kind!=='template')after=row.index;
 }
 return model;
}

// Only the offline reader needs the defaults. The screen dimensions in
// this header do not locate a message box. The byte before the two names
// is not a reliable indicator of the current player's selection.
function playerDefaults(file){
 if(!file)return;
 // Five signed word-length strings and one byte-length blob at most.
 const b=kit.head(file,168*1024);
 if(!/^\[SCR-PARAMS\]v05\.[0-7]$/.test(b.toString('latin1',0,17))||b.length<28)return;
 let at=28+b[27];
 const dec=new TextDecoder('utf-16le',{fatal:true});
 function wide(){
  const n=b.readInt16LE(at);at+=2;
  if(n<0||n%2||at+n>b.length)throw Error('kaguya string');
  const s=dec.decode(b.subarray(at,at+n));
  at+=n;
  return s;
 }
 try{
  wide();wide();wide(); // Main title, subtitle, company.
  at++;
  const first=wide(),last=wide(),names=new Map();
  if(/[\x00-\x1f]/.test(first+last))return;
  if(first)names.set('FN',first);
  if(last)names.set('LN',last);
  if(first&&last)names.set('LN+FN',last+first);
  return names;
 }catch{return;}
}
function params(dir,options){
 return options?.fields?kit.files(dir,{name:/^params\.dat$/i,subs:['','data','patch']}):[];
}
function semanticSources(dir,root,options){
 return [...engine.sources(dir),...params(dir,options)];
}
function semanticScenes(dir,root,options){
 const files=params(dir,options),defaults=files.length===1?playerDefaults(files[0]):undefined;
 return engine.scenes(dir).map(s=>semanticScript(s.read(),s.name,defaults)).filter(m=>m?.records.length);
}
module.exports={semanticSources,semanticScenes,semanticScript,engine,parse,ver4,early,wfl,link};
