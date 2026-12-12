// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Inline commands use offsets in the final UTF-16 text, including embedded
// line breaks. A variable stays zero-width until the live text is matched.
function phrase(){
 let text='';
 const refs=[],controls=[],readings=[],ruby=[],effects=[],colors=[],active=[];
 function close(type){
  const index=active.findLastIndex(e=>e.type===type);
  if(index<0)return;
  const [{start,value}]=active.splice(index,1);
  if(text.length>start){
   if(type==='color')colors.push({start,end:text.length,color:value});
   else effects.push({start,end:text.length,type,value});
  }
  if(type==='color'){
   const previous=active.findLast(e=>e.type==='color');
   if(previous)previous.start=text.length;
  }
 }
 function open(type,value){
  if(type==='color'){
   const previous=active.findLast(e=>e.type==='color');
   if(previous&&text.length>previous.start)colors.push({start:previous.start,end:text.length,color:previous.value});
  }
  active.push({type,value,start:text.length});
 }
 return {
  get text(){return text;},
  append(s){text+=s;},
  open,close,
  set(type,value){close(type);if(value!=null)open(type,value);},
  control(type,fields){controls.push({at:text.length,type,...fields});},
  variable(ref){
   for(let i=controls.length-1;i>=0&&controls[i].at===text.length;i--)controls[i].beforeRef=true;
   refs.push({start:text.length,end:text.length,ref});
  },
  reading(start,reading){
   if(start<0||start>=text.length||!reading)return;
   readings.push({start,end:text.length,reading});
   ruby.push([text.slice(start),reading]);
  },
  done(){
   while(active.length)close(active.at(-1).type);
   return {text,...(refs.length&&{refs}),...(controls.length&&{controls}),...(effects.length&&{effects}),
    ...(colors.length&&{colors}),...(readings.length&&{readings,ruby})};
  },
 };
}
// Space-delimited operands permit the quoted part after a named argument.
function words(s){
 const args=[];
 let current='',quote='',started=false;
 for(const c of s){
  if(quote){if(c===quote)quote='';else current+=c;continue;}
  if(c==='"'||c==="'"&&!started){quote=c;started=true;continue;}
  if(!/\s/.test(c)){current+=c;started=true;continue;}
  if(started)args.push(current);
  current='';started=false;
 }
 if(quote)return [];
 if(started)args.push(current);
 return args;
}
module.exports={phrase,words};
