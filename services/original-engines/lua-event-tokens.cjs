// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Expressions are deliberately not evaluated. A quoted or long string has
// a .text field so its contents cannot act as a Lua name or delimiter.
function tokens(source,{unicode=false,positions}={}){
 const out=[];
 // Some LuaJIT dialects accept CJK identifiers. Leave the legacy lexer
 // unchanged for all readers that do not request this dialect.
 const name=unicode?/[_\p{ID_Start}][_\p{ID_Continue}]*/uy:null;
 let i=0,start;
 function emit(token){
  if(positions)positions.push(start);
  out.push(token);
 }
 function long(){
  if(source[i]!=='[')return;
  const opening=/^\[(=*)\[/.exec(source.slice(i,i+64));
  if(!opening)return;
  const end=']'+opening[1]+']',start=i+opening[0].length;
  const j=source.indexOf(end,start);
  i=j<0?source.length:j+end.length;
  return j<0?null:source.slice(start,j).replace(/^\r?\n/,'');
 }
 while(i<source.length){
  start=i;
  let c=source[i];
  if(/\s/.test(c)){i++;continue;}
  if(source.startsWith('--',i)){
   i+=2;
   if(long()===undefined){const j=source.indexOf('\n',i);i=j<0?source.length:j+1;}
   continue;
  }
  if(c==='['){
   const text=long();
   if(text===null)break;
   if(text!==undefined){emit({text});continue;}
  }
  if(c==='"'||c==="'"){
   const quote=c;
   let text='';
   i++;
   while(i<source.length&&source[i]!==quote){
    c=source[i++];
    if(c==='\n'||c==='\r')return out;
    if(c!=='\\'){text+=c;continue;}
    const decimal=/^\d{1,3}/.exec(source.slice(i,i+3))?.[0];
    if(decimal){text+=String.fromCharCode(+decimal);i+=decimal.length;continue;}
    const escape=source[i++];
    text+=({n:'\n',t:'\t',r:'\r'})[escape]??escape;
   }
   if(i===source.length)break;
   i++;emit({text});continue;
  }
  if(name){
   name.lastIndex=i;
   const match=name.exec(source);
   if(match){emit(match[0]);i=name.lastIndex;continue;}
  }
  if(/[A-Za-z_]/.test(c)){
   i++;
   while(i<source.length&&/\w/.test(source[i]))i++;
   emit(source.slice(start,i));continue;
  }
  if(/\d/.test(c)){
   i++;
   while(i<source.length&&/\d/.test(source[i]))i++;
   emit(Number(source.slice(start,i)));continue;
  }
  i++;emit(c);
 }
 return out;
}
function literalArgs(t,at){
 if(t[at++]!=='(')return;
 const args=[];
 while(at<t.length&&t[at]!==')'){
  const value=t[at++];
  if(typeof value==='number')args.push(value);
  else if(value==='nil')args.push(null);
  else if(typeof value?.text==='string')args.push(value.text);
  else return;
  if(t[at]!==',')break;
  at++;
 }
 if(t[at]===')')return {args,end:at+1};
}
module.exports={tokens,literalArgs};
