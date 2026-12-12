// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const {readAt}=require('./file-key.cjs'),voice=require('./voice-ref.cjs');
const utf8=new TextDecoder('utf-8',{fatal:true});
function unpack(bytes,limit){
 const {buffer,engine}=zlib.inflateRawSync(bytes,{info:true,maxOutputLength:limit});
 if(engine.bytesWritten!==bytes.length)throw Error('AIR_TRAILING_DATA');
 return buffer;
}
// AIR package.dat: big-endian directory offset, independent raw DEFLATE streams,
// then a compressed AMF3 dynamic object mapping names to [offset, length].
// Only consume this shape, never instantiate objects or evaluate SWF code.
function directory(file,branches){
 const size=fs.statSync(file).size;
 if(size<8)return [];
 const at=readAt(file,0,4).readUInt32BE();
 if(at<4||at>=size||size-at>4<<20)return [];
 const b=unpack(readAt(file,at,size-at),16<<20);
 let p=0;
 const byte=()=>b.readUInt8(p++);
 function uint29(){
  let v=0;
  for(let i=0;i<3;i++){const c=byte();v=v*128+(c&127);if(c<128)return v;}
  return v*256+byte();
 }
 function number(){
  const type=byte();
  if(type===4)return uint29();
  if(type!==5)throw Error('AIR_NUMBER');
  const value=b.readDoubleBE(p);p+=8;return value;
 }
 if(byte()!==10||byte()!==11||byte()!==1)return [];
 const scripts=[],names=new Set();
 let packed=0;
 for(let i=0;i<=100000;i++){
  const key=uint29();
  if(key===1)return p===b.length?scripts.sort((a,b)=>a.name.localeCompare(b.name)):[];
  if(!(key&1)||key>2049)return [];
  const length=key>>1,name=utf8.decode(b.subarray(p,p+length));p+=length;
  if(byte()!==9||byte()!==5||byte()!==1)return [];
  const offset=number(),lengthInFile=number();
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(lengthInFile)||offset<4||lengthInFile<0||offset+lengthInFile>at)return [];
  if(!/^[\w-]+\.was$/i.test(name)||/^(?:config\.|menu\.)/i.test(name)||!branches&&/^(?:sys\.|ctrl_)/i.test(name))continue;
  if(names.has(name.toLowerCase())||scripts.length>=4096||lengthInFile>2<<20||(packed+=lengthInFile)>32<<20)return [];
  names.add(name.toLowerCase());scripts.push({name,offset,lengthInFile});
 }
 return [];
}
function parse(bytes){
 const rows=utf8.decode(bytes).split(/\r?\n/),lines=[],anchors=[],voices=[],who=[];
 if(!/^__[\w-]+\s*$/.test(rows[0]))return {lines,anchors};
 let message=null,block=[];
 function flush(){
  if(!block.length)return;
  // Runtime names are not known to the offline reader. Keep the original
  // commands in read(), and drop unresolved references only in this projection.
  const text=block.join('\n').replace(/\$\{[A-Za-z_]\w*\}/g,'');
  if(text.trim()&&(!message||message.target==='textMain')){
   lines.push(text);
   const label=message?.label;
   who.push(typeof label==='string'&&!label.includes('${')?label:'');
   voices.push(voice.clean(message?.voiceFile));
  }
  block=[];message=null;
 }
 for(const row of rows){
  if(/^\t　*\S/u.test(row)){block.push(row.slice(1));continue;}
  flush();
  if(row.startsWith('@@message')){
   try{message=JSON.parse(row.slice(9))||{};}catch{message={};}
  }else if(row.startsWith('__')){anchors.push(row.trim());message=null;}
 }
 flush();
 return {lines,anchors,...(voices.some(Boolean)?{voices}:{}),...(who.some(Boolean)?{who}:{})};
}
function sources(dir){
 const file=path.join(dir,'package.dat');
 return fs.existsSync(file)&&fs.existsSync(path.join(dir,'META-INF','AIR'))?[file]:[];
}
function scripts(dir,deadline,branches){
 const [file]=sources(dir);if(!file)return [];
 let entries;try{entries=directory(file,branches);}catch{return [];}
 let left=64<<20;
 return entries.map(({name,offset,lengthInFile})=>{
  if(Date.now()>deadline)throw Error('BUDGET');
  if(!left)throw Error('AIR_SCRIPT_BUDGET');
  const data=unpack(readAt(file,offset,lengthInFile),Math.min(left,4<<20));
  left-=data.length;
  return {name,read:()=>data};
 });
}
function scenes(dir,{deadline=Infinity}={}){return scripts(dir,deadline,false);}
function semanticScenes(dir){
 let files;try{files=scripts(dir,Infinity,true);}catch{return [];}
 return require('./air-was-rows.cjs').models(files);
}
module.exports={id:'air-was',hint:'package.dat (*.was)',scenes,sources,parse,archives:()=>[],test:()=>false,
 semanticSources:sources,semanticScenes};
