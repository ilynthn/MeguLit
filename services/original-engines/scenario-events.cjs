// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');

// The original-text index counts displayed lines. The semantic model also
// counts speaker and option rows, so its "after" must use the record index.
function scenario(name){
 const lines=[],who=[],voices=[],choices=[];
 const model=name?{name,records:[],choices:[]}:null;
 let after=-1;
 function message(pos,text,speaker='',voice=null,fields={}){
  if(!text)return;
  lines.push(text);who.push(speaker);voices.push(voice);
  if(!model)return;
  if(speaker)add(model,pos+'.name','speaker-name',speaker);
  after=add(model,pos,speaker||fields.speakerRef?'dialogue':'narration',text,{
   ...(speaker&&{speaker}),...(voice&&{voice}),...fields,
  }).index;
 }
 function select(pos,options){
  if(!options.length)return;
  choices.push({after:lines.length-1,options:options.map(o=>o.text)});
  if(model)addGroup(model,after,options.map(({text,...fields},i)=>add(model,pos+'.'+i,'choice',text,fields)));
 }
 function result(){
  return {lines,anchors:[],...(who.some(Boolean)&&{who}),...(voices.some(Boolean)&&{voices}),
   ...(choices.length&&{choices}),...(model&&{model})};
 }
 return {message,select,result};
}
module.exports={scenario};
