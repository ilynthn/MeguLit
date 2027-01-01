// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Whether bytes taken while a game ran are one whole recording that plays, and how long it is. A game may read its archive in small
   blocks, so a file caught at the read can be a first page alone, or a start without its end. The container tells: nothing here goes by size. */
const fs=require('node:fs');

// Ogg: an opening page that names its codec, then whole pages up to the one marked last, whose position is the length.
function ogg(b){
 let at=0,rate=0,skip=0;
 while(at+27<=b.length&&b.toString('latin1',at,at+5)==='OggS\0'){
  const flags=b[at+5],body=at+27+b[at+26];
  if(body>b.length)return null;
  let next=body;
  for(let i=at+27;i<body;i++)next+=b[i];
  if(next>b.length)return null;
  if(!rate){
   if(!(flags&2))return null;
   if(next-body>=16&&b.toString('latin1',body,body+7)==='\x01vorbis')rate=b.readUInt32LE(body+12);
   else if(next-body>=12&&b.toString('latin1',body,body+8)==='OpusHead'){rate=48000;skip=b.readUInt16LE(body+10);}
   if(!rate)return null;
  }
  if(flags&4){
   const seconds=(Number(b.readBigInt64LE(at+6))-skip)/rate;
   return seconds>0?{seconds}:null;
  }
  at=next;
 }
 return null;
}

// WAV: a format a browser plays, and all of the data its header promises.
const WAVE_CODECS=new Set([1,3,6,7]);
function wav(b){
 let byteRate=0;
 for(let at=12;at+8<=b.length;){
  const id=b.toString('latin1',at,at+4),size=b.readUInt32LE(at+4),body=at+8;
  if(body+size>b.length)return null;
  if(id==='fmt '&&size>=16){
   let codec=b.readUInt16LE(body);
   if(codec===0xfffe&&size>=40)codec=b.readUInt16LE(body+24);// the sub-format's first field; AT9 and the like have their own GUID
   if(!WAVE_CODECS.has(codec))return null;
   byteRate=b.readUInt32LE(body+8);
  }
  if(id==='data')return byteRate&&size?{seconds:size/byteRate}:null;
  at=body+size+(size&1);
 }
 return null;
}

// MP3: frames that follow each other exactly to the end (an ID3v1 tag may close the file).
const KBPS={1:[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],2:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]};
const HZ={3:[44100,48000,32000],2:[22050,24000,16000],0:[11025,12000,8000]};
function mp3(b){
 let at=0,seconds=0;
 if(b.toString('latin1',0,3)==='ID3')at=10+((b[6]&127)<<21|(b[7]&127)<<14|(b[8]&127)<<7|b[9]&127);
 const end=b.length>128&&b.toString('latin1',b.length-128,b.length-125)==='TAG'?b.length-128:b.length;
 while(at<end){
  if(at+4>end||b[at]!==0xff||(b[at+1]&0xe6)!==0xe2)return null;// Layer III only
  const version=b[at+1]>>3&3,rate=HZ[version]?.[b[at+2]>>2&3],kbps=KBPS[version===3?1:2][b[at+2]>>4];
  if(!rate||!kbps)return null;
  const samples=version===3?1152:576;
  at+=Math.floor(samples/8*kbps*1000/rate)+(b[at+2]>>1&1);
  seconds+=samples/rate;
 }
 return at===end&&seconds?{seconds}:null;
}

// M4A: boxes that end where the file ends, with both the index and the sound among them.
function m4a(b){
 const seen=new Set();let at=0;
 while(at+8<=b.length){
  let size=b.readUInt32BE(at);
  if(size===1&&at+16<=b.length)size=Number(b.readBigUInt64BE(at+8));
  if(size<8||at+size>b.length)return null;
  seen.add(b.toString('latin1',at+4,at+8));
  at+=size;
 }
 return at===b.length&&seen.has('moov')&&seen.has('mdat')?{seconds:null}:null;
}

/* {seconds} of a whole recording (null: whole, length not read), or null when it is not one. */
function whole(data){
 if(!data||data.length<12)return null;
 const head=data.toString('latin1',0,4);
 if(head==='OggS')return ogg(data);
 if(head==='RIFF'&&data.toString('latin1',8,12)==='WAVE')return wav(data);
 if(data.toString('latin1',4,8)==='ftyp')return m4a(data);
 if(head.startsWith('ID3')||data[0]===0xff)return mp3(data);
 return null;
}

// The same for a file, remembered until the file changes.
const files=new Map();
function wholeFile(file){
 let stat;
 try{stat=fs.statSync(file);}catch{return null;}
 const stamp=stat.size+':'+stat.mtimeMs,known=files.get(file);
 if(known?.stamp===stamp)return known.result;
 let result=null;
 try{result=whole(fs.readFileSync(file));}catch{return null;}
 if(files.size>=5000)files.clear();
 files.set(file,{stamp,result});
 return result;
}
module.exports={whole,wholeFile};
