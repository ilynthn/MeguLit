// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');
const {tokens,literalArgs}=require('./lua-event-tokens.cjs');

function statements(source){
 const result=[];
 let block='',code=[];
 for(const [pos,raw] of source.split(/\r?\n/).entries()){
  const line=raw.trim();
  if(!line)continue;
  if(block){
   if(line===block){
    if(block==='@@')result.push({pos,lua:tokens(code.join('\n'))});
    code=[];block='';
   }else if(block==='@@')code.push(line);
  }else if(line==='##'||line==='@@')block=line;
  else if(line[0]==='@')result.push({pos,lua:tokens(line.slice(1))});
  else if(line[0]!=='#')result.push({pos,line});
 }
 return result;
}
function invocation(t){
 const at=t[0]==='local'?1:0;
 const assigned=t[at+1]==='=',start=assigned?at+2:at;
 const parsed=literalArgs(t,start+1);
 if(parsed&&(parsed.end===t.length||parsed.end===t.length-1&&t.at(-1)===';'))
  return {op:t[start],args:parsed.args,variable:assigned?t[at]:null};
}
function catalog(sources){
 const speakers=new Map();
 for(const {source} of sources)for(const {lua} of statements(source)){
  if(!lua)continue;
  const call=invocation(lua);
  if(call?.op!=='registerSpeaker')continue;
  const [id,name]=call.args;
  if(typeof id!=='string'||typeof name!=='string')continue;
  speakers.set(id,speakers.has(id)&&speakers.get(id)!==name?null:name);
 }
 return speakers;
}
const types={b:'bold',u:'underline',i:'italic',align:'align',center:'align',color:'color',size:'size',font:'font'};
function inline(line,tracks){
 const p=phrase();
 let end=0;
 for(const m of line.matchAll(/\[([^\]]*)\]|\$\{([^{}]+)\}|\$([A-Za-z_]\w*)|\{(\/?)(\w+)(?:=([^{}]+))?\}/g)){
  p.append(line.slice(end,m.index));end=m.index+m[0].length;
  if(m[1]!=null){
   const call=invocation(tokens(m[1]));
   if(call?.op==='wait'&&Number.isInteger(call.args[0]))p.control('pause',{frames:call.args[0]});
   if(call?.op==='voice'&&typeof call.args[0]==='string')tracks?.push(track(call.args));
  }else if(m[2]||m[3])p.variable(m[2]||m[3]);
  else{
   const type=types[m[5]];
   if(typeof type!=='string')continue;
   if(m[4]){p.close(type);continue;}
   let value=m[5]==='center'?'center':m[6]?.replace(/^(["'])(.*)\1$/,'$2')??'true';
   if(type==='color'){
    const rgb=/^(?:0x(?:ff)?|#)([\da-f]{6})$/i.exec(value)?.[1];
    if(!rgb)continue;
    value='#'+rgb.toLowerCase();
   }
   p.open(type,value);
  }
 }
 p.append(line.slice(end));
 const fields=p.done();
 for(const e of fields.effects||[]){
  if(e.start!==0||e.end!==fields.text.length)continue;
  if(e.type==='align')fields.align=e.value;
  if(e.type==='size'&&/^\d+$/.test(e.value))fields.size=+e.value;
 }
 return fields;
}
function track([voice,channel]){
 return {voice,...(Number.isInteger(channel)&&{channel})};
}
function destinations(program,start,variable){
 const targets=new Map();
 if(!variable)return targets;
 for(let i=start;i<program.length;i++){
  const t=program[i].lua;
  if(!t||t[0]!=='if'||t[1]!==variable||t[2]!=='='||t[3]!=='='||!Number.isInteger(t[4])||t[5]!=='then'||t.at(-1)!=='end')break;
  const branch=invocation(t.slice(6,-1));
  if(branch?.op!=='jump'||typeof branch.args[0]!=='string')break;
  targets.set(t[4],branch.args[0]);
 }
 return targets;
}
function parse(source,name,speakers){
 const model={name,records:[],choices:[]},program=statements(source);
 let after=-1,window,speaker=null,once=null,tracks=[];
 for(const [i,{pos,line,lua}] of program.entries()){
  if(lua){
   const {op,args,variable}=invocation(lua)||{};
   if(op==='voice'&&typeof args[0]==='string'){tracks.push(track(args));continue;}
   if(op==='say'){speaker=typeof args[0]==='string'?args[0]:null;continue;}
   if(op==='sayLine'){once=typeof args[0]==='string'?args[0]:null;continue;}
   if(op==='setTextModeADV'||op==='setTextModeNVL')window={type:op.slice(-3).toLowerCase()};
   if(op==='clearText'&&after>=0){
    const row=model.records[after];
    (row.controls??=[]).push({type:'clear',at:row.text.length});
   }
   if(op==='choice'||op==='choice2'){
    const rows=[],targets=destinations(program,i+1,variable);
    for(const [j,label] of args.slice(op==='choice2'?1:0).entries()){
     if(typeof label!=='string')continue;
     const fields=inline(label),selection=j+1,target=targets.get(selection);
     if(fields.text)rows.push(add(model,pos+'.'+j,'choice','',{...fields,selection,...(target&&{target})}));
    }
    addGroup(model,after,rows);
   }
   if(op==='jump'||op==='call'){after=-1;speaker=once=null;}
   tracks=[];continue;
  }
  const id=/^\$([A-Za-z_]\w*)\s+/.exec(line);
  const speakerId=id&&speakers.has(id[1])?id[1]:null;
  const display=speakerId?speakers.get(speakerId):once??speaker;
  const fields=inline(speakerId?line.slice(id[0].length):line,tracks);
  if(speakerId)fields.speakerId=speakerId;
  if(display)fields.speaker=display;
  if(window)fields.window=window;
  if(tracks.length===1)fields.voice=tracks[0].voice;
  if(tracks.length)fields.voiceTracks=tracks;
  if(fields.text)after=add(model,pos,speakerId||display?'dialogue':'narration','',fields).index;
  else if(fields.refs)add(model,pos,'template','',fields);
  tracks=[];once=null;
 }
 return model;
}
module.exports={parse,catalog};
