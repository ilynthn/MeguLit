// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');

const body=s=>s.replace(/\\[nr]/g,'\n');
// POS arguments are percentages of the configured image size. Keep the
// source units here. A pixel size would require this game's gameconfig.
function layout(args){
 const fields={},[x1,y1,x2,y2]=args.slice(0,4).map(Number);
 if(args.length>=4&&args.slice(0,4).every(Boolean)&&[x1,y1,x2,y2].every(Number.isFinite))
  fields.window={type:'custom',unit:'%',x:x1,y:y1,w:x2-x1,h:y2-y1};
 if(/^#[\da-f]{6}$/i.test(args[4]))fields.color=args[4].toLowerCase();
 return fields;
}
// FSEL is a zero-based result. Do not connect a later test after a write,
// call or arbitrary statement may have changed the selected value.
function targets(lines,at){
 const result=new Map();
 for(;at<lines.length;at++){
  const line=lines[at].trim();
  if(!line||line.startsWith(';'))continue;
  const m=/^#if\s+FSEL\s*==\s*(\d+)\s*,\s*(?:goto|change)\s+([^,\s]+)$/.exec(line);
  if(!m)break;
  result.set(+m[1],m[2]);
 }
 return result;
}
function parse(source,name){
 const model={name,records:[],choices:[]},lines=source.split(/\r?\n/);
 let after=-1,voice;
 for(let i=0;i<lines.length;i++){
  const m=/^#(\w+)(?:\s+(.*))?$/.exec(lines[i].trim());
  if(!m)continue;
  const pos=i,op=m[1],args=(m[2]||'').split(',').map(s=>s.trim());
  if(op==='vo'){voice=args[0];continue;}
  if(op==='say'){
   const speaker=args[1]?args[0]:'',text=body(args[1]||args[0]);
   // CPyMO writes #vo, the #say name and the completed textbox into a
   // backlog record. This says nothing about the player's read state.
   if(text)after=add(model,pos,speaker?'dialogue':'narration','',{text,backlog:true,...(speaker&&{speaker}),...(voice&&{voice})}).index;
   voice=undefined;continue;
  }
  if(op==='waitkey'&&after>=0){
   const row=model.records[after];
   (row.controls??=[]).push({type:'wait',at:row.text.length});
  }
  if(op==='title'&&args[0])add(model,pos,'title','',{text:args[0]});
  if(op==='text'&&args[0]&&args.length>=7){
   const size=Number(args[6]);
   add(model,pos,'ui','',{text:body(args[0]),...layout(args.slice(1)),...(Number.isFinite(size)&&size>0&&{size})});
  }
  if(['goto','change','label','call','ret','if','sel','select_text'].includes(op)){
   voice=undefined;
   if(op!=='sel'&&op!=='select_text')after=-1;
  }
  if(op!=='sel'&&op!=='select_text')continue;
  const count=Number(args[0]);
  if(!Number.isInteger(count)||count<1||count>1024)continue;
  let choices,fields={};
  if(op==='sel'){
   choices=lines.slice(i+1,i+count+1).map(s=>s.trim());
   if(choices.length!==count||choices.some(s=>s.startsWith('#')))continue;
   i+=count;
   if(args[1])choices=choices.map(s=>s.replace(/^[○×]/,''));
  }else{
   choices=args.slice(1,1+count);
   if(choices.length!==count)continue;
   fields=layout(args.slice(1+count));
  }
  const map=targets(lines,i+1),rows=[];
  for(const [selection,label] of choices.entries()){
   if(!label)continue;
   const target=map.get(selection);
   rows.push(add(model,pos+'.'+selection,'choice','',{text:body(label),...fields,selection,...(target&&{target})}));
  }
  addGroup(model,after,rows);
 }
 return model;
}
module.exports={parse};
