// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// HookBridge removes each expression (a capture would be kept). Use the
// same grammar for the plain index and the instruction's styled caption.
const stripCodes=['<CLT(?:[ =][^<>]*)?>','<PAD=[^<>]*>','<R(?:[ =][^<>]*)?>','%[A-Z][A-Z0-9_]*%'];
const code=new RegExp(stripCodes.join('|'),'g');
const source=raw=>raw.replace(/^\ufeff/,'').replace(/\0.*$/s,'').replace(/\r/g,'');
function bounds(text){
 let left=0,right=text.length;
 while(left<right&&text[left]==='\n')left++;
 while(right>left&&text[right-1]==='\n')right--;
 return [left,right];
}
function plain(raw){
 const text=source(raw).replace(code,'');
 return text.slice(...bounds(text));
}

// CLT selects a palette entry by number (LIN) or key (STX). Button
// icons have a position in the caption but consume no displayed text.
function caption(raw){
 const s=source(raw),effects=[],refs=[],controls=[];
 let text='',pos=0,start=0,key;
 function finish(){
  if(key&&start<text.length)effects.push({type:'palette',value:key,start,end:text.length});
 }
 for(const m of s.matchAll(code)){
  const token=m[0];
  if(token.length>1024||effects.length+refs.length+controls.length>=8192)return;
  text+=s.slice(pos,m.index);pos=m.index+token.length;
  if(token.startsWith('<CLT')){
   finish();start=text.length;key=token.slice(5,-1).trim();
  }else if(token[0]==='%'||token.startsWith('<PAD=')&&token.length>6){
   refs.push({start:text.length,end:text.length,ref:token[0]==='%'?token:token.slice(1,-1)});
  }else controls.push({at:text.length,type:'tag',value:token});
 }
 text+=s.slice(pos);finish();
 // A closing colour tag can follow the final line break. Remove only
 // edge breaks and clip every UTF-16 position to the resulting caption.
 const [left,right]=bounds(text);
 if(left||right!==text.length){
  const offset=i=>Math.max(0,Math.min(i,right)-left);
  for(const item of refs)item.start=item.end=offset(item.start);
  for(const item of controls)item.at=offset(item.at);
  for(const span of effects){span.start=offset(span.start);span.end=offset(span.end);}
  text=text.slice(left,right);
 }
 const visible=effects.filter(e=>e.end>e.start);
 return {text,...(visible.length&&{effects:visible}),...(refs.length&&{refs}),...(controls.length&&{controls})};
}
module.exports={stripCodes,plain,caption};
