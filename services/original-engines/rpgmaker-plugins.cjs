// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const voiceRef=require('./voice-ref.cjs');
// RGSS has no plugins.js. Only its script table can enable this dialect.
const aceMessageSystem=Symbol('YEA-MessageSystem');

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

function messageCore(ace){
 // This is the name window's placement, independent of text alignment.
 function nameBox(source,fields){
  let name;
  const text=source.replace(/\\\\|\\n([cr1-5]?)<([^>\n]+)>/gi,(all,align,value)=>{
   if(!value||!ace&&/\d/.test(align))return all;
   name=value;
   const pos=align.toLowerCase()||'1';
   const nameAlign=({1:'left',c:'center',3:'center',r:'right',5:'right'})[pos];
   fields.window={...fields.window,...(nameAlign?{nameAlign}:{namePosition:Number(pos)})};
   return '';
  });
  return {text,name};
 }
 function format(op,at,active,fields,length){
  const code=op.slice(1).toUpperCase();
  if(code==='FR'){
   for(const span of active.values())span.end=at;
   active.clear();return;
  }
  // Ace's AF[0] selects the party leader, AF[-n] party member n.
  // An event cannot tell us who currently occupies a party position.
  const party=ace&&fields.page&&/^\\AF\[(0|-\d+)\]$/i.exec(op);
  if(party){fields.face={partyIndex:Math.abs(Number(party[1]))};return;}
  const arg=/^\\([A-Z]+)\[(\d+)\]$/i.exec(op);
  const key=arg?.[1].toUpperCase(),value=arg?.[2];
  if(!fields.page&&(key==='W'||key==='AF'))return;
  if(key==='W'||key==='PX'||key==='PY'){
   const type={W:'pause',PX:'textX',PY:'textY'}[key];
   (fields.controls??=[]).push({type,at,value,...(key==='W'&&{unit:'frames'})});
   return;
  }
  if(key==='AF'&&Number(value)>0){fields.face={actorId:Number(value)};return;}
  const family=(ace?/^\\fn\[([^\]]+)\]$/i:/^\\fn<([^>]+)>$/i).exec(op)?.[1];
  const toggle=({FB:'bold',FI:'italic',...(ace&&{FO:'outline',FS:'shadow'})})[code];
  const type=toggle||(family?'font':({OC:'outlinePalette',...(ace?{FZ:'size',OO:'outlineOpacity'}:{OW:'outlineWidth'})})[key]);
  if(typeof type!=='string')return;
  if(active.has(type)){
   active.get(type).end=at;active.delete(type);
   if(toggle)return;
  }
  const span={type,start:at,end:length,value:toggle?'true':family||value};
  active.set(type,span);
  (fields.effects??=[]).push(span);
 }
 return {nameBox,format};
}

function choiceList(active){
 const base=active.get('TKM_ChoiceList'),pictures=active.has('kz_PictureChoices');
 let settings={...base},offset;
 function command(code,p){
  if(!base)return;
  if([111,112,113,115,117,118,119,402,403,404,411,412,413].includes(code)){
   offset=undefined;
   settings={...base};
  }
  if(code!==356||typeof p[0]!=='string')return;
  const [op,a,b]=p[0].trim().split(/\s+/);
  if(/^TKMchoicelist_setting$/i.test(op)&&/^(?:use|fontSize|textAlign)$/.test(a))settings[a]=b;
  if(!/^choicelist_offset$/i.test(op))return;
  const x=integer(a),y=integer(b);
  if(y==null){offset=undefined;return;}
  if(/^[xy]$/i.test(a))offset={...offset,[a.toLowerCase()]:y};
  else offset=x==null?undefined:{x,y};
 }
 function decorate(label,fields){
  const picture=pictures&&/^[^|]+\|(-?\d+)\|(-?\d+)$/.exec(label);
  if(picture){
   fields.window={x:Number(picture[1]),y:Number(picture[2])};
   // The first field is an image name. Keep its arm, not a text option.
   fields.command='kz_PictureChoices';fields.role='branch';
   return '';
  }
  if(settings.use===true||settings.use==='true'){
   const size=integer(settings.fontSize),align=['left','center','right'][integer(settings.textAlign)];
   if(size>0)fields.size=size;
   if(align)fields.align=align;
   if(offset)fields.window={offset,positiveY:'up'};
  }
  return label;
 }
 return {command,decorate};
}

// Plugin state belongs to this event page. A transient audio command is
// associated only with an adjacent Show Text, not a later control-flow arm.
function page(active){
 const popup=active.get('MessageWindowPopup'),align=active.get('MessageAlignCenter');
 const ace=active.has(aceMessageSystem);
 const choices=choiceList(active);
 let bubble,tracks=[];
 function play(name,channel,loop){
  const voice=typeof name==='string'&&!/[\\{}[\]]/.test(name)&&voiceRef.clean(name);
  if(!voice||loop===true||loop==='true'||channel!=null&&integer(channel)==null){tracks=[];return;}
  const id=integer(channel);
  // SimpleVoice interrupts an existing clip with the same name or channel.
  tracks=tracks.filter(t=>t.voice!==voice&&t.channel!==id);
  tracks.push({voice,file:name,...(id!=null&&{channel:id})});
 }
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
  choices.command(code,p);
  if(code===657)return; // MZ plugin argument annotations
  const mv=code===356&&typeof p[0]==='string'?p[0].trim().split(/\s+/):null;
  if(active.has('SimpleVoice')){
   if(mv&&/^SV_(?:PLAY_VOICE|ボイスの演奏)$/i.test(mv[0])){
    const channel=integer(mv[5]);
    return play(mv[1],channel==null?mv[5]:Math.max(1,channel));
   }
   if(code===357&&p[0]==='SimpleVoice'&&p[1]==='PLAY_VOICE')return play(p[3]?.name,p[3]?.channel,p[3]?.loop);
  }
  if(code!==101)tracks=[];
  // The popup state following a branch, label or common event is not
  // statically determined. Do not leak another path's bubble coordinates.
  if([102,111,112,113,115,117,118,119,402,403,404,411,412,413].includes(code))bubble=undefined;
  if(mv&&popup){
   const [name,a,b]=mv;
   if(/^(?:MWP_INVALID|フキダシウィンドウ無効化)$/i.test(name))bubble=undefined;
   if(/^(?:MWP_FREE|フキダシウィンドウフリー配置)$/i.test(name)){
    const x=integer(a),y=integer(b);
    bubble={type:'bubble',...(x!=null&&y!=null&&{anchor:{x,y}})};
   }
   if(/^(?:MWP_VALID|フキダシウィンドウ有効化)$/i.test(name)){
    const id=integer(a);
    bubble={type:'bubble'};
    if(id>0)bubble.anchor={eventId:id};
    else if(id!=null)bubble.anchor={characterId:id};
    else if(a&&!/[\\{}[\]]/.test(a))bubble.anchor={eventName:a};
    // FTKR's extra-window variant uses a different argument order.
    if(mv.length<=3&&!active.has('FTKR_ExMessageWindow')){
     const position=['auto','upper','lower'][integer(b)];
     if(position)bubble.position=position;
    }
   }
  }
  if(code!==357||!active.has(p[0]))return;
  const [id,op,,args={}]=p;
  if(!args||typeof args!=='object')return;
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
  if(tracks.length===1)fields.voice=tracks[0].voice;
  if(tracks.length)fields.voiceTracks=tracks;
  tracks=[];
 }
 return {command,decorate,alignment,vertical,popup:!!popup,ruby:active.has('KRD_Ruby'),choice:choices.decorate,
  ...((ace||active.has('YEP_MessageCore'))&&messageCore(ace)),
  menuLabel:active.has('MPP_ChoiceEX')?menuLabel:null};
}
module.exports={config,enabled,page,aceMessageSystem};
