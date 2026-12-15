// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const bgi=require('./bgi.cjs'),kit=require('./kit.cjs');
const clean=require('./voice-ref.cjs').clean;

// data04xxx is the voice bank named by the system sound handler. Do not
// consider data03xxx (effects) or a different engine's .arc files.
function sources(dir){
 const all=bgi.arcFiles(dir), banks=all.filter(f=>/^data04\d{3}\.arc$/i.test(path.basename(f)));
 if(!banks.length)return null;
 const scripts=all.filter(f=>/^data01\d{3}\.arc$/i.test(path.basename(f)));
 const valid=f=>['BURIKO ARC20','PackFile    '].includes(kit.head(f,12).toString('latin1'));
 if(!scripts.some(valid)||!banks.some(valid))return null;
 return {scripts,banks};
}

// A voice scan keys the original Japanese lines by their text. Only read
// the original banks, never treat an adjacent translation installer as an
// active script or change the running script model's overlay checks.
function scenes(dir,root){
 const input=sources(dir);
 if(!input)return [];
 const folders=new Set([path.resolve(dir),...input.scripts.map(f=>path.dirname(path.resolve(f)))]);
 const programs=Array.from(folders).flatMap(d=>kit.files(d,{name:/^(?:sysprg\.arc|scrsnd\._bp)$/i}));
 const out=[];
 for(const scene of bgi.readScenes(root,input.scripts,[],programs)){
  const lines=[],voices=[];
  for(const row of scene.records){
   if(!['dialogue','narration'].includes(row.kind))continue;
   lines.push(row.text);
   voices.push(clean(row.voice));
  }
  out.push({lines,voices});
  // Some quoted speeches play a new take at each pause. Keep the
  // individual cues and index the complete speech with those exact takes.
  const rows=scene.records;
  for(let i=0;i<rows.length;i++){
   const row=rows[i];
   if(!row.voice||!/^「[^「」]+$/.test(row.text))continue;
   let text=row.text;
   const refs=[clean(row.voice)];
   for(let j=i+1;j<rows.length&&j<i+8;j++){
    const next=rows[j];
    if(next.kind!=='narration'||/[「『』]|」./.test(next.text)||next.voiceTracks?.length>1)break;
    if(next.voice)refs.push(clean(next.voice));
    text+=next.text;
    if(!text.endsWith('」'))continue;
    if(refs.length>1&&refs.every(r=>r&&!r.includes('/')))out.push({lines:[text],voices:['bgi:'+refs.join('|')]});
    break;
   }
  }
 }
 return out;
}

function catalog(dir){
 const input=sources(dir);
 if(!input)return null;
 const clips=new Map(), h=Buffer.alloc(99);
 for(const file of input.banks){
  const list=bgi.arcIndex(file);
  if(!list)continue;
  const fd=fs.openSync(file,'r');
  try{
   for(const {name,offset,size} of list){
    const key=name.toLowerCase();
    if(clips.has(key)&&!clips.get(key))continue;
    if(size<h.length||size>32*1024*1024||fs.readSync(fd,h,0,h.length,offset)!==h.length)continue;
    if(h.readUInt32LE(0)!==64||h.toString('latin1',4,8)!=='bw  '||h.readUInt32LE(8)!==size-64||
       h.toString('latin1',64,70)!=='OggS\x00\x02'||h.toString('latin1',92,99)!=='\x01vorbis')continue;
    const read=()=>kit.readAt(file,offset+64,size-64);
    // Multiple banks can repeat a member. A byte-identical recording is
    // unambiguous; different takes under one name cannot be selected.
    const prior=clips.get(key);
    clips.set(key,prior&&!prior().equals(read())?null:read);
   }
  }finally{fs.closeSync(fd);}
 }
 // A reader is a promise that the entire sentence can play. Cache that
 // decision per catalog, without pinning the recordings in memory.
 const composites=new Map();
 return {get(ref){
  if(!ref.startsWith('bgi:'))return clips.get(ref)||null;
  if(composites.has(ref))return composites.get(ref);
  const reads=ref.slice(4).split('|').map(r=>clips.get(r));
  if(reads.length<2||reads.length>8||!reads.every(Boolean))return null;
  const reader=joinVorbis(reads,{checkOnly:true})?()=>joinVorbis(reads):null;
  composites.set(ref,reader);
  return reader;
 }};
}

// A player may stop at the first end-of-stream marker in chained Ogg.
// Use one stream with matching identification and setup packets. Granules
// must count the actual overlaps, not each recording's trimmed last page.
function joinVorbis(reads,{checkOnly=false}={}){
 const {modeFlags,_internal:{oggCrc}}=require('./fsb5.cjs');
 const pages=[];
 let id,setup,modes,mask,serial,previous=0,samples=0;
 for(const [i,read] of reads.entries()){
  const data=read(),headers=[],parts=[];
  let ended=false,started=false;
  for(let at=0;at<data.length;){
   if(ended||at+27>data.length||data.toString('latin1',at,at+5)!=='OggS\x00')return null;
   const start=at+27+data[at+26],audio=headers.length===3;
   if(start>data.length||!!(data[at+5]&1)!==!!parts.length)return null;
   let end=start;
   for(let s=at+27;s<start;s++){
    if(end+data[s]>data.length)return null;
    parts.push(data.subarray(end,end+data[s]));end+=data[s];
    if(data[s]===255)continue;
    if(!audio){
     if(headers.length===3)return null;
     headers.push(Buffer.concat(parts));
    }else{
     const first=parts[0][0];
     if(first===undefined||first&1)return null;
     const mode=modes[(first>>1)&mask];
     if(mode===undefined)return null;
     const block=1<<(mode?id[28]>>4:id[28]&15);
     if(previous)samples+=(block+previous)/4;
     previous=block;started=true;
    }
    parts.length=0;
   }
   const page=data.subarray(at,end);
   at=end;
   ended=!!(page[5]&4);
   if(!audio&&headers.length===3){
    if(parts.length)return null;
    if(!i){
     [id,,setup]=headers;
     if(id.length!==30||!id[11]||(id[28]&15)<6||(id[28]&15)>id[28]>>4||id[28]>>4>13||
        setup.toString('latin1',0,7)!=='\x05vorbis')return null;
     try{modes=modeFlags(setup,id[11]);}catch{return null;}
     mask=(1<<Math.ceil(Math.log2(modes.length)))-1;
    }else if(!id.equals(headers[0])||!setup.equals(headers[2]))return null;
   }
   if(checkOnly||!audio&&i)continue;
   serial??=page.readUInt32LE(14);
   if(i+1<reads.length)page[5]&=~4;
   page.writeBigInt64LE(BigInt(samples),6);
   page.writeUInt32LE(serial,14);
   page.writeUInt32LE(pages.length,18);
   page.writeUInt32LE(0,22);
   page.writeUInt32LE(oggCrc(page),22);
   pages.push(page);
  }
  if(!ended||!started||parts.length)return null;
 }
 return checkOnly?true:Buffer.concat(pages);
}
module.exports={sources,scenes,catalog};
