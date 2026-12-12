// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');

// ai5Walk has already checked instruction boundaries. Consume only whole
// literal expressions here; a trailing calculation is not a constant.
function literal(b,at,end){
 if(at>=end)return;
 const c=b[at];
 if(c<0x80)return {value:c,next:at+1};
 if(c===0xf1&&at+3<=end)return {value:b.readUInt16LE(at+1),next:at+3};
 if(c===0xf2&&at+5<=end)return {value:b.readUInt32LE(at+1),next:at+5};
}
function single(b,at,end){
 const n=literal(b,at,end);
 if(n&&n.next===end-1&&b[n.next]===0xff)return n.value;
}
function sys(b,a,fn){
 return a?.op===0x0d&&b[a.at+1]===fn&&b[a.at+2]===0xff&&b[a.end-1]===0;
}
function noArgs(b,a,fn){
 return sys(b,a,fn)&&a.end===a.at+4;
}
function param(b,a,fn){
 if(sys(b,a,fn)&&b[a.at+3]===2)return single(b,a.at+4,a.end-1);
}

// PTR16_SET16 with bank 0 writes consecutive system variables. Other
// banks address game memory. Width, height and weight are A[12..14].
function assignment(b,a){
 if(a.op!==7)return;
 const index=literal(b,a.at+1,a.end);
 if(!index||b[index.next]!==255||b[index.next+1]!==0)return;
 const values=[];
 let p=index.next+2;
 while(p<a.end){
  const n=literal(b,p,a.end);
  if(!n||b[n.next]!==255||n.value>65535)return;
  values.push(n.value);
  p=n.next+2;
  if(!b[p-1]&&p===a.end)return {start:index.value,values};
 }
}

function ai5Clear(b,{op,at,end}={}){
 // SYS 10 paints a rectangle. Only the exact "erase" mode and the four
 // A[5..8] message bounds are evidence of clearing the text box.
 if(op!==0x0d||end-at!==27||b[at+1]!==10||b[at+2]!==255||b[end-1]!==0)return false;
 if(b[at+3]!==2||b[at+4]!==2||b[at+5]!==255)return false;
 for(let k=0;k<4;k++){
  const i=at+6+k*5;
  if(b[i]!==2||b[i+1]!==5+k||b[i+2]!==0xa0||b[i+3]!==0||b[i+4]!==255)return false;
 }
 return true;
}
function ai5Home(b,{op,at,end}={}){
 // A_FLAG_SET restores the output cursor to A[5], A[6].
 if(op!==7||end-at!==14||b[at+1]!==9||b[at+2]!==255||b[at+3]!==0||b[at+8]!==1||b[end-1]!==0)return false;
 return [4,9].every((offset,i)=>b[at+offset]===5+i&&b[at+offset+1]===0xa0&&b[at+offset+2]===0&&b[at+offset+3]===255);
}

// SYS numbers overlap across dialects. Classics uses SYS12 for indexed
// colors and SYS23 for unrelated operations. Require a font assignment,
// an apply call and one explicit indexed color. The other dialect needs
// the documented color -> text -> wait -> erase -> home sequence.
function dialect(b,actions,version,local){
 const classic=version===1&&actions.some((a,i)=>{
  if(!noArgs(b,local(i+1),0)||param(b,local(i+2),12)==null)return false;
  const write=assignment(b,a);
  return write&&write.start<=12&&write.start+write.values.length>14;
 });
 const indexed=actions.some((a,i)=>param(b,a,23)!=null&&local(i+1)?.op===1&&
     noArgs(b,local(i+2),11)&&ai5Clear(b,local(i+3))&&ai5Home(b,local(i+4)));
 if(classic!==indexed)return classic?'classics':'indexed23';
}

// Classics' DEF_MENU registers a display block and jumps over it. Only a
// complete run ending in MENU_EXEC proves an actual menu. Empty blocks
// are ignored by the VM, leaving all other explicit menu numbers intact.
function menu(b,actions,index,local,text,i){
 const options=[];
 let complete=true;
 do {
  const a=actions[i],skip=b.readUInt32LE(a.end-4),next=index.get(skip);
  if(next==null||next<=i)return {options:[],end:i};
  const body=local(i+1),ret=local(i+2);
  const selection=b[a.at+1]===2&&b[a.end-5]===0?single(b,a.at+2,a.end-5):undefined;
  i=next;
  if(body?.op===0&&body.end===skip)continue;
  if(body?.op!==1||ret?.op!==0||ret.end!==skip||!text.get(body.at)){
   complete=false;
   continue;
  }
  options.push({pos:body.at,text:text.get(body.at),...(selection!=null&&{selection})});
 }while(local(i)?.op===0x10);
 // Never present an incomplete menu as if all its options were known.
 if(!complete||!options.length||local(i)?.op!==0x15)return {options:[],end:i-1};

 // SYS15(var16[18]) resolves the selected index to A[22]. A following
 // JZ(A[22] != id) proves exactly one direct case, in script bytes.
 const get=local(i+1),jump=local(i+2);
 if(options.every(o=>o.selection!=null)&&sys(b,get,15)&&get.end-get.at===8&&b[get.at+3]===2&&b[get.at+4]===0x80&&
    b[get.at+5]===18&&b[get.at+6]===255&&jump?.op===0x0b){
  const {at,end}=jump,n=literal(b,at+4,end-6);
  if(b[at+1]===22&&b[at+2]===0xa0&&!b[at+3]&&n?.next===end-6&&b[end-6]===0xf0&&b[end-5]===255){
   const target=b.readUInt32LE(end-4),matches=options.filter(o=>o.selection===n.value);
   if(matches.length===1&&index.has(target))Object.assign(matches[0],{target,targetKind:'byte'});
  }
 }
 return {options,end:i};
}

function ai5Scene(b,model,actions,version,text){
 const index=new Map(actions.map((a,i)=>[a.at,i])),entries=new Set();
 if(version===1)for(const a of actions)if(a.op===0x0b||a.op===0x0c||a.op===0x14)entries.add(b.readUInt32LE(a.end-4));
 const local=j=>actions[j]&&!entries.has(actions[j].at)?actions[j]:undefined;
 const format=dialect(b,actions,version,local),classic=format==='classics';
 let row,join=false,after=-1,vars=[],size,palette;
 function flush(...steps){
  if(!row)return;
  const {pos,effects}=row,text=row.text.trimEnd();
  after=add(model,pos,'unknown','',{text,role:'body',...(effects.length&&{effects}),
   ...(row.window&&{window:row.window}),...(size&&{size}),
   ...(steps.length&&{controls:steps.map(step=>({at:text.length,...(typeof step==='string'?{type:step}:step)}))})}).index;
  row=undefined;join=false;
 }
 function reset(){
  flush();vars=[];size=palette=undefined;
 }
 function bounds(){
  // Some Classics renderers scale X by eight and disagree on inclusion
  // of the far edge. Preserve the original bounds without making up w/h.
  const [left,top,right,bottom]=vars.slice(5,9);
  if([left,top,right,bottom].every(Number.isInteger)&&right>left&&bottom>top){
   return {y:top,bounds:{unit:'script',left,top,right,bottom}};
  }
 }
 for(let i=0;i<actions.length;i++){
  const a=actions[i],{at,op}=a;
  if(entries.has(at))reset();
  if(text.has(at)){
   const value=text.get(at);
   const system=op===2&&!classic;
   if(!join||system)flush();
   if(!value)continue;
   if(system){add(model,at,'system','',{text:value});palette=undefined;continue;}
   row??={pos:at,text:'',effects:[],window:bounds()};
   const start=row.text.length,end=start+value.length;
   row.text+=value;
   if(palette!=null){
    row.effects.push({type:'palette',value:String(classic?palette&15:palette),start,end});
    if(classic)row.effects.push({type:'backgroundPalette',value:String((palette>>4)&15),start,end});
   }
   if(vars[14])row.effects.push({type:'bold',value:'true',start,end});
   join=false;continue;
  }
  if(op===0x13&&b[at+1]===0&&row){row.text+='\n';join=true;continue;}
  if(version===1&&op===0x10){
   reset();
   const group=menu(b,actions,index,local,text,i);
   const options=group.options.map(({pos,...fields})=>add(model,pos,'choice','',fields));
   addGroup(model,after,options);
   i=group.end;
   continue;
  }
  if(classic&&op===7){
   const set=assignment(b,a);
   if(set&&set.start>=5&&set.start+set.values.length<=17){
    flush();
    set.values.forEach((v,j)=>{vars[set.start+j]=v;});
    continue;
   }
  }
  if(classic&&noArgs(b,a,0)){
   flush();
   size=vars[13];
   continue;
  }
  if(op===0x0d){
   const delay=classic?param(b,a,11):undefined;
   if(noArgs(b,a,11)||delay===0){
    if(ai5Clear(b,local(i+1))){
     i++;
     if(ai5Home(b,local(i+1))){i++;flush('wait','clear','page');}
     else flush('wait','clear');
    }else flush('wait');
    palette=undefined;continue;
   }
   if(delay>0){
    flush({type:'pause',ms:Math.floor(delay/4)*15});
    continue;
   }
   if(ai5Clear(b,a)){flush('clear');palette=undefined;continue;}
   const color=format&&param(b,a,classic?12:23);
   if(color!=null&&(!classic||color<=255)){
    palette=color;join=!!row;continue;
   }
  }
  reset();
 }
 flush();
 return model;
}

module.exports={ai5Scene};
