// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// SC3 expressions are priority-tagged tokens with a single terminator.
// A zero in the value or priority byte is not the terminator. Only two
// shapes convey known facts here: an immediate or ScrWork[immediate].
// Signed widths differ from the older paired index's clip lookup.
function expression(b,at,end){
 const tokens=[];
 for(let n=0;n<256&&at<end;n++){
  const op=b[at++];
  if(op===0){
   const result={end:at};
   if(tokens.length===1)result.value=tokens[0].value;
   if(tokens.length===2&&tokens[0].op===0x28)result.slot=tokens[1].value;
   return result;
  }
  if(op<128){
   tokens.push({op});at++;
   continue;
  }
  const extra=[0,1,2,4][op>>5&3];
  if(at+extra>=end)return null;
  let value=op&31;
  if(op&16)value-=32;
  if(extra===1)value=(value<<8)|b[at];
  if(extra===2)value=(value<<16)|b.readUInt16LE(at);
  if(extra===4)value=b.readInt32LE(at);
  at+=extra+1;
  tokens.push({value});
 }
 return null;
}

// Formatting applies to visible UTF-16 offsets. Keep the palette and size
// operands in their own units: both the color table and the font multiplier
// depend on the release. Never pass this text through a Unity tag parser.
function spanWriter(){
 const row={text:''},styles=new Map();
 function set(type,value){
  const prev=styles.get(type);
  if(prev&&prev.start<row.text.length){
   (row.effects??=[]).push({...prev,end:row.text.length});
  }
  if(value==null)styles.delete(type);
  else styles.set(type,{type,value:String(value),start:row.text.length});
 }
 function cue(type,extra){
  (row.controls??=[]).push({type,at:row.text.length,...extra});
 }
 function finish(){
  for(const type of styles.keys())set(type);
  // Boundary linefeeds must not offset ruby or pollute the hook key.
  const left=row.text.match(/^\n*/)[0].length,raw=row.text;
  row.text=raw.replace(/^\n+|\n+$/g,'');
  const offset=i=>Math.min(row.text.length,Math.max(0,i-left));
  for(const spans of [row.effects,row.readings]){
   if(!spans)continue;
   for(const s of spans){s.start=offset(s.start);s.end=offset(s.end);}
  }
  for(const c of row.controls||[])c.at=offset(c.at);
  if(row.effects)row.effects=row.effects.filter(s=>s.end>s.start);
  if(left||raw.endsWith('\n')){
   const breaks=[];
   for(let i=0;i<left;i++)breaks.push({type:'break',at:0});
   row.controls=[...breaks,...(row.controls||[])];
   for(let i=left+row.text.length;i<raw.length;i++)cue('break');
  }
  return row;
 }
 return {row,set,cue,finish};
}

function readString(b,at,end,cs){
 const body=spanWriter(),name=spanWriter();
 let current=body,ruby,advance,hasName=false;
 while(at<end){
  const code=b[at++];
  if(code===0xff){
   if(ruby||current===name)return null;
   return {body:body.finish(),plate:name.finish(),advance};
  }
  if(code>=128){
   if(at>=end)return null;
   const glyph=cs[((code&127)<<8)|b[at++]];
   if(!glyph||glyph==='\ufffd')return null;
   if(ruby?.reading!=null)ruby.reading+=glyph;
   else current.row.text+=glyph;
   continue;
  }
  if(code===1||code===2){
   if(ruby||code===1&&hasName)return null;
   if(code===1){current=name;hasName=true;}else current=body;
  }else if(code===0||code===0x1f){
   if(ruby)return null;
   current.row.text+='\n';
  }else if(code===9){
   if(ruby)return null;
   ruby={start:current.row.text.length};
  }else if(code===10){
   if(!ruby||ruby.reading!=null)return null;
   ruby.reading='';
  }else if(code===0x1e){
   if(!ruby)return null;
   ruby.perCharacter=true;
  }else if(code===11){
   if(!ruby)return null;
   const row=current.row,base=row.text.slice(ruby.start);
   if(base&&ruby.reading){
    (row.ruby??=[]).push([base,ruby.reading]);
    (row.readings??=[]).push({...ruby,end:row.text.length});
   }
   ruby=null;
  }else if(code===4||code===0x15){
   const expr=expression(b,at,end);
   if(!expr)return null;
   at=expr.end;
   if(code===4)current.set('palette',expr.value>=0?expr.value:null);
   else current.cue('expression',expr.slot>=0?{ref:'ScrWork['+expr.slot+']'}:{});
  }else if([0x0c,0x11,0x12,0x13,0x16].includes(code)){
   if(at+2>end)return null;
   const value=b.readUInt16BE(at);at+=2;
   if(code===0x0c)current.set('sizeRatio',value);
   else current.cue(({17:'marginTop',18:'marginLeft',19:'hardcoded',22:'unlockTip'})[code],{value});
  }else if(code===0x0e)current.cue('parallel');
  else if(code===0x0f)current.row.align='center';
  else if([3,5,8,0x18,0x19,0x1a].includes(code)){
   advance=code;
   if(code===0x19||code===0x1a)current.cue('auto',{syncVoice:code===0x19});
   else current.cue('present',{value:code});
  }else return null; // Unknown widths cannot safely be skipped.
 }
 return null;
}
module.exports={readString,expression};
