// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES,srpgProject}=require('./makers.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// The control alphabet is specific to SRPG Studio message commands.
// https://www.srpgstudio.com/help/control.html (including palette indices,
// variable namespaces, frame delays, and per-message voice tokens).
const style={C:'palette',F:'fontId',font:'font',fs:'size',fw:'weight',fi:'fontStyle',ts:'strike',tu:'underline'};
function message(raw){
 const effects=[],controls=[],refs=[],voiceTracks=[],open=new Map();
 let text='',prev=0;
 function close(type){
  const span=open.get(type);
  if(span&&span.start<text.length)effects.push({...span,end:text.length});
  open.delete(type);
 }
 for(const match of raw.matchAll(/\\([A-Za-z]+\d*|[._])(?:\[([^\]\r\n]*)\])?/g)){
  const [token,cmd,arg]=match;
  text+=raw.slice(prev,match.index);
  prev=match.index+token.length;
  const at=text.length;
  if(cmd==='vo'&&arg){
   // The clip belongs to this point in the message. The command has
   // no owner argument, even when a unit supplies the displayed name.
   voiceTracks.push({at,voice:arg});
  }else if((cmd==='.'||cmd==='_')&&arg==null){
   controls.push({at,type:'pause',value:cmd});
  }else if((/^(?:act|T|G|B)$/.test(cmd)&&arg==null)||
    (/^(?:[pcwis]db|va[1-9]\d*)$/.test(cmd)&&/^\d+$/.test(arg))){
   for(const cue of [...controls,...voiceTracks])if(cue.at===at)cue.beforeRef=true;
   refs.push({start:at,end:at,ref:token.slice(1)});
  }else if(/^\d+$/.test(arg)&&Object.hasOwn(style,cmd)){
   const type=style[cmd];
   close(type);
   if(Number(arg)!==0)open.set(type,{type,value:arg,start:at});
  }else if((cmd==='wa'||cmd==='at')&&/^\d+$/.test(arg)){
   controls.push({at,type:cmd==='wa'?'pause':'page',frames:Number(arg),...(cmd==='at'&&{auto:true})});
  }else if(cmd==='sp'&&/^\d+$/.test(arg)){
   controls.push({at,type:'speed',value:arg});
  }else return null; // unsupported plugin command
 }
 text+=raw.slice(prev);
 for(const type of open.keys())close(type);
 const fields={text};
 if(effects.length)fields.effects=effects;
 const full=effects.find(e=>e.type==='size'&&!e.start&&e.end===text.length);
 if(full)fields.size=Number(full.value);
 if(controls.length)fields.controls=controls;
 if(refs.length)fields.refs=refs;
 if(voiceTracks.length){
  fields.voiceTracks=voiceTracks;
  if(voiceTracks.length===1)fields.voice=voiceTracks[0].voice;
 }
 return fields;
}

// SRPG-ToolBox: SRPG_Project, SRPG_Maps, CMenuOperation, EVENTDATA,
// EVENTPAGE and EVENTCOMMAND. Modern SDTS stores a sequence of counted
// objects, not fixed-size chunks. A missing class layout is a hard boundary.
// Each list element has its own ID before the fields in the class.
function project(b,v,file){
 const models=[],pending=[];
 let p=16; // project key
 function advance(n){
  if(n<0||p+n>b.length)throw Error('SDTS truncated');
  p+=n;
 }
 function d(){advance(4);return b.readUInt32LE(p-4);}
 function skip(count){advance(count*4);}
 function blob(){advance(d());}
 function string(){
  const n=d();
  if(!n)return '';
  if((n&1)||n>(1<<20))throw Error('SDTS string size');
  advance(n);
  if(b.readUInt16LE(p-2)!==0)throw Error('SDTS terminator');
  const s=b.toString('utf16le',p-n,p-2);
  if(s.includes('\0'))throw Error('SDTS embedded NUL');
  return s.replace(/\r\n?/g,'\n');
 }
 function list(fn,max=65536){
  const n=d();
  if(n>max||p+n*4>b.length)throw Error('SDTS count');
  for(let i=0;i<n;i++)fn(d(),i);
 }
 function fixed(n){list(()=>skip(n));}
 function ids(){fixed(1);}
 function extendedIds(){
  const flags=d();
  ids();
  if(v>=1277&&(flags>>>16))skip(25);
 }
 function legend(){
  skip(2); // icon
  const name=string();
  blob(); // description
  return name;
 }
 function switches(){for(let i=0;i<3;i++)fixed(2);}
 function variables(){fixed(v>=1237?14:13);}

 // EVENTPAGE_DATA can occur on a page, command, or choice. Validate all
 // attached tables but do not try to evaluate game state or invent targets.
 function guard(){
  if(!d())return false;
  const mask=d();
  if(mask&~0x1fffff)throw Error('SDTS condition');
  if(mask&1){skip(2);if(v>=1282)ids();}
  if(mask&2)switches();
  if(mask&4){if(v<1230)skip(14);else variables();}
  if(mask&8)skip(2);
  if(mask&16)skip(5);
  if(mask&32)skip(5);
  if(mask&64)skip(3);
  if(mask&128)fixed(4);
  if(mask&256)list(()=>{skip(v>=1160?36:35);extendedIds();skip(2);});
  if(mask&512){skip(5);fixed(2);fixed(2);skip(1);ids();}
  if(mask&1024){skip(3);ids();skip(2);ids();skip(1);ids();if(v>=1278)skip(1);}
  if(mask&2048){skip(5);ids();if(v>=1159){skip(1);ids();}}
  if(mask&4096)skip(4);
  if(mask&8192)skip(19);
  if(mask&16384)skip(3);
  if(mask&32768)skip(2);
  if(mask&65536)skip(2);
  if(mask&131072){skip(1);ids();}
  if(mask&262144){skip(1);blob();}
  if(mask&524288){skip(2);ids();}
  if(mask&1048576){skip(4);extendedIds();}
  return !!mask;
 }

 const fixedCommands=new Map([
  [1,3], // erase uses a separate mask for each message area
  [200,10],[201,6],[202,1],[204,4], // screen operations
  [300,3],[301,2],[302,4],[303,2], // music and effects are not voice tokens
  [400,15],[401,3],[402,12],[403,2], // graphics and animations
  [500,1],[502,1],[505,1],[506,1]
 ]);
 function page(name,scope){
  const model={name,records:[],choices:[]};
  const pageGuard=guard();
  let after=-1;
  list(()=>{
   const pos=p,op=d(),flags=d();
   if((flags>>>16)===1)blob(); // editor comment
   const conditional=guard()||pageGuard;
   d(); // command object id
   if(fixedCommands.has(op))return skip(fixedCommands.get(op));
   if(op===203){
    skip(7);
    if(v>=1249){
     const mode=d();
     if(mode===2||mode===3)skip(4);
     if(mode&&v>=1261)skip(1);
    }
    return;
   }
   if(op===501){
    const extra=d();
    blob();blob();
    if(v>=1183){skip(14);ids();blob();}
    if((extra>>>16)===1)skip(1);
    return;
   }
   if(op===503)return switches();
   if(op===509){skip(2);blob();skip(1);return;}
   if(op===103){
    const choices=[];
    list((id,index)=>{
     const text=string();
     skip(3);
     const gated=guard()||conditional;
     if(text.trim())choices.push(add(model,pos+'.'+index,'choice','',{text,...(gated&&{conditional:true})}));
    },26);
    d();
    addGroup(model,after,choices); // choice self-switches are not jump addresses
    return;
   }
   let kind='dialogue',speakerId,face,body;
   if(op===0||op===3){ // MESSAGESHOW and STILLMESSAGE swap unit/type order
    const position=op===0?d():null;
    const a=d(),b=d(),type=op===0?a:b,unit=op===0?b:a;
    d();
    if(type<2){
     speakerId=(type?'npc:':'unit:')+unit;
     if(position!=null)face={position};
    }else if(type===2)kind='unknown'; // deliberately unspecified speaker
    else throw Error('SDTS speaker type');
    body=message(string());
   }else if(op===2){ // MESSAGETEROP is the editor's Narration Message
    skip(5);
    kind='narration';body=message(string());
   }else if(op===101){
    kind='title';body={text:string()};skip(7);
   }else if(op===102){
    skip(1);kind='system';body=message(string());skip(7);
   }else if(op===100){
    skip(4);kind='unknown';
    const text=string();
    if(!text.includes('\\'))body={text,role:'draw'};
   }else throw Error('SDTS command');
   if(!body?.text.trim()&&!body?.refs?.length)return;
   if(kind==='unknown'&&!body.role)body.role='body';
   const row=add(model,pos,kind,'',{...body,...(speakerId&&{speakerId}),...(face&&{face}),
    ...(conditional&&{conditional:true})});
   if(speakerId)pending.push({row,scope});
   if(kind==='dialogue'||kind==='narration'||body.role==='body')after=row.index;
  });
  return model;
 }

 function itemGroup(){skip(3);ids();if(v>=1267)variables();}
 function shop(){skip(1);list(itemGroup);}
 function events(prefix,scope){
  list(id=>{
   const at=p,kind=d();
   d();
   switch(kind){
    case 0:skip(8);shop();skip(3);blob();skip(v>=1234?5:2);break;
    case 1:case 4:case 5:break;
    case 2:skip(4);break;
    case 3:skip(2);blob();blob();break;
    case 6:skip(1);break;
    case 7:skip(8);break;
    case 9:skip(7);break;
    case 12:if(d()!==0xffffffff)skip(5);break;
    default:throw Error('SDTS event');
   }
   skip(2);
   const pages=[];
   list((pageId,i)=>{
    const model=page(prefix+'/'+id+'@'+at+'/'+pageId+'-'+i,scope);
    if(model.records.length)pages.push(model);
   });
   blob();legend();
   for(const model of pages)models.push(model);
  });
 }

 function pattern(){
  const type=d();
  guard();
  if(type===0||type===1)skip(1);
  else if(type===2)skip(5);
  else if(type===100)blob();
  else throw Error('SDTS pattern');
  skip(1);ids();skip(1);extendedIds();skip(1);fixed(2);
 }
 function remember(scope,key,value){
  // Ambiguous keys cannot supply a display name.
  if(scope)scope.set(key,scope.has(key)&&scope.get(key)!==value?'':value);
 }
 function units(prefix,scope){
  list(id=>{
   // UNITDATA: initial stats, 20 inventory slots, flags, legend, growth
   // table, supports, skill/image lists, then this unit's own event list.
   skip(40);advance(2);skip(7);
   remember(scope,'unit:'+id,legend());
   skip(21);
   if(!d())skip(11);
   blob();ids();
   list(()=>{
    skip(v>=1260?8:7);ids();
    if(v>=1230)variables();
    else if(d())skip(13);
   });
   fixed(2);ids();
   if(v>=1169)list(()=>{fixed(2);fixed(2);fixed(2);});
   fixed(4);
   for(let i=0;i<3;i++)fixed(2);
   if(v>=1188){skip(1);blob();}
   if(v>=1189)skip(1);
   events(prefix+'/unit'+id,scope);
   list(pattern);ids();
  });
 }

 function map(id){
  const prefix=file+'/map'+id,scope=new Map();
  const w=d(),h=d(),max=d();
  if(!w||!h||w>4096||h>4096||max>65536)throw Error('SDTS map dimensions');
  skip(max*2+7+16+2*w*h); // deployment positions, options, 8 resource handles and 2 tile layers
  blob();blob();legend(); // map and custom names are not messages
  list(blob);list(blob);list(()=>{legend();skip(1);}); // victory, loss and switch labels
  for(let i=0;i<6;i++)units(prefix,scope);
  for(const group of ['place','auto','talk','opening','ending','communication'])events(prefix+'/'+group,scope);
  list(()=>{skip(2);list(()=>{skip(7);guard();});});
  units(prefix,scope);
  skip(1);
  list(()=>units(prefix+'/test',null));
  skip(5);list(itemGroup);fixed(2);list(shop);
  if(v>=1162){
   const flags=d();ids();
   if(v>=1277&&(flags>>>16)===1)skip(25);
  }
 }

 function animation(){
  list(()=>{
   list(()=>{
    list(()=>{advance(53);blob();if(v>=1158)skip(1);}); // SPRITEDATA
    if(v<1151){skip(12);blob();return;}
    skip(1);const flags=d();skip(2);blob();
    if(flags&2)skip(2);
    if(flags&1)skip(5);
    if(flags&4)skip(1);
    if(flags&8)skip(6);
    if(flags&16)skip(5);
   });
   skip(3);
  });
  advance(2);skip(9);ids();blob();skip(1);blob();legend();
 }
 // The NPC tables follow the rest of the database, without a byte offset.
 // Respect the per-class variants and reach them only by counted traversal.
 function stats(){if(!d())skip(11);}
 function custom(){if(v>=1188){skip(1);blob();}}
 function motions(){ids();ids();ids();}
 function classes(){
  skip(7);ids();skip(1);ids();ids();stats();stats();skip(1);motions();list(stats);
  skip(2);blob();blob();skip(11);list(stats); // unit prototype
  skip(16);stats();
  list(()=>{skip(3);blob();extendedIds();});
  custom();blob();legend();
 }
 function itemBase(){
  skip(7);stats();stats();ids();
  const flags=d();ids();
  if(v>=1277&&flags)skip(25);
  legend();blob();skip(1);custom();
 }
 function weapon(){
  itemBase();skip(13);extendedIds();skip(1);motions();skip(4);fixed(2);fixed(2);
 }
 function item(){
  itemBase();
  switch(d()){
   case 0:case 10:break;
   case 1:case 2:case 7:case 17:skip(3);break;
   case 3:skip(v>=1160?3:2);break;
   case 4:stats();skip(1);break;
   case 5:skip(2);ids();break;
   case 6:case 9:case 12:skip(2);break;
   case 8:case 11:case 13:skip(1);break;
   case 14:skip(4);break;
   case 15:skip(3);ids();break;
   case 16:switches();break;
   case 18:ids();break;
   case 100:blob();break;
   default:throw Error('SDTS item type');
  }
  skip(7);ids();extendedIds();
 }
 function skill(){
  const type=d();skip(5);
  if(type===33)skip(v>=1260?7:6);
  if(type===34)stats();
  skip(1);custom();blob();blob();legend();skip(6);ids();extendedIds();
 }
 function state(){
  skip(v>=1166?13:11);ids();stats();blob();legend();custom();
 }
 function terrain(){
  skip(2);blob();advance(2*d());
  list(()=>{
   skip(6);blob();skip(1);ids();
   if(v>=1159){
    blob();const flags=d();ids();
    if(v>1277&&(flags>>>16))skip(25);
   }
   skip(24);legend();
  });
 }
 function globalNames(){
  const names=new Map();
  for(let i=0;i<4;i++)list(animation);
  skip(16);
  for(let i=0;i<3;i++)list(()=>{skip(2);blob();});
  skip(10);blob();skip(8);
  if(v>=1158)skip(1);
  if(v>=1166)skip(1);
  if(v>=1179)skip(3);
  if(v>=1279)skip(2);
  units(file+'/players',names);
  for(const {row,scope} of pending){
   if(!row.speakerId.startsWith('unit:'))continue;
   const local=scope?.get(row.speakerId),global=names.get(row.speakerId);
   if(local!=null&&global!=null&&local!==global)continue;
   if(local||global)row.speaker=local||global;
  }
  list(classes);list(weapon);list(item);list(skill);list(state);list(terrain);list(terrain);
  list(()=>{skip(v>=1159?5:4);blob();blob();});
  for(let group=0;group<10;group++){
   list(id=>{
    blob();
    remember(names,'npc:'+(group*0x10000+id),legend());
    fixed(2);
   });
  }
  for(const {row} of pending){
   if(row.speakerId.startsWith('npc:')&&names.get(row.speakerId))row.speaker=names.get(row.speakerId);
  }
 }

 try{
  if(d()===255)d(); // v > 1136
  list(map);
  for(let i=0;i<2;i++)list(()=>{skip(100);blob();}); // map trees
  if(v>=1278)list(()=>{advance(6);blob();});
  events(file+'/common',null);
  events(file+'/bookmark',null);
  units(file+'/bookmark',null);
  advance(10);
  const tables=(v>=1184?12:0)+(v>=1283?10:0)+(v>=1188?6:0);
  for(let i=0;i<tables;i++)list(()=>{skip(1);blob();});
  if(v>=1250)blob();
  globalNames();
 }catch{} // only retain fully delimited events preceding the unsupported record
 return models;
}

function semanticScenes(dir){
 const results=[];
 for(const {name,file,read} of ENGINES.srpg.scenes(dir)){
  if(kit.size(file)>(128<<20))continue;
  const archive=read();
  if(archive.length<168)continue;
  const v=archive.readUInt32LE(8);
  if(v<1140||v>1322)continue;
  const data=srpgProject(archive);
  if(!data)continue;
  for(const model of project(data,v,name))results.push(model);
 }
 return results;
}
module.exports={semanticSources:ENGINES.srpg.sources,semanticScenes};
