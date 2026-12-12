// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const modes=['Line_Normal','Line_Continue','Line_WaitForInput','Line_ContinueAfterTyping'];
// GetGlobalFlag(GLinemodeSp) is a runtime mode. Do not substitute a wait
// or a continuation merely because a neighbouring line used one.
const globalMode=Buffer.from('0600050005000b474c696e656d6f646553700200ffffffff00','hex');
function mode(buf,cursor,limit){
 const p=cursor.offset;
 if(p+6<=limit&&buf.readUInt16LE(p)===2){
  cursor.offset+=6;
  return modes[buf.readInt32LE(p+2)];
 }
 if(p+globalMode.length<=limit&&buf.subarray(p,p+globalMode.length).equals(globalMode)){
  cursor.offset+=globalMode.length;
  return 'GetGlobalFlag(GLinemodeSp)';
 }
}

// A script can set message state before its first line. A four-operand
// bilingual call followed by its mode distinguishes OutputLine 17 from
// the older three-operand OutputLineAll 17.
function layout(buf,start,ordered,readLiteral){
 for(let i=0;i<ordered.length;i++){
  const p=start+ordered[i],limit=i+1<ordered.length?start+ordered[i+1]:buf.length;
  if(p+4>limit||buf.readUInt16LE(p)!==2)continue;
  const opcode=buf.readUInt16LE(p+2);
  if(opcode!==16&&opcode!==17)continue;
  const cursor={offset:p+4};
  try{
   for(let j=0;j<4;j++)readLiteral(buf,cursor,limit,true);
   if(mode(buf,cursor,limit))return opcode;
  }catch{}
 }
}

// The compiler may append a jump and the next source-line marker to an
// operation's operands. A similarly numbered call taking arguments is
// not a zero-argument ClearMessage or DisableWindow.
function tail(buf,p,limit){
 for(;p+6<=limit;p+=6)if(![1,6].includes(buf.readUInt16LE(p)))return false;
 return p===limit;
}
const nvlHead=Buffer.from('03000800000006000500050008474144564d6f64650200ffffffff00020000000000','hex');
const jpHead=Buffer.from('03000800000006000500050009474c616e67756167650200ffffffff00020000000000','hex');
// The condition is followed by its false offset, then the source marker.
// Only the immediately guarded, literal NVL drawing point has known units.
function guard(buf,offset,limit,start){
 if(limit-offset<14||buf.readUInt16LE(limit-6)!==1)return;
 const end=start+buf.readUInt32LE(limit-10);
 if(end<limit||end>buf.length)return;
 const nvl=offset+nvlHead.length+10===limit&&buf.subarray(offset,limit-10).equals(nvlHead);
 const japanese=offset+jpHead.length+10===limit&&buf.subarray(offset,limit-10).equals(jpHead);
 const noElse=japanese&&buf.readUInt16LE(end-6)===6&&start+buf.readUInt32LE(end-4)===end;
 return {end,nvl:nvl?limit:0,japanese,noElse};
}
function message(buf,offset,limit,opcode,output,readLiteral,guard){
 if(!output)return;
 const cursor={offset:offset+4};
 if(opcode===output+1){
  try{
   const who=readLiteral(buf,cursor,limit,true),text=readLiteral(buf,cursor,limit,true).replace(/\\n/g,'\n');
   const value=mode(buf,cursor,limit);
   if(value&&tail(buf,cursor.offset,limit))return {command:'OutputLineAll',who,text,mode:value};
  }catch{}
  return;
 }
 const point=guard?.nvl===offset&&(output===16?opcode===81:[84,87,88].includes(opcode));
 const speed=opcode===output+4,color=output===17&&opcode===26;
 if(point||speed||color){
  const args=[];
  const command=point?'SetDrawingPointOfMessage':speed?'SetSpeedOfMessage':'SetColorOfMessage';
  let p=cursor.offset;
  if(!point){
   if(p+3>limit||buf.readUInt16LE(p)!==4||buf[p+2]>1)return;
   args.push(buf[p+2]?'TRUE':'FALSE');
   p+=3;
  }
  for(let n=point?2:speed?1:3;n;n--){
   // A dynamic override invalidates the previous literal value.
   if(p+6>limit||buf.readUInt16LE(p)!==2)return point?undefined:{command,args:[]};
   args.push(buf.readInt32LE(p+2));p+=6;
  }
  if(!tail(buf,p,limit))return;
  return {command,args,conditional:point?'GetGlobalFlag(GADVMode)==0':offset<guard?.end};
 }
 if(![output+2,output+5,output+6].includes(opcode)||!tail(buf,cursor.offset,limit))return;
 if(opcode===output+2)return {command:'ClearMessage'};
 if(opcode===output+5)return {command:'DisableWindow'};
 if(output===17&&opcode===23)return {command:'DisplayWindow'};
}

// 07th-Mod uses different operation tables across chapters. In particular
// operation 132 is a sprite command in chapter 4. The voice path is only
// valid with the complete typed signature and matching OutputLine layout.
// Verified against paired Update / CompiledUpdateScripts for chapters
// 1, 2–3, 4, 5, 6, 7, 8, Rei and Hou+ respectively.
const voiceLayout=new Map([[130,16],[132,16],[133,17],[135,17],[139,17],[144,17],[149,17],[151,17],[171,17]]);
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
  builder.voice(channel,actor,file,volume,!!buf[p+2],voiceLayout.get(opcode));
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
 // hima_tips_09 and Rei's flow use different FadeBustshot opcodes.
 // Check all eight operands so a similarly sized unrelated call cannot
 // make an older choice consume a later result test.
 if((select===25&&op(i)===58)||(select===28&&op(i)===62)){
  let pos=at(i)+4;
  for(const type of [2,4,2,2,2,2,2,4]){
   const size=type===4?3:6;
   if(pos+size>at(i+1)||buf.readUInt16LE(pos)!==type||type===4&&buf[pos+2]>1)return targets;
   pos+=size;
  }
  if(pos+6!==at(i+1)||buf.readUInt16LE(pos)!==1)return targets;
  i++;
  const empty=code=>op(i)===code&&at(i+1)-at(i)===10&&buf.readUInt16LE(at(i)+4)===1;
  if(select===28&&empty(22)){ // DisableWindow
   i++;
   if(empty(144)){ // ModDisableNVLModeInADVMode and DrawScene
    i++;
    if(op(i)!==55)return targets;
    const cursor={offset:at(i)+4};
    try{if(!readLiteral(buf,cursor,at(i+1)))return targets;}catch{return targets;}
    if(cursor.offset+12!==at(i+1)||buf.readUInt16LE(cursor.offset)!==2||buf.readUInt16LE(cursor.offset+6)!==1)return targets;
    i++;
   }
  }
 }
 for(let n=0;n<count&&i<ordered.length;n++){
  const p=at(i),args=p+resultHead.length;
  if(args+8>at(i+1)||!buf.subarray(p,args).equals(resultHead))break;
  const index=buf.readInt32LE(args),end=start+buf.readUInt32LE(args+4);
  if(index<0||index>=count||end<at(i+1)||end>buf.length)break;
  let target,valid=true,elseEnd;
  for(i++;i<ordered.length&&at(i)<end;i++){
   const opcode=op(i);
   if(opcode===3)continue; // SetGlobalFlag
   if((opcode!==8&&opcode!==9)||target!==undefined){valid=false;continue;}
   const cursor={offset:at(i)+4};
   try{target=readLiteral(buf,cursor,Math.min(end,at(i+1)));}
   catch{valid=false;continue;}
   if(cursor.offset===end)continue;
   if(cursor.offset+6!==end||end>at(i+1)||buf.readUInt16LE(cursor.offset)!==6){valid=false;continue;}
   const skip=start+buf.readUInt32LE(cursor.offset+2);
   if(count===2&&skip>end&&skip<=buf.length)elseEnd=skip;
   else if(skip!==end)valid=false;
  }
  // The source line marker occupies the six bytes before a table entry.
  if(at(i)!==end&&at(i)-6!==end)break;
  // An if/else has two distinct offsets: false enters the second arm,
  // while the jump after the true arm skips that exact second call.
  if(elseEnd){
   if(!valid||!target||![8,9].includes(op(i))||elseEnd>at(i+1)||elseEnd<at(i)+4)break;
   const cursor={offset:at(i)+4};
   let other;
   try{other=readLiteral(buf,cursor,elseEnd);}catch{break;}
   if(!other||cursor.offset!==elseEnd||!tail(buf,elseEnd,at(i+1)))break;
   targets[1-index]=other;
  }
  if(valid&&target)targets[index]=target;
  if(elseEnd)break;
 }
 return targets;
}
module.exports={layout,mode,message,guard,voiceLayout,voice,sectionTargets};
