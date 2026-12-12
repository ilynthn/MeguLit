// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {tokens,literalArgs}=require('./lua-event-tokens.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// Split only fields of this Lua table. Delimiters in a handler or nested
// table belong to that value; an arbitrary expression is never executed.
function table(t,start){
 if(t[start]!=='{')return;
 const fields=new Map(),items=[];
 let i=start+1;
 while(i<t.length){
  if(t[i]==='}')return {fields,items,end:i+1};
  if(t[i]===','||t[i]===';'){i++;continue;}
  let key;
  if(typeof t[i]==='string'&&t[i+1]==='='){key=t[i];i+=2;}
  const pos=i;
  let depth=0;
  for(;i<t.length;i++){
   const token=t[i];
   if(!depth&&(token===','||token===';'||token==='}'))break;
   if(['{','(','[','function','if','for','while','repeat'].includes(token))depth++;
   else if(['}',')',']','end','until'].includes(token))depth--;
   if(depth<0)return;
  }
  if(i===pos)return;
  const value={pos,end:i,...(i===pos+1&&t[pos]?.text!=null&&{text:t[pos].text})};
  if(key)fields.set(key,value);
  else items.push(value);
 }
}
function call(t,i){
 if(t[i-1]==='.'||t[i-1]===':')return;
 if(t[i+1]?.text!=null)return t[i+1].text;
 const args=literalArgs(t,i+1)?.args;
 if(args?.length===1&&typeof args[0]==='string')return args[0];
}
function parse(source,name){
 const model={name,records:[],choices:[]},t=tokens(source);
 const blocks=new Map(),tags=new Map();
 let after=-1;
 function blockAt(pos){
  if(t[pos]!=='{')return;
  if(!blocks.has(pos))blocks.set(pos,table(t,pos));
  return blocks.get(pos);
 }
 function header(block){
  const flag=t[block.items[0]?.pos];
  const first=flag==='true'||flag==='false'?1:0;
  const tag=block.items[first]?.text;
  const tagged=tag?.startsWith('#');
  return {tag:tagged?tag:null,at:first+Number(!!tagged),
   conditional:flag==='false'||block.fields.has('cond')||t[block.fields.get('hidden')?.pos]==='true'};
 }
 function index(block,depth){
  if(!block||depth>32)return;
  const {tag}=header(block);
  if(tag)tags.set(tag,tags.has(tag)?null:block);
  for(const item of block.items)index(blockAt(item.pos),depth+1);
 }
 function emit(pos,raw,kind='unknown',fields={}){
  // {object|caption} renders the caption. The object's name is an action
  // lookup key, not a character name or a dialogue destination.
  const text=raw.replace(/\{[^{}|]*\|([^{}]*)\}/g,'$1').replace(/\{([^{}]*)\}/g,'$1').replace(/\^/g,'\n').trim();
  if(!text)return;
  const row=add(model,pos,kind,'',{text,...(kind==='unknown'&&{role:'body'}),...fields});
  if(kind==='unknown')after=row.index;
  return row;
 }
 function handler(value,conditional){
  if(!value)return;
  const flags=conditional?{conditional:true}:{};
  if(value.text!=null){emit(value.pos,value.text,'unknown',flags);return;}
  if(t[value.pos]!=='function')return;
  for(let i=value.pos+1;i<value.end;i++){
   if(['p','pn','pr'].includes(t[i])){
    const text=call(t,i);
    if(text)emit(i,text,'unknown',flags);
   }else if(t[i]==='return'&&t[i+1]?.text&&[';','end'].includes(t[i+2]))emit(i,t[i+1].text,'unknown',flags);
  }
 }
 function group(list,depth){
  if(!list||depth>32)return;
  const children=[],rows=[];
  for(const item of list.items){
   const entry=blockAt(item.pos);
   const alias=entry?.fields.get('alias')?.text;
   const sub=alias?tags.get(alias):entry;
   if(!sub)continue;
   const {at,conditional}=header(sub);
   const prompt=sub.items[at],reply=sub.items[at+1];
   if(!prompt?.text)continue;
   let target=sub.fields.get('next')?.text;
   if(!target&&reply&&t[reply.pos]==='function'){
    for(let i=reply.pos+1;i<reply.end;i++){
     if(['if','while','for'].includes(t[i]))break;
     if(['push','walk','walkin','reset'].includes(t[i])){target=call(t,i);break;}
    }
   }
   const row=emit(alias?item.pos:prompt.pos,prompt.text,'choice',{...(target&&{target}),...(conditional&&{conditional:true})});
   if(row)rows.push(row);
   // An alias presents the original option in another list. Its reaction
   // and child lists are already indexed with the original definition.
   if(!alias)children.push({reply,sub});
  }
  addGroup(model,after,rows);
  for(const {reply,sub} of children){
   after=-1;
   handler(reply,true);
   group(sub,depth+1);
  }
 }
 for(let i=0;i<t.length;i++){
  if(['p','pn','pr'].includes(t[i])){
   const text=call(t,i);if(text)emit(i,text);
   continue;
  }
  if(!['room','dlg','obj'].includes(t[i])||t[i-1]==='.'||t[i-1]===':')continue;
  const block=blockAt(i+1);
  if(!block)continue;
  after=-1;
  const title=block.fields.get('title');
  if(title?.text)emit(title.pos,title.text,'title');
  for(const key of ['enter','dsc','decor','act']){
   handler(block.fields.get(key),key==='act');
  }
  if(t[i]==='dlg'){
   const roots=[],phr=blockAt(block.fields.get('phr')?.pos);
   if(phr)roots.push(phr);
   for(const key of ['obj','with']){
    const list=blockAt(block.fields.get(key)?.pos);
    for(const item of list?.items||[]){const root=blockAt(item.pos);if(root)roots.push(root);}
   }
   tags.clear();
   for(const root of roots)index(root,0);
   for(const [j,root] of roots.entries()){
    if(j)after=-1;
    const head=root.items[header(root).at];
    if(head?.text)handler(head,j>0);
    group(root,0);
   }
  }
  i=block.end-1;
 }
 return model;
}
module.exports={parse};
