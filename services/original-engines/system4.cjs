// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {scenario}=require('./scenario-events.cjs');

// The regular index uses the AIN message table for line alignment. The
// semantic model follows CODE and uses that same decoder for MSG0 / MSG1.
// Format references: libsys4, include/system4/instructions.h and src/instructions.c.
const MSG=0x59,FUNC=0x61,EOF=0x62,ENDFUNC=0x7e;
const single=new Set([0x00,0x2c,0x2d,0x2e,0x30,0x40,0x41,0x4f,MSG,0x67,ENDFUNC,0x82,0x8a,0x8b,0x98]);
function operands(op,version){
 // Base VM opcodes up to LI_DEC. Do not skip unknown extended instructions
 // by guessing the width or scanning their immediates for another MSG.
 if(op>0xae)return -1;
 if(single.has(op)||op>=0x5c&&op<=0x63)return 1;
 if(op===0x81||op===0x8c)return 2;
 if(op===0x5a)return version>=11?3:2; // CALLHLL
 if(version>=11){
  if(op===0x76)return 2; // NEW
  if(op===0x94||op===0x96)return 1; // S_MOD / OBJSWAP
 }
 return 0;
}
function scriptScenes(data,file){
 if(data.length<16||data.toString('latin1',0,4)!=='VERS')return [];
 const version=data.readUInt32LE(4);
 if(version<4||version>14)return [];
 const section=data.toString('latin1',8,12)==='KEYC'?16:8;
 if(section+8>data.length||data.toString('latin1',section,section+4)!=='CODE')return [];
 const start=section+8,end=start+data.readUInt32LE(section+4);
 if(end>data.length)return [];
 const code=data.subarray(start,end);
 // Omit CODE when looking up the table. Literal operands can contain the
 // bytes 'MSG0' followed by a valid-looking count.
 const tables=Buffer.concat([data.subarray(0,8),data.subarray(end)]);
 const {lines}=require('../original-text.cjs').readAin(tables);
 const scenes=[];
 let scene;
 function flush(){
  if(scene)scenes.push(scene.result().model);
  scene=null;
 }
 for(let at=0;at<code.length;){
  if(at+2>code.length)return [];
  const op=code.readUInt16LE(at),args=operands(op,version);
  if(args<0||at+2+args*4>code.length)return [];
  if(op===FUNC||op===ENDFUNC||op===EOF)flush();
  if(op===MSG){
   const index=code.readUInt32LE(at+2);
   if(index>=lines.length)return [];
   const text=lines[index].trim();
   if(text){
    scene??=scenario(file+'@'+at);
    scene.message(at,text,'',null,{kind:'unknown',role:'body'});
   }
  }
  at+=2+args*4;
 }
 flush();
 return scenes;
}
function semanticSources(dir,root,base){
 const file=require('../original-text.cjs').ADAPTERS.system4.locate(dir,base)?.target;
 return file?[file]:[];
}
function semanticScenes(dir,root,base){
 const [file]=semanticSources(dir,root,base);
 if(!file)return [];
 try{
  const data=require('../original-text.cjs')._ain.inflateAin(file);
  return scriptScenes(data,path.basename(file));
 }catch{return [];}
}
module.exports={semanticSources,semanticScenes};
