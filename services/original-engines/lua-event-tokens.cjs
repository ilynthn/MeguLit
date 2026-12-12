// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Expressions are deliberately not evaluated. A quoted or long string has
// a .text field so its contents cannot act as a Lua name or delimiter.
function tokens(source){
 const out=[];
 let i=0;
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
   if(text!==undefined){out.push({text});continue;}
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
   i++;out.push({text});continue;
  }
  if(/[A-Za-z_]/.test(c)){
   const start=i++;
   while(i<source.length&&/\w/.test(source[i]))i++;
   out.push(source.slice(start,i));continue;
  }
  if(/\d/.test(c)){
   const start=i++;
   while(i<source.length&&/\d/.test(source[i]))i++;
   out.push(Number(source.slice(start,i)));continue;
  }
  i++;out.push(c);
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
