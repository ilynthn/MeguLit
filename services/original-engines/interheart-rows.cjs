// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {substitutions}=require('./scenario-events.cjs');
const utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});

// Interheart ACT_A_JA profile (MyVisualNovelTransTools/Interheart).
// One PTR row owns exactly one extent of TXD. The table's order does
// not describe playback order. Every row must be bound by an SPT command.
function pool(ptr,txd){
 if(ptr.length<16||ptr.toString('latin1',0,4)!=='PTR '||ptr.readUInt32LE(8)||ptr.readUInt32LE(12))return null;
 const count=ptr.readUInt32LE(4);
 if(!count||count>200000||ptr.length!==16+count*12)return null;
 const texts=new Map();
 let cursor=0;
 for(let i=1,p=16;i<=count;i++,p+=12){
  const offset=ptr.readUInt32LE(p+4),end=offset+ptr.readUInt32LE(p+8);
  if(ptr.readUInt32LE(p)!==i||offset!==cursor||end>txd.length)return null;
  const s=utf8.decode(txd.subarray(offset,end)),comma=s.indexOf(',');
  if(comma<0||comma===s.length-1||/[\r\n\0]/.test(s))return null;
  texts.set(i,{speaker:s.slice(0,comma),body:s.slice(comma+1)});
  cursor=end;
 }
 return cursor===txd.length?texts:null;
}

// ***SS_<scene>_<count> contains a prompt followed by count options.
// The suffix has no independently verified mapping to jump destinations.
function menus(lines,texts){
 let group;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(/^\*\*\*S[CS]_/.test(line)){
   if(group&&group.n!==group.count+1)return false;
   group=null;
   if(line.startsWith('***SC_'))continue;
   const m=/^\*\*\*SS_([AW]\d{4}_\d+)_(\d+)(?:_|$)/.exec(line);
   if(!m||!Number(m[2])||Number(m[2])>=texts.size)return false;
   group={scene:m[1],count:Number(m[2]),n:0};
  }else if(group&&!/^\s*\/\//.test(line)){
   for(const m of line.matchAll(/\[(\d+)\]/g)){
    const rec=texts.get(Number(m[1]));
    if(!rec||rec.group||group.n>group.count)return false;
    rec.group=group;
    rec.option=group.n++;
    rec.source=i;
   }
  }
 }
 return !group||group.n===group.count+1;
}

function matches(lines,first,count,id,record){
 if(!count||first+count>lines.length||count>record.body.length+2)return false;
 const source=lines[first],anchor=/\[(\d+)\]/.exec(source);
 if(!anchor||Number(anchor[1])!==id||/^\s*\/\//.test(source))return false;
 const rest=source.slice(anchor.index+anchor[0].length);
 if(/\[\d+\]/.test(rest))return false;
 const {speaker,body}=record;
 if(speaker&&!source.startsWith(speaker+'　'))return false;
 const parts=speaker?[]:[source.slice(0,anchor.index)+rest];
 let length=parts[0]?.length||0;
 for(let i=first+1;i<first+count;i++){
  length+=lines[i].length;
  if(length>body.length)return false;
  parts.push(lines[i]);
 }
 return parts.join('\\n')===body;
}

function scene(name,stem,b,lines,texts){
 if(b.length<4||4+32*b.readUInt32LE(0)!==b.length)return null;
 const model={name,records:[],choices:[]};
 let active=null,choices=[],after=-1;
 for(let at=4;at<b.length;at+=32){
  if(b.readInt32LE(at)!==1)continue;
  if(b.readInt32LE(at+24)!==7)return null;
  const first=b.readUInt32LE(at+16),count=b.readUInt32LE(at+20),id=b.readUInt32LE(at+28);
  const rec=texts.get(id);
  if(!rec||!matches(lines,first,count,id,rec))return null;
  texts.delete(id);
  const {speaker,body,group,option}=rec;
  // The source proves the line boundaries. The glyph for &heart; and
  // the meaning of the other SPT operands are not known for this profile.
  const fields=substitutions(body,/(&heart;)|\\n/g);
  if(speaker){
   fields.speaker=speaker;
   add(model,at+'.name','speaker-name','',{text:speaker});
  }
  if(group){
   if(stem!==group.scene||rec.source!==first)return null;
   if(option===0){
    if(active)return null;
    active=group;
    add(model,at,'ui','',{...fields,role:'prompt'});
   }else{
    if(active!==group||option!==choices.length+1)return null;
    choices.push(add(model,at,'choice','',fields));
    if(option===group.count){
     addGroup(model,after,choices);
     active=null;choices=[];
    }
   }
  }else{
   if(active)return null;
   const kind=!fields.text?'template':speaker?'dialogue':'narration';
   const row=add(model,at,kind,'',fields);
   if(kind!=='template')after=row.index;
  }
 }
 return active?null:model;
}

function parse(files,prefix){
 const ptr=files.get('ACT_A_JA.PTR').read(),txd=files.get('ACT_A_JA.TXD').read();
 const texts=pool(ptr,txd);
 if(!texts)return [];
 const raw=files.get('ACT_A.TXT').read();
 let breaks=0;
 for(const b of raw)if((b===10||b===13)&&++breaks>2000000)return [];
 const source=utf8.decode(raw);
 if(source.includes('\0'))return [];
 const lines=source.split(/\r\n?|\n/);
 if(!menus(lines,texts))return [];
 const scenes=[];
 for(const [key,entry] of files){
  if(!key.endsWith('.SPT'))continue;
  const model=scene(prefix+entry.name,key.slice(0,-4),entry.read(),lines,texts);
  if(!model)return [];
  if(model.records.length)scenes.push(model);
 }
 return texts.size?[]:scenes;
}
module.exports={parse};
