// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add}=require('./semantic-rows.cjs');
const utf16=new TextDecoder('utf-16le',{fatal:true});

// CRsa v18 archive and CVm schema 21. Format evidence in AgeReVerse
// rUGP/formats/rio/crsa_vm_stream.py and crsa_vm_fields.py. Only proceed
// to the next class through the end of a known command. Never search for
// a declaration, pool marker, selector string or apparent cache tag.
function check(ok){if(!ok)throw Error('RUGP_VM');}
function stream(data,unpackClassName){
 let p=0,preloaded=false,active=true;
 const cache=[null,null],messages=[],extents=[];
 function take(n){const start=p;p+=n;check(p<=data.length);return start;}
 const byte=()=>data[take(1)];
 const word=()=>data.readUInt16LE(take(2));
 const dword=()=>data.readUInt32LE(take(4));
 function short(){const n=byte();return n===255?word():n;}
 function count(){const n=short();return n===65535?dword():n;}
 function string(){
  const units=count();
  take(units===65534?count()*2:units);
 }
 function tag(){
  check(cache.length<500000);
  const w=word();
  if(w===65535){
   const version=word(),size=short();
   check(size>0&&size<=128);
   const raw=data.subarray(take(size),p);
   const name=unpackClassName(raw);
   check(name&&/^[A-Za-z_]\w*$/.test(name));
   const info={name,version};
   cache.push(info);
   return info;
  }
  const value=w===0x7fff?dword():w,mask=w===0x7fff?0x7fffffff:0x7fff;
  const index=value&mask;
  check(index<cache.length&&!!cache[index]===(value>mask));
  return cache[index];
 }
 function reference(depth=0){
  check(depth<32);
  if(!preloaded){
   const n=short();check(n<=128);
   for(let i=0;i<n;i++)cache.push(null);
   preloaded=true;
  }
  const cls=tag();
  if(!cls)return;
  const flags=word();
  // Inline CObjects have type-specific layouts; stop on those variants.
  check(!(flags&0x40)&&(flags&3)<=1);
  if((flags&0x108)===0x108){
   const key=dword(),size=dword();
   if(cls.name==='CRsa')extents.push({key,size});
  }else string();
  reference(depth+1);
  take(flags&1?4:1);
  cache.push(null);
 }
 function variant(wide=false){
  const type=dword();
  check(!(wide&&type===4));
  switch(type&3){
   case 0:reference();return;
   case 1:string();return;
   case 2:return;
   case 3:{
    const mode=dword();
    if(mode===0x137)take(4);
    else check(mode===0x138);
   }
  }
 }
 check(word()===48&&word()===1&&dword()===0xffff0000&&dword()===18);
 const allocation=dword(),n=dword();
 check(allocation&&n&&n<=250000&&n*10<=data.length);
 take(4);
 for(let i=0;i<n;i++){
  const at=p,cls=tag();
  check(cls?.version===21);
  const pc=dword();
  take(4); // common flags
  switch(cls.name){
   case 'CVmMsg3':{
    const group=word(),index=word(),languages=byte(),voices=byte();
    check(languages>0&&languages<=16&&voices<=16);
    // Per language: message, annotation and directive. The first one is
    // the source. No ISO locale can be inferred from an ordinal alone.
    const source=dword(),annotation=dword();
    take(4+(languages-1)*12+voices*10);
    if(active&&source)messages.push({at,pc,group,index,source,annotation});
    break;
   }
   case 'CVmCall':{
    reference();
    for(let j=word();j;j--)variant(true);
    for(let j=short();j;j--)if(word()&0x8000)string();else reference();
    break;
   }
   case 'CVmLabel':case 'CVmJump':reference();active=cls.name==='CVmLabel';break;
   case 'CVmFlagOp':variant();variant();reference();take(7);break;
   case 'CVmSync':reference();take(5);break;
   case 'CVmSound':{
    reference();
    const type=byte(),flags=byte();take(6);
    if(type===2||type===4)reference();
    if(flags&4){
     if(flags&8)reference();
     else take(flags&16?8:14);
    }
    break;
   }
   case 'CVmDirectionSync':{
    const mode=dword();
    for(let j=word();j;j--)reference();
    if(mode&0x8000){take(4);variant();}
    break;
   }
   case 'CVmRet':active=false;break;
   default:check(false);
  }
 }
 const units=dword();
 const pool=data.subarray(take(units*2),p);
 for(let j=word();j;j--)reference();
 check(!data.subarray(p).some(Boolean));
 return {pool,messages,extents};
}

function readingRanges(text,annotation){
 if(!annotation||/[\x00-\x1f]/.test(annotation))return {};
 const parts=annotation.split(';').filter(Boolean);
 if(parts.length>128)return {};
 const readings=[];
 for(const part of parts){
  const pair=/^([^:]+):([ぁ-ゖァ-ヺー]+)$/.exec(part);
  if(!pair)continue;
  const [,base,reading]=pair,start=text.indexOf(base),end=start+base.length;
  if(start<0||text.indexOf(base,start+1)>=0)continue;
  if(readings.some(r=>r.end>start&&r.start<end))return {};
  readings.push({start,end,reading});
 }
 if(!readings.length)return {};
 readings.sort((a,b)=>a.start-b.start);
 return {readings,ruby:readings.map(r=>[text.slice(r.start,r.end),r.reading])};
}

function parse(data,name,unpackClassName,cleanLine){
 const {pool,messages,extents}=stream(data,unpackClassName);
 const model={name,records:[],choices:[]};
 let remaining=16<<20;
 function cell(index){
  const start=index*2;
  if(!index||start>=pool.length||pool.readUInt16LE(start-2))return null;
  let end=start;
  while(end<pool.length&&pool.readUInt16LE(end)){
   check((remaining-=2)>=0&&end-start<65536);
   end+=2;
  }
  if(end===pool.length)return null;
  return utf16.decode(pool.subarray(start,end));
 }
 for(const {at,pc,group,index,source,annotation} of messages){
  const raw=cell(source);
  check(raw!==null);
  const line=cleanLine(raw);
  if(!line)continue;
  // Only split the engine's explicit 【display】「message」 wrapper.
  // The absence of this wrapper gives no evidence for narration.
  const speaker=/^【([^【】\n]+)】(?=「)/.exec(line);
  const text=speaker?line.slice(speaker[0].length):line;
  const fields={text,pc,stringGroup:group,stringIndex:index,...readingRanges(text,cell(annotation))};
  if(speaker){
   fields.speaker=speaker[1];
   add(model,at+'.name','speaker-name','',{text:fields.speaker});
  }else fields.role='body';
  add(model,at,speaker?'dialogue':'unknown','',fields);
 }
 return {model,extents};
}
module.exports={parse};
