// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario,substitutions}=require('./scenario-events.cjs');
const {instructionEnd,wideEnd}=require('./ddsystem-vm.cjs');
const table=Buffer.from('2a10ff','hex'),display=Buffer.from('030d36','hex');
const startMenu=Buffer.from('030d32ff020d0b','hex'),option=Buffer.from('030d32ff020d0c','hex');
const endMenu=Buffer.from('030d32ff020d0dff00','hex'),end=Buffer.from('ff00','hex');
// Confirmed resource operands within the two arms. s = literal, n = number.
const armResources={0x35:{1:'nnn',5:'sn',6:'s',0x3a:'n'},0x37:{0:'snn'}};
const slots=source=>substitutions(source,/\\s\[([^\]]+)\]|\\n/gi);

// The verified ENTER 36 body uses |base<reading>. Process a complete
// pair before removing slots so a variable inside the base cannot be
// mistaken for literal ruby. Both slots and authored line breaks are
// zero-width in the semantic string until the hook supplies a value.
function messageFields(body){
 const ruby=[],readings=[];
 let from=0,visible=0;
 const plain=body.replace(/\\s\[[^\]]+\]|\\n|(?<![\\|])\|(\p{Script=Han}+)<(\p{Script=Hiragana}+)>/giu,
  (token,base,reading,at)=>{
   visible+=at-from;
   from=at+token.length;
   if(!base)return token;
   ruby.push([base,reading]);
   readings.push({start:visible,end:visible+base.length,reading});
   visible+=base.length;
   return base;
  });
 return {...slots(plain),...(ruby.length&&{ruby,readings})};
}

// DDWu 05.15 stores absolute 24-bit addresses in big endian, but string
// arguments are NUL-terminated UTF-16LE. Only the indexed 36 calls print.
function parseWide(b,name,options){
 const detailed=!!name&&options?.fields===true&&!options.live;
 const empty={lines:[],anchors:[]};
 if(b.length<35||b.toString('latin1',0,7)!=='DDWuHXB'||b.readUIntBE(8,3)!==b.length||b.readUInt16BE(12)!==0x0515||
    b.toString('hex',16,22)!=='261eff0054ff')return empty;
 const limit=b.readUIntBE(22,3);
 if(limit<25||limit+10>b.length||!b.subarray(limit,limit+3).equals(table))return empty;
 const count=b.readUInt16BE(limit+3);
 if(limit+10+3*count!==b.length)return empty;
 const out=scenario(name,'byte'),model=out.result().model,calls=[];
 let p=25;
 function take(op){
  if(p+op.length>limit||!b.subarray(p,p+op.length).equals(op))return false;
  p+=op.length;return true;
 }
 function literal(stop=limit){
  if(p+5>stop||b.readUIntBE(p,3)!==0xff0180)return null;
  p+=3;
  const from=p,to=wideEnd(b,p,stop);
  if(to<0)return null;
  p=to;
  return b.toString('utf16le',from,to-2);
 }
 function number(resource=false){
  if(p+3>limit||b.readUInt16BE(p)!==0xff02)return null;
  const tag=b[p+2];p+=3;
  if(tag<=7)return tag;
  if(resource&&tag===8)return -1;
  const length=tag>=13&&tag<=15?1<<(tag-13):0;
  if(!length||p+length>limit)return null;
  const n=b.readUIntBE(p,length);p+=length;return n;
 }
 // A 32/0b group has consecutive 0c items, 0d and its own dispatch
 // table. Keep the table's order, even when the branches are laid out backwards.
 function menu(stop){
  const pos=p;
  if(!take(startMenu)||number()===null||!take(end))return;
  const options=[];
  while(p<stop&&take(option)){
   const text=literal(stop);
   if(!text||number()===null)return;
   if(!take(end)&&(number()===null||number()===null||!take(end)))return;
   options.push(slots(text));
  }
  if(!take(endMenu)||!take(table)||p+2+3*options.length>stop||b.readUInt16BE(p)!==options.length)return;
  p+=2;
  const first=p+3*options.length;
  for(const item of options){
   item.target=b.readUIntBE(p,3);p+=3;
   if(item.target<first||item.target>=limit)return;
  }
  events.push({pos,options});
  return true;
 }
 const boundaries=new Set(),events=[];
 for(let i=0;i<=count;i++){
  const pos=i===count?limit:b.readUIntBE(limit+5+3*i,3);
  if(pos<p||pos>limit)return empty;
  while(p<pos){
   const at=p;
   if(p+startMenu.length<=pos&&b.subarray(p,p+startMenu.length).equals(startMenu)){
    if(!menu(pos))break;
   }else{
    // Never rescan an unknown opcode or a UTF-16 operand for menu bytes.
    const next=instructionEnd(b,p,pos);
    if(next<0)break;
    p=next;
   }
   boundaries.add(at);
  }
  if(i===count)break;
  p=pos;
  if(!take(display))return empty;
  const raw=literal(),voice=literal(),index=number(),messageSerial=number();
  if(raw===null||voice===null||index!==i||messageSerial===null||number()===null||!take(end))return empty;
  boundaries.add(pos);
  events.push({pos,end:p,raw,voice,messageSerial});
 }
 for(const event of events){
  const {pos,raw,voice,messageSerial,options}=event;
  if(options){
   // A choice identifies the destination, not ownership of the first
   // assignment or resource instruction at that address.
   if(options.every(item=>boundaries.has(item.target)))out.select(pos,options);
   continue;
  }
  // Quoted narration may start immediately, without a name/line separator.
  const split=/^[「『]/.test(raw)?-1:raw.indexOf('\\n');
  const label=split<0?'':raw.slice(0,split);
  // A variable name is resolved by the game at runtime.
  const plate=slots(label);
  const simple=plate.refs?.length===1&&!plate.text;
  const body=(split<0?raw:raw.slice(split+2)).trim();
  const {text,...fields}=detailed?messageFields(body):slots(body);
  const template=!text&&fields.refs;
  out.message(pos,text,plate.refs?'':label,voice||null,{
   messageSerial,...fields,...(detailed&&{text}),
   ...(simple?{speakerRef:plate.refs[0].ref}:plate.refs&&{speakerTemplate:plate,kind:'dialogue'}),
   ...(template&&{kind:'template',...(label&&!plate.refs&&{speaker:label}),...(voice&&{voice})}),
  });
  if(model){
   const row=model.records.at(-1);
   calls.push({pos,end:event.end,row:row?.lineId===pos?row:null});
  }
 }

 // Walk only complete resource calls between indexed messages. The 35/37
 // operands can themselves contain bytes resembling a branch or a message.
 function resources(stop,inArm=false){
  while(p+3<=stop&&b.readUInt16BE(p)===0x030d&&[0x35,0x37].includes(b[p+2])){
   const op=b[p+2];p+=3;
   const id=number(true);
   if(id===null)return false;
   let shape='';
   while(!take(end)){
    if(p>=stop||shape.length>=3)return false;
    if(b[p+1]===1){
     if(literal(stop)===null)return false;
     shape+='s';
    }else{
     if(number(true)===null)return false;
     shape+='n';
    }
   }
   if(inArm&&armResources[op][id]!==shape)return false;
  }
  return p<=stop;
 }
 function branch(i){
  p=i?calls[i-1].end:25;
  const first=calls[i].pos;
  if(!resources(first))return;
  // A scene prologue may first skip a resource-only block. Its 29 joins
  // elsewhere in the scene and is not a message variant.
  if(p+9<=first&&b.readUIntBE(p,3)===0x27100d&&b.readUInt16BE(p+4)===0x50ff){
   const next=b.readUIntBE(p+6,3);
   p+=9;
   if(next>first||next<p+4||!resources(next-4)||p!==next-4||b[p]!==0x29||b.readUIntBE(p+1,3)<25||b.readUIntBE(p+1,3)>=limit)return;
   p=next;
   if(!resources(first))return;
  }
  const at=p;
  if(p+10>first||b.readUIntBE(p,3)!==0x273f03||![0xe8,0xe9].includes(b[p+3])||b.readUInt16BE(p+4)!==0x0151)return;
  // 3F reads a global numeric variable by u16 index, 51 compares !=
  // and 6E combines the two comparisons with OR. 27 jumps on false.
  const guard={at};
  if(b[p+6]===0xff){
   guard.predicate='global['+b.readUInt16BE(p+2)+'] != 1';
   guard.code=b[p+3];p+=7;
  }else if(p+16<=first&&b.toString('hex',p+1,p+13)==='3f03e901513f03e801516eff'){
   guard.predicate='global[1001] != 1 || global[1000] != 1';
   guard.expression=b.toString('hex',p+1,p+12);p+=13;
  }else return;
  const target=b.readUIntBE(p,3);
  p+=3;
  if(target<=first+4||target>=limit||b[target-4]!==0x29)return;
  const join=b.readUIntBE(target-3,3);
  if(join<=target||join>limit)return;
  function arm(stop){
   const rows=[];
   while(i<calls.length&&calls[i].pos<stop){
    const call=calls[i++];
    if(rows.length>=2||!call.row||!resources(call.pos,true)||p!==call.pos||call.end>stop)return null;
    rows.push(call.row);p=call.end;
   }
   return rows.length&&p===stop?rows:null;
  }
  const left=arm(target-4);
  if(!left)return;
  p=target;
  const right=arm(join);
  if(!right||left.length!==right.length)return;
  // Both ranges are fully accounted for, including their resource calls.
  // Never assume a runtime value or merge the two voice tracks.
  for(const [arm,rows] of [['fallthrough',left],['jump',right]]){
   for(const row of rows)row.condition={...guard,arm,target,targetKind:'byte',join};
  }
 }
 if(model)for(let i=0;i<calls.length;i++)if(!calls[i].row?.condition)branch(i);
 return out.result();
}

// DDWu 05.15 startup and reset paths store a pair of string slots with
// 54 0D <slot> FF 80 <wide literal> FF. The slot index is decimal in _sgNNN.
// Require the two guarded writes to agree and the runtime 1E ... 90 path
// to reference the same slots. None of this determines a player's current name.
function wideDefaults(){
 const writes=new Map(),guarded=new Map(),dynamic=new Set();
 function inspect(b){
  if(b.length<24||b.toString('latin1',0,7)!=='DDWuHXB'||b.readUIntBE(8,3)!==b.length||
     b.readUInt16BE(12)!==0x0515||b.toString('hex',16,22)==='261eff0054ff')return;
  function literal(p){
   if(p+8>b.length||b.readUInt16BE(p)!==0x540d||b.readUInt16BE(p+3)!==0xff80)return null;
   let end=p+5;
   while(end+3<=b.length&&end-p<=133&&b.readUInt16LE(end))end+=2;
   if(end-p>133||end+3>b.length||b.readUInt16LE(end)||b[end+2]!==0xff)return null;
   return {slot:b[p+2],value:b.toString('utf16le',p+5,end),next:end+3};
  }
  let last=-1;
  for(let p=16,next;p<b.length;p=next){
   next=instructionEnd(b,p,b.length);
   if(next<0)break;
   const previous=last;
   last=p;
   if(b[p]!==0x54||b[p+1]!==0x0d||b[p+3]!==0xff)continue;
   if(previous===p-1&&b[previous]===0x1e&&b[p+4]===0x90&&b[p+5]===0xff)dynamic.add(b[p+2]);
   const first=literal(p);
   if(!first||first.next!==next)continue;
   const {value,slot}=first;
   writes.set(slot,writes.has(slot)&&writes.get(slot)!==value?null:value);
   // The 27 conditional carries a 24-bit branch destination. The second
   // form compares a menu result, followed by two unconditional jumps.
   const init=previous===p-7&&b.toString('hex',p-7,p-3)==='272971ff';
   const reset=previous===p-11&&b.toString('hex',p-11,p-6)==='273f13890d'&&b.readUInt16BE(p-5)===0x50ff;
   if(!init&&!reset)continue;
   const second=literal(first.next),target=b.readUIntBE(p-3,3);
   if(!second||second.slot===slot||target<second.next||target>=b.length||
      instructionEnd(b,next,b.length)!==second.next)continue;
   if(reset&&(target!==second.next+8||b[second.next]!==0x29||b[second.next+4]!==0x29||
      b.readUIntBE(second.next+1,3)>=b.length||b.readUIntBE(second.next+5,3)>=b.length))continue;
   const key=slot*256+second.slot;
   guarded.set(key,(guarded.get(key)||0)|(init?1:2));
  }
 }
 function apply(models){
  const defaults=new Map();
  for(const [key,mask] of guarded){
   const slots=[key>>8,key&255];
   if(mask!==3||slots.some(i=>!dynamic.has(i)||!writes.get(i)))continue;
   for(const i of slots)defaults.set('_sg'+String(i).padStart(3,'0'),writes.get(i));
  }
  if(!defaults.size)return;
  for(const model of models)for(const row of model.records){
   if(defaults.has(row.speakerRef))row.speakerDefault=defaults.get(row.speakerRef);
   for(const refs of [row.refs,row.speakerTemplate?.refs])
    for(const ref of refs||[])if(defaults.has(ref.ref))ref.defaultValue=defaults.get(ref.ref);
  }
 }
 return {inspect,apply};
}
module.exports={parseWide,wideDefaults};
