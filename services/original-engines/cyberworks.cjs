// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs'),scan=require('./archive-scan.cjs');
const {scenario}=require('./scenario-events.cjs');
const engine=scan.ENGINES.cyberworks;

// The A0 dialect uses a length-prefixed S record and an optional 32-bit
// mask. Its binary ruby gives two counts of double-byte characters, reading
// first, then base. Build spans at the actual occurrence while decoding.
function segment(data,decoder,keyed){
 // A newer .a dialect carries an inner byte count. The XOR key wraps
 // after 255 and the decoded FE ends a printable line. Other counted S
 // records are format controls whose effects are not yet established.
 if(!keyed&&data.length>=4&&data.readUInt32LE(0)===data.length-4){
  const plain=kit.xor(data.subarray(4),(data.length-4)&255);
  if(plain.at(-1)!==0xfe)return {control:true};
  data=plain.subarray(0,-1);
 }
 if(keyed&&data.length>=4&&data.readUInt32LE(0)<=255)data=kit.xor(data.subarray(4),data[0]);
 const ruby=[],readings=[];
 let text='',at=0;
 while(at<data.length){
  const p=keyed?data.indexOf(marker,at):-1;
  if(p<0){text+=decoder.decode(data.subarray(at));break;}
  text+=decoder.decode(data.subarray(at,p));
  const mid=p+3+2*data[p+2];
  if(mid>=data.length||!data[p+2]||!data[mid])return null;
  const end=mid+1+2*data[mid];
  if(end>data.length)return null;
  const reading=decoder.decode(data.subarray(p+3,mid)),base=decoder.decode(data.subarray(mid+1,end));
  ruby.push([base,reading]);
  readings.push({start:text.length,end:text.length+base.length,reading});
  text+=base;
  at=end;
 }
 text=text.replace(/\0$/,'');
 return text.includes('\0')?null:{text,...(ruby.length&&{ruby,readings})};
}
const marker=Buffer.from([255,255]);

function append(line,part){
 if(line.text)line.text+='\n';
 if(part.ruby){
  const offset=line.text.length;
  (line.ruby??=[]).push(...part.ruby);
  (line.readings??=[]).push(...part.readings.map(r=>({...r,start:r.start+offset,end:r.end+offset})));
 }
 line.text+=part.text;
}

// In the A dialect M#N is a command. S bytes inside a command payload
// (e.g. opcode 60) are not S records. N is literal, A is a reference.
const menus=new Map([[17,19],[21,23],[40,42],[91,93]]);
function interpret(b,name,keyed){
 const out=scenario(name),decoder=new TextDecoder('shift_jis',{fatal:true});
 const {model}=out.result();
 let page=null,actor='',voice=null,menu=null,lines=null;
 // ThinkerBell A IF_COMPARE_SKIP scans forward for a matching numbered
 // CODE_ELSE or CODE_ENDIF. An ID is a marker, not a byte address. Record
 // offsets below point at the matching length-prefixed records.
 let guard=null,depth=0,otherEntries=false;
 const complete=[];
 function control(op,data,start,literal){
  const n=data.length;
  // These script/choice jumps can enter a block from outside the IF.
  // Their destination convention is not used to infer exclusivity.
  if([1,11,21,91,105,106,139].includes(op))otherEntries=true;
  if(op===8){
   const token=i=>data[i]===0x41||data[i]===0x4e;
   depth++;
   guard=depth===1&&n===27&&token(7)&&token(17)&&literal(3)!=null&&
    [0x3c,0x3e,0x3d,0x21].includes(literal(1))?
    {at:start,id:literal(3),expression:data.toString('hex',7,22),left:[]}:null;
  }else if(op===9){
   if(guard&&!guard.right&&guard.left.length&&n===12&&literal(0)===guard.id){
    guard.target=start;
    guard.right=[];
   }else guard=null;
  }else if(op===10){
   if(guard&&n===12&&literal(0)===guard.id&&guard.left.length&&(!guard.right||guard.right.length)){
    complete.push({...guard,join:start});
   }
   guard=null;
   if(depth)depth--;
  }else if(guard){
   const voiceOrSize=[43,46,78,109].includes(op)&&n===12&&literal(0)!=null;
   const sync=[61,70,87].includes(op)&&n===7;
   if(!voiceOrSize&&!sync)guard=null;
  }
 }
 function flush(control){
  if(!page)return;
  const {pos,...fields}=page;
  if(control)fields.controls=[{at:page.text.length,type:control}];
  if(lines!=null)fields.window={lines};
  out.message(pos,page.text,actor,voice,fields);
  if(guard&&model?.records.at(-1)?.lineId===pos)(guard.right||guard.left).push(model.records.at(-1));
  page=null;actor='';voice=null;lines=null;
 }
 for(let pos=0;pos<b.length;){
  if(pos+4>b.length)return null;
  const start=pos,n=b.readUInt32LE(pos);
  pos+=4;
  if(!n){guard=null;continue;}
  if(pos+n>b.length)return null;
  const data=b.subarray(pos,pos+n);
  pos+=n;
  if(data[0]===0x53){
   const part=segment(data.subarray(1),decoder,keyed);
   if(!part)return null;
   if(guard&&(part.control||n<5||data.readUInt32LE(1)!==n-5))guard=null;
   if(part.control)continue;
   if(menu){
    if(!menu.options.length)return null;
    append(menu.options.at(-1),part);
   }else{
    const who=/^【([^】]+)】$/.exec(part.text);
    if(who){
     flush();
     actor=who[1];
    }else{
     page??={pos:start,text:''};
     append(page,part);
    }
   }
   continue;
  }
  const command=!keyed&&n>=7&&data.toString('latin1',0,3)==='M#N'?data.readUInt32LE(3):null;
  function literal(index){
   const p=7+index*5;
   return p+5<=n&&data[p]===0x4e?data.readInt32LE(p+1):null;
  }
  const triplet=n===22&&literal(0)!=null&&literal(1)!=null&&literal(2)!=null;
  flush(command===61&&n===7?'clear':command===50&&triplet?'wait':null);
  if(!keyed)control(command,data,start,literal);
  if(!menu&&(command===43||command===46||command===109)){
   const id=n===12?literal(0):null;
   voice=id!=null&&id>=0?String(id):null;
   continue;
  }
  actor='';voice=null;lines=null;
  if(!menu&&command===78&&n===12){
   // TXTSIZE supplies a row count, not a font size or a pixel height.
   const count=literal(0);
   if(count>0)lines=count;
  }else if(menus.has(command)){
   if(menu)return null;
   const popup=command===40||command===91;
   if(popup?!triplet:n!==7)return null;
   menu={start,op:command,options:[]};
   if(popup)menu.window={type:'popup',x:literal(0),y:literal(1)};
  }else if(menu){
   if(command===menu.op+1){
    const selection=literal(0);
    if(n!==12||selection===null)return null;
    // CASE values are not verified destination addresses.
    menu.options.push({selection,text:'',...(menu.window&&{window:menu.window})});
   }else if(command===menus.get(menu.op)){
    const result=menu.op===17||menu.op===40;
    if(result?n!==17||data[7]!==0x41:n!==12)return null;
    const count=literal(result?1:0);
    if(count!==menu.options.length||menu.options.some(o=>!o.text))return null;
    out.select(menu.start,menu.options);
    menu=null;
   }else return null;
  }
 }
 flush();
 if(!otherEntries)for(const {at,expression,left,right,target,join} of complete){
  const condition={at,code:8,expression,target:target??join,targetKind:'byte',join};
  for(const row of left)row.condition={...condition,arm:'fallthrough'};
  for(const row of right||[])row.condition={...condition,arm:'jump'};
 }
 return menu?null:model;
}

function semanticScenes(dir){
 const out=[];
 for(const s of engine.scenes(dir)){
  if(!/\.a0?$/i.test(s.name))continue;
  try{
   const model=interpret(s.read(),s.name,/\.a0$/i.test(s.name));
   if(model?.records.length)out.push(model);
  }catch(err){if(err.code!=='ERR_ENCODING_INVALID_ENCODED_DATA')throw err;}
 }
 return out;
}
function semanticSources(dir){
 const files=engine.sources(dir);
 return [...new Set(files.flatMap(f=>[f,scan.cwTocOf(f)?.toc].filter(Boolean)))];
}
module.exports={semanticVersion:'cyberworks-branches-2',semanticScenes,semanticSources};
