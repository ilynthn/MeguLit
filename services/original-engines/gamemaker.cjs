// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES,gmChunks}=require('./makers.cjs');
const {add}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// GameMaker VM 15..17. See UndertaleModLib Models/UndertaleCode.cs,
// UndertaleFunction.cs and UndertaleChunks.cs. The FUNC occurrence chain
// identifies calls, while a string PUSH is an index into STRG.
function strings(b,{at,size}){
 const end=at+size,count=b.readUInt32LE(at),begin=at+4+4*count;
 if(count>1e6||begin>end)return;
 const ids=new Map(),cache=new Map(),utf8=new TextDecoder('utf8',{fatal:true});
 for(let i=0;i<count;i++){
  const p=b.readUInt32LE(at+4+4*i);
  if(p<begin||p+4>=end||ids.has(p+4))return;
  ids.set(p+4,i); // names point past the length word
 }
 function get(i){
  if(i==null||i<0||i>=count)return;
  if(cache.has(i))return cache.get(i);
  const p=b.readUInt32LE(at+4+4*i),n=b.readUInt32LE(p);
  if(n>65535||p+4+n>=end||b[p+4+n]!==0)return;
  const s=utf8.decode(b.subarray(p+4,p+4+n));
  cache.set(i,s);
  return s;
 }
 return {get,name:ptr=>get(ids.get(ptr))};
}
function width(op,t){
 if(op===0xd9||op===0x45&&(t&15)!==15||op===0xff&&t===2)return 8;
 if(op>=0xc0&&op<=0xc3||op===0x84){
  if(t===0||t===3)return 12;
  if(t===2||t===5||t===6)return 8;
  return t===15?4:0;
 }
 if(op>=7&&op<=0x15||op===0x45||op===0x86||op===0x99||op>=0x9c&&op<=0x9e||
    op>=0xb6&&op<=0xb8||op===0xba||op===0xbb||op===0xff)return 4;
 return 0;
}
const branch=op=>op>=0xb6&&op<=0xb8||op===0xba||op===0xbb;
function scopes(b,{at,size},pool){
 const end=at+size,count=b.readUInt32LE(at),begin=at+4+4*count;
 if(count>1e5||begin>end||size>(64<<20))return;
 const entries=[],boundary=new Uint8Array(size),seen=new Set();
 let meta=end;
 for(let i=0;i<count;i++){
  const p=b.readUInt32LE(at+4+4*i);
  if(p<begin||p+20>end)return;
  meta=Math.min(meta,p);
  const length=b.readUInt32LE(p+4);
  if(!length)continue;
  const start=p+12+b.readInt32LE(p+12),name=pool.name(b.readUInt32LE(p));
  if(!name||start<begin||start+length>meta||length%4)return;
  if(seen.has(start))continue; // 2.3 child entries share their parent's code
  seen.add(start);
  entries.push({name,start,end:start+length});
 }
 for(const entry of entries){
  if(entry.end>meta)return;
  const jumps=[];
  for(let pc=entry.start;pc<entry.end;){
   const op=b[pc+3],n=width(op,b[pc+2]);
   if(!n||pc+n>entry.end||boundary[pc-at])return;
   boundary[pc-at]=1;
   if(branch(op)){
    const delta=b.readUIntLE(pc,3);
    if(delta!==0xf00000)jumps.push(pc+4*((delta<<9)>>9)); // signed 23-bit words
   }
   pc+=n;
  }
  for(const dest of jumps){
   if(dest===entry.end)continue;
   if(dest<entry.start||dest>=entry.end||!boundary[dest-at])return;
   boundary[dest-at]=2;
  }
 }
 return {entries,boundary:address=>boundary[address-at]};
}
function functions(b,{at,size},pool,code){
 const count=b.readUInt32LE(at);
 if(count>1e5||4+12*count>size)return;
 const result=new Map();
 function reference(pc){
  if(!code.boundary(pc))return false;
  const op=b[pc+3];
  return op===0xd9||(op===0xc0||op===0xff)&&b[pc+2]===2;
 }
 for(let i=0;i<count;i++){
  const p=at+4+12*i,n=b.readUInt32LE(p+4);
  if(!n)continue;
  const name=pool.name(b.readUInt32LE(p)),address=b.readUInt32LE(p+8);
  // Before 2.3 the pointer addresses CALL. Newer writers address its
  // operand. Only one interpretation may land on a reference instruction.
  const first=[address,address-4].filter(reference);
  if(!name||first.length!==1||n>1e6)return;
  let pc=first[0];
  for(let j=0;j<n;j++){
   if(!reference(pc)||result.has(pc))return;
   result.set(pc,name);
   pc+=b.readUInt32LE(pc+4)&0x07ffffff;
  }
 }
 return result;
}

function colour(value){
 if(!Number.isInteger(value)||value<0||value>0xffffff)return;
 return '#'+[0,8,16].map(shift=>((value>>shift)&255).toString(16).padStart(2,'0')).join('');
}
function event(model,pc,fn,args,state){
 if((fn==='draw_set_colour'||fn==='draw_set_color')&&args.length===1){
  state.color=colour(args[0]);
 }else if(fn==='draw_set_halign'&&args.length===1){
  state.align=Number.isInteger(args[0])?['left','center','right'][args[0]]:undefined;
 }else if(/^(?:show_(?:message|question)|get_(?:integer|string))(?:_async)?$/.test(fn)){
  // Dialog buttons are localized by the runner. No authored option labels.
  if(args.length===(fn.startsWith('show_')?1:2)&&typeof args[0]==='string'&&args[0].trim())
   add(model,pc,'system','',{text:args[0]});
 }else{
  const m=/^draw_text(_ext)?(_transformed)?(_colou?r)?$/.exec(fn);
  if(!m)return {};
  const [x,y,text]=args;
  const n=3+(m[1]?2:0)+(m[2]?3:0)+(m[3]?5:0);
  if(args.length!==n||typeof text!=='string'||!text.trim())return state;
  // Drawing is also used for HUD and menu strings. It gives a position
  // and formatting, but no evidence that this line is narrative dialogue.
  const fields={role:'draw',text};
  if(Number.isFinite(x)&&Number.isFinite(y))fields.controls=[{at:0,type:'cursor',x,y}];
  if(m[1]&&Number.isFinite(args[4])&&args[4]>0)fields.window={w:args[4]};
  if(state.align)fields.align=state.align;
  let color=state.color;
  if(m[3]){
   const corners=args.slice(-5,-1);
   color=corners.every(v=>v===corners[0])?colour(corners[0]):undefined;
  }
  if(color)fields.colors=[{start:0,end:text.length,color}];
  add(model,pc,'unknown','',fields);
 }
 return state;
}

function readScope(b,file,entry,pool,code,refs){
 const model={name:file+'/'+entry.name+'@'+entry.start,records:[],choices:[]};
 const stack=[];
 let state={};
 for(let pc=entry.start;pc<entry.end;){
  const op=b[pc+3],t=b[pc+2];
  if(code.boundary(pc)===2){stack.length=0;state={};}
  if((op===0xc0||op===0x84&&t===15)&&stack.length<32){
   let value;
   if(op===0xc0&&t===6)value=pool.get(b.readUInt32LE(pc+4));
   if(t===15)value=b.readInt16LE(pc);
   if(op===0xc0&&t===2&&!refs.has(pc))value=b.readInt32LE(pc+4);
   if(op===0xc0&&t===0)value=b.readDoubleLE(pc+4);
   stack.push(value);
  }else if(op===0x07&&(t>>4)===5){
   // Conversion to the variant argument type preserves a literal.
  }else if(op===0xd9){
   const fn=refs.get(pc),n=b.readUInt16LE(pc);
   state=fn&&stack.length===n?event(model,pc,fn,stack.reverse(),state):{};
   stack.length=0;
  }else{
   stack.length=0;
   if(op!==0x9e)state={}; // POPZ discards the previous result
  }
  pc+=width(op,t);
 }
 return model;
}

function semanticScenes(dir){
 const models=[];
 for(const item of ENGINES.gamemaker.scenes(dir)){
  if(!/^(?:data\.win|game\.(?:unx|ios|droid))$/i.test(item.name)||kit.size(item.file)>(512<<20))continue;
  try{
   const b=item.read(),chunks=gmChunks(b);
   if(!chunks?.GEN8||!chunks.CODE||!chunks.FUNC||!chunks.STRG||b.readUInt32LE(4)+8>b.length)continue;
   const version=b[chunks.GEN8.at+1];
   if(chunks.GEN8.size<2||version<15||version>17)continue;
   const pool=strings(b,chunks.STRG);
   const code=pool&&scopes(b,chunks.CODE,pool);
   const refs=code&&functions(b,chunks.FUNC,pool,code);
   if(!refs)continue;
   for(const entry of code.entries){
    const model=readScope(b,item.name,entry,pool,code,refs);
    if(model.records.length)models.push(model);
   }
  }catch{} // YYC, truncated or unsupported game data
 }
 return models;
}
module.exports={semanticSources:ENGINES.gamemaker.sources,semanticScenes};
