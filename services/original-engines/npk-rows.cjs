// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// SCRP wraps a 32-bit Squirrel 2 closure stream. The on-disk counts,
// part tags and instruction layout follow the ABI documented by OpenMware
// and Squirrel 2 (sqobject, sqopcodes, sqvm). The trailing export table
// is separate from the literal pools. Nothing in a pool is a row by itself.
const {isUtf8}=require('node:buffer');
const {scenario}=require('./scenario-events.cjs');
const {clean}=require('./voice-ref.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});
function check(ok){if(!ok)throw Error('NUT');}
function closure(data){
 let p=0;
 function take(n){check(n>=0&&p+n<=data.length);const at=p;p+=n;return at;}
 function byte(){return data[take(1)];}
 function num(){return data.readInt32LE(take(4));}
 function part(){check(num()===0x50415254);}
 function count(limit=500000){const n=num();check(n>=0&&n<=limit);return n;}
 function value(){
  const type=num();
  if(type===0x01000001)return null;
  if(type===0x05000002)return num();
  if(type===0x01000008)return !!num();
  if(type===0x04000004||type===0x05000004){take(4);return undefined;}
  check(type===0x08000010);
  const length=count(1<<20),start=take(length),bytes=data.subarray(start,p);
  try{return isUtf8(bytes)?bytes.toString('utf8'):sjis.decode(bytes);}catch{return undefined;}
 }
 function proto(depth){
  check(depth<=64);
  part();value();
  const name=value();
  part();
  const constants=count(),params=count(255),captures=count(),locals=count();
  const lines=count(),defaults=count(255),length=count(),children=count(65535);
  part();
  const literals=[];
  for(let i=0;i<constants;i++)literals.push(value());
  part();
  for(let i=0;i<params;i++)value();
  part();
  for(let i=0;i<captures;i++){num();value();value();}
  part();
  for(let i=0;i<locals;i++){value();take(12);}
  part();take(8*lines);
  part();take(4*defaults);
  part();
  const start=take(length*8),targets=new Set();
  function instruction(i){
   const at=start+i*8,op=data[at+4],a=data[at+5],b=data.readInt32LE(at),c=data[at+6],d=data[at+7];
   return {at,op,a,b,c,d};
  }
  for(let i=0;i<length;i++){
   const {op,b,d}=instruction(i);
   check(op<=0x3d);
   if(op===1||op===4||op===8||op===9)check(b>=0&&b<constants);
   if(op===4)check(d<constants);
   if((op===0x0f||op===0x10)&&d)check(b>=0&&b<constants);
   if(op===0x30)check(b>=0&&b<children);
   if(op===0x18||op===0x19||op===0x1a||op===0x2b||op===0x2c||op===0x33||op===0x34||op===0x38){
    const target=i+b+(op===0x34?0:1);
    check(target>=0&&target<=length);
    targets.add(target);
   }
  }
  part();
  const nested=[];
  for(let i=0;i<children;i++)nested.push(proto(depth+1));
  const stack=count(255);
  check(stack>=params&&byte()<=1&&byte()<=1);
  return {name,literals,nested,targets,stack,length,instruction};
 }
 check(data.length<=16<<20&&num()===0x50524353&&num()===16);
 const size=count(data.length),end=num();
 check(end===size+16&&end+4<=data.length);
 check(byte()===0xfa&&byte()===0xfa&&num()===0x53514952&&num()===1);
 const root=proto(0);
 check(num()===0x5441494c&&p===end);
 const exports=count(100000);
 for(let i=0;i<exports;i++){
  const length=data.readUInt16LE(take(2));
  check(length>0);
  take(length);value();
 }
 check(p===data.length);
 return root;
}

// A Print argument may contain a display label and a VOICE tag with a
// different owner. Explicit ruby, the #base{reading}# dialect and italics
// are also documented by the Totono runtime's SQText implementation.
function packet(raw){
 if(!raw||/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(raw))return null;
 let speaker,body='';
 const tracks=[];
 for(const line of raw.split(/\r\n?|\n/)){
  const label=/^\s*\/\/【([^】]*)】/.exec(line);
  if(label){
   if(speaker||body.replace(/<[^>]+>/g,'').trim())return null;
   speaker=label[1].trim();
  }else if(!/^\s*\/\//.test(line))body+=line.replace(/\t/g,'');
 }
 const fields={text:''},open={};
 function ruby(base,reading){
  const start=fields.text.length;
  fields.text+=base;
  (fields.ruby??=[]).push([base,reading]);
  (fields.readings??=[]).push({start,end:fields.text.length,reading});
 }
 function effect(type,start,value){
  const end=fields.text.length;
  if(start!=null&&end>start)(fields.effects??=[]).push({type,value,start,end});
 }
 let cursor=0;
 const source=body.trim();
 const token=/<ruby\b[^>]*\btext=(['"])([^'"]+)\1[^>]*>([^<>]+)<\/ruby>|<([^<>]+)>|#([^#{}<>]+)\{([^#{}<>]+)\}#|#\{([^#{}<>]+)\}([^#{}<>]+)#/gi;
 for(const m of source.matchAll(token)){
  fields.text+=source.slice(cursor,m.index);
  cursor=m.index+m[0].length;
  if(m[2])ruby(m[3],m[2]);
  else if(m[5])ruby(m[5],m[6]);
  else if(m[7]){
   // Reversed shorthand is not portable across versions. Keep only
   // marked emphasis dots whose order is confirmed by this engine's data.
   if(!/^・+$/.test(m[7]))return null;
   const start=fields.text.length;
   fields.text+=m[8];
   effect('dot',start,'true');
  }else{
   const tag=m[4].trim(),kind=tag.toLowerCase();
   if(/^voice\s/i.test(tag)){
    const attr=Object.create(null);
    for(const a of tag.matchAll(/\s([\w-]+)\s*=\s*(['"])([^'"]*)\2/g))attr[a[1].toLowerCase()]=a[3];
    if(attr.mode==='off')continue;
    const voice=clean(attr.src);
    if(voice)tracks.push({voice,file:attr.src,...(attr.name&&{voiceOwner:attr.name})});
   }else if(kind==='i'||kind==='center')open[kind]=fields.text.length;
   else if(kind==='/i'){effect('italic',open.i,'true');delete open.i;}
   else if(kind==='/center'){effect('align',open.center,'center');delete open.center;}
  }
 }
 fields.text+=source.slice(cursor);
 if(!fields.text.trim())return null;
 if(fields.effects?.some(e=>e.type==='align'&&!e.start&&e.end===fields.text.length))fields.align='center';
 if(speaker)fields.speaker=speaker;
 if(tracks.length)fields.voiceTracks=tracks;
 if(tracks.length===1){
  fields.voice=tracks[0].voice;
  if(tracks[0].voiceOwner)fields.voiceOwner=tracks[0].voiceOwner;
 }
 return fields;
}

// Follow direct calls in execution order, not function-table order.
// In the Mware scenario ABI (documented by DirectAOTBuilder), slot 0
// is the receiver, slot 1 the event ID and slot 2 the Print payload or
// the first SetChoice label. Lowercase print is the VM debug facility.
function project(root,name){
 const scene=scenario(name),receiver=Symbol('this'),active=new Set();
 let budget=1000000,remaining=16<<20;
 function message(at,op,args){
  const [self,id,source]=args;
  if(self!==receiver||!Number.isInteger(id)||id<0)return;
  const pos=at+'.'+id;
  if(op==='Print'&&typeof source==='string'){
   remaining-=source.length;
   check(remaining>=0);
   const fields=packet(source);
   if(!fields)return;
   if(!fields.speaker){fields.kind='unknown';fields.role='body';}
   scene.message(pos,fields.text,fields.speaker,fields.voice,{...fields,command:op});
  }else if(/^SetChoice(?:00|[123])$/.test(op)){
   const labels=args.slice(2);
   if(labels.length!==(op.endsWith('00')?1:Number(op.at(-1)))||labels.some(s=>typeof s!=='string'||!s.trim()))return;
   remaining-=labels.reduce((n,s)=>n+s.length,0);
   check(remaining>=0);
   const options=labels.map(packet);
   if(options.every(Boolean))scene.select(pos,options.map(o=>({...o,command:op})));
  }
 }
 function run(fn,callsite='',input=[receiver]){
  if(active.has(fn)||active.size>32)return;
  active.add(fn);
  const {instruction,literals,targets,length,stack}=fn;
  const seen=new Set(),pending=[0],actions=[],shadowed=new Set();
  let fork=false;
  while(pending.length){
   let i=pending.pop(),registers=new Array(stack),methods=new Map();
   function reset(){
    registers.fill(undefined);
    registers[0]=receiver;
    methods.clear();
   }
   function get(slot){check(slot>=0&&slot<stack);return registers[slot];}
   function put(slot,value){if(slot!==255){check(slot<stack);registers[slot]=value;}}
   function method(obj,key){
    if(obj!==receiver||typeof key!=='string')return;
    // An explicitly installed closure shadows the engine builtin. At a
    // join its value can be unknown, but it is still unsafe to call Print.
    return shadowed.has(key)?methods.get(key):{key};
   }
   if(i===0)input.forEach((v,n)=>{if(n<stack)put(n,v);});
   else reset();
   while(i<length&&!seen.has(i)){
    check(--budget>=0);
    if(targets.has(i))reset();
    seen.add(i);
    const {op,a,b,c,d,at}=instruction(i++);
    if(op===0)continue;
    if(op===1)put(a,literals[b]);
    else if(op===2)put(a,b);
    else if(op===4){put(a,literals[b]);put(c,literals[d]);}
    else if(op===0x0a)put(a,get(b));
    else if(op===0x17){put(a,get(b));put(c,get(d));}
    else if(op===0x0f||op===0x10){
     const left=get(c),right=d?literals[b]:get(b);
     const known=v=>v===null||['string','number','boolean'].includes(typeof v);
     put(a,known(left)&&known(right)?(left===right)===(op===0x0f):undefined);
    }else if(op===0x14){
     check(b>=0&&a+b<=stack);
     registers.fill(null,a,a+b);
    }else if(op===0x15)put(a,receiver);
    else if(op===0x16)put(a,!!b);
    else if(op===0x30)put(a,{fn:fn.nested[b]});
    else if(op===0x0b||op===0x0d){
     const key=get(c),v=get(d);
     if(get(b)===receiver&&typeof key==='string'){shadowed.add(key);methods.set(key,v);}
     put(a,v);
    }else if(op===7||op===8){
     const obj=get(c),key=op===8?literals[b]:get(b);
     put(d,obj);
     put(a,method(obj,key));
    }else if(op===9)put(a,method(get(c),literals[b]));
    else if(op===0x0e)put(a,method(get(b),get(c)));
    else if(op===5||op===6){
     check(c+d<=stack);
     const callee=get(b),args=registers.slice(c,c+d),position=callsite+at;
     if(args[0]===receiver&&(callee?.fn||callee?.key))actions.push({at,position,callee,args});
     if(op===5)break;
     // The result of a wait is a runtime value. Its condition may
     // dispatch to different arms but is not itself a label index.
     put(a,callee?.key&&/^WaitChoice(?:00|[123])$/.test(callee.key)?{choice:callee.key}:undefined);
    }else if(op===0x18)i+=b;
    else if(op===0x19||op===0x1a){
     const test=get(a),jump=i+b;
     if(typeof test==='boolean'||typeof test==='number'||test===null||typeof test==='string'){
      if((typeof test==='string'||!!test)===(op===0x19))i=jump;
     }else{
      if(test?.choice&&jump<length&&i<length){
       const command=test.choice;
       const arms=[i,jump].map((to,k)=>({text:'',role:'branch',command,
        condition:{at,code:op,arm:k?'jump':'fallthrough'},target:instruction(to).at,targetKind:'byte'}));
       actions.push({at,position:callsite+at,arms});
      }
      fork=true;
      pending.push(jump);
     }
    }else if(op===0x13||op===0x3a)break;
    else if(op===0x2b||op===0x2c||op===0x33||op===0x34||op===0x38){
     fork=true;
     pending.push(i+b-(op===0x34?1:0));reset();
    }else reset(); // Never carry a computed constant across unknown writes.
   }
  }
  // When a condition is unknown the worklist may reach the continuation
  // via the first arm. Enumerate the reachable instructions in script
  // order for that closure, inserting nested calls at their callsites.
  // Deterministic jumps keep their actual traversal order.
  if(fork)actions.sort((a,b)=>a.at-b.at);
  for(const {position,arms,callee,args} of actions){
   if(arms)scene.select(position,arms);
   else if(callee.fn)run(callee.fn,position+'.',args);
   else message(position,callee.key,args);
  }
  active.delete(fn);
 }
 run(root);
 return scene.result().model;
}
function parse(data,name){
 try{return project(closure(data),name);}
 catch{return null;}
}
module.exports={parse};
