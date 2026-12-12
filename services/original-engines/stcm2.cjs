// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* E653 STCM2 / STCM2L scripts (Idea Factory / Otomate titles and their PC ports). Family F4a.
   Format reference (read, not copied): kubo25/Diabolik-Lovers-STCM2L-Editor (MIT) classes/{STCM2L,Action,TextEntity}.cs.
     file     "STCM2…" header; "CODE_START_\0" within the first 2000 bytes, the code right after it. u32 @0x20 exports
              position ("EXPORT_DATA" 12 bytes before it), u32 @0x2C collection link
     action   u32 local-call flag, u32 opcode, u32 parameter count, u32 length (with all of this), count × {u32 v1, v2,
              v3}, then extra data. A parameter whose v1 points inside its own action (and whose top byte is not 0xFF)
              is a local one: at v1 - action start + 12 the extra data holds u32 length + the string bytes (NUL padded)
   The editor takes 0xD2 lines, 0xD4 names, 0xE7 choices and 0x79D0 places, but opcode numbers differ between titles, so
   the paired index is opcode-agnostic: every local string parameter with non-ASCII text, in action order, is a line (the
   speaker, when there is one, comes before the line). ASCII strings (labels, file names) are anchors. */
const kit=require('./kit.cjs');

function start(b){const at=b.subarray(0,Math.min(b.length,2048)).indexOf('CODE_START_','latin1');return at<0?-1:at+12;}
/* the local strings of every action in order: [Buffer] */
function strings(b,actions){if(b.length<0x40||b.toString('latin1',0,5)!=='STCM2')return null;const s=start(b);if(s<0)return null;const exp=b.readUInt32LE(0x20),end=exp>=12&&exp<=b.length?exp-12:b.length,out=[];
 for(let a=s;a+16<=end;){const n=b.readUInt32LE(a+8),len=b.readUInt32LE(a+12);if(len<16+n*12||a+len>b.length||n>4096){if(actions)return null;break;}
  if(actions&&a+len>end)return null;
  const action=actions&&{at:a,op:b.readUInt32LE(a)?null:b.readUInt32LE(a+4)};
  for(let i=0;i<n;i++){const v1=b.readUInt32LE(a+16+i*12);if((v1>>>24)===0xff||v1<=a||v1>=a+len)continue;const q=v1+12;if(q+4>a+len)continue;const l=b.readUInt32LE(q);if(q+4+l>a+len)continue;
   let z=b.subarray(q+4,q+4+l);const e=z.indexOf(0);if(e>=0)z=z.subarray(0,e);if(!actions&&z.length)out.push(z);
   if(action&&[0xd2,0xd4,0xe7,0x79d0].includes(action.op)&&i===(action.op===0x79d0?3:0)&&v1>=a+16+n*12&&e>=0)action.bytes=z;}
  if(actions)actions.push(action);
  a+=len;}
 return out;}
function parse(buf){const b=Buffer.isBuffer(buf)?buf:Buffer.from(buf),list=strings(b);if(!list)return {lines:[],anchors:[]};const dec=kit.decoder(list),lines=[],anchors=[];
 for(const x of list){if(!x.some(c=>c>=0x80)){anchors.push(x.toString('latin1'));continue;}const t=kit.trimBoth(dec.decode(x));if(t)lines.push(t);}return {lines,anchors};}
const isStcm=f=>kit.head(f,5).toString('latin1')==='STCM2';
function looseFiles(dir){return kit.files(dir,{name:/\.(dat|bin|stcm2?l?|scr)$|^[^.]+$/i,subs:['','script','scripts','data','scenario'],max:4000}).filter(isStcm);}
const fs=require('node:fs'),path=require('node:path');
const engine={id:'stcm2',hint:'STCM2L scripts',
 scenes:dir=>looseFiles(dir).map(f=>({name:path.basename(f),read:()=>fs.readFileSync(f)})).sort((a,b)=>a.name.localeCompare(b.name)),
 sources:looseFiles,parse,test:()=>false};
engine.archives=engine.scenes;
// STCM2L's action numbers vary by game. This layout is the one documented
// by the STCM2L Editor's Action / TextEntity. A local call's second word is
// an address, not an opcode. Parameter 3 is a location label on PLACE.
function scriptScene(buf,name){
 if(buf.length<0x40||buf.toString('latin1',0,6)!=='STCM2L')return null;
 const end=buf.readUInt32LE(0x20)-12;
 if(end<start(buf)||buf.toString('latin1',end,end+12)!=='EXPORT_DATA\0')return null;
 const actions=[];
 if(!strings(buf,actions))return null;
 const {add}=require('./semantic-rows.cjs');
 const scene=require('./scenario-events.cjs').scenario(name);
 const dec=kit.decoder(actions.filter(a=>a.bytes).map(a=>a.bytes));
 const value=a=>a.bytes?dec.decode(a.bytes).trim():'';
 let speaker='',page=false;
 for(let i=0;i<actions.length;){
  const a=actions[i++];
  if(a.op===0xd4){speaker=value(a);continue;}
  if(a.op===0xd2){
   const lines=[value(a)];
   while(actions[i]?.op===0xd2)lines.push(value(actions[i++]));
   const text=lines.join('\n').trim();
   scene.message(a.at,text,speaker,null,page?{controls:[{type:'page',at:0}]}:{});
  }else if(a.op===0xe7){
   const options=[value(a)];
   while(actions[i]?.op===0xe7)options.push(value(actions[i++]));
   scene.select(a.at,options.filter(Boolean).map(text=>({text})));
  }else if(a.op===0x79d0&&value(a)){
   add(scene.result().model,a.at,'ui',value(a),{role:'place'});
  }
  speaker='';
  if(a.op!==0xd3)page=a.op===0x1c1;
 }
 return scene.result().model;
}
module.exports={...require('./scenario-events.cjs').semanticReader(engine,scriptScene),engine,parse,strings,isStcm};
