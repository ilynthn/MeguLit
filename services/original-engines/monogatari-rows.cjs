// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario}=require('./scenario-events.cjs');

// Inspect literal members of monogatari.script and .characters. Skip nested
// expressions as a unit so strings inside callbacks are never script lines.
function models(tokens,name){
 const stack=[],pairs=new Map(),close={'(':')','[':']','{':'}'};
 for(let i=0;i<tokens.length;i++){
  const t=tokens[i];
  if(typeof t!=='string')continue;
  if(Object.hasOwn(close,t))stack.push(i);
  else if(')]}'.includes(t)){
   const start=stack.pop();
   if(close[tokens[start]]!==t)return [];
   pairs.set(start,i);
  }
 }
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
   if(tokens[start+1]!==':')continue;
   const k=tokens[start],v=start+2;
   if((pairs.get(v)??v)+1===end)fields.set(k.text??k,v);
  }
  return fields;
 }
 const literal=i=>tokens[i]?.text;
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
   if(!raw||/^(?:show|hide|play|stop|wait|jump|call|end|clear|pause|notify|display|vibrate|next)(?:\s|$)/i.test(raw))return;
   const m=/^(\S+)\s+([\s\S]+)$/.exec(raw);
   // Character declarations may live in another asset. In Japanese script
   // strings, retain an explicit actor id if its display name is unavailable.
   const speaker=m&&(actors.get(m[1])||(/^[a-z_][\w-]*$/i.test(m[1])&&
    !/^(?:centered|nvl)$/i.test(m[1])&&/[぀-ヿ㐀-鿿]/.test(m[2])?m[1]:''));
   const text=speaker||(m&&/^(?:centered|nvl)$/.test(m[1]))?m[2]:raw;
   scene.message(pos,text,speaker||'');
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
module.exports={models};
