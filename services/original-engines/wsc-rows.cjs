// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Decoded Will/Rio WSC (E449). Layout facts from willplus-adv-tools
// opcode.rb and op2rpy.rb. WS2 has a different command stream.
const {isDeepStrictEqual}=require('node:util');
const {add,addGroup}=require('./semantic-rows.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});

function formatted(source){
 let text='',p=0;
 const ruby=[],readings=[],controls=[];
 for(const m of source.matchAll(/\{([^:{}]+):([^:{}]+)\}|\\n|%([nkp])/gi)){
  text+=source.slice(p,m.index);
  p=m.index+m[0].length;
  if(m[1]){
   const start=text.length;
   text+=m[1];
   ruby.push([m[1],m[2]]);
   readings.push({start,end:text.length,reading:m[2]});
  }else if(!m[3]||m[3].toLowerCase()==='n')text+='\n';
  else controls.push({at:text.length,type:m[3].toLowerCase()==='k'?'wait':'page'});
 }
 text+=source.slice(p);
 return {text,...(ruby.length&&{ruby,readings}),...(controls.length&&{controls})};
}

function walk(data,name,later,details){
 const model={name,records:[],choices:[]};
 let at=0,after=-1,pending=null,tracks=[],voiceEnd=-1,size=null;
 function skip(n){
  at+=n;
  if(at>data.length)throw new RangeError('WSC operand');
 }
 function word(){skip(2);return data.readUInt16LE(at-2);}
 function str(){
  const z=data.indexOf(0,at);
  if(z<0)throw new RangeError('WSC string');
  const value=sjis.decode(data.subarray(at,z));
  at=z+1;
  if(/[\x00-\x1f\x7f]/.test(value))throw new RangeError('WSC text');
  return value;
 }
 function terminated(n){
  skip(n);
  if(data[at++]!==0)throw new RangeError('WSC terminator');
 }
 function flush(pause){
  if(!pending)return;
  const {pos,speaker,source}=pending,fields=formatted(source);
  if(speaker){
   add(model,pos+'.name','speaker-name',speaker);
   fields.speaker=speaker;
  }
  if(tracks.length===1)fields.voice=tracks[0].voice;
  if(details&&tracks.length)fields.voiceTracks=tracks;
  if(pause>=0)(fields.controls??=[]).push({at:fields.text.length,type:'pause',value:pause+'ms'});
  if(size)fields.effects=[{type:'size',value:size,start:0,end:fields.text.length}];
  after=add(model,pos,speaker?'dialogue':'narration',fields.text,fields).index;
  pending=null;tracks=[];
 }
 while(at<data.length){
  const pos=at,op=data[at++];
  if(!op)continue;
  if(op===0xb6){
   if(!pending)return null;
   skip(2);pending.source+=str();continue;
  }
  if(details&&op===0x82){
   // A sleep immediately following a message is measured in milliseconds.
   // A negative operand does not specify a literal duration.
   terminated(2);
   flush(data.readInt16LE(pos+1));
   tracks=[];
   continue;
  }
  flush();
  if(op===0x41||op===0x42){
   // The additional byte in later records has no confirmed meaning.
   skip((op===0x41?3:4)+later);
   const speaker=op===0x42?str():null,source=str();
   if(speaker===''||!source)return null;
   pending={pos,speaker,source};
  }else if(op===0x23){
   const channel=data[at];
   skip(7+2*later);
   const voice=str();
   if(!details||voiceEnd!==pos||!voice)tracks=[];
   if(voice)tracks.push({voice,channel});
   voiceEnd=at;
  }else if(op===0x08){
   size=({1:'large',2:'small'})[data[at]]||null;
   terminated(1);
  }else if(op===0x02){
   const count=word(),options=[];
   if(!count||count>(data.length-at)/8)return null;
   for(let i=0;i<count;i++){
    skip(2);
    const caption=formatted(str());
    skip(1);
    const flag=word();
    skip(1);
    const target=str();
    if(!caption.text)return null;
    options.push(add(model,pos+'.'+i,'choice',caption.text,{...caption,
     ...(flag&&{conditional:true,condition:'flag['+flag+'] != 0'}),
     ...(target&&{target,targetKind:'label'})}));
   }
   addGroup(model,after,options);
   tracks=[];size=null;
  }else if(op===0xe0){
   const title=str();
   if(title)add(model,pos,'system',title,{role:'event-name'});
   tracks=[];
  }else if(details&&(op===0x22||op===0x26||op===0x29)){
   // BGM stop, SE stop and SE fade use fixed operands plus a terminator.
   terminated(op===0x26?1:3);
  }else if(op===0x21||op===0x25||op===0x46){
   // BGM, sound effect and background filenames are operands, even when
   // they resemble voice IDs or contain a message opcode.
   skip(op===0x21?4+6*later:op===0x25?9+2*later:9);
   str();
  }else if(op===0x03)terminated(6); // flag assignment
  else if(op===0x01||op===0x06||op===0x07||op===0x09||op===0x0a||op===0x04){
   if(op===0x07||op===0x09)str();
   else if(op!==0x04)terminated(op===1?9:op===6?4:0);
   tracks=[];size=null;
  }else if(op===0xff){
   if(later)terminated(11);
   if(data.subarray(at).some(Boolean))return null;
   break;
  }else return null;
 }
 flush();
 return model.records.length?model:null;
}

function wscScene(data,name,{fields=false}={}){
 if(!/\.(?:wsc|scr)$/i.test(name))return null;
 // Choose a layout for the whole script. Never resume in a string or
 // switch dialects in the middle of an instruction.
 const read=later=>{
  try{return walk(data,name,later,fields);}
  catch(e){if(e instanceof RangeError||e.code==='ERR_ENCODING_INVALID_ENCODED_DATA')return null;throw e;}
 };
 const early=read(0),late=read(1);
 if(early&&late&&!isDeepStrictEqual(early,late))return null;
 return early||late;
}

module.exports={wscScene};
