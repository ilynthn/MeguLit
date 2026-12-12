// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// 07th-Mod uses different operation tables across chapters. In particular
// operation 132 is a sprite command in chapter 4. The voice path is only
// valid with the complete typed signature and matching OutputLine layout.
function voice(buf,offset,limit,opcode,readLiteral,builder){
 const cursor={offset:offset+4};
 function integer(){
  const pos=cursor.offset;
  if(pos+6>limit||buf.readUInt16LE(pos)!==2)throw Error('MGSC_INTEGER');
  cursor.offset+=6;return buf.readInt32LE(pos+2);
 }
 try{
  const channel=integer(),actor=integer(),file=readLiteral(buf,cursor,limit),volume=integer();
  const p=cursor.offset;
  if(p+3>limit||buf.readUInt16LE(p)!==4||buf[p+2]>1||
     (p+3!==limit&&(p+9!==limit||buf.readUInt16LE(p+3)!==1)))return builder.clearVoice();
  builder.voice(channel,actor,file,volume,!!buf[p+2],opcode===132?16:17);
 }catch{builder.clearVoice();}
}

// Buriko equality with LoadValueFromLocalWork(SelectResult) and a literal
// integer. Its false destination is a bytecode offset, not a line number.
const resultHead=Buffer.from('0300080000000600010005000c53656c656374526573756c740200ffffffff000200','hex');
function sectionTargets(buf,start,ordered,i,count,select,readLiteral){
 const targets=[];
 const at=k=>k<ordered.length?start+ordered[k]:buf.length;
 function op(k){
  const p=at(k);
  if(p+4<=at(k+1)&&buf.readUInt16LE(p)===2)return buf.readUInt16LE(p+2);
 }
 // hima_tips_09 hides the sprite before consulting SelectResult.
 if(select===25&&op(i)===58&&at(i+1)-at(i)===52)i++;
 for(let n=0;n<count&&i<ordered.length;n++){
  const p=at(i),args=p+resultHead.length;
  if(args+8>at(i+1)||!buf.subarray(p,args).equals(resultHead))break;
  const index=buf.readInt32LE(args),end=start+buf.readUInt32LE(args+4);
  if(index<0||index>=count||end<at(i+1)||end>buf.length)break;
  let target,valid=true;
  for(i++;i<ordered.length&&at(i)<end;i++){
   const opcode=op(i);
   if(opcode===3)continue; // SetGlobalFlag
   if((opcode!==8&&opcode!==9)||target!==undefined){valid=false;continue;}
   const cursor={offset:at(i)+4};
   try{target=readLiteral(buf,cursor,Math.min(end,at(i+1)));}
   catch{valid=false;continue;}
   if(cursor.offset!==end&&!(cursor.offset+6===end&&buf.readUInt16LE(cursor.offset)===6&&
        start+buf.readUInt32LE(cursor.offset+2)===end))valid=false;
  }
  // The source line marker occupies the six bytes before a table entry.
  if(at(i)!==end&&at(i)-6!==end)break;
  if(valid&&target)targets[index]=target;
 }
 return targets;
}
module.exports={voice,sectionTargets};
