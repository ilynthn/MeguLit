// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {lines,call,literal,integer}=require('./yuris-eris-syntax.cjs');
const {inline}=require('./yuris-eris-text.cjs');

function speaker(text,config){
 const slot=/^\\(TXS[GL]\(\d+\))(?=「)/.exec(text);
 if(slot)return {offset:slot[0].length,speakerRef:slot[1]};
 for(let i=1;i<text.length;i++){
  if(!config.marks.has(text[i]))continue;
  const actor=config.actors.get(text.slice(0,i));
  if(actor)return {offset:i,...actor};
 }
 return {offset:0};
}
function message(scene,pos,source,config,pending,auto){
 const {offset,...actor}=speaker(source,config);
 const row=inline(source.slice(offset),config);
 if(!row)return;
 if(!row.text){
  if(row.refs)add(scene,pos,'template','',row);
  else if(row.controls)add(scene,pos,'unknown','',{role:'control',...row});
  return;
 }
 const {speaker:name,speakerId:id}=actor;
 if(name)add(scene,pos+'.name','speaker-name','',{text:name,speakerId:id});
 // A name separator also applies to parenthesized lines in some games.
 // CHAR.NAME.MARK identifies a nameplate, not the speaker's mental state.
 const quote=row.text.startsWith('「');
 const kind=quote&&(offset||row.text.endsWith('」'))?'dialogue':
  offset||row.text.includes('「')?'unknown':'narration';
 if(kind==='unknown')row.role='body';
 if(offset){
  row.mode=source[offset];
  if(id)row.aliases=[...new Set([id,name].filter(Boolean).map(key=>key+row.text))];
 }
 const voiceTracks=[...pending.tracks.values()].filter(Boolean);
 if(voiceTracks.length)row.voiceTracks=voiceTracks;
 if(voiceTracks.length===1&&pending.tracks.size===1)row.voice=voiceTracks[0].voice;
 if(pending.face)row.face=pending.face;
 if(config.styleDefaults)row.styleDefaults=config.styleDefaults;
 if(config.window)row.window=config.window;
 if(Object.keys(auto).length)row.pageControl={...auto};
 return add(scene,pos,kind,'',{...row,...actor});
}

function label(raw){
 const value=literal(raw);
 if(value&&!/\s/.test(value))return {target:value,targetKind:'label'};
 return {};
}
function flag(raw){
 if(raw==='0')return false;
 if(raw==='1'||!raw)return true;
 // Retain a variable or expression, never the result of evaluating it.
 return raw;
}
function select(scene,pos,args,menu,after){
 const rows=[];
 for(const [i,item] of args.entries()){
  const text=literal(item),present=flag(menu['SEL.E']?.[i]);
  if(present===false||!text)continue;
  const gate=menu['SEL.A']?.[i],targets=menu['SEL.GO'];
  const fields={text,...(targets?.length===args.length&&label(targets[i]))};
  if(present!==true)Object.assign(fields,{conditional:true,condition:present});
  if(gate!=null)fields.enabledWhen=flag(gate);
  rows.push(add(scene,pos+'.'+i,'choice','',fields));
 }
 if(!rows.length)return;
 addGroup(scene,after,rows);
 const group=scene.choices.at(-1);
 if(menu['SEL.RND'])group.randomized=flag(menu['SEL.RND'][0]);
 const limit=integer(menu['SEL.TIME']?.[0]);
 if(limit!=null){group.timeLimitMs=limit;group.timeout='fallthrough';}
}
function special(scene,pos,op,args){
 if(/^DIALOG(?:\.(?:YESNO|OKCANCEL|YESNOCANCEL))?$/.test(op)){
  const start=op==='DIALOG'?0:1;
  for(const [i,arg] of args.slice(start,start+2).entries()){
   const text=literal(arg);
   if(text)add(scene,pos+'.'+i,'system','',{text,command:op,role:i?'caption':'prompt'});
  }
 }else if((op==='RP.SET'||op==='RP.END')&&literal(args[0])){
  // The label unlocks a gallery entry. It is not a transfer of control.
  add(scene,pos,'recollection','',{command:op,recollectionId:literal(args[0])});
 }else if(op==='GO'||op==='GOSUB'){
  const target=label(args[0]);
  if(target.target)add(scene,pos,'unknown','',{role:'branch',command:op,...target});
 }else if((op==='GO.IF'||op==='GOSUB.IF')&&args[0]){
  for(const [i,destination] of args.slice(1,3).entries()){
   const target=label(destination);
   if(target.target)add(scene,pos+'.'+i,'unknown','',{role:'branch',command:op,...target,conditional:true,
    condition:{at:pos,expression:args[0],arm:i?'false':'true'}});
  }
 }
}
function model(name,source,config,{savedVoice=false}={}){
 const scene={name,records:[],choices:[]},pending={tracks:new Map()};
 let menu={},auto={},after=-1;
 function reset(){
  pending.tracks.clear();
  delete pending.face;
  menu={};
 }
 for(const {pos,text} of lines(source)){
  // In the 0.5xx scenario lexer a bare run of '=' produces operator
  // tokens only. An equals sign in a text literal is still displayed.
  if(/^[#*@$]|^=+$/.test(text)){reset();auto={};continue;}
  const inlineStart=/^\\(?:TC\(|TS\(|TXS[GL]\(|[rRcCpP](?![A-Za-z.]))/.test(text);
  const {op,args}=inlineStart?{}:call(text)||{};
  if(!op){
   const body=message(scene,pos,text,config,pending,auto);
   if(body)after=body.index;
   else if(!inlineStart)auto={};
   reset();
   continue;
  }
  const voice=/^VO(10|[1-9])?$/.exec(op);
  if(voice){
   const channel=+(voice[1]||1),key=literal(args[0]);
   pending.tracks.delete(channel);
   if(savedVoice&&(!key||/[\\()]/.test(key)))pending.tracks.set(channel,null);
   else if(args.length&&key!=='')pending.tracks.set(channel,args.length===1&&key?config.track(key,channel):null);
   continue;
  }
  // A text-only lookup cannot prove a VO across another command. The
  // instruction-aware field view still reports portraits and active tracks.
  if(savedVoice)pending.tracks.clear();
  if(op==='FACE'){
   const key=literal(args[0]);
   pending.face=key?{key}:undefined;
   continue;
  }
  if(config.portraits.has(op))continue;
  if(/^SEL\.(?:GO|E|A|TIME|RND)$/.test(op)){menu[op]=args;continue;}
  if(op==='SEL')select(scene,pos,args,menu,after);
  else if(/^A[CRP]$/.test(op)){
   const key=({AC:'autoWait',AR:'autoBreak',AP:'autoPage'})[op],value=flag(args[0]);
   if(args.length<=1&&typeof value==='boolean')auto[key]=value;
   else delete auto[key];
   continue;
  }else special(scene,pos,op,args);
  auto={};
  reset();
 }
 return scene;
}
module.exports={model};
