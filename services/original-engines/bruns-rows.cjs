// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');
const sjis=new TextDecoder('shift_jis',{fatal:true});

// Tokenize the BSO forms before looking for calls. A send-string spelling
// in a comment, quoted list or another command's string is not executable.
function forms(source){
 const result=[];
 let p=0,total=0;
 function space(){
  while(p<source.length){
   if(source.startsWith('#|',p)){
    const end=source.indexOf('|#',p+2);
    if(end<0)throw Error('BSO_COMMENT');
    p=end+2;
   }else if(source[p]===';'){
    while(p<source.length&&!/[\r\n]/.test(source[p]))p++;
   }else if(/\s/.test(source[p]))p++;
   else break;
  }
 }
 function read(depth){
  if(depth>96||p>=source.length||++total>600000)throw Error('BSO_FORM');
  const at=p,c=source[p++];
  if(c==='('){
   const args=[];
   space();
   while(source[p]!==')'){
    if(args.length>=65536)throw Error('BSO_FORM');
    args.push(read(depth+1));space();
   }
   p++;return {at,args};
  }
  if(c==="'"||c==='`'){space();read(depth+1);return {};}
  if(c===')')throw Error('BSO_FORM');
  if(c==='"'){
   let literal='';
   while(p<source.length){
    let ch=source[p++];
    if(ch==='"')return {literal};
    if(ch==='\\'){
     const next=source[p++];
     if(next!=='"'&&next!=='\\')literal+='\\';
     ch=next;
    }
    literal+=ch;
   }
   throw Error('BSO_STRING');
  }
  while(p<source.length&&!/[\s();'"]/.test(source[p]))p++;
  return {symbol:source.slice(at,p)};
 }
 space();
 while(p<source.length){
  if(result.length>=200000)throw Error('BSO_FORM');
  const node=read(0);
  if(node.args)result.push(node);
  space();
 }
 return result;
}

function append(body,literal){
 let p=0;
 for(const m of literal.matchAll(/\$[a-zA-Z]/g)){
  body.append(literal.slice(p,m.index));
  if(m[0]==='$N')body.control('break');
  else body.control('unknown',{code:m[0]});
  p=m.index+2;
 }
 body.append(literal.slice(p));
}

function parse(data,name){
 const source=sjis.decode(data);
 if(source.includes('\0'))return null;
 const model={name,records:[],choices:[]};
 let pending,last,clear=false;
 function flush(){
  if(!pending)return;
  const {speaker,body,at}=pending;
  pending=null;
  if(!body.text.trim())return;
  const fields=body.done();
  if(speaker){
   add(model,at+'.name','speaker-name','',{text:speaker});
   fields.speaker=speaker;
  }
  last=add(model,at,speaker?'dialogue':'narration','',fields);
 }
 for(const {at,args} of forms(source)){
  const [op,value,number]=args;
  if(op?.symbol!=='a3:send-string'||!value||args.length>3||
     number&&!/^(?:n|\d+)$/.test(number.symbol||'')){
   flush();last=null;continue;
  }
  if(value.literal!==undefined){
   const mark=/^\[\$[A-Z]([^\]$]+)\$K\]/.exec(value.literal);
   if(mark)flush();
   if(!pending){
    pending={at,speaker:mark?.[1],body:phrase()};
    if(clear)pending.body.control('clear');
    clear=false;
   }
   append(pending.body,value.literal.slice(mark?.[0].length||0));
  }else if(value.symbol==='wait-w'||value.symbol==='clear'){
   flush();
   const type=value.symbol==='wait-w'?'wait':'clear';
   if(last)(last.controls??=[]).push({at:last.text.length,type});
   else if(type==='clear')clear=true;
   if(type==='clear')last=null;
  }else{
   flush();last=null;
  }
 }
 flush();
 return model;
}
module.exports={parse};
