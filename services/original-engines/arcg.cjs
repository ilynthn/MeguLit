// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const kit=require('./kit.cjs');
const {scenario,substitutions}=require('./scenario-events.cjs');

const SCB=/\.scb$/i;
const HEADER_SIZE=32, MAX_SIZE=64<<20, MAX_FIELD=255+8;
const PADDING=Buffer.alloc(64<<10,0xff);
const decoder=new TextDecoder('shift_jis',{fatal:true});
const expired=deadline=>deadline!==Infinity&&Date.now()>=deadline;

function header(bytes,size,maxSize=MAX_SIZE){
 if(bytes.length<HEADER_SIZE||size>maxSize||bytes.toString('latin1',0,4)!=='ARCG'||
    bytes.readUInt32LE(4)!==0x10000||bytes.readUInt16LE(16)!==1)return null;
 const index=bytes.readUInt32LE(8), length=bytes.readUInt32LE(12), count=bytes.readUInt32LE(18);
 if(index<HEADER_SIZE||length<10||index+length>size||!count)return null;
 return {index,end:index+length,count};
}

function nameField(bytes,at,end,allowEmpty=false){
 const width=bytes[at];
 if(width<2||at+width+8>end)return null;
 const name=bytes.subarray(at+1,at+width);
 const terminator=name.indexOf(0);
 if(terminator<0||(!allowEmpty&&!terminator))return null;
 return {text:kit.cname(name),next:at+width};
}

function firstEntry(root,{index,end,count}){
 const directory=nameField(root,0,root.length,true);
 if(!directory||root.readUInt32LE(directory.next+4)!==count)return null;
 const at=root.readUInt32LE(directory.next);
 return at>=index+directory.next+8&&count<=Math.floor((end-at)/11)?at:null;
}

function entryAt(bytes,at,end,index){
 const name=nameField(bytes,at,end);
 if(!name)return null;
 const offset=bytes.readUInt32LE(name.next),size=bytes.readUInt32LE(name.next+4);
 if(offset<HEADER_SIZE||offset+size>index)return null;
 return {name:name.text,offset,size,next:name.next+8};
}

/* Flat ARCG v1 script archives. Directory and entry offsets are absolute. */
function entries(bytes,deadline){
 const archive=header(bytes,bytes.length);
 if(!archive)return [];
 const {index,end,count}=archive;
 let at=firstEntry(bytes.subarray(index,Math.min(index+MAX_FIELD,end)),archive);
 if(at===null)return [];

 const files=[];
 for(let i=0;i<count;i++){
  if(expired(deadline))return [];
  const entry=entryAt(bytes,at,end,index);
  if(!entry)return [];
  files.push(entry);
  at=entry.next;
 }
 return files;
}

function pageText(parts){
 if(!parts?.length)return '';
 try{return decoder.decode(Buffer.concat(parts)).trim();}catch{return '';}
}

function paddingOnly(bytes,at,deadline){
 for(;at<bytes.length;at+=PADDING.length){
  const end=Math.min(at+PADDING.length,bytes.length);
  if(expired(deadline)||bytes.compare(PADDING,0,end-at,at,end)!==0)return false;
 }
 return true;
}

// A 23 instruction stores the VPK byte length and absolute offset. Resolve
// the pair in the companion index, never by speaker or playback order.
function voiceEntries(file){
 const voices=[],size=kit.size(file);
 if(size<HEADER_SIZE)return voices;
 const archive=header(kit.head(file,HEADER_SIZE),size,0xffffffff);
 if(!archive||archive.end-archive.index>MAX_SIZE)return voices;
 const index=kit.readAt(file,archive.index,archive.end-archive.index);
 let at=firstEntry(index,archive);
 if(at===null)return voices;
 at-=archive.index;
 for(let i=0;i<archive.count;i++){
  const entry=entryAt(index,at,index.length,archive.index);
  if(!entry)return [];
  voices.push(entry);
  at=entry.next;
 }
 return voices;
}
function voiceIndex(file){
 return new Map(voiceEntries(file).map(e=>[e.offset+':'+e.size,e.name]));
}
function audio(file){
 if(!/\.vpk$/i.test(file))return;
 return voiceEntries(file).filter(e=>e.size<=MAX_SIZE).map(e=>({
  name:e.name,read:()=>kit.readAt(file,e.offset,e.size)
 }));
}
function fields(data){
 if(!data.length||data.at(-1)!==0)return [];
 try{return decoder.decode(data.subarray(0,-1)).split('\0');}catch{return [];}
}

// 09 carries a terminated display line. The legacy index concatenates its
// bytes before decoding. Only keep a boundary if both interpretations agree:
// a split Shift-JIS character or a split name must not acquire a line break.
function pageFields(bytes,pos,parts,line,face){
 let display=substitutions(line,/％(姓|名)％/g);
 if(parts.length>1){
  try{
   const wrapped=parts.map(part=>decoder.decode(part)).join('\0').trim();
   const split=substitutions(wrapped,/％(姓|名)％|\0/g);
   if(split.text===display.text)display=split;
  }catch{ /* The joined line was valid, but a fragment was not. */ }
 }
 const start={at:0,type:'page'};
 if(display.refs?.[0].start===0)start.beforeRef=true;
 return {...display,command:0x07,messageSerial:bytes.readUInt32LE(pos+2),
  controls:[start,...(display.controls||[])],...(face&&{face:{id:face}}),
  ...(!display.text&&display.refs&&{kind:'template'})};
}

/* A displayed page starts with command 07 and ends with 0A. Command 09 adds
   one wrapped text fragment. The 40 terminator separates scripts from tables. */
function parse(bytes,{deadline=Infinity,voices,name,flow}={}){
 const out=scenario(name),sceneLabels=[];
 const trace=name&&flow?flow.reader(bytes,out.result().model,fields):null;
 let page=null,checkAt=0,voice=null,speaker='',face=null,pos=0,menu=null;
 function flush(){
  if(menu)out.select(menu.pos,menu.options);
  menu=null;
 }
 for(let at=0;at+2<=bytes.length;){
  if(at>=checkAt){
   if(expired(deadline))break;
   checkAt=at+PADDING.length;
  }
  const width=bytes[at], opcode=bytes[at+1];
  const next=at+width;
  if(width<2||next>bytes.length)break;
  // 2E condition blocks guard individual options in the same menu.
  const endMenu=trace&&opcode===0x2e&&width===3&&bytes[at+2]===5;
  if(endMenu||opcode!==0x24&&opcode!==0x2e)flush();
  trace?.command(at,opcode,next);
  if(opcode===0x40){
   if(width===3&&bytes[at+2]===0&&paddingOnly(bytes,next,deadline)){
    const result=out.result();
    if(sceneLabels.length)result.model.sceneLabels=sceneLabels;
    return result;
   }
   break;
  }
  if(name&&opcode===0x23){
   voice=width===22?voices?.get(bytes.readUInt32LE(at+18)+':'+bytes.readUInt32LE(at+14)):null;
  }
  if(name&&opcode===0x25){
   const plate=fields(bytes.subarray(at+2,next));
   speaker=plate[0]||'';
   // The second field names a FACE resource, not a character or a voice.
   face=plate.length===2&&plate[1];
  }
  if(name&&opcode===0x26){
   const label=fields(bytes.subarray(at+2,next));
   if(label.length===1&&label[0])sceneLabels.push({at,command:opcode,text:label[0]});
  }
  if(name&&opcode===0x24){
   const [text,target]=fields(bytes.subarray(at+6,next));
   if(width>6&&bytes.readUInt32LE(at+2)===0&&text&&target?.startsWith('@')){
    menu??={pos:at,options:[]};
    menu.options.push({text,target});
   }else flush();
  }
  if(opcode===0x07){
   if(page||width!==6){speaker='';voice=null;face=null;}
   pos=at;page=width===6?[]:null;
  }
  if(opcode===0x09&&page){
   const text=bytes.subarray(at+2,next-1);
   if(width<3||bytes[next-1]!==0||text.some(value=>value<0x20)){
    page=null;speaker='';voice=null;face=null;
   }
   else page.push(text);
  }
  if(opcode===0x0a){
   const line=width===2?pageText(page):'';
   if(line){
    const variable=/^％([^％]+)％$/.exec(speaker);
    const info=name?pageFields(bytes,pos,page,line,face):{};
    if(variable)info.speakerRef=variable[1];
    out.message(pos,line,variable?'':speaker,voice,info);
   }
   speaker='';voice=null;face=null;
   page=null;
  }
  at=next;
 }
 return {lines:[],anchors:[]};
}

function probe(file){
 try{
  const archive=header(kit.head(file,HEADER_SIZE),kit.size(file));
  if(!archive)return false;
  const {index,end}=archive;
  const at=firstEntry(kit.readAt(file,index,Math.min(MAX_FIELD,end-index)),archive);
  if(at===null)return false;
  const first=kit.readAt(file,at,Math.min(MAX_FIELD,end-at));
  return !!entryAt(first,0,first.length,index);
 }catch{return false;}
}

function* matchingFiles(dir,deadline=Infinity){
 let count=0;
 for(const name of kit.names(dir)){
  if(expired(deadline))return;
  if(!SCB.test(name))continue;
  const file=path.join(dir,name);
  if(!probe(file))continue;
  yield file;
  if(++count===64)return;
 }
}

const matches=dir=>!matchingFiles(dir).next().done;
function sources(dir,deadline=Infinity){
 if(expired(deadline))return [];
 const files=[...matchingFiles(dir,deadline)];
 // A valid side archive must not replace the scripts of the registered engine.
 return files.length&&!expired(deadline)&&require('./registry.cjs').readersFor(dir).includes('arcg')?files:[];
}

const companion=file=>file.replace(SCB,'.vpk');
function semanticSources(dir){
 return sources(dir).flatMap(f=>[f,companion(f)]);
}
function semanticScenes(dir,root,options){
 const fields=options?.fields===true&&!options.live;
 return engine.scenes(dir,{semantic:true,fields}).map(s=>s.parse().model);
}

const engine={
 id:'arcg',
 hint:'*.scb (ARCG)',
 archives:()=>[],
 sources,
 scenes(dir,{deadline=Infinity,semantic=false,fields=false}={}){
  const scenes=[];
  const flow=semantic&&fields?require('./arcg-branches.cjs'):null;
  for(const file of sources(dir,deadline)){
   if(expired(deadline))break;
   const size=kit.size(file);
   if(size<HEADER_SIZE||size>MAX_SIZE)continue;
   let bytes;
   try{bytes=kit.readAt(file,0,size);}catch{continue;}
   let voices;
   if(semantic)try{voices=voiceIndex(companion(file));}catch{voices=new Map();}
   // A time budget may interrupt the archive. Never expose a partial
   // label table or allow a later duplicate to validate an earlier link.
   const archive=flow?.archive(),pending=archive?[]:scenes;
   for(const {name,offset,size:entrySize} of entries(bytes,deadline)){
    if(expired(deadline))return scenes;
    const result=parse(bytes.subarray(offset,offset+entrySize),{deadline,voices,name:semantic?name:null,flow});
    archive?.member(name,result.model);
    if(expired(deadline))return scenes;
    if(result.lines.length||result.choices?.length||flow&&result.model?.records.length)pending.push({name,parse:()=>result});
   }
   if(archive){
    archive.finish();
    for(const member of pending)scenes.push(member);
   }
  }
  return scenes;
 },
 parse,
};
module.exports={engine,matches,semanticSources,semanticScenes,audio,semanticVersion:'arcg-scb-2'};
