// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {clean}=require('./voice-ref.cjs');

// Silky and AI6 encode MESSAGE's argument in big endian. Their little
// endian message tables point at the opcode relative to the code start.
// A checkpoint number says nothing about the active save's read flags.
function messageSerial(b,action,start,silky){
 if(action?.op!==0x19)return;
 const n=b.readUInt32BE(action.at+1);
 if(n<b.readUInt32LE(0)&&b.readUInt32LE((silky?8:4)+4*n)===action.at-start)return n;
}

const shown=op=>op===0x0a||op===0x0b;
const plate=/^(?:【([^】]{1,31})】|〈([^〉]{1,31})〉|［([^］]{1,31})］)/u;

// AI6WIN format facts from AI6WINScriptTool and ElfHub's VM, service and
// menu descriptions. A call is recoverable only within a straight-line
// run of pushes. In particular a bare PUSH_STR is never dialogue or voice.
function ai6Scene(b,name,actions,strs){
 const model={name,records:[],choices:[]},base=actions[0].at;
 const visible=strs.filter(x=>shown(x.op));
 const decode=kit.decoder((visible.some(x=>x.bytes.some(c=>c>=128))?visible:strs).map(x=>x.bytes));
 const string=a=>kit.trimBoth(decode.decode(b.subarray(a.at+1,a.end-1)));
 const address=a=>base+b.readUInt32BE(a.at+1);
 const number=a=>a?.op===0x32?b.readInt32BE(a.at+1):undefined;
 const serial=a=>messageSerial(b,a,base,false);
 const byOffset=new Map(actions.map((a,i)=>[a.at,i])),entries=new Set();
 for(const a of actions)if(a.op===0x14||a.op===0x15||a.op===0x16)entries.add(address(a));
 const local=i=>actions[i]&&!entries.has(actions[i].at)?actions[i]:undefined;

 // ClearList(id), then one or more PUSH id / ADDLIST / label / RET
 // blocks, then CNormalSelect. ADDLIST skips the caption; it doesn't give
 // the branch destination. The menu returns the stored value plus one.
 function menu(i){
  const choices=[];
  while(number(local(i))!=null&&local(i+1)?.op===0x1a){
   const id=number(actions[i]),body=local(i+2),ret=local(i+3);
   if(!body||(!shown(body.op)&&body.op!==0x33)||!ret||ret.op>1||
      address(actions[i+1])!==ret.end||id<0||id===0x7fffffff)return;
   const text=string(body);
   if(!text)return;
   choices.push({pos:body.at,text,selection:id+1});
   i+=4;
  }
  if(!choices.length||number(local(i))!==11||number(local(i+1))!==31||local(i+2)?.op!==0x18)return;
  // The only proven edge here is immediate (result != literal) followed
  // by JZ. Never infer the other choices by elimination or fallthrough.
  const value=number(local(i+3)),jump=local(i+5);
  if(value!=null&&local(i+4)?.op===0x43&&jump?.op===0x14){
   const target=address(jump),matches=choices.filter(o=>o.selection===value);
   if(matches.length===1&&byOffset.has(target))Object.assign(matches[0],{target,targetKind:'byte'});
  }
  return {choices,end:i+2};
 }

 let row,voice,checkpoint,size,x,y,after=-1,join=false,stack=[];
 function flush(){
  if(!row)return;
  const {pos,displayed,...fields}=row;
  fields.text=fields.text.trimEnd();
  if(displayed&&fields.text){
   if(fields.speaker)add(model,pos+'.name','speaker-name','',{text:fields.speaker});
   after=add(model,pos,fields.speaker?'dialogue':'unknown','',fields).index;
  }
  row=undefined;join=false;
 }
 function reset(){
  flush();stack=[];voice=checkpoint=size=x=y=undefined;
 }
 function begin(pos){
  if(!join)flush();
  if(!row){
   row={pos,text:'',role:'body',...(checkpoint!=null&&{messageSerial:checkpoint}),
    ...(voice&&{voice}),...(size&&{size}),...(x!=null&&y!=null&&{window:{x,y}})};
   voice=checkpoint=undefined;
  }
 }
 function cue(type,fields){
  if(row)(row.controls??=[]).push({at:row.text.trimEnd().length,type,...fields});
 }
 for(let i=0;i<actions.length;i++){
  const a=actions[i],{op,at}=a;
  if(entries.has(at))reset();
  if(op===0x32||op===0x33){
   stack.push(op===0x32?number(a):string(a));
   continue;
  }
  if((op===4||op===5)&&Number.isInteger(stack.at(-1))&&stack.at(-1)>=0){
   const index=stack.pop();
   stack.push({ref:'g'+(op-4)+'['+index+']'});
   continue;
  }
  const args=stack;
  stack=[];
  if(op===0x0e&&args.length===2&&Number.isInteger(args[1])){
   flush();
   const value=Number.isInteger(args[0])?args[0]:undefined;
   if(args[1]===42)x=value;
   if(args[1]===43)y=value;
   continue;
  }
  if(op===0x18){
   const fn=args.pop(),sub=args.pop();
   const ints=n=>args.length===n&&args.every(Number.isInteger);
   if(fn===1&&sub===0&&ints(1)){
    reset();
    const group=menu(i+1);
    if(group){
     const rows=group.choices.map(({pos,...fields})=>add(model,pos,'choice','',fields));
     addGroup(model,after,rows);
     i=group.end;
    }
    continue;
   }
   if(fn===10&&sub===0&&ints(2)){
    flush();
    size=args[1]>=12&&args[1]<=64?args[1]:undefined;
    continue;
   }
   if(fn===11&&sub===0&&args.length===1&&(ints(1)||args[0]?.ref)){
    begin(at);
    if(ints(1))row.text+=String(args[0]);
    else {
     const start=row.text.length;
     (row.refs??=[]).push({start,end:start,ref:args[0].ref});
    }
    join=true;
    continue;
   }
   if((fn===16||fn===17)&&(sub===1||sub===5)&&args.length===2&&Number.isInteger(args[0])&&typeof args[1]==='string'){
    flush();
    // The first voice argument is discarded. Only SE interprets it as
    // a channel. It cannot establish a speaker or a voice owner.
    if(fn===17)voice=clean(args[1]);
    continue;
   }
   if(fn===17&&(sub===2&&ints(1)||sub===3&&ints(2))){
    flush();voice=undefined;continue;
   }
   if(fn===23&&sub===3&&ints(0)){
    if(row)row.backlog=true;
    // The complete documented page-break macro includes the next
    // table-verified MESSAGE. A lone SC31 is profile-dependent.
    if(number(local(i+1))===4&&number(local(i+2))===0&&number(local(i+3))===31&&
       local(i+4)?.op===0x18&&serial(local(i+5))!=null&&shown(local(i+6)?.op)){
     cue('page');i+=4;
    }
    flush();continue;
   }
   if(fn===27&&sub===0&&ints(1)){
    if(args[0]>0)cue('pause',{ms:args[0]});
    continue;
   }
  }
  if(args.length)reset();
  if(op===0x19){
   flush();
   if(checkpoint!=null)voice=undefined;
   checkpoint=serial(a);
   if(checkpoint==null)voice=undefined;
   continue;
  }
  if(shown(op)){
   let text=string(a);
   if(!text)continue;
   begin(at);
   const match=row.messageSerial!=null&&!row.text&&!row.speaker&&plate.exec(text);
   if(match){
    const body=text.slice(match[0].length).trimStart();
    const speaker=(match[1]||match[2]||match[3]).trim();
    if(speaker&&(body||shown(local(i+1)?.op)&&string(actions[i+1]))){
     row.speaker=speaker;
     text=body;
    }
   }
   row.text+=text;
   if(text)row.displayed=true;
   join=!text;
   continue;
  }
  if(op===0x1b&&b[at+1]===0&&row){
   row.text+='\n';join=true;continue;
  }
  if(op===0x1b&&b[at+1]===1){
   cue('cursor',x!=null&&y!=null?{x,y}:undefined);
   flush();continue;
  }
  reset();
  if(op===0x1a){
   // Do not emit a skipped caption as normal speech in complex menus.
   const skip=byOffset.get(address(a));
   if(skip==null||skip<=i)break;
   i=skip-1;
  }
 }
 flush();
 return model;
}
module.exports={ai6Scene,messageSerial};
