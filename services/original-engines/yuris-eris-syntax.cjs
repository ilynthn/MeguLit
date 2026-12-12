// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// ERIS statements are physical lines. A quoted caption can include "//",
// a comma or parentheses. Never evaluate game expressions or expand macros.
function *lines(source) {
 let block=false,pos=0;
 for(const raw of source.split(/\r?\n/)){
  pos++;
  let text='',quoted=false;
  for(let i=0;i<raw.length;i++){
   if(block){
    if(raw.startsWith('*/',i)){block=false;i++;}
    continue;
   }
   if(raw[i]==='"')quoted=!quoted;
   if(!quoted){
    if(raw.startsWith('//',i))break;
    if(raw.startsWith('/*',i)){block=true;i++;continue;}
   }
   text+=raw[i];
  }
  text=text.trim();
  if(text)yield {pos,text};
 }
}
function call(text){
 const match=/^\\([^\s\\(),「」]+)(?:\((.*)\))?$/u.exec(text);
 if(!match)return;
 const [,op,inside]=match;
 if(inside==null||!inside.trim())return {op,args:[]};
 const args=[];
 let quoted=false,depth=0,start=0;
 for(let i=0;i<inside.length;i++){
  const c=inside[i];
  if(c==='"')quoted=!quoted;
  if(quoted)continue;
  if(c==='(')depth++;
  if(c===')'){
   if(!depth)return;
   depth--;
  }
  if(c===','&&!depth){
   args.push(inside.slice(start,i).trim());
   start=i+1;
  }
 }
 if(!depth&&!quoted)return {op,args:[...args,inside.slice(start).trim()]};
}
function literal(value){
 if(value==null)return;
 if(/^"[^"]*"$/.test(value))return value.slice(1,-1);
 if(!/["\\@$(),=\[\]]/.test(value))return value;
}
function integer(value){
 if(/^(?:0x[\da-f]+|\d+)$/i.test(value)&&Number.isSafeInteger(+value))return +value;
}
function rgb(value){
 const n=integer(value);
 if(n<=0xffffff)return '#'+n.toString(16).padStart(6,'0');
}

module.exports={lines,call,literal,integer,rgb};
