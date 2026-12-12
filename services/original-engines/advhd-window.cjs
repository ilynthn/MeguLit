// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Read only literal LegacyGame window declarations. Never load or run Lua from a game.
const path=require('node:path'),kit=require('./kit.cjs');
const header=Buffer.from('1b4c75615100010404040800','hex');
function declarations(data){
 if(!data.subarray(0,12).equals(header))return null;
 let p=12;
 const u=()=>{const n=data.readUInt32LE(p);p+=4;return n;};
 const skip=n=>{p+=n;if(p>data.length)throw Error('truncated Lua');};
 const string=()=>{const n=u();skip(n);return n?data.toString('latin1',p-n,p-1):'';};
 const values=new Map(),bindings=new Set();
 function add(name,value){
  if(values.has(name))throw Error('ambiguous window');
  values.set(name,value);
 }
 function proto(depth){
  if(depth>48)throw Error('Lua depth');
  string();skip(12);
  const count=u(),start=p;skip(count*4);
  const pool=[];
  for(let n=u();n--;){
   const tag=data[p++];
   if(tag===4)pool.push(string());
   else if(tag===3){pool.push(data.readDoubleLE(p));skip(8);}
   else if(tag===0||tag===1){if(tag)skip(1);pool.push(null);}
   else throw Error('Lua constant');
  }
  // Lua 5.1 iABC, iABx. Match the register flow from each literal to the system layer.
  const at=i=>i<count?data.readUInt32LE(start+i*4):0;
  for(let i=0;i<count;i++){
   const word=at(i),op=word&63,a=(word>>>6)&255;
   if(op!==1&&op!==5&&op!==11)continue;
   const ins=(j,opcode,r)=>(at(i+j)&16383)===(opcode|(r<<6));
   const k=j=>pool[at(i+j)>>>14],b=j=>at(i+j)>>>23,c=j=>(at(i+j)>>>14)&511;
   const field=j=>pool[c(j)-256];
   if(op===1&&ins(1,7,a)&&['APP_INTERNAL_WIDTH','APP_INTERNAL_HEIGHT'].includes(k(1)))add(k(1),k(0));
   if(op===5&&k(0)==='g_MenuMsgWin'&&ins(1,10,a+1)&&ins(5,9,a)&&c(5)===a+1){
    const name=pool[b(5)-256];
    if(['TxtPos','NamePos'].includes(name)&&[2,3,4].every(j=>ins(j,9,a+1))&&
       pool[b(2)-256]==='x'&&pool[b(3)-256]==='y'&&pool[b(4)-256]==='move')add(name,{x:field(2),y:field(3)});
   }
   if(op!==11||!ins(1,1,a+2)||k(1)!=='system'||!ins(2,1,a+3))continue;
   const layer=k(2),pos=layer==='Txt01'?'TxtPos':layer==='Name01'?'NamePos':null;
   if(!pos)continue;
   if(field(0)==='insertTextLayer'&&ins(3,1,a+4)&&ins(4,1,a+5)&&ins(11,28,a)&&b(11)===12)add(layer,{w:k(3),h:k(4)});
   if(field(0)==='setParam'&&ins(3,5,a+4)&&k(3)==='LUA_PARAM_POS'&&ins(10,28,a)&&b(10)===9&&
      [4,6].every((j,index)=>ins(j,6,a+5+index)&&b(j)===b(4)&&field(j)===pos&&ins(j+1,6,a+5+index)&&b(j+1)===a+5+index&&field(j+1)===(j===4?'x':'y')))bindings.add(layer);
  }
  for(let n=u();n--;)proto(depth+1);
  skip(u()*4);
  for(let n=u();n--;){string();skip(8);}
  for(let n=u();n--;)string();
 }
 proto(0);
 if(p!==data.length||bindings.size!==2)return null;
 const client=[values.get('APP_INTERNAL_WIDTH'),values.get('APP_INTERNAL_HEIGHT')];
 function box(layer,pos){
  const origin=values.get(pos),size=values.get(layer);
  if(!origin||!size||!Number.isInteger(size.h)||size.h>client[1])return null;
  return {...origin,...size,client,h:Math.min(size.h,client[1]-origin.y)};
 }
 return {dialogueArea:box('Txt01','TxtPos'),speakerArea:box('Name01','NamePos')};
}
module.exports=function messageWindow(dir){
 const file=path.join(dir,'Script.arc');
 const entries=require('./advhd.cjs').engine._internal.v2Index(file)?.filter(e=>/^LegacyGame\.lua$/i.test(e.name));
 if(entries?.length!==1||entries[0].size>(4<<20))return null;
 return declarations(kit.readAt(file,entries[0].offset,entries[0].size));
};
