// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E662 SystemAoi (SofthouseChara: BUNNYBLACK, 忍流, ウィザーズクライマー): script archives *.box, as in GARbro (morkt, MIT:
   Aoi/ArcBOX.cs):
   AOIB   "AOIB" + version ("OX4 " / "OX5 " / "OX6\0" / "OX7\0" / "X10" / "X12"), i32 count at 8. Version > 5: index from
          0x10, 0x18 each (name[0x10], u32 offset, u32 size); 4 and 5: u32 offsets from 0xC, sizes from the next one.
          Entries are XOR'd with one byte per version (VERSION_KEY)
   AOIMY  "AOIMY01\0", i32be count at 8, index from 0x10 (name[0x10], u32be offset, u32be size); every byte XOR'd with
          a key made from its own file offset (keyAt)
   AOIMY  UTF-16 "AOIMY01\0", i32be count at 0x10, index from 0x18 (UTF-16 name[0x20], u32be offset, u32be size), plain
   The original index uses the generic scan. Semantic reading is limited to MYA/MYU core events. Resources are *.vfs. */
const kit=require('./kit.cjs');
const VERSION_KEY={4:0xad,5:0xad,6:0xb4,7:0xb4,10:0xb2,12:0xa5};
function keyAt(offset){const o=offset>>>0,C=0x5cc8e9d7;
 const shl=(v,n)=>n>=32?0:(v<<n)>>>0,shr=(v,n)=>n>=32?0:v>>>n;
 const v1=(((o-C)>>>0)+shr(0xa3371629,(o&15)+1)-shl(C,31-(o&15)))>>>0;
 const v3=shl(v1,31-((o>>>4)&15)),v4=shr(v1,((o>>>4)&15)+1);
 const t5=((o-C)+v3+v4)>>>0;const v5=((o-C)+shl(t5,31-((o>>>8)&15))+shr(t5,((o>>>8)&15)+1))>>>0;
 const v6=((o-C)+shl(v5,31-((o>>>12)&15))+shr(v5,((o>>>12)&15)+1))>>>0;
 const v7=((o-C)+shl(v6,31-((o>>>16)&15))+shr(v6,((o>>>16)&15)+1))>>>0;
 const v8=(o>>>20)&15,t9=((o-C)+shl(v7,31-v8)+shr(v7,v8+1))>>>0;
 const v9=((o-C)+shl(t9,31-((o>>>24)&15))+shr(t9,((o>>>24)&15)+1))>>>0;
 return shr((((o-C)+shl(v9,31-(o>>>28))+shr(v9,(o>>>28)+1))>>>0),o&15)&255;}
function list(file){const sz=kit.size(file);if(sz<0x20)return null;const h=kit.readAt(file,0,0x20);if(h.length<0x20)return null;const tag=h.toString('latin1',0,4);
 const fixed=(b,at,len)=>{const nb=b.subarray(at,at+len),z=nb.indexOf(0);return kit.cname(nb);};
 const ok=e=>e.offset+e.size<=sz&&e.size>=0;
 if(tag==='AOIB'){const v=h.toString('latin1',4,8);const version=v.startsWith('X10')?10:v.startsWith('X12')?12:v==='OX7\0'?7:v==='OX6\0'?6:v==='OX5 '?5:v==='OX4 '?4:0;if(!version)return null;
  const count=h.readInt32LE(8);if(count<=0||count>100000)return null;const key=VERSION_KEY[version],out=[];
  if(version>5){const idx=kit.readAt(file,0x10,count*0x18);if(idx.length<count*0x18)return null;
   for(let i=0;i<count;i++){const e={name:fixed(idx,i*0x18,0x10),offset:idx.readUInt32LE(i*0x18+0x10),size:idx.readUInt32LE(i*0x18+0x14),key};if(!e.name||!ok(e))return null;out.push(e);}}
  else{const idx=kit.readAt(file,0xc,count*4+4);if(idx.length<count*4)return null;const base=require('node:path').basename(file).replace(/\.[^.]+$/,'');
   for(let i=0;i<count;i++){const offset=idx.readUInt32LE(i*4),next=i+1===count?sz:idx.readUInt32LE(i*4+4);const e={name:base+'#'+String(i).padStart(2,'0')+'.evt',offset,size:next-offset,key};if(!ok(e))return null;out.push(e);}}
  return out;}
 if(h.toString('latin1',0,8)==='AOIMY01\0'){const count=h.readInt32BE(8);if(count<=0||count>100000)return null;const idx=kit.readAt(file,0x10,count*0x18),out=[];if(idx.length<count*0x18)return null;
  for(let i=0;i<count;i++){const e={name:fixed(idx,i*0x18,0x10),offset:idx.readUInt32BE(i*0x18+0x10),size:idx.readUInt32BE(i*0x18+0x14),byOffset:true};if(!e.name||!ok(e))return null;out.push(e);}return out;}
 if(h.toString('utf16le',0,16)==='AOIMY01\0'){const count=h.readInt32BE(0x10);if(count<=0||count>100000)return null;const idx=kit.readAt(file,0x18,count*0x28),out=[];if(idx.length<count*0x28)return null;
  for(let i=0;i<count;i++){let n=0;const nb=idx.subarray(i*0x28,i*0x28+0x20);while(n<0x20&&(nb[n]||nb[n+1]))n+=2;if(!n)return null;
   const e={name:nb.toString('utf16le',0,n),offset:idx.readUInt32BE(i*0x28+0x20),size:idx.readUInt32BE(i*0x28+0x24)};if(!ok(e))return null;out.push(e);}return out;}
 return null;}
function read(file,e){const b=Buffer.from(kit.readAt(file,e.offset,e.size));if(e.key!==undefined)for(let i=0;i<b.length;i++)b[i]^=e.key;else if(e.byOffset)for(let i=0;i<b.length;i++)b[i]^=keyAt(e.offset+i);return b;}
const engine=kit.engine({id:'aoi',hint:'*.box（AOIB / AOIMY）',archives:{name:/\.box$/i,list,read,sort:false},parse:buf=>({lines:kit.decodeRuns(buf),anchors:[]}),test:()=>false});
// MYA/MYU (Lite0812's Aoi format notes). Parse each argument, including
// arguments for resources, so a string literal cannot start a new opcode.
// Only known core commands are accepted. Game-specific extensions differ.
const arity=new Map();
for(const [n,codes] of [
 [0,[0,5,0x11,0x17,0x2b,0x42,0x46,0x78,0x7a]],
 [1,[2,0x15,0x16,0x18,0x24,0x25,0x26,0x2a,0x33,0x34,0x3c,0x41,0x45,0x49,0x4f,0x6b,0x70]],
 [2,[0x0a,0x1a,0x1c,0x22,0x32,0x4c,0x4d,0x56,0x57,0x5e,0x5f,0x6e,0x72]],
 [3,[0x0b,0x0c,0x0d,0x0e,0x0f,0x2e]],
 [4,[7,0x30,0x52,0x53,0x62,0x63,0x66,0x67]],
 [5,[0x20]],[6,[0x5a,0x5b]],
])for(const op of codes)arity.set(op,n);

// Zero-based argument indices of explicit control-flow destinations. Unknown
// destinations can bypass any assignment, even via a later backward jump.
const jumpArg=new Map([
 [0x15,0],[0x16,0],[0x18,0],[0x1a,1],[0x1c,1],[0x20,4],[0x22,1],[0x24,0],[0x25,0],[0x26,0],
]);
function bindFlow(events,targets,pending){
 targets.sort((a,b)=>a-b);
 function before(at){
  let lo=0,hi=targets.length;
  while(lo<hi){
   const mid=(lo+hi)>>>1;
   if(targets[mid]<at)lo=mid+1;
   else hi=mid;
  }
  return lo;
 }
 // Keep the variable live. SET only supplies a default for the immediately
 // following use, and only when no control path can skip that assignment.
 for(const {dest,field,value,from,until} of pending){
  if(before(from)===before(until))dest[field]=value;
 }
 // IF/ELSEIF -> ([NAME] TEXT+ CR)+ -> GOTO/SIL_GOTO -> pages -> join.
 // The guard's own edge must be the only incoming jump into either arm.
 for(const [at,guard] of events){
  if(guard.op!==0x1a&&guard.op!==0x1c)continue;
  const left=[],right=[];
  let cursor=guard.end;
  while(events.get(cursor)?.row&&cursor<guard.target){
   const page=events.get(cursor);
   left.push(page.row);
   cursor=page.end;
  }
  const skip=events.get(cursor);
  if(!left.length||!skip||(skip.op!==0x15&&skip.op!==0x18)||skip.end!==guard.target)continue;
  cursor=guard.target;
  while(events.get(cursor)?.row&&cursor<skip.target){
   const page=events.get(cursor);
   right.push(page.row);
   cursor=page.end;
  }
  if(!right.length||cursor!==skip.target||before(cursor)-before(guard.end)!==1)continue;
  const condition={at,expression:guard.expression,target:guard.target,targetKind:'byte',join:skip.target};
  for(const row of left)row.condition={...condition,arm:'fallthrough'};
  for(const row of right)row.condition={...condition,arm:'jump'};
 }
}

function eventScene(b,name,wide){
 const decoder=new TextDecoder(wide?'utf-16le':'shift_jis',{fatal:true});
 const out=require('./scenario-events.cjs').scenario(name),{model}=out.result();
 let p=0;
 function take(n){
  const start=p;
  p+=n;
  if(p>b.length)throw new RangeError();
  return start;
 }
 function byte(){return b[take(1)];}
 function arg(){
  const flags=byte(),literal=(flags&0x80)!==0;
  if(flags&2){
   take(literal?4:2);
   if(flags&1)while(b[take(3)]&1){}
  }else if(flags&4)take(literal?1:2);
  else if(flags&8){
   if(!literal)return {ref:flags.toString(16)+':'+b.readUInt16BE(take(2))};
   const from=take(byte()*(wide?2:1));
   return {text:decoder.decode(b.subarray(from,p))};
  }else if(flags&1)take(byte()*(wide?2:1));
  return null;
 }
 const events=new Map(),targets=[],pending=[],assigned=new Map();
 let dynamic=false,actor=null,actorAt=null,parts=[],options=[],first,end;
 function remember(dest,ref,until,field='defaultValue'){
  if(assigned.has(ref))pending.push({dest,field,until,...assigned.get(ref)});
 }
 function slot(ref,start,until){
  const item={start,end:start,ref};
  remember(item,ref,until);
  return item;
 }
 function flush(commit){
  if(parts.length){
   const refs=[];
   let text='';
   for(const part of parts){
    if(part.ref)refs.push(slot(part.ref,text.length,end));
    else text+=part.text.replace(/\\n/g,'\n');
   }
   if(text.trim()||refs.length){
    out.message(first,text,actor?.text,null,{
     ...(!text.trim()&&{kind:'template',...(actor?.text&&{speaker:actor.text})}),
     ...(actor?.ref&&{speakerRef:actor.ref}),
     ...(commit&&{pageControl:'CR'}),
     ...(refs.length&&{text,refs}),
    });
    const row=model.records.at(-1);
    if(actor?.ref)remember(row,actor.ref,end,'speakerDefault');
    if(commit)events.set(actorAt??first,{end:p,row});
   }
   parts=[];
   actor=null;
  }
  if(options.length){
   out.select(first,options);
   options=[];
   assigned.clear();
  }
 }
 while(p<b.length){
  const pos=p,op=byte();
  let count=op===3?(wide?3:2):arity.get(op);
  if(count===undefined)return null;
  // MYU extends CHSET/CHCLS/SPSET and their waiting counterparts.
  if(wide&&[0x52,0x53,0x56,0x57,0x5a,0x5b].includes(op))count+=2;
  const args=[];
  let targetAt;
  for(let i=0;i<count;i++){
   if(i===jumpArg.get(op))targetAt=p;
   args.push(arg());
  }
  if(targetAt!==undefined){
   if(b[targetAt]!==0x82)dynamic=true;
   else{
    const target=b.readInt32BE(targetAt+1);
    targets.push(target);
    if(op===0x15||op===0x18)events.set(pos,{op,target,end:p});
    else if((op===0x1a||op===0x1c)&&(b[pos+1]&7))
     events.set(pos,{op,target,end:p,expression:b.toString('hex',pos+1,targetAt)});
   }
  }
  if((op!==2&&parts.length)||(op!==7&&options.length))flush(op===5);
  if(op!==2)actorAt=op===3?pos:null;
  if(op===3)actor=args[0]; // Additional NAME arguments are not character IDs.
  else if(op===2){
   if(!args[0])return null;
   if(!parts.length)first=pos;
   parts.push(args[0]);
   end=p;
  }else if(op===7){
   // Only the second argument of SELECT is known to be display text.
   if(!options.length)first=pos;
   if(args[1]?.text)options.push({text:args[1].text});
   else if(args[1]?.ref)options.push({text:'',refs:[slot(args[1].ref,0,p)]});
   actor=null;
  }else{
   if(op===0x3c&&(args[0]?.text||args[0]?.ref)){
    const data=args[0];
    require('./semantic-rows.cjs').add(model,pos,'system',data.text,data.ref?{refs:[slot(data.ref,0,p)]}:undefined);
   }
   actor=null;
   // String SETs are the only proved sources. Calls, writes, waits and
   // page commits all end this straight-line region.
   if(op===0x0a&&args[0]?.ref){
    if(args[1]?.text)assigned.set(args[0].ref,{from:p,value:args[1].text});
    else assigned.delete(args[0].ref);
   }else assigned.clear();
   if(op===0x78){
    if(!dynamic)bindFlow(events,targets,pending);
    return model;
   }
  }
 }
 return null; // No EXIT. A partial instruction sequence is not a script.
}

function semanticScenes(dir){
 const scenes=[];
 for(const file of engine.sources(dir)){
  for(const entry of list(file)||[]){
   if(entry.key!==undefined||!/\.(?:txt|mya|myu)$/i.test(entry.name))continue;
   try{
    const scene=eventScene(read(file,entry),require('node:path').basename(file)+'/'+entry.name,!entry.byOffset);
    if(scene?.records.length)scenes.push(scene);
   }catch(err){
    if(!(err instanceof RangeError)&&err.code!=='ERR_ENCODING_INVALID_ENCODED_DATA')throw err;
   }
  }
 }
 return scenes;
}
module.exports={engine,list,read,keyAt,VERSION_KEY,semanticVersion:'aoi-flow-2',semanticSources:engine.sources,semanticScenes};
