// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {unityRuby}=require('./semantic-rows.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');

// An explicit character span overrides automatic "name:" recognition.
// Keep the display prefix separate from the authored name attribute.
function character(raw,count){
 const tag=/^\[character\s+name=(?:"([^"]+)"|([^\]\s]+))\s*\]([\s\S]*?)\[\/character\]/.exec(raw);
 if(tag)return {speakerId:tag[1]||tag[2],speaker:tag[3].replace(/:\s*$/,'').trim(),body:raw.slice(tag[0].length)};
 const variable=/^\{(?:\$([\p{L}_][\p{L}\p{N}_]*)|(\d+))\}:\s*/u.exec(raw);
 if(variable&&(variable[1]||+variable[2]<count))return {speakerRef:variable[1]||variable[2],body:raw.slice(variable[0].length)};
 const name=/^([^:\\\n<>{}\[\]]+):\s*/.exec(raw);
 if(name&&!/^(?:https?|ftp)$/i.test(name[1]))return {speaker:name[1].trim(),body:raw.slice(name[0].length)};
 return {body:raw};
}

// Runtime substitutions are positional in compiled programs. A literal
// "{0}" is untouched when the instruction declares zero substitutions.
function line(raw,count=0){
 const {body,...fields}=character(raw.trim(),count);
 const source=body.trim().replace(/<br\s*\/?>|｜|\\n/gi,'\n');
 let pos=0,text='',offset=0;
 function append(s){
  text+=s;
  offset+=s.includes('<')?stripRichText(s.replace(unityRuby,'$3')).length:s.length;
 }
 // Emit TMP pages in the same pass as Yarn pauses. Supplying a controls
 // array to add() would otherwise overwrite all the pages on this line.
 const tokens=/\\([:\[\]{}#\\<>/])|\[nomarkup\]([\s\S]*?)\[\/nomarkup\]|\[(\/?[biu])\]|\[(br|pause)(?:=(\d+(?:\.\d+)?))?\s*\/\]|\{(?:\$([\p{L}_][\p{L}\p{N}_]*)|(\d+))\}|(<page\s*\/?>)|<noparse>[\s\S]*?<\/noparse>/giu;
 for(const m of source.matchAll(tokens)){
  append(source.slice(pos,m.index));
  pos=m.index+m[0].length;
  if(m[1])append(m[1]);
  else if(m[2]!=null)append(m[2]);
  else if(m[3])text+='<'+m[3]+'>';
  else if(m[4]?.toLowerCase()==='br')append('\n');
  else if(m[4])(fields.controls??=[]).push({at:offset,type:'pause',...(m[5]&&{value:m[5]})});
  else if(m[8])(fields.controls??=[]).push({at:offset,type:'page'});
  else if(m[6]||+m[7]<count){
   for(let i=(fields.controls?.length||0)-1;i>=0&&fields.controls[i].at===offset;i--)fields.controls[i].beforeRef=true;
   (fields.refs??=[]).push({ref:m[6]||m[7],start:offset,end:offset});
  }else append(m[0]);
 }
 append(source.slice(pos));
 return {text,...fields};
}
module.exports={line};
