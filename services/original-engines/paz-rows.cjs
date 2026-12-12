// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {phrase}=require('./plaintext-markup.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const voiceRef=require('./voice-ref.cjs');

// Musica SC. VNTextPatch's name and message ranges, plus the PAZ
// reader's RGB controls. Only the name field treats @ as a prefix.
function inline(raw){
 const out=phrase();
 let p=0;
 for(const m of raw.matchAll(/\\(?:#([a-fA-F0-9]{6})|\$([a-fA-F0-9]{2})|.)|\\/g)){
  out.append(raw.slice(p,m.index));
  if(m[1])out.set('color','#'+m[1].toLowerCase());
  else if(m[2])out.append(String.fromCharCode(parseInt(m[2],16)));
  else if(m[0]==='\\n')out.control('break');
  else if(/^\\[+*\-a-zA-Z]$/.test(m[0]))out.control('unknown',{code:m[0]});
  else return null;
  p=m.index+m[0].length;
 }
 out.append(raw.slice(p));
 const fields=out.done();
 return /[\0-\x08\x0b-\x1f]/.test(fields.text)?null:fields;
}

function select(row){
 const tab=/^\.select *\t/.test(row);
 const args=row.split(tab?'\t':' ').slice(1).filter(Boolean),items=[];
 for(const arg of args){
  const end=arg.indexOf(':');
  if(end<1)return [];
  const item=inline(arg.slice(0,end));
  if(!item?.text.trim())return [];
  const target=arg.slice(end+1);
  if(target&&!target.startsWith('$'))item.target=target;
  items.push(item);
 }
 return items;
}

function parse(lines,name,isMessage,records){
 const model={name,records:[],choices:[]};
 let after=-1,next=0;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  if(/^\.select[ \t]/.test(line)){
   const rows=select(line).map((item,j)=>add(model,i+'.'+j,'choice','',item));
   addGroup(model,after,rows);
  }else if(isMessage(line)){
   const msg=records[next++];
   if(!msg.id||!msg.text.trim())continue;
   const body=inline(msg.text);
   if(!body?.text.trim())continue;
   const raw=msg.name.replace(/^@/,'');
   if(raw.startsWith('$')){
    body.speakerRef=raw;
   }else if(raw){
    const actor=inline(raw);
    if(!actor?.text.trim())continue;
    body.speaker=actor.text;
    add(model,i+'.name','speaker-name','',actor);
   }
   const voice=voiceRef.clean(msg.voice);
   if(voice){
    body.voice=voice;
    body.voiceTracks=[{file:msg.voice,voice}];
   }
   const kind=body.speaker||body.speakerRef?'dialogue':'narration';
   after=add(model,i,kind,'',{...body,lineId:msg.id}).index;
  }
 }
 return model;
}
module.exports={parse};
