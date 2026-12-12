// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario}=require('./scenario-events.cjs');

// Inspect literal members of monogatari.script and .characters. Skip nested
// expressions as a unit so strings inside callbacks are never script lines.
const commands=new Set(('scene gallery particles preload canvas message video show hide play stop wait jump call end clear pause notify display vibrate next '+
 'center hideall reset return unlock background music sound voice input choice conditional function block dialog save load set image animation transition').split(' '));
function structure(tokens,details=false){
 const stack=[],pairs=new Map(),close={'(':')','[':']','{':'}'};
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i];
  if(typeof t!=='string')continue;
  if(Object.hasOwn(close,t))stack.push(i);
  else if(')]}'.includes(t)){
   const start=stack.pop();
   if(close[tokens[start]]!==t)return null;
   pairs.set(start,i);
  }
 }
 if(details&&stack.length)return null;
 function* members(at){
  const end=pairs.get(at);
  let start=at+1;
  for(let i=start;i<=end;i++){
   if(i===end||tokens[i]===','){
    if(start<i)yield [start,i];
    start=i+1;
   }else if(pairs.has(i))i=pairs.get(i);
  }
 }
 function object(at){
  const fields=new Map();
  if(tokens[at]!=='{')return fields;
  for(const [start,end] of members(at)){
   if(details){
    // Shorthand methods such as Clickable() { ... } are opaque guards too.
    const prop=tokens[start]==='async'?start+1:start;
    const body=pairs.get(prop+1)+1;
    if(tokens[prop+1]==='('&&tokens[body]==='{'&&pairs.get(body)===end-1){
     fields.set(tokens[prop].text??tokens[prop],null);
     continue;
    }
   }
   if(tokens[start+1]!==':')continue;
   const k=tokens[start],v=start+2;
   if((pairs.get(v)??v)+1===end)fields.set(k.text??k,v);
   // An opaque Condition/Clickable still limits this option. Never look
   // inside a callback for a value, a jump target or another statement.
   else if(details)fields.set(k.text??k,null);
  }
  return fields;
 }
 function literal(i){
  const text=tokens[i]?.text;
  if(details&&text?.includes('${'))return;
  return text;
 }
 return {pairs,members,object,literal};
}
function models(tokens,name){
 const tree=structure(tokens);
 if(!tree)return [];
 const {pairs,members,object,literal}=tree;
 const actors=new Map(),scripts=[];
 for(let i=0;i<tokens.length;i++){
  if(tokens[i]!=='monogatari'||tokens[i+1]!=='.'||tokens[i+3]!=='('||tokens[i+4]!=='{')continue;
  if(tokens[i+2]==='characters'){
   for(const [key,v] of object(i+4))actors.set(key,literal(object(v).get('name'))||key);
  }else if(tokens[i+2]==='script')scripts.push(i+4);
  i=pairs.get(i+3)??i;
 }
 const result=[];
 for(const script of scripts)for(const [label,at] of object(script)){
  if(tokens[at]!=='[')continue;
  const scene=scenario(name+'/'+label);
  function say(pos,raw){
   if(!raw)return;
   const [head]=raw.trim().split(/\s+/,1);
   if(commands.has(head.toLowerCase()))return;
   const m=/^(\S+)\s+([\s\S]+)$/.exec(raw);
   const actor=m&&actors.has(m[1])?m[1]:null;
   const window=m&&/^(?:centered|nvl)$/i.test(m[1])?m[1].toLowerCase():null;
   scene.message(pos,actor||window?m[2]:raw,actor?actors.get(actor):'',null,
    {...(actor&&{speakerId:actor}),...(window&&{window:{type:window}})});
  }
  for(const [pos,end] of members(at)){
   if(end===pos+1)say(pos,literal(pos));
   if(pairs.get(pos)!==end-1)continue;
   const choices=object(object(pos).get('Choice'));
   say(pos,literal(choices.get('Dialog')));
   const options=[];
   for(const [key,value] of choices){
    if(key==='Dialog')continue;
    const item=object(value),text=literal(item.get('Text'));
    const jump=/^jump\s+(\S+)$/.exec(literal(item.get('Do'))||'');
    if(text)options.push({text,target:jump?.[1]});
   }
   scene.select(pos,options);
  }
  const {model}=scene.result();
  if(model.records.length)result.push(model);
 }
 return result;
}
module.exports={models,structure,commands};
