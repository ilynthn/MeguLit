// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const wad=require('./spike-wad.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// CLT selects a style by number (LIN) or key (STX). Neither script carries
// the palette itself. Keep spans in displayed UTF-16 coordinates.
function caption(raw){
 const s=raw.replace(/^\ufeff/,'').replace(/\0.*$/s,'').replace(/\r/g,'');
 const effects=[],refs=[],controls=[];
 let text='',pos=0,start=0,key;
 function finish(){
  if(key&&start<text.length)effects.push({type:'palette',value:key,start,end:text.length});
 }
 for(const m of s.matchAll(/<(CLT|PAD|R)(?:=([^<>]*)| +(\d+))?>/g)){
  if(m[0].length>1024||effects.length+refs.length+controls.length>=8192)return;
  text+=s.slice(pos,m.index);pos=m.index+m[0].length;
  if(m[1]==='CLT'){
   finish();start=text.length;key=m[2]||m[3];
  }else if(m[1]==='PAD'&&m[2]){
   refs.push({start:text.length,end:text.length,ref:'PAD='+m[2]});
  }else controls.push({at:text.length,type:'tag',value:m[0]});
 }
 text+=s.slice(pos);finish();
 return {text,...(effects.length&&{effects}),...(refs.length&&{refs}),...(controls.length&&{controls})};
}
// A tiny visible caption can contain a long list of control spans and be
// referenced thousands of times. Bound expansion of the serialized model.
function cost(fields){
 let units=fields.text.length+(fields.langs?.zh?.length||0);
 for(const list of [fields.effects,fields.refs,fields.controls])if(list)
  for(const item of list)units+=64+(item.value?.length??item.ref?.length??0);
 return units;
}
function tracks(clips){
 if(!clips.length)return {};
 const {voice,voiceOwner}=clips[0];
 return {voiceTracks:clips,...(clips.length===1&&{voice,...(voiceOwner!=null&&{voiceOwner})})};
}
// An unreferenced table has no reliable playback order or speaker.
function resources(model,strings){
 for(const [id,fields] of strings)if(fields.text.trim())
  add(model,id,'unknown','',{...fields,role:'resource'});
 return model;
}

// Operand byte counts, including fixed-length non-dialogue commands.
// 70 can also occur *inside* an operand. Stop on unsupported framing
// instead of searching ahead for an apparent Text command.
const lengths=new Map();
for(const [n,ops] of [
 [0,[0x1a,0x1c,0x3c]], [1,[3,0x21,0x27,0x29,0x2b,0x32]],
 [2,[0,2,5,0xb,0xc,0xe,0x25,0x2a,0x2c,0x34]],
 [3,[9,0xa,0xd,0xf,0x10,0x22,0x26,0x30]], [4,[4,0x11,0x33]],
 [5,[8,0x1e,0x20,0x23,0x39]], [7,[0x1f]], [8,[6]], [10,[0x2f]],
])for(const op of ops)lengths.set(op,n);
const versions={
 dr1:{narrator:23,hidden:30,wait:0x3a,frame:0x3b,
  sizes:{1:3,0x14:3,0x15:3,0x19:3,0x1b:3,0x2e:2,0x3a:0,0x3b:0}},
 dr2:{narrator:27,hidden:56,wait:0x4b,frame:0x4c,
  sizes:{1:4,0x14:6,0x15:4,0x19:5,0x1b:5,0x2e:5,0x3a:4,0x3b:2,0x4b:0,0x4c:0}},
};
// 35 compares flag words to bytes, 36 compares state indices to words.
// Both end in 70 3c at a tuple boundary. 70 within a value is ordinary data.
function check(data,start,end,op){
 const state=op===0x36,width=state?5:4,terms=[];
 let p=start;
 while(p+width+2<=end&&terms.length<1024){
  if(state&&data[p]!==0)return;
  const comparison=['!=','==','<=','>=','<','>'][data[p+2]];
  if(!comparison)return;
  const term={id:data.readUInt16BE(p),comparison,value:state?data.readUInt16BE(p+3):data[p+3]};
  terms.push(term);
  p+=width;
  if(data[p]===0x70&&data[p+1]===0x3c)return {size:p-start,test:{source:state?'state':'flag',terms}};
  if(data[p]!==6&&data[p]!==7)return;
  term.next=data[p++]===6?'or':'and';
 }
}
function instructions(data,version,end){
 const commands=[],labels=new Map();
 let p=data.readUInt32LE(4);
 if(p<16||p>end||!version)return null;
 while(p<end){
  if(commands.length>=131072||data[p]!==0x70||p+2>end)return null;
  const op=data[p+1],condition=op===0x35||op===0x36?check(data,p+2,end,op):null;
  const size=condition?.size??lengths.get(op)??version.sizes[op];
  if(size==null||p+2+size>end)return null;
  const args=data.subarray(p+2,p+2+size);
  if(op===0x2a){
   const label=args.readUInt16LE();
   labels.set(label,(labels.get(label)||0)+1);
  }
  commands.push({at:p,op,args,test:condition?.test});
  p+=2+size;
 }
 return {commands,labels};
}
function table(data,end){
 if(end<16||end+4>data.length||data.readUInt32LE(12)!==data.length)return null;
 const count=data.readUInt32LE(end);
 if(count>65536||end+8+4*count>data.length)return null;
 const strings=new Map();
 let expansion=0;
 for(let i=0;i<count;i++){
  const a=data.readUInt32LE(end+4+4*i),next=data.readUInt32LE(end+8+4*i);
  const b=next||data.length-end;
  if(a<8+4*count||b<a||end+b>data.length||(!next&&i!==count-1)||(b-a)%2)return null;
  const raw=data.toString('utf16le',end+a,end+b);
  if(!raw.isWellFormed())return null;
  const fields=caption(raw);
  if(!fields)return null;
  expansion+=cost(fields);
  if(expansion>8<<20)return null;
  strings.set(i,fields);
 }
 return strings;
}

// The choice compiler emits ChangeUI(18,4), then Choice(slot), Text,
// WaitFrame and the arm itself. Its *last* goto is the shared exit, not
// the option's destination. 18/19/255 are control slots, never answers.
function destination(program,i,version){
 const {commands}=program;
 if(commands[i+1]?.op!==version.frame)return {};
 const entry=commands[i+2];
 if(!entry||entry.op===0x2b)return {};
 if(entry.op!==0x34)return {target:entry.at,targetKind:'byte'};
 return jump(program,entry);
}
function jump(program,entry){
 const label=entry.args.readUInt16LE();
 return program.labels.get(label)===1?{target:String(label),targetKind:'label'}:{};
}
function branch(program,i){
 const code=program.commands;
 // Only the explicit 35/36, 3c, GoTo(true), GoTo(false) form gives
 // both arms. Do not assign a predicate to an unrelated following jump.
 const yes=code[i-1]?.op===0x3c?i:i-1;
 const test=code[yes-2]?.test;
 if(!test||code[yes-1]?.op!==0x3c||code[yes]?.op!==0x34||code[yes+1]?.op!==0x34)return {};
 return {conditional:true,condition:{...test,result:i===yes}};
}
function lin(name,data,version,read){
 if(!data||data.length<16||data.readUInt32LE(0)!==2)return;
 const end=data.readUInt32LE(8),strings=table(data,end);
 if(!strings)return;
 // Use the existing scene's pairing decision even when its table has holes.
 const {zh}=JSON.parse(read());
 for(const [id,row] of strings)if(zh[id])row.langs={zh:zh[id]};
 const model={name,records:[],choices:[]},program=instructions(data,version,end);
 if(!program||!program.commands.some(c=>c.op===2))return resources(model,strings);
 let speaker,clips=[],menu=null,last,after=-1,units=0;
 function close(){
  if(menu)addGroup(model,menu.after,menu.rows);
  menu=null;
 }
 for(const [i,{at,op,args}] of program.commands.entries()){
  if(op===version.frame)continue;
  if(op===version.wait&&last)last.controls=[...(last.controls||[]),{at:last.text.length,type:'wait'}];
  last=null;
  if(op===0x21){speaker=args[0];continue;}
  if(op===8){
   clips.push({voiceOwner:String(args[0]),chapter:args[1],voice:String(args.readUInt16BE(2)),volume:args[4]});
   continue;
  }
  if(op===0x25&&args[0]===18&&args[1]===4){
   close();menu={after,rows:[]};
  }else if(op===0x2b&&args[0]>=18)close();
  if(op===2){
   const id=args.readUInt16BE(),fields=strings.get(id);
   const prev=program.commands[i-1],slot=prev?.op===0x2b?prev.args[0]:null;
   if(fields?.text.trim()){
    units+=cost(fields);
    if(units>8<<20)return;
    const base={...fields,messageSerial:id,command:'Text'};
    if(slot!=null){
     if(menu&&slot>0&&slot<18){
      menu.rows.push(add(model,at,'choice','',{...base,selection:slot,...destination(program,i,version)}));
     }else add(model,at,'unknown','',{...base,role:slot===19?'prompt':'resource'});
    }else{
     const kind=speaker==null?'unknown':speaker===version.narrator?'narration':'dialogue';
     last=add(model,at,kind,'',{...base,role:'body',...tracks(clips),
      ...(speaker!=null&&{speakerId:String(speaker)}),...(speaker===version.hidden&&{hiddenName:true})});
     after=last.index;
    }
   }
  }else if(op===0x34){
   add(model,at,'unknown','',{role:'branch',command:'GoToLabel',...jump(program,program.commands[i]),...branch(program,i)});
  }else if([3,4,9,0xa,0xb,0x14,0x1e,0x1f,0x22,0x30].includes(op))continue;
  // Consume even a missing text reference. Branches, labels and unknown
  // state changes are barriers to pending character and voice commands.
  speaker=undefined;clips=[];
 }
 close();
 return model;
}

const enabled=options=>options?.resources===true&&!options.live;
function semanticSources(dir,root,options){
 return enabled(options)?wad.sources(dir):[];
}
function semanticScenes(dir,root,options){
 if(!enabled(options))return [];
 const owners=new Map(),out=[];
 for(const group of wad._internal.sets(dir))if(group.lang==='ja')
  for(const name of group.scripts.keys())if(!owners.has(name))owners.set(name,group);
 for(const {name,read} of wad.scenes(dir)){
  const group=owners.get(name);
  if(!group)continue;
  const edition=/(?:^|\/)(dr[12])\/data\//i.exec(group.folder)?.[1].toLowerCase();
  const scene=lin(name,group.scripts.get(name)(),versions[edition],read);
  if(scene?.records.length)out.push(scene);
 }
 return out;
}
module.exports={semanticSources,semanticScenes,semanticVersion:'lin-fields-1',caption,tracks,resources,cost};
