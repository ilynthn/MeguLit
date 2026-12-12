// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES,rifx}=require('./makers.cjs');
const {add}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// Director 4..10, Japanese Lingo. See ProjectorRays src/lingodec/{context,
// names,script,handler}.cpp and ScummVM engines/director/lingo/lingo-bytecode.cpp.
// Lctx, Lnam and Lscr have their own big-endian encoding even inside XFIR.
const sjis=new TextDecoder('shift_jis',{fatal:true});
function names(b){
 const n=b.readUInt16BE(18),out=[];
 let p=b.readUInt16BE(16);
 if(p<20||p+n>b.length)return;
 for(let i=0;i<n;i++){
  const end=p+1+b[p];
  if(end>b.length)return;
  out.push(sjis.decode(b.subarray(p+1,end)));
  p=end;
 }
 return out;
}
function scripts(b,resources){
 const n=b.readUInt32BE(8),p=b.readUInt16BE(16),table=resources.get(b.readInt32BE(32));
 if(table?.tag!=='Lnam'||n>32767||p<42||p+12*n>b.length)return;
 const symbols=names(table.data()),free=new Set(),list=[];
 if(!symbols)return;
 // Stale slots may still point at complete scripts. Follow the Lctx free list.
 for(let i=b.readInt16BE(40);i!==-1;i=b.readInt16BE(p+i*12+10)){
  if(i<0||i>=n||free.has(i))return;
  free.add(i);
 }
 for(let i=0;i<n;i++){
  const item=resources.get(b.readInt32BE(p+i*12+4));
  if(!free.has(i)&&item?.tag==='Lscr')list.push(item);
 }
 return {symbols,list};
}

function handlers(b,version){
 if(b.length<92||b.readUInt32BE(38)&1)return; // kScriptFlagUnused
 const count=b.readUInt16BE(72),start=b.readUInt32BE(74),width=version>=0x6a4?46:42;
 const n=b.readUInt16BE(78),pool=b.readUInt32BE(80),data=b.readUInt32BE(88);
 const stride=version>=0x4b1?8:6,first=b.readUInt16BE(16);
 if(first<92||start<first||start+count*width>b.length||pool<first||pool+n*stride>data||data>b.length)return;
 const table=[],cache=new Map();
 for(let i=0;i<n;i++){
  const p=pool+i*stride,type=stride===6?b.readUInt16BE(p):b.readUInt32BE(p),v=b.readUInt32BE(p+stride-4);
  if(type===4)table.push(v|0);
  else if(type===1){
   const q=data+v,len=b.readUInt32BE(q);
   if(!len||len>65536||q+4+len>b.length||b[q+3+len]!==0)return;
   if(!cache.has(q))cache.set(q,sjis.decode(b.subarray(q+4,q+3+len)));
   table.push(cache.get(q));
  }else table.push(undefined);
 }
 const list=[];
 let total=0;
 for(let i=0;i<count;i++){
  const p=start+i*width,at=b.readUInt32BE(p+8),end=at+b.readUInt32BE(p+4);
  if(at<first||end>b.length||at<start+count*width&&end>start||at<pool+n*stride&&end>pool||end>data)return;
  total+=end-at;
  if(total>b.length)return;
  list.push({name:b.readInt16BE(p),at,end});
 }
 return {list,table,scale:version>=0x6a4?1:stride};
}

// Split at control-flow boundaries. Never combine operands from different
// paths, or treat data after a return / unconditional jump as a statement.
function instructions(b,{at,end}){
 const ops=new Map(),targets=new Set(),live=new Set(),todo=[at];
 for(let pc=at;pc<end;){
  const raw=b[pc],op=raw<64?raw:64+(raw&63),size=[0,1,2,4][raw>>6],next=pc+1+size;
  if(next>end||ops.size>200000)return;
  const signed=size===4||op===0x41||op===0x6e&&size===2;
  const arg=!size?0:signed?b.readIntBE(pc+1,size):b.readUIntBE(pc+1,size);
  const jump=op>=0x53&&op<=0x55?pc+(op===0x54?-arg:arg):null;
  if(jump!==null)targets.add(jump);
  ops.set(pc,{op,arg,next,jump});
  pc=next;
 }
 for(const pc of targets)if(pc!==end&&!ops.has(pc))return;
 while(todo.length){
  const pc=todo.pop(),step=ops.get(pc);
  if(!step||live.has(pc))continue;
  live.add(pc);
  if(step.jump!==null)todo.push(step.jump);
  if(![1,2,0x53,0x54].includes(step.op))todo.push(step.next);
 }
 return {ops,live,targets};
}

function field(id,cast){
 const valid=x=>Number.isInteger(x)&&x>0||typeof x==='string'&&!!x;
 if(valid(id)&&(cast===0||valid(cast)))return {id,...(cast!==0&&{cast})};
}
function format(row,prop,v){
 if(prop===6){if(/^(?:left|center|right)$/i.test(v))row.align=v.toLowerCase();else delete row.align;}
 if(prop===7){if(Number.isInteger(v)&&v>0)row.size=v;else delete row.size;}
 if(prop!==3&&prop!==17)return;
 const effects=(row.effects||[]).filter(e=>(e.type==='palette')!==(prop===17));
 const effect=(type,value)=>effects.push({type,value,start:0,end:row.text.length});
 if(prop===17&&Number.isInteger(v)&&v>=0&&v<=255)effect('palette',String(v));
 if(prop===3&&typeof v==='string'){
  const flags=new Set(v.toLowerCase().split(/[ ,]+/));
  if(!flags.has('plain'))for(const f of flags)if(/^(bold|italic|underline|shadow|outline|condense|extend)$/.test(f))effect(f,'true');
 }
 if(effects.length)row.effects=effects;else delete row.effects;
}
const props=new Map([['text',2],['textstyle',3],['fontstyle',3],['textalign',6],['alignment',6],['textsize',7],['fontsize',7],['forecolor',17]]);

function readHandler(b,name,entry,{table,scale},symbols,shadow,modern){
 const block=instructions(b,entry);
 if(!block)return;
 const model={name,records:[],choices:[]},stack=[];
 const pop=()=>stack.pop(),dest=()=>{const cast=modern?pop():0;return field(pop(),cast);};
 let last;
 function reset(){stack.length=0;last=undefined;}
 function assign(at,window,prop,value,command){
  if(!window){reset();return;}
  if(prop===2){
   reset();
   if(typeof value!=='string'||!value.trim())return;
   const text=value.replace(/\r\n?/g,'\n');
   const row=add(model,at,'unknown','',{text,window,role:'draw',command});
   // put before/after inserts a fragment into an existing, unknown value.
   if(command!=='putBefore'&&command!=='putAfter')last=row;
  }else if(last?.window.id===window.id&&last.window.cast===window.cast&&[3,6,7,17].includes(prop)){
   // These writes modify the whole field already assigned in this block.
   format(last,prop,value);
   stack.length=0;
  }else reset();
 }
 for(const [at,{op,arg}] of block.ops){
  if(!block.live.has(at))continue;
  if(block.targets.has(at))reset();
  if(stack.length>4096)return;
  if(op===3)stack.push(0);
  else if(op===0x41||op===0x6e||op===0x6f)stack.push(arg);
  else if(op===0x44)stack.push(table[arg/scale]);
  else if(op===0x0a||op===0x0b){
   const right=pop(),left=pop();
   if(typeof left==='string'&&typeof right==='string'&&left.length+right.length<65536)stack.push(left+(op===0x0b?' ':'')+right);
   else reset();
  }else if(op===0x42||op===0x43){
   if(arg<0||arg>stack.length)reset();
   else stack.push({args:stack.splice(stack.length-arg),statement:op===0x42});
  }else if(op===0x57){
   const call=pop(),fn=symbols[arg]?.toLowerCase(),args=call?.args;
   if(!args||shadow.has(fn)){reset();continue;}
   if(fn==='alert'&&call.statement&&args.length===1&&typeof args[0]==='string'&&args[0].trim()){
    add(model,at,'system','',{text:args[0].replace(/\r\n?/g,'\n'),command:'alert'});
    reset();
   }else if((fn==='cast'||modern&&fn==='member')&&!call.statement&&(args.length===1||modern&&args.length===2)){
    stack.push({member:field(args[0],args.length===1?0:args[1])});
   }else reset();
  }else if(op===0x59&&[0x16,0x26,0x36].includes(arg)){
   assign(at,dest(),2,pop(),['','putInto','putAfter','putBefore'][arg>>4]);
  }else if(op===0x5d&&(arg===9||arg===11)){
   const prop=pop(),value=pop();
   assign(at,dest(),prop,value,'setText');
  }else if(op===0x62){
   const value=pop(),obj=pop();
   assign(at,obj?.member,props.get(symbols[arg]?.toLowerCase()),value,'setText');
  }else reset();
 }
 if(model.records.length)return model;
}

function movie(m,name,out){
 const configs=m.res.filter(r=>r.tag==='VWCF'||r.tag==='DRCF');
 if(configs.length!==1)return;
 const version=configs[0].data().readUInt16BE(36);
 if(version<0x45b||version>=0x781)return;
 const resources=new Map(m.res.map(r=>[r.id,r])),shadow=new Set(),pending=[],seen=new Set();
 if(resources.size!==m.res.length)return;
 for(const ctx of m.res){
  if(ctx.tag!=='Lctx')continue;
  const group=scripts(ctx.data(),resources);
  if(!group)continue;
  for(const item of group.list){
   if(seen.has(item.id))return;
   seen.add(item.id);
   const b=item.data(),code=handlers(b,version);
   if(!code)continue;
   for(const h of code.list)shadow.add(group.symbols[h.name]?.toLowerCase());
   pending.push({b,code,symbols:group.symbols,id:item.id});
  }
 }
 for(const {b,code,symbols,id} of pending){
  for(const [i,entry] of code.list.entries()){
   const model=readHandler(b,name+'#Lscr'+id+'/'+i,entry,code,symbols,shadow,version>=0x4b1);
   if(model)out.push(model);
  }
 }
}

function semanticScenes(dir){
 const out=[];
 for(const item of ENGINES.director.scenes(dir)){
  if(kit.size(item.file)>(512<<20))continue;
  try{
   const b=item.read(),offsets=[];
   for(const sig of ['RIFX','XFIR'])for(let p=b.indexOf(sig);p>=0&&offsets.length<16384;p=b.indexOf(sig,p+4))offsets.push(p);
   for(const at of offsets.sort((a,b)=>a-b)){
    try{
     const m=rifx(b,at,true);
     if(m&&m.type!=='APPL')movie(m,item.name+'@'+at,out);
    }catch{} // incomplete container or Lingo resource
   }
  }catch{} // unreadable projector or external cast
 }
 return out;
}
module.exports={semanticSources:ENGINES.director.sources,semanticScenes};
