// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// LSCR v20. The catalogue determines the operand count of every call.
// Only literals on the same straight-line path are interpreted. No VM,
// variables, callbacks or name/voice guesses from adjacent text cells.
const {add,addGroup}=require('./semantic-rows.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});

// The MES.BIN reader shares only the subset documented for that format.
// Decode first so a Shift-JIS trail byte cannot start an escape.
function inline(raw,mes=false) {
 if(typeof raw!=='string'||raw.length>16384)return null;
 const open=[],out={text:''};
 let i=0;
 const control=(type,extra)=>(out.controls??=[]).push({at:out.text.length,type,...extra});
 // Nested B and C both change the foreground. Suspend the outer colour
 // until its child closes so spans never paint over one another.
 const styles=new Map();
 function style(key,next){
  const prior=styles.get(key),end=out.text.length;
  if(prior&&prior.start<end){
   const {start,color,effect}=prior;
   if(color)(out.colors??=[]).push({start,end,color});
   if(effect)(out.effects??=[]).push({start,end,...effect});
  }
  if(next)styles.set(key,{start:end,color:next.color,effect:next.effect});
  else styles.delete(key);
  return prior;
 }
 const number=(digits=7)=>{
  const begin=i;
  while(i-begin<digits&&/[0-9]/.test(raw[i]))i++;
  if(begin===i)return NaN;
  const n=Number(raw.slice(begin,i));
  if(!mes&&raw[i]===':')i++;
  return n;
 };
 while(i<raw.length){
  const ch=raw[i++];
  if(ch==='\\'){
   const next=raw[i++];
   if(next==='n')out.text+='\n';
   else if(next==='k'||mes&&next==='m')control('wait');
   else if(!mes&&next&&'<>\\^|~'.includes(next))out.text+=next;
   else return null;
  }else if(ch==='<'){
   if(i===raw.length||open.length>=15)return null;
   const key=raw[i++],tag=key.toUpperCase(),s={tag,start:out.text.length};
   if(mes&&key!=='R'&&key!=='c')return null;
   if(tag==='B'||tag==='K'){
    const values=Array.from({length:3},()=>number(tag==='B'?3:7));
    if(values.some(n=>!(n<=255)))return null;
    const rgb='#'+values.map(n=>n.toString(16).padStart(2,'0')).join('');
    if(tag==='B')s.color=rgb;
    else s.effect={type:'shadowColor',value:rgb};
   }else if(tag==='A')s.effect={type:'emphasis',value:'true'};
   else if(tag!=='R'){
    const n=number();
    if(!Number.isInteger(n))return null;
    if(tag==='W'&&n<=100000)control('pause',{ms:n*10});
    else if(tag==='F'&&n>0&&n<=96)s.effect={type:'size',value:String(n)};
    else if(tag==='C')s.effect={type:'palette',value:String(n)};
    else if(tag==='S'&&n<=10)s.effect={type:'speedIndex',value:String(n)};
    else if(tag!=='D')return null;
   }
   if(s.color||s.effect){
    s.key=tag==='C'?'B':tag;
    s.outer=style(s.key,s);
   }
   open.push(s);
  }else if(ch==='|'&&open.at(-1)?.tag==='R'){
   const close=raw.indexOf('>',i);
   if(close<=i)return null;
   open.at(-1).reading=raw.slice(i,close);
   i=close;
  }else if(ch==='>'){
   const s=open.pop(),end=out.text.length;
   if(!s)return null;
   const {start,reading}=s;
   if(s.tag==='R'){
    if(!reading||start===end)return null;
    (out.ruby??=[]).push([out.text.slice(start),reading]);
    (out.readings??=[]).push({start,end,reading});
   }else if(s.key)style(s.key,s.outer);
  }else out.text+=mes?ch:ch==='^'?' ':ch==='~'?',':ch.charCodeAt(0)===96?"'":ch;
 }
 return open.length?null:out;
}

function catalogue(base,extension) {
 const functions=[];
 for(const b of [base,extension]){
  let id=b.readUInt32LE(0),p=4;
  while(p<b.length){
   if(id>=512||p+120>b.length)return null;
   const name=b.toString('latin1',p,p+32).split('\0')[0],count=b[p+32],result=b.readUInt32LE(p+36);
   if(count>16||result<1||result>5)return null;
   const params=b.subarray(p+40,p+40+count),defaults=[];
   p+=120;
   for(const type of params){
    const end=b.indexOf(44,p);
    if(type<1||type>7||end<0)return null;
    defaults.push(b.subarray(p,end));p=end+1;
   }
   functions[id++]={name,params,defaults};
  }
 }
 // The WA2 profile has VI at 137. Require its other independent
 // signatures too, rather than dispatching all KCAP files by number.
 if(functions[137]?.name!=='VI'||!shape(functions[137],'ii')||
    !shape(functions[131],'sii')||!shape(functions[138],'iiiii')||
    !shape(functions[208],'siii')||!shape(functions[209],'i'))return null;
 return functions;
}
function shape(fn,types){
 return fn?.params.length===types.length&&fn.params.every((n,i)=>
  n===6||types[i]==='v'||(types[i]==='s'?n===5:n!==4&&n!==5));
}

function* instructions(b,start){
 let p=start;
 const word=()=>{const n=b.readUInt32LE(p);p+=4;return n;};
 while(p<b.length){
  const at=p,kind=word(),op=word();
  if(kind>6||kind===6&&op>30||kind===0&&op>16)throw Error('Invalid LSCR instruction');
  const data=[];
  if(kind===5){
   const value=word();
   if(!op||op>5||op===5&&value!==0xffffffff)throw Error('Invalid LSCR constant');
   data.push(value);
  }else if(!kind){
   const n=op===2?2:op===5?4:[3,6,12].includes(op)?1:0;
   for(let i=0;i<n;i++)data.push(word());
   if(op===7){
    const count=word();
    if(count>64)throw Error('Invalid LSCR switch');
    for(let i=0;i<count;i++)data.push(word(),word()|0);
    data.push(word());
   }
  }
  yield {at,kind,op,data};
 }
}

// A jump target or entry label can have a predecessor other than the
// preceding record. Validate all boundaries before propagating any state.
function program(b,fn,strings) {
 if(b.toString('latin1',0,4)!=='LSCR'||b.length%4||b.readUInt32LE(4)!==20)return null;
 const n=b.readUInt32LE(8),start=12+8*n;
 if(n>256||start>=b.length)return null;
 const entries=new Set(),boundaries=new Uint8Array(b.length/4);
 for(let i=0;i<n;i++){
  const offset=b.readUInt32LE(16+8*i);
  if(offset>=b.length)return null;
  entries.add(offset);
 }
 for(const {at,kind,op,data} of instructions(b,start)){
  boundaries[at/4]=1;
  if(kind===3&&op>=strings.length||kind===4&&!fn[op])return null;
  if(!kind)for(let i=0;i<data.length;i+=op===7?2:1){
   if(data[i]||op===12)entries.add(data[i]);
  }
 }
 for(const target of entries)if(target!==b.length&&!boundaries[target/4])return null;
 return {entries,start};
}

// Keep an unknown slot for dynamic expressions so a dynamic flag does
// not shift the literal text argument into another position.
function* calls(b,fn,strings,{entries,start}){
 const stack=[],fallback=Symbol();
 for(const {at,kind,op,data} of instructions(b,start)){
  if(entries.has(at)){
   stack.length=0;
   yield {reset:true};
  }
  if(stack.length>255)throw Error('LSCR stack limit');
  if(!kind){
   if(op===7)yield {cases:data};
   else if(![0,8,9].includes(op)){stack.length=0;yield {reset:true};}
  }else if(kind===1||kind===2)stack.push(undefined);
  else if(kind===3)stack.push(strings[op]);
  else if(kind===5)stack.push(op===5?fallback:op===4?undefined:data[0]|0);
  else if(kind===6){
   if(op===30||op===0||op===27)stack.pop();
   else if(op<=26){
    const right=stack.pop();
    if(op<23)stack.pop();
    stack.push(op===23&&Number.isInteger(right)?(-right|0):undefined);
   }
  }else{
   const definition=fn[op],{params,defaults}=definition;
   const args=stack.splice(Math.max(0,stack.length-params.length));
   if(args.length!==params.length)args.length=0;
   for(let i=0;i<args.length;i++){
    if(args[i]===fallback)args[i]=params[i]===5?sjis.decode(defaults[i]):undefined;
    if(params[i]!==6&&((params[i]===5)!==(typeof args[i]==='string')))args[i]=undefined;
   }
   stack.push(undefined);
   yield {at,op,args};
   if(op<=2){stack.length=0;yield {reset:true};}
  }
 }
}

// Only a directly consumed SetSelect result can index this switch.
// Cases are original, zero-based ordinals, including disabled entries.
function destinations(b,entries,at,cases){
 if(!cases||at+16>b.length||entries.has(at+8)||b.readUInt32LE(at+8)!==0||b.readUInt32LE(at+12)!==16)return null;
 const end=cases.at(-1),map=new Map();
 for(let i=0;i<cases.length-1;i+=2){
  const target=cases[i],key=cases[i+1];
  if(target<at+16||target>end||map.has(key))return null;
  map.set(key,target);
 }
 return ordinal=>map.get(ordinal)??map.get(-2147483648)??end;
}

function choices(scene,after,offers,destination){
 const rows=[];
 for(const [selection,{at,args}] of offers.entries()){
  const [raw,flag,expected,showDisabled]=args,content=inline(raw);
  if(!content?.text)continue;
  const target=destination?.(selection);
  const guard=Number.isInteger(flag)&&flag>=0&&Number.isInteger(expected)?{flag,equals:expected}:null;
  rows.push(add(scene,at,'choice','',{...content,command:208,selection,
   ...(guard&&{enabledWhen:guard}),...(showDisabled===0&&guard&&{conditional:true,condition:guard}),
   ...(target!==undefined&&{target,targetKind:'byte'})}));
 }
 addGroup(scene,after,rows);
}

function track(op,args,speakerId,chapter){
 const channel=args[op===138?3:5],owner=args[0]===-1?speakerId:args[0];
 const section=op===139&&args[1]!==-1?args[1]:chapter,line=args[4];
 // Nonzero loop mode also plays ambient audio. Neither a channel nor
 // a file stem identifies the speaker of a displayed line.
 if(args[2]!==0||![channel,owner,section,line].every(n=>Number.isInteger(n)&&n>=0)||
    channel>3||owner>99||section>9999||line>9999)return null;
 const voice=[section,line,owner].map((n,i)=>String(n).padStart(i===2?2:4,'0')).join('_')+'.ogg';
 return {at:0,voice,voiceOwner:String(owner),channel};
}

function sceneFor(name,b,text,fn){
 const nul=text.indexOf(0);
 const strings=sjis.decode(nul<0?text:text.subarray(0,nul)).split(',',4197);
 if(strings.length>4196)return null;
 const code=program(b,fn,strings);
 if(!code)return null;
 const scene={name,records:[],choices:[]};
 let after=-1,speaker,speakerId,window,background,chapter,cases,last;
 let offers=[],incomplete=false;
 const voices=new Map();
 for(const item of calls(b,fn,strings,code)){
  if(item.reset){
   if(offers.length)incomplete=true;
   offers=[];voices.clear();
   speaker=speakerId=window=background=chapter=cases=last=undefined;
   continue;
  }
  if(item.cases){cases=item.cases;continue;}
  const {at,op,args}=item,[a,x,y]=args,signature=types=>shape(fn[op],types);
  if(op===208){
   if(offers.length>=8||!signature('siii'))incomplete=true;
   else offers.push(item);
  }else if(op===209){
   if(!incomplete&&args.length===1)choices(scene,after,offers,destinations(b,code.entries,at,cases));
   incomplete=false;offers=[];cases=undefined;voices.clear();
  }else if(op===137){
   if(x!==-1)chapter=signature('ii')?x:undefined;
  }else if(op===138||op===139){
   const event=signature(op===138?'iiiii':'iiiiii')&&track(op,args,speakerId,chapter);
   if(event)voices.set(event.channel,event);
   else voices.clear();
  }else if(op===141){
   if(Number.isInteger(x))voices.delete(x);
   else voices.clear();
  }else if(op===142||op===144){
   if(op===142){
    // OpenWindow may change its background without changing the plate.
    background=signature('iii')&&Number.isInteger(x)?(x?'transparent':'normal'):undefined;
    if(a===-1&&signature('iii'))continue;
   }
   speaker=speakerId=undefined;
   if(!signature(op===142?'iii':'v'))continue;
   if(typeof a==='string'&&op===144)speaker=inline(a)?.text;
   else if(a===-1)speaker='';
   else if(Number.isInteger(a)&&a>=0&&a<=100)speakerId=a;
  }else if(op===143){
   speaker=speakerId=last=undefined;voices.clear();
  }else if(op===220){
   window=signature('i')&&Number.isInteger(a)?{type:a?'nvl':'adv'}:undefined;
  }else if(op===134&&last?.command===133){
   (last.controls??=[]).push({at:last.text.length,type:'wait'});
   last=undefined;
  }else if(op===130||op===131||op===133){
   const voiceTracks=[...voices.values()];
   voices.clear();last=undefined;
   const content=signature('sii')&&inline(a);
   if(!content?.text||y!==undefined&&y!==0&&y!==1)continue;
   const kind=speaker===''?'narration':speaker||speakerId!==undefined?'dialogue':'unknown';
   if(speaker)add(scene,at+'.name','speaker-name','',{text:speaker});
   if(op!==133)(content.controls??=[]).push({at:content.text.length,type:'wait'});
   last=add(scene,at,kind,'',{...content,command:op,backlog:true,
    ...(kind==='unknown'&&{role:'body'}),...(speaker&&{speaker}),
    ...(speakerId!==undefined&&{speakerId:String(speakerId)}),...(window&&{window:window.type==='adv'&&background?{...window,background}:window}),
    ...(Number.isInteger(x)&&{messageSerial:x}),
    ...(y!==undefined&&{pageControl:y?'replace':'append'}),
    ...(voiceTracks.length&&{voiceTracks}),
    ...(voiceTracks.length===1&&{voice:voiceTracks[0].voice,voiceOwner:voiceTracks[0].voiceOwner})});
   after=last.index;
  }
 }
 return scene.records.length?scene:null;
}

function scenes(file,{kcapList,kcapRead}){
 const names=new Map(),out=[];
 for(const e of kcapList(file)||[]){
  const key=e.name.toLowerCase();
  names.set(key,names.has(key)?null:e);
 }
 const read=e=>{
  if(!e||e.packed>16<<20||e.size>16<<20)throw Error('Missing or oversized LSCR member');
  return kcapRead(file,e);
 };
 let fn;
 try{fn=catalogue(read(names.get('lfscriptfunc.fnc')),read(names.get('lfscriptfuncex.fnc')));}
 catch{return [];}
 if(!fn)return [];
 for(const [name,e] of names){
  if(!e||!name.endsWith('.bnr'))continue;
  const other=names.get(name.slice(0,-4)+'.txt');
  if(!other)continue;
  try{
   const scene=sceneFor(e.name,read(e),read(other),fn);
   if(scene)out.push(scene);
  }catch{} // Reject a malformed pair without falling back to individual strings.
 }
 return out;
}
module.exports={scenes,inline};
