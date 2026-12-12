// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario,substitutions}=require('./scenario-events.cjs');
const table=Buffer.from('2a10ff','hex'),display=Buffer.from('030d36','hex');
const startMenu=Buffer.from('030d32ff020d0b','hex'),option=Buffer.from('030d32ff020d0c','hex');
const endMenu=Buffer.from('030d32ff020d0dff00','hex'),end=Buffer.from('ff00','hex');

// DDWu 05.15 stores absolute 24-bit addresses in big endian, but string
// arguments are NUL-terminated UTF-16LE. Only the indexed 36 calls print.
function parseWide(b,name){
 const empty={lines:[],anchors:[]};
 if(b.length<35||b.toString('latin1',0,7)!=='DDWuHXB'||b.readUIntBE(8,3)!==b.length||b.readUInt16BE(12)!==0x0515||
    b.toString('hex',16,22)!=='261eff0054ff')return empty;
 const limit=b.readUIntBE(22,3);
 if(limit<25||limit+10>b.length||!b.subarray(limit,limit+3).equals(table))return empty;
 const count=b.readUInt16BE(limit+3);
 if(limit+10+3*count!==b.length)return empty;
 const out=scenario(name,'byte');
 let p=25;
 function take(op){
  if(p+op.length>limit||!b.subarray(p,p+op.length).equals(op))return false;
  p+=op.length;return true;
 }
 function literal(){
  if(p+5>limit||b.readUIntBE(p,3)!==0xff0180)return null;
  p+=3;
  const from=p;
  while(p+2<=limit&&b.readUInt16LE(p))p+=2;
  if(p+2>limit)return null;
  p+=2;
  return b.toString('utf16le',from,p-2);
 }
 function number(){
  if(p+3>limit||b.readUInt16BE(p)!==0xff02)return null;
  const tag=b[p+2];p+=3;
  if(tag<=7)return tag;
  if((tag!==13&&tag!==14)||p+tag-12>limit)return null;
  const n=b.readUIntBE(p,tag-12);p+=tag-12;return n;
 }
 // A 32/0b group has consecutive 0c items, 0d and its own dispatch
 // table. Keep the table's order, even when the branches are laid out backwards.
 function menu(stop){
  const pos=p;
  if(!take(startMenu)||number()===null||!take(end))return;
  const options=[];
  while(p<stop&&take(option)){
   const text=literal();
   if(!text||number()===null)return;
   if(!take(end)&&(number()===null||number()===null||!take(end)))return;
   options.push({text});
  }
  if(!take(endMenu)||!take(table)||p+2+3*options.length>stop||b.readUInt16BE(p)!==options.length)return;
  p+=2;
  const first=p+3*options.length;
  for(const item of options){
   item.target=b.readUIntBE(p,3);p+=3;
   if(item.target<first||item.target>=limit)return;
  }
  out.select(pos,options);
 }
 for(let i=0;i<=count;i++){
  const pos=i===count?limit:b.readUIntBE(limit+5+3*i,3);
  if(pos<p||pos>limit)return empty;
  // Only search the gap between two indexed calls, never their operands.
  while(p<pos){
   const next=b.subarray(p,pos).indexOf(startMenu);
   if(next<0)break;
   p+=next;menu(pos);
   if(p>pos)return empty;
  }
  if(i===count)break;
  p=pos;
  if(!take(display))return empty;
  const raw=literal(),voice=literal();
  if(raw===null||voice===null||number()!==i||number()===null||number()===null||!take(end))return empty;
  // Quoted narration may start immediately, without a name/line separator.
  const split=/^[「『]/.test(raw)?-1:raw.indexOf('\\n');
  const label=split<0?'':raw.slice(0,split);
  // A variable name is resolved by the game at runtime.
  const variable=/^\\s\[([^\]]+)\]$/.exec(label);
  const body=(split<0?raw:raw.slice(split+2)).trim();
  const {text,refs,controls}=substitutions(body,/\\s\[([^\]]+)\]|\\n/gi);
  out.message(pos,text,variable?'':label,voice||null,{
   ...(refs&&{refs}),...(controls&&{controls}),...(variable&&{speakerRef:variable[1]}),
  });
 }
 return out.result();
}
module.exports={parseWide};
