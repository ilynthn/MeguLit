// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES,axAt,dpmx,hspPieces}=require('./makers.cjs');
const {add}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// OpenHSP 3 bytecode, as emitted by hspcmp/codegen.cpp. EXFLG_1
// starts an instruction, EXFLG_2 separates operands and EXFLG_3
// selects a 32-bit value. An IF/ELSE also carries one raw skip word.
const MARK=0,VAR=1,STRING=2,INT=4,LABEL=7,GUI=9,IF=11,PROGRAM=15;
function* instructions(cs){
 let current;
 for(let p=0;p<cs.length;){
  const at=p,flags=cs.readUInt16LE(p),type=flags&0xfff;
  const value=flags&0x8000?cs.readInt32LE(p+2):cs.readUInt16LE(p+2);
  p+=flags&0x8000?6:4;
  if(flags&0x2000){
   if(current)yield current;
   current={at,type,value,args:[[]]};
   if(type===IF){
    current.target=p+2+2*cs.readUInt16LE(p);
    p+=2;
   }
  }else{
   if(!current)throw new RangeError();
   if(flags&0x4000)current.args.push([]);
   current.args.at(-1).push({type,value});
  }
 }
 if(current)yield current;
}

function readProgram(buf,h,name){
 const seg=buf.subarray(h.at,h.at+h.size);
 const code=seg.subarray(h.cs,h.cs+h.csLen),ds=seg.subarray(h.ds,h.ds+h.dsLen);
 if(h.cs<0x60||h.ds<h.cs+h.csLen)return null;
 const ot=seg.readUInt32LE(32),bytes=seg.readUInt32LE(36);
 if(bytes&&(bytes%4||ot+bytes>seg.length||ot<h.ds+h.dsLen))return null;
 const labels=new Set(),valid=new Set(),buttons=[];
 for(let i=0;i<bytes;i+=4)labels.add(2*seg.readUInt32LE(ot+i));
 const utf8=seg.readUInt32LE(88)&0x20000;
 const decoder=new TextDecoder(utf8?'utf-8':'shift_jis',{fatal:true});
 function string(offset){
  if(offset<0||offset>=ds.length)throw new RangeError();
  const end=ds.indexOf(0,offset);
  if(end<0)throw new RangeError();
  return decoder.decode(ds.subarray(offset,end)).replace(/\r\n?/g,'\n');
 }
 // Only literal strings and left-associated string concatenation. The
 // register number of a referenced scalar is not its runtime value.
 function body(tokens){
  if(tokens[0]?.type!==STRING)return;
  let text=string(tokens[0].value);
  const refs=[];
  for(let i=1;i<tokens.length;i+=2){
   const part=tokens[i],operator=tokens[i+1];
   if(operator?.type!==MARK||operator.value!==0)return;
   if(part.type===STRING)text+=string(part.value);
   else if(part.type===VAR)refs.push({start:text.length,end:text.length,ref:'var:'+part.value});
   else return;
  }
  if(text.trim())return {text,...(refs.length&&{refs})};
 }
 const model={name,records:[],choices:[]},buffers=new Set();
 let state={},hidden=false;
 for(const {at,type,value,args,target} of instructions(code)){
  // A label or control transfer breaks the straight-line drawing state.
  if(labels.has(at)){valid.add(at);state={};}
  if(type!==GUI){
   if(type===IF&&target>at)labels.add(target);
   state={};
   continue;
  }
  function number(i,fallback){
   const a=args[i];
   if(!a?.length||a.length===1&&a[0].type===MARK&&a[0].value===63)return fallback;
   if(a.length===1&&a[0].type===INT)return a[0].value;
  }
  if(value===0x29||value===0x2a||value===0x2b){ // buffer, screen, bgscr
   const id=number(0,0);
   hidden=value===0x29;
   if(id!=null){
    if(hidden)buffers.add(id);else buffers.delete(id);
   }
   const window={};
   for(const [key,n] of [['id',id],['w',number(6,number(1,640))],['h',number(7,number(2,480))],['x',number(4)],['y',number(5)]]){
    if(n!=null&&n>=0)window[key]=n;
   }
   state={window};
  }else if(value===0x1d){ // gsel
   const id=number(0,0);
   hidden=buffers.has(id);
   state=id==null?{}:{window:{id}};
  }else if(value===0x13){ // cls resets cursor, color and font
   state={window:state.window,x:0,y:0,color:'#000000',clear:true};
  }else if(value===0x11){ // pos
   state.x=number(0,state.x);state.y=number(1,state.y);
  }else if(value===0x14){ // font
   state.size=number(1,12);state.font=number(2,0);
  }else if(value===0x18){ // color
   const rgb=[0,1,2].map(i=>number(i,0));
   state.color=rgb.every(n=>n>=0&&n<=255)?'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join(''):undefined;
  }else if(value===0x0f){ // mes, print
   const fields=body(args[0]);
   if(fields&&!hidden){
    const mode=number(1,0),end=fields.text.length,effects=[],controls=[];
    for(const [flags,bit,key] of [[state.font,1,'bold'],[state.font,2,'italic'],[mode,2,'shadow'],[mode,4,'outline']]){
     if(flags&bit)effects.push({type:key,value:'true',start:0,end});
    }
    if(state.clear)controls.push({at:0,type:'clear'});
    if(state.x!=null||state.y!=null)controls.push({at:0,type:'cursor',
     ...(state.x!=null&&{x:state.x}),...(state.y!=null&&{y:state.y})});
    if(mode!=null&&!(mode&1))controls.push({at:end,type:'break'});
    add(model,at,'unknown','',{role:'body',...fields,
     ...(state.color&&{colors:[{start:0,end,color:state.color}]}),
     ...(state.size>0&&{size:state.size}),...(effects.length&&{effects}),...(controls.length&&{controls}),
     ...(state.window&&Object.keys(state.window).length&&{window:state.window})});
   }
   delete state.clear;delete state.x;delete state.y; // actual glyph metrics are runtime data
  }else if(value===0x10||value===3){ // title or dialog; 16/32 are file and color pickers
   const mode=number(1,0),fields=body(args[0]);
   if(fields&&(value===0x10||mode>=0&&mode<16))add(model,at,value===0x10?'title':'system','',fields);
   if(value===3&&(mode==null||mode&32))delete state.color;
  }else if(value===0){ // button [gosub] caption, *label
   const a=args[0],fields=body(a[0]?.type===PROGRAM&&a[0].value===1?a.slice(1):a);
   if(fields&&!hidden){
    const row=add(model,at,'ui','',fields);
    const label=args[1]?.length===1&&args[1][0];
    if(label?.type===LABEL&&label.value>=0&&4*label.value<bytes)buttons.push({row,target:2*seg.readUInt32LE(ot+4*label.value)});
   }
   delete state.y;
  }else state={};
 }
 // OT pointers count 16-bit words from CS. A button is a UI action,
 // and a destination is valid only at an actual command boundary.
 for(const {row,target} of buttons)if(valid.has(target))Object.assign(row,{target,targetKind:'byte'});
 return model;
}

function semanticScenes(dir){
 const models=[];
 function append(b,h,name){
  if(!h)return;
  let model;
  try{model=readProgram(b,h,name);}
  catch(err){
   if(err instanceof RangeError||err.code==='ERR_ENCODING_INVALID_ENCODED_DATA')return;
   throw err;
  }
  if(model?.records.length)models.push(model);
 }
 for(const s of ENGINES.hsp.scenes(dir)){
  if(!/\.exe$/i.test(s.name)&&kit.size(s.file)>(128<<20))continue;
  const buf=s.read(),at=buf.indexOf('DPMX',0,'latin1');
  if(at>=0&&!/\.ax$/i.test(s.name)){
   for(const e of dpmx(buf,at)||[]){
    if(e.key||!/\.ax$/i.test(e.name))continue;
    const b=buf.subarray(e.offset,e.offset+e.size);
    append(b,axAt(b,0),s.name+'/'+e.name);
   }
  }else if(/\.ax$/i.test(s.name))append(buf,axAt(buf,0),s.name);
  else if(/\.exe$/i.test(s.name)){
   for(const {kind,b,h} of hspPieces(buf))if(kind==='ax')append(b,h,s.name+'@'+h.at);
  }
 }
 return models;
}
module.exports={semanticSources:ENGINES.hsp.sources,semanticScenes};
