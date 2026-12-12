// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const voiceRef=require('./voice-ref.cjs');

// RPG Maker generates a JSON array following a single assignment. Game
// JavaScript, plugin implementations and choice expressions are never run.
function config(dataDir){
 if(!dataDir)return;
 const file=path.join(dataDir,'..','js','plugins.js');
 try{if(fs.statSync(file).isFile())return file;}catch{}
}
function enabled(dataDir){
 const file=config(dataDir),active=new Map();
 if(!file)return active;
 try{
  if(fs.statSync(file).size>8<<20)return active;
  const source=fs.readFileSync(file,'utf8').trimStart().replace(/^(?:\/\/[^\r\n]*\r?\n)*/,'');
  const header=/^\s*(?:(?:var|const|let)\s+)?\$plugins\s*=\s*/.exec(source);
  if(!header)return active;
  const items=JSON.parse(source.slice(header[0].length).trim().replace(/;$/,''));
  if(Array.isArray(items))for(const p of items){
   if(p?.status===true&&typeof p.name==='string')active.set(p.name,p.parameters||{});
  }
 }catch{}
 return active;
}

function integer(value){
 if(typeof value==='number'&&Number.isSafeInteger(value))return value;
 if(typeof value==='string'&&/^-?\d{1,9}$/.test(value))return Number(value);
}
function placement(window,p){
 if(!p||!window)return;
 const y=p[{top:'yTop',middle:'yMiddle',bottom:'yBottom'}[window.position]];
 const coords={};
 for(const [key,raw] of Object.entries({x:p.x,y,w:p.width,h:p.height})){
  const value=integer(raw);
  if(value)coords[key]=value; // zero preserves the original window property
 }
 if(!Object.keys(coords).length)return;
 if(p.relative===true||p.relative==='true')window.offset=coords;
 else if(p.relative===false||p.relative==='false')Object.assign(window,coords);
}
function menuLabel(text){
 const show=/\s?if\((.+?)\)/,enable=/\s?en\((.+?)\)/;
 const condition=show.exec(text)?.[1],enabledWhen=enable.exec(text)?.[1];
 return {text:text.replace(show,'').replace(enable,''),
  ...(condition&&{conditional:true,condition}),...(enabledWhen&&{enabledWhen})};
}

// Plugin state belongs to this event page. A transient audio command is
// associated only with an adjacent Show Text, not a later control-flow arm.
function page(active){
 const popup=active.get('MessageWindowPopup'),align=active.get('MessageAlignCenter');
 let bubble,voice;
 const alignment=new Map(),vertical=new Map();
 if(align){
  for(const [parameter,code,value] of [['Center','AC','center'],['Right','AR','right']]){
   const op=String(align['escapeCharacter'+parameter]||code).toUpperCase();
   alignment.set('\\'+op,value);
  }
  for(const [parameter,code,value] of [['VCenter','VC','center'],['VBottom','VB','bottom']]){
   const op=String(align['escapeCharacter'+parameter]||code).toUpperCase();
   vertical.set('\\'+op,value);
  }
 }
 function command(code,p){
  if(code===657)return; // MZ plugin argument annotations
  if(code!==101)voice=undefined;
  // The popup state following a branch, label or common event is not
  // statically determined. Do not leak another path's bubble coordinates.
  if([102,111,112,113,115,117,118,119,402,403,404,411,412,413].includes(code))bubble=undefined;
  if(code!==357||!active.has(p[0]))return;
  const [id,op,,args={}]=p;
  if(!args||typeof args!=='object')return;
  if(id==='SimpleVoice'&&op==='PLAY_VOICE'&&typeof args.name==='string'&&!/[\\{}[\]]/.test(args.name)){
   voice=voiceRef.clean(args.name);
  }
  if(id!=='MessageWindowPopup')return;
  if(op==='POPUP_INVALID')bubble=undefined;
  if(op==='FREE_POPUP_VALID'){
   const x=integer(args.x),y=integer(args.y);
   bubble={type:'bubble',...(x!=null&&y!=null&&{anchor:{x,y}})};
  }
  if(op==='POPUP_VALID'){
   const eventId=integer(args.id);
   bubble={type:'bubble'};
   if(args.name)bubble.anchor={eventName:args.name};
   else if(eventId)bubble.anchor={eventId};
   if(['upper','lower','auto'].includes(args.windowPosition))bubble.position=args.windowPosition;
  }
 }
 function decorate(fields){
  if(bubble){
   fields.window=bubble;
   const size=integer(popup?.FontSize);
   if(size>0)fields.size=size;
  }else placement(fields.window,active.get('MessagePosition'));
  if(active.has('Lunatlazur_BackLog'))fields.backlog=true;
  if(voice)fields.voice=voice;
  voice=undefined;
 }
 return {command,decorate,alignment,vertical,popup:!!popup,ruby:active.has('KRD_Ruby'),
  menuLabel:active.has('MPP_ChoiceEX')?menuLabel:null};
}
module.exports={config,enabled,page};
