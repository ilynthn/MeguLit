// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const vf=require('./livemaker.cjs'),{readAt}=require('./file-key.cjs');
const script=n=>/\.lsb$/i.test(n);
const refusal=e=>/^LIVEMAKER_[A-Z0-9_]+$/.test(e?.message||'');
const leaf=name=>name.split(/[\\/]/).pop();
function isArchive(file){
 const exe=/\.exe$/i.test(file),size=fs.statSync(file).size;
 if(size<6)return false;
 let offset=0;
 if(exe){
  const footer=readAt(file,size-6,6);
  if(footer.toString('latin1',4)!=='lv'||readAt(file,0,2).toString('latin1')!=='MZ')return false;
  offset=footer.readUInt32LE();
  if(offset<2||offset>size-12)return false;
 }
 const head=readAt(file,offset,6);
 return head.toString('latin1',0,2)==='vf'&&head.readUInt32LE(2)<256;
}
// A VF archive is a script source only when its directory lists a script. The game's own save (save.dat beside the exe) is a VF
// archive of screenshots and state, never read for text; taking it as a source refused the whole game over its entry names. An
// archive whose directory cannot be listed stays a source, so a broken game archive is still reported, not skipped.
function holdsScripts(file){
 try{return vf.archive(file,undefined,{names:true}).some(script);}catch{return true;}
}
function sources(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&/\.(lsb|dat|ext|exe)$/i.test(e.name))
  .map(e=>path.join(dir,e.name)).filter(f=>{
   if(script(f))return true;
   try{return isArchive(f)&&holdsScripts(f);}catch{return false;}
  }).sort();
}
function parse(bytes){
 const {lines,anchors,blocks}=vf.parse(bytes);
 const who=blocks.map(b=>b.nameLabel||'');
 return who.some(Boolean)?{lines,anchors,who}:{lines,anchors};
}
// Validate the entire set before exposing any scene. The common reader otherwise
// accepts one good scene and silently skips later failures. Never keep a VF fd open.
function entries(dir,deadline,decode){
 const out=[],names=new Set(),files=sources(dir);
 let left=vf.LIMITS.totalExpanded;
 function add(name,bytes){
  const key=name.normalize('NFC').toLowerCase();
  if(names.has(key))throw Error('LIVEMAKER_DUPLICATE_PATH');
  names.add(key);
  if((left-=bytes.length)<0||out.length>=vf.LIMITS.entries)throw Error('LIVEMAKER_SCRIPT_BUDGET');
  if(Date.now()>deadline)throw Error('BUDGET');
  try{out.push(decode(bytes,name));}catch(e){if(refusal(e))e.file??=leaf(name);throw e;}
 }
 for(const file of files){try{
  if(script(file)){
   const size=fs.statSync(file).size;
   if(size>vf.LIMITS.script||size>left)throw Error('LIVEMAKER_SCRIPT_BUDGET');
   add(path.basename(file),readAt(file,0,size));
  }else{
   const archive=vf.archive(file);
   try{for(const e of archive.entries)if(script(e.name))add(e.name,e.read());}
   finally{archive.close();}
  }
 }catch(e){if(refusal(e))e.file=e.file===undefined||script(file)?path.basename(file):`${path.basename(file)} 里的 ${e.file}`;throw e;}}
 return out;
}
function scenes(dir,{deadline=Infinity}={}){
 return entries(dir,deadline,(bytes,name)=>{
  const parsed=parse(bytes);
  return {name,read:()=>bytes,parse:()=>parsed};
 });
}
function semanticScript(bytes,name){
 return require('./livemaker-rows.cjs').model(vf.parse(bytes,undefined,true),name);
}
function semanticScenes(dir){
 return entries(dir,Infinity,semanticScript).filter(m=>m.records.length);
}
/* 2026-12-31 (#2878): a fan translation keeps the LiveMaker layout and stores its text in GBK, which stops CP932 at the first
   character. Read again as GBK, Chinese shows in its commonest characters: about one in seven of a real text, while damaged
   or Japanese bytes read as GBK hardly hold one. */
const COMMON=/[的我你是了不在有这他]/g,HAN=/[一-鿿]/g;
function chineseText(dir){
 const gbk=new TextDecoder('gbk');let han=0,common=0;
 try{entries(dir,Infinity,bytes=>{for(const line of vf.parse(bytes,undefined,false,gbk).lines){han+=line.match(HAN)?.length||0;common+=line.match(COMMON)?.length||0;}return null;});}
 catch(e){if(refusal(e))return false;throw e;}
 return han>=20&&common>=han*.05;
}
function refused(dir){
 try{scenes(dir);return null;}catch(e){
  if(!refusal(e))return null;
  if(e.message==='LIVEMAKER_INVALID_CP932'&&chineseText(dir))e.message=e.code='LIVEMAKER_CHINESE_ONLY';
  return e;
 }
}
const unsupported=dir=>refused(dir)?.message||'';
/* 2026-12-31 (1225 row 39 A): which script stopped the reading and what it lacks, so a probe says more than the code. It is
   uploaded with the probe: file names, numbers and the code only, never a folder or a word of the script */
function unsupportedDetail(dir){
 const error=refused(dir);if(!error)return '';
 const code=error.message,where=(error.file?`${error.file}：`:'')+(Number.isSafeInteger(error.at)?`第 ${error.at} 字节，`:'');
 const {min,max}=vf.LSB_VERSIONS;
 if(code==='LIVEMAKER_UNSUPPORTED_LSB_VERSION'){
  const head=Buffer.alloc(4);head.writeUInt32LE(error.version>>>0);
  if(head.toString('latin1')==='Live')return `${where}这是 LiveMaker 编辑器存的文本剧本，不是编译后的 .lsb，原文读取只读编译后的剧本`;
  return `${where}LSB 版本 ${error.version}。能读的是 ${min} 到 ${max}（LiveMaker 2 和 3）；${error.version<min?'更老':'更新'}的版本没有公开的格式资料`;
 }
 if(code==='LIVEMAKER_CHINESE_ONLY')return `${where}剧本是中文（GBK 编码）的汉化版，日文原文已经被换掉，需要日文原版的文件`;
 if(code==='LIVEMAKER_INVALID_CP932')return `${where}这里的文字不是日文 Shift-JIS（CP932）编码。原文读取只认日文原版剧本，改过编码的剧本（例如别的语言的版本）读不了`;
 if(code==='LIVEMAKER_COUNT')return `${where}一个数量是 ${error.count}，超过上限 ${error.limit} 或比剩下的字节还多，剧本可能损坏或不是这个格式`;
 return `${where}${code}`;
}
module.exports={id:'livemaker',hint:'VF / LSB',sources,scenes,parse,unsupported,unsupportedDetail,isArchive,
 semanticSources:sources,semanticScenes,semanticScript,semanticVersion:'lsb117-1',
 // External overlays are intentionally disabled until their precedence is known.
 archives:()=>[],test:()=>false};
