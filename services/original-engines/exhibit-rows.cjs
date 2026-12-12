// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');
const {add}=require('./semantic-rows.cjs');
const number=s=>/^-?\d{1,10}$/.test(s)&&Number(s)>=-2147483648&&Number(s)<=2147483647?Number(s):null;
const placeholder=s=>!s||s==='*'||s==='$noname$';

// In the official SampleProject b001, CMD_MESSAGE uses the same pair
// of delimiters for furigana, formatting switches and inline links.
// A colour section is an index in the selected frame, not an RGB value.
const styles={C:'palette',W:'weight',S:'size',I:'italic',E:'emphasis'};
function render(raw,resolve){
 const input=kit.trimBoth(raw.replace(/\r\n?/g,'\n')),active=new Map();
 const readings=[],ruby=[],effects=[];
 let text='',from=0;
 function stop(tag){
  const span=active.get(tag);
  if(span&&span.start<text.length)effects.push({...span,end:text.length});
  active.delete(tag);
 }
 for(const match of input.matchAll(/《([^《》:]+):([^《》]*)》/gu)){
  const [,base,value]=match;
  text+=input.slice(from,match.index);
  from=match.index+match[0].length;
  if(Object.hasOwn(styles,base)){
   // A malformed or dynamic switch still occupies the control slot.
   // End the previous run without inventing a value or a ruby reading.
   stop(base);
   const n=number(value);
   if(n>0&&(base!=='I'||n===1))active.set(base,{type:styles[base],start:text.length,
    value:base==='I'?'true':value});
   continue;
  }
  if(base==='L'){
   const link=/^([^:]+):(0;[01]|2;0):(.+)$/.exec(value);
   if(!link)continue;
   const start=text.length;
   text+=link[1];
   // Retain the displayed label without turning a URL into script text
   // or a branch destination. c003 uses local block links.
   effects.push({type:'link',start,end:text.length,...(link[2][0]==='0'&&resolve(number(link[3])))});
   continue;
  }
  const start=text.length;
  text+=base;
  if(value){
   readings.push({start,end:text.length,reading:value});
   ruby.push([base,value]);
  }
 }
 text+=input.slice(from);
 for(const tag of active.keys())stop(tag);
 effects.sort((a,b)=>a.start-b.start);
 const size=effects.find(e=>e.type==='size'&&!e.start&&e.end===text.length);
 return {text,...(readings.length&&{readings,ruby}),...(effects.length&&{effects}),...(size&&{size:+size.value})};
}

// def.rsd records the frame number and rectangle in its editor annotation.
// The v9 DEFMESSAGEAREA payload in def.rld has 59 comma-separated slots.
// Alternate definitions can differ in style yet agree on the rectangle.
function windows(commands){
 const out=new Map();
 for(const i of commands)if(i.op===0x49){
  if(i.strs.length!==1)return null;
  const data=i.strs[0].toString('latin1').split(','),id=number(data[0]);
  if(id==null)return null;
  const [x,y,w,h]=data.slice(7,11).map(number),prev=out.get(id);
  const known=i.variant===9&&!i.ints.length&&data.length===59&&x!=null&&y!=null&&w>0&&h>0;
  const same=prev===undefined||prev&&prev.x===x&&prev.y===y&&prev.w===w&&prev.h===h;
  out.set(id,known&&same?{id,x,y,w,h}:null);
 }
 return out;
}

// BLOCK can have an integer ID, or serialize ID/flags/next/guard as
// CSV. Temporary blocks do not advance the persistent block counter.
function block(cmd,dec){
 const {ints,strs,variant}=cmd;
 if(variant===0&&ints.length===1&&!strs.length)return {id:ints[0],plain:true};
 if(strs.length!==1||ints.length)return;
 const parts=dec.decode(strs[0]).split(',');
 if(!(variant===1&&parts.length===5||variant===2&&parts.length===7))return;
 const [id,flags,next]=parts.slice(0,3).map(number);
 if(id==null||flags==null||next==null)return;
 const marker=parts[3].trim(),guard=/^[RQS]\d+\s*[!<>=＝≠＜＞≧≦]/.test(marker)?marker:null;
 const title=parts.length===7?parts[6].trim():guard?null:marker;
 const plain=flags===variant*0x1000000;
 return {id,plain,next,guard,title,neutral:plain&&next===-1&&marker==='*'&&placeholder(title)};
}
function labels(ins,blocks){
 const seen=new Map();
 let implicit=0,dynamic=false;
 for(const [index,cmd] of ins.entries()){
  if(cmd.op!==5&&cmd.op!==0x2f)continue;
  let id=!cmd.strs.length&&(cmd.variant===0&&cmd.ints.length===1||
   cmd.variant===1&&cmd.ints.length===2)?cmd.ints[0]:null;
  if(cmd.op===5){
   const entry=blocks.get(index);
   id=entry?.id;
   if(id===-1)id=implicit==null?null:implicit+1;
   implicit=entry?.plain?id:null;
  }
  // A dynamic block can shadow any label, even one already seen.
  if(id==null||id<0){dynamic=true;continue;}
  seen.set(id,seen.has(id)?null:index);
 }
 return (id,kind=5)=>{
  if(dynamic)return {};
  const implicitEntry=id===0&&!seen.has(0)&&kind===5;
  const target=implicitEntry?0:seen.get(id);
  if(target==null||!implicitEntry&&ins[target].op!==kind)return {};
  // Index means the zero-based RLD instruction index including labels,
  // never the byte offset, label number or index of a displayed line.
  return {target,targetKind:'index'};
 };
}
function jump(cmd,dec,resolve){
 const {variant,op,ints,strs}=cmd;
 let id,condition;
 if(variant===0&&ints.length===1&&!strs.length)id=ints[0];
 if(variant===1&&op===0x14&&ints.length===1&&strs.length===1){
  id=ints[0];condition=dec.decode(strs[0]).trim();
 }
 if(variant===1&&op===0x16&&!ints.length&&strs.length===1){
  const parts=dec.decode(strs[0]).split(',');
  if(parts.length===3&&parts[2]==='*'){
   id=number(parts[0]);condition=parts[1].trim();
  }
 }
 return {role:'branch',command:op,...resolve(id,op===0x16?0x2f:5),
  ...(!placeholder(condition)&&{conditional:true,condition})};
}

// CMD_CHANGESCENARIO (c003.rsd, title.rsd) stores a destination and
// guard. The last field is always 0 in this layout. Do not treat it as
// a proven block or byte address. Only resolve a known sibling label.
function change(cmd,dec,scenarios){
 const row={role:'branch',command:cmd.op};
 if(cmd.variant!==2||cmd.ints.length||cmd.strs.length!==1)return row;
 const parts=dec.decode(cmd.strs[0]).split(',');
 if(parts.length!==3)return row;
 const [name,guard,mode]=parts;
 if(!placeholder(guard))Object.assign(row,{conditional:true,condition:guard});
 const target=mode==='0'&&scenarios?.get(name.toLowerCase());
 if(target)Object.assign(row,{target,targetKind:'label'});
 return row;
}

// b002.rsd's editor record names the result register and the choice
// count. In its RLD the nine result values correspond to nine captions.
// The final two slots can contain images, not additional options.
function question(cmd,dec){
 if(cmd.variant!==3||cmd.ints.length||cmd.strs.length!==1)return;
 const data=dec.decode(cmd.strs[0]).split('\t');
 if(data.length!==25)return;
 const prefix=data.slice(0,14).map(number);
 if(prefix.some(n=>n==null)||prefix[0]<0||![0,1,130].includes(prefix[1])||prefix[2]!==0)return;
 const choices=[];
 for(let slot=0;slot<9;slot++){
  const value=prefix[3+slot];
  let label=data[14+slot];
  if(value<0||placeholder(label))continue;
  if(prefix[1]===130){
   const fields=label.split(';');
   if(fields.length!==6||number(fields[0])==null||number(fields[2])==null||
      number(fields[3])==null||!/^(true|false)$/.test(fields[4]))continue;
   label=fields[1];
  }
  if(!placeholder(label))choices.push({slot,value,label});
 }
 if(choices.length)return {register:prefix[0],choices};
}
function equality(condition){
 const m=/^R(\d+)\s*[=＝]\s*(-?\d+)$/.exec(condition?.trim());
 if(!m)return;
 const register=number(m[1]),value=number(m[2]);
 if(register!=null&&value!=null)return {register,value};
}
function dispatch(pos,menus,blocks,branches){
 const menu=menus.get(pos),values=new Map();
 let p=pos+1;
 // b001 has two mutually exclusive writing modes using the same result
 // register. They share one dispatch after an unconditional merge block.
 // A second menu by itself, even using the same register, is a barrier.
 const left=equality(blocks.get(pos-1)?.guard),right=equality(blocks.get(p)?.guard);
 if(left&&right&&left.register===right.register&&left.register!==menu.register&&left.value!==right.value&&
    blocks.get(pos-1).plain&&blocks.get(p).plain&&blocks.get(pos-1).next===-1&&blocks.get(p).next===-1&&
    menus.get(p+1)?.register===menu.register&&blocks.get(p+2)?.neutral)p+=2;
 if(blocks.get(p)?.neutral)p++;
 for(;branches.has(p);p++){
  const branch=branches.get(p);
  if(!branch.condition||branch.command===0x11)break;
  const tests=branch.condition.split(';').map(equality);
  if(!tests.every(test=>test?.register===menu.register&&test.value!=null))break;
  for(const {value} of tests){
   // A comparison result is never itself a label. Ambiguous or dangling
   // dispatches keep the selection and its register, with no target.
   values.set(value,values.has(value)?null:branch.target);
  }
 }
 return values;
}

function inspect(script,dec,settings){
 const {ins,bytes}=script,extended=[0x110,0x114].includes(bytes.readUInt32LE(8));
 const blocks=new Map(),menus=new Map(),branches=new Map(),frames=new Map();
 for(const [pos,cmd] of ins.entries()){
  if(cmd.op===5)blocks.set(pos,block(cmd,dec));
  if(cmd.op===0x15)menus.set(pos,question(cmd,dec));
 }
 const resolve=labels(ins,blocks),targets=new Set();
 let dynamic=false,frame;
 for(const block of blocks.values())if(block?.guard&&block.next>=0){
  const {target}=resolve(block.next);
  if(target==null)dynamic=true;
  else targets.add(target);
 }
 for(const [pos,cmd] of ins.entries()){
  if(cmd.op===0x11){branches.set(pos,change(cmd,dec,settings.scenarios));continue;}
  if(cmd.op!==0x14&&cmd.op!==0x16)continue;
  const branch=jump(cmd,dec,resolve);
  branches.set(pos,branch);
  if(branch.target==null)dynamic=true;
  else targets.add(branch.target);
 }
 for(const [pos,cmd] of ins.entries()){
  if(cmd.op===5&&(dynamic||targets.has(pos)||!blocks.get(pos)?.neutral)||
   [0x11,0x14,0x16,0x17,0x18,0x2f,0x49,0x8c].includes(cmd.op))frame=undefined;
  if(cmd.op===0x48){
   const parts=cmd.variant===2&&!cmd.ints.length&&cmd.strs.length===1&&
    /^(\d+),0$/.exec(dec.decode(cmd.strs[0]));
   const id=parts?number(parts[1]):null;
   frame=id==null?undefined:settings.windows?.get(id)||{id};
  }
  if(cmd.op===0x1c&&frame)frames.set(pos,frame);
 }
 const annotate=value=>render(value,resolve);
 return {
  render:annotate,
  flow(model,pos){
   const branch=branches.get(pos);
   if(branch){add(model,pos,'unknown','',branch);return;}
   const entry=blocks.get(pos);
   if(entry?.guard)add(model,pos,'unknown','',{role:'branch',command:5,conditional:true,condition:entry.guard});
   if(!placeholder(entry?.title))add(model,pos+'.title','title','',{...annotate(entry.title),command:5});
  },
  options(pos){
   const menu=menus.get(pos);
   if(!menu)return [];
   const destinations=dispatch(pos,menus,blocks,branches);
   return menu.choices.map(({label,slot,value})=>{
    const target=destinations.get(value);
    return {...annotate(label),selection:slot,command:0x15,setExpression:'R'+menu.register+'='+value,
     ...(target!=null&&{target,targetKind:'index'})};
   }).filter(row=>row.text);
  },
  message(pos,label,plate,fields){
   const {variant,ints,strs}=ins[pos];
   if(frames.has(pos))fields.window=frames.get(pos);
   if(ints.length===7&&strs.length===2&&label==='記述'){fields.kind='narration';return null;}
   if(!extended||strs.length!==2||!(variant===2&&ints.length===12||
     (variant===4||variant===5)&&ints.length===14))return plate;
   // In these CMD_MESSAGE layouts the first word is the CID. 0, 1 and
   // 2 are reserved by Retouch. Ambient voice and sound effect commands
   // cannot confirm that this line has an associated recording.
   const id=ints[0],actor=['主人公','記述','擬音'][id]??settings.characters?.get(id);
   if(actor)fields.speakerId=actor;
   if(id===1){fields.kind='narration';return null;}
   if(id===2){fields.kind='unknown';fields.role='effect';return null;}
   if(label==='*'&&actor&&id>=3)return annotate(actor);
   if(!plate){fields.kind='unknown';fields.role='body';}
   return plate;
  },
 };
}
module.exports={inspect,windows};
