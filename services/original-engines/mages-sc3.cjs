// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {add,addGroup}=require('./semantic-rows.cjs');
const {readString,expression}=require('./mages-string.cjs');

// Local SC3 programs only. A label can also point to data (a jump table or a
// window definition). Use declared boundaries, not a search for 01 0C.
// Unknown argument layouts stop the block. MSB references have their own
// string namespace and must never be resolved against the SC3 string table.
function instructions(b,start,end,total,legacyExpression){
 const ins=[];
 let at=start;
 const bad=Symbol('invalid operand');
 function take(n){
  const p=at;
  if((at+=n)>end)throw bad;
  return p;
 }
 const byte=()=>b[take(1)],word=()=>b.readUInt16LE(take(2));
 function expr(){
  const e=expression(b,at,end);
  if(!e)throw bad;
  at=e.end;
  return e;
 }
 function message(i){
  const type=byte();
  if(type&~0x8b)throw bad;
  const base=at;
  if(type&1)i.audio=expr().value;
  i.actor=expr().value;
  if(type&2)i.animation=expr().value;
  if(type&128){expr();return;}
  i.id=word();
  if(i.id>=total){
   // The older compact operand stream in the Steam fixtures has no
   // distinct animation word. Accept it only with an immediate MesMain.
   at=base;
   let audio,actor;
   for(let n=0;n<1+(type&1);n++){
    const v=legacyExpression(b,at,end);
    if(!v)throw bad;
    if(!n&&(type&1))audio=v;
    else actor=v;
    at=v.q;
   }
   i.id=word();
   if(i.id>=total||at+3>end||b[at]!==1||b[at+1]!==13||b[at+2]>1)throw bad;
   i.audio=audio?.constant?audio.vals[0]:undefined;
   i.actor=actor?.constant?actor.vals[0]:undefined;
   i.animation=undefined;
  }
  if(i.actor===32)i.actor=0;
  if(!(type&2))i.animation=i.actor;
 }
 function initSelection(){
  // Some profiles prepend a u16 save point. Both layouts must yield a unique
  // boundary at another Sel instruction with a valid option subcommand.
  const ends=new Set();
  for(const skip of [0,2]){
   const p=expression(b,at+skip,end)?.end;
   if(p+3<=end&&(b[p]&127)===1&&b[p+1]===0x12&&[1,2,0x81,0x82].includes(b[p+2]))ends.add(p);
  }
  if(ends.size!==1)throw bad;
  [at]=ends;
 }
 try{
  while(at<end){
   const pos=at;
   const group=byte();
   const op=group===0xfe?0xfe00:((group&127)<<8)|byte();
   const i={op,pos};
   switch(op){
    case 0xfe00:expr();break;
    case 0x00:case 0x06:case 0x0e:return ins;
    case 0x05:i.cycles=expr().value;break;
    case 0x07:i.label=word();break;
    case 0x08:i.slot=expr().slot;i.data=word();break;
    case 0x0a:case 0x10:byte();expr();i.label=word();break;
    case 0x11:byte();expr();break;
    case 0x12:case 0x13:expr();break;
    case 0x14:expr();expr();break;
    case 0x106:{
     i.type=byte();if(i.type>1)throw bad;
     if(i.type)expr();
     expr();expr();
     break;
    }
    case 0x107:expr();expr();expr();break;
    case 0x109:{
     const type=byte()&127;
     if(type!==1&&type!==2)throw bad;
     if(type===1)word();
     i.page=expr().value;
     break;
    }
    case 0x10a:{
     i.type=byte();
     if(i.type>8)throw bad;
     if([0,2,6,8].includes(i.type))i.page=expr().value;
     break;
    }
    case 0x10b:break;
    case 0x10c:message(i);break;
    case 0x10d:i.type=byte();break;
    case 0x10e:i.mode=expr().value;i.data=word();break;
    case 0x10f:word();word();break;
    case 0x110:i.type=byte();break;
    case 0x111:{
     i.type=byte();
     if(i.type>7)throw bad;
     if(i.type>=5)i.page=expr().value;
     break;
    }
    case 0x112:{
     const type=byte();
     i.type=type&127;
     if(type===0)initSelection();
     else if(i.type===1||i.type===2){
      if(type&128)expr();else i.id=word();
      if(i.type===2)expr();
     }else throw bad;
     break;
    }
    case 0x113:{
     i.type=byte();
     if(i.type>2)throw bad;
     if(i.type===2)i.dest=expr().value;
     break;
    }
    case 0x114:i.type=byte();if(i.type>=2)i.id=word();break;
    case 0x115:{
     i.type=byte()&15;
     if(i.type===0){expr();expr();}
     else if(i.type===2||i.type===3)expr();
     else if(i.type!==1)throw bad;
     break;
    }
    default:return ins;
   }
   ins.push(i);
   if(op===7||op===8)return ins;
  }
 }catch(error){if(error!==bad)throw error;}
 return ins;
}

function parse(b,name,pickCharset,legacyExpression,container){
 if(b.length<16||b.toString('latin1',0,4)!=='SC3\0')return null;
 const so=b.readUInt32LE(4),ro=b.readUInt32LE(8),code=b.readUInt32LE(12);
 // This reader supports u16 label and string indices, not wide-ID layouts.
 if(code<16||code%4||code>=so||ro<so||ro>b.length||(ro-so)%4||
    code-12>4*65536||ro-so>4*65536)return null;
 const total=(ro-so)/4,labels=[],strings=[];
 for(let at=12;at<code;at+=4)labels.push(b.readUInt32LE(at));
 for(let at=so;at<ro;at+=4)strings.push(b.readUInt32LE(at));
 const starts=[...new Set(labels.filter(p=>p>=code&&p<so))].sort((a,b)=>a-b);
 const blocks=new Map(),data=new Set(),sizes=new Map();
 for(const [n,start] of starts.entries()){
  const end=starts[n+1]??so;
  sizes.set(start,end-start);
  if(data.has(start))continue;
  const list=instructions(b,start,end,total,legacyExpression);
  for(const i of list)if(i.data!=null)data.add(labels[i.data]);
  blocks.set(start,list);
 }
 for(const p of data)blocks.delete(p);
 const pool=[...new Set(strings.filter(v=>v>=ro&&v<b.length))].sort((a,b)=>a-b);
 const ends=new Map(pool.map((at,n)=>[at,pool[n+1]??b.length]));
 let cs;
 function string(id){
  const at=strings[id],end=ends.get(at);
  if(!end)return null;
  cs??=pickCharset(b);
  return readString(b,at,end,cs);
 }
 const scene={name,records:[],choices:[]};
 let after=-1;
 for(const list of blocks.values()){
  let last,menu,page;
  for(const [index,i] of list.entries()){
   const {op,pos,type,id}=i;
   const following=list[index+1];
   const endCue=(type,extra)=>{
    if(last)(last.controls??=[]).push({type,at:last.text.length,...extra});
   };
   if(op===0x10c){
    menu=null;
    const str=string(id);
    last=null;
    if(!str?.body.text)continue;
    const fields={...str.body,command:'Mes',messageSerial:id};
    if(page>=0)fields.window={page};
    if(i.actor>=0)fields.speakerId=String(i.actor);
    if(i.audio>=0){
     // A CPK voice operand is a logical ID, not a voice.mpk pathname.
     fields.voice=container==='cpk'?String(i.audio):'mpkvoice_'+i.audio;
     if(i.animation>=0&&i.animation<=31)fields.voiceOwner=String(i.animation);
    }
    if(str.plate.text){
     fields.speaker=str.plate.text;
     add(scene,pos+'.name','speaker-name','',str.plate);
    }
    last=add(scene,pos,fields.speaker?'dialogue':'narration','',fields);
    after=last.index;
    // MesMain's skip and NVL policies are runtime state. A present
    // request, forced wait or auto-forward is explicit, a save bit isn't.
    if(following?.op===0x10d){
     if(![0x19,0x1a].includes(str.advance)&&(following.type===1||[3,8,0x18].includes(str.advance)))endCue('wait');
     if(str.advance===8)endCue('clear');
    }
   }else if(op===0x05&&i.cycles>0)endCue('pause',{cycles:i.cycles});
   else if(op===0x10b)endCue('waitVoice');
   else if(op===0x109||op===0x111&&type>=5||op===0x10a&&type===2){
    page=i.page;last=null;
   }else if(op===0x10a){
    if(type===7||i.page>=0&&i.page===page&&(type===6||type===8))endCue(type===8?'page':'clear');
    last=null;
   }else if(op===0x10e){
    // A mode definition is not proof the thread has selected it. The
    // width is a text wrapping limit, not the width of the window.
    const offset=labels[i.data];
    if(i.mode>=0&&sizes.get(offset)===48){
     const u=n=>b.readUInt16LE(offset+n),s=n=>b.readInt16LE(offset+n);
     add(scene,pos,'system','',{command:'SetMesModeFormat',mode:i.mode,size:u(30),
      window:{id:u(2),x:s(4),y:s(6),unit:'design',maxLineWidth:u(20),displayMode:u(0)},
      layout:{nameX:s(12),nameY:s(14),nameSize:u(18),rubySize:u(34),lineSpacing:u(36)}});
    }
   }else if(op===0x112){
    last=null;
    if(type===0)menu=[];
    else if(menu)menu.push(i);
   }else if(op===0x113&&type===0&&menu){
    const options=[],jump=list[index+3],store=list[index+2];
    const offset=labels[jump?.data];
    const direct=following?.op===0x113&&following.type===1&&store?.op===0x113&&store.type===2&&store.dest>=0&&
     jump?.op===8&&jump.slot===store.dest&&sizes.get(offset)>=menu.length*2;
    for(const [selection,option] of menu.entries()){
     const row=string(option.id)?.body;
     if(!row?.text)continue;
     const target=direct?labels[b.readUInt16LE(offset+selection*2)]:undefined;
     options.push(add(scene,option.pos,'choice','',{...row,command:'Sel',selection,
      ...(blocks.get(target)?.length&&{target,targetKind:'byte'})}));
    }
    addGroup(scene,after,options);
    menu=null;
   }else if(op===0x114){
    const row=string(id)?.body;
    if(row?.text)add(scene,pos,'ui','',{...row,command:'SysSel'});
    last=menu=null;
   }else if(op===0x0a||op===0x10||op===0x07||op===0x08){
    menu=last=page=undefined;
   }
  }
 }
 return scene;
}
module.exports={parse};
