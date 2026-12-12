// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Plain Pak v3–7 and legacy locres. Never resolve any path from the index on disk.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),kit=require('./kit.cjs');
const hash=b=>crypto.createHash('sha1').update(b).digest();
const utf8=new TextDecoder('utf-8',{fatal:true}),utf16=new TextDecoder('utf-16le',{fatal:true});
function cursor(b){
 let p=0;
 function take(n){
  if(n<0||n>b.length-p)throw Error('UE_RANGE');
  const a=b.subarray(p,p+n);p+=n;return a;
 }
 const int=()=>take(4).readInt32LE();
 function count(){
  const n=int();if(n<0||n>250000)throw Error('UE_COUNT');return n;
 }
 function string(){
  const n=int();if(!n)return '';
  if(Math.abs(n)>65536)throw Error('UE_STRING');
  const s=n<0?utf16.decode(take(-2*n)):utf8.decode(take(n));
  if(s.indexOf('\0')!==s.length-1||!s.length)throw Error('UE_STRING');
  return s.slice(0,-1);
 }
 return {take,int,count,string,done:()=>p===b.length};
}
function sources(dir){
 const subs=['','Content/Paks','Paks'];
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  if(!entry.isDirectory()||subs.length>=128)continue;
  const n=entry.name;
  if(!/^(engine|save.*|backup.*|\..*)$/i.test(n))subs.push(path.join(n,'Content','Paks'));
 }
 return kit.files(dir,{name:/\.pak$/i,subs}).filter(f=>kit.tail(f,44).toString('hex',0,4)==='e1126f5a');
}
function entries(file){
 const size=kit.size(file),footer=kit.tail(file,44),version=footer.readUInt32LE(4);
 if(version<3||version>7)return [];
 const end=size-44-(version>=4?1:0)-(version>=7?16:0);
 if(end<8||version>=4&&kit.readAt(file,size-45,1)[0]!==0)return [];
 const offset=Number(footer.readBigUInt64LE(8)),length=Number(footer.readBigUInt64LE(16));
 if(length>32<<20||offset+length!==end)return [];
 const index=kit.readAt(file,offset,length);
 if(!hash(index).equals(footer.subarray(24)))return [];
 const c=cursor(index),out=[];
 c.string(); // mount point
 for(let i=0,n=c.count();i<n;i++){
  const name=c.string().replace(/\\/g,'/'),header=c.take(48);
  const at=Number(header.readBigUInt64LE()),packed=Number(header.readBigUInt64LE(8)),len=Number(header.readBigUInt64LE(16));
  const compression=header.readUInt32LE(24);
  if(compression)c.take(16*c.count());
  const flags=c.take(5);
  if(!/(?:^|\/)Localization\/[^/]+\/ja(?:-JP)?\/[^/]+\.locres$/i.test(name))continue;
  if(compression||flags[0]||len!==packed||len>16<<20||at+53+len>offset)throw Error('UE_UNSUPPORTED_ENTRY');
  const stored=kit.readAt(file,at,53);
  if(!stored.subarray(8,48).equals(header.subarray(8))||!stored.subarray(48).equals(flags))throw Error('UE_HEADER');
  out.push({name,len,read(){
   const raw=kit.readAt(file,at+53,len);
   if(!hash(raw).equals(header.subarray(28)))throw Error('UE_HASH');
   return raw;
  }});
 }
 return c.done()?out:[];
}
function scenes(dir){
 const out=[],names=new Set();
 let total=0;
 for(const file of sources(dir)){
  for(const e of entries(file)){
   const key=e.name.toLowerCase();
   if(names.has(key)||out.length>=256||(total+=e.len)>64<<20)return [];
   names.add(key);out.push(e);
  }
 }
 return out;
}
function parse(bytes){
 const c=cursor(bytes),lines=[];
 for(let i=0,n=c.count();i<n;i++){
  const namespace=c.string(),story=/^(?:dialog(?:ue)?s?|story|subtitles?|narration|scenario)$/i.test(namespace);
  for(let j=0,k=c.count();j<k;j++){
   c.string();c.int(); // key and source string hash
   const value=c.string();
   if(story&&kit.hasKana(value))lines.push(value);
  }
 }
 return {lines:c.done()?lines:[],anchors:[]};
}
module.exports={id:'ue-locres',hint:'UE Pak / ja/*.locres',scenes,sources,parse,archives:()=>[],test:()=>false};
