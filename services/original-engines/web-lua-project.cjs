// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {tokens}=require('./lua-event-tokens.cjs');
const utf8=new TextDecoder('utf-8',{fatal:true});
function source(e,limit=2<<20){
 if(!e||!e.size||e.size>limit)return '';
 try{
  const buf=e.head(e.size+1);
  if(buf.length!==e.size||buf.includes(0))return '';
  return utf8.decode(buf);
 }catch{return '';}
}
function project(entries,pattern,select,read){
 function files(dir){
  const all=entries(dir,true,true).filter(e=>pattern.test(e.name)&&!/(?:^|\/)(?:\.\.?|saves?|savedata|users?|logs?|node_modules)(?:\/|$)/i.test(e.name));
  if(all.length>2048||all.reduce((n,e)=>n+e.size,0)>48<<20)return [];
  return select(all);
 }
 return {
  semanticSources:dir=>[...new Set(files(dir).map(e=>e.from||e.name))],
  semanticScenes:dir=>read(files(dir)),
 };
}
const id=s=>typeof s==='string'&&/^[A-Za-z_]\w*$/.test(s);
const pairs=new Map([['(',')'],['{','}'],['[',']'],['function','end'],['if','end'],['do','end'],['repeat','until']]);
const close=new Set(pairs.values());

// Bind a local require to the corresponding module. Only inspect direct
// calls on that binding; comments, strings and nested tables are inert.
function program(raw,library){
 if(!raw.includes('require'))return;
 const t=tokens(raw),end=new Map(),stack=[];
 if(t.length>250000)return;
 for(let i=0;i<t.length;i++){
  const token=t[i];
  if(pairs.has(token))stack.push(i);
  else if(close.has(token)){
   const from=stack.pop();
   if(!Number.isInteger(from)||pairs.get(t[from])!==token)return;
   end.set(from,i+1);
  }
  if(stack.length>128)return;
 }
 if(stack.length)return;

 // Do not infer an SDK binding from a user-defined require function.
 if(t.some((v,i)=>v==='require'&&(t[i-1]==='function'||t[i-1]==='local'||t[i+1]==='='&&t[i+2]!=='=')))return;
 function parts(start){
  const stop=end.get(start)-1;
  const out=[];
  let pos=start+1;
  for(let i=pos;i<stop;i=end.get(i)??i+1){
   if(t[i]===','||t[i]===';'){out.push([pos,i]);pos=i+1;}
  }
  if(pos<stop)out.push([pos,stop]);
  return out;
 }
 function literal(range){
  if(range&&range[1]===range[0]+1)return t[range[0]]?.text;
 }
 function table(range){
  if(range&&t[range[0]]==='{'&&end.get(range[0])===range[1])return parts(range[0]);
 }
 const calls=[],bindings=new Set(),functions=new Map(),scopes=[];
 let conditional=0,owner='';
 for(let i=0;i<t.length;i++){
  while(scopes.length&&i>=scopes.at(-1).until){
   const previous=scopes.pop();
   conditional=previous.conditional;owner=previous.owner;
   for(const name of previous.restore)bindings.add(name);
   for(const name of previous.remove)bindings.delete(name);
  }
  const token=t[i],scope=scopes.at(-1);
  if(token==='function'||token==='do'||token==='if'||token==='repeat'){
   const next={until:end.get(i),restore:new Set(),remove:new Set(),conditional,owner};
   scopes.push(next);
   if(token!=='function'){conditional++;continue;}
   let j=i+1;
   if(id(t[j])){
    j++;
    while((t[j]==='.'||t[j]===':')&&id(t[j+1]))j+=2;
   }
   const label=t.slice(i+1,j).join('');
   owner=label||null;
   if(!label||t[j]!=='(')continue;
   functions.set(label,functions.has(label)?null:i);
   for(const [param] of parts(j))if(bindings.delete(t[param]))next.restore.add(t[param]);
   continue;
  }
  if(!id(token)||t[i-1]==='.'||t[i-1]===':'||t[i-1]==='function')continue;
  if(t[i-1]==='local'&&t[i+1]!=='='&&bindings.delete(token))scope?.restore.add(token);
  if(t[i+1]==='='&&t[i+2]!=='='){
   const imported=t[i+2]==='require'&&(t[i+3]?.text??(t[i+3]==='('?literal([i+4,end.get(i+3)-1]):undefined));
   const after=t[i+3]==='('?end.get(i+3):i+4;
   const used=imported&&library.test(imported)&&!['.',':','[','(','or','and'].includes(t[after]);
   if(t[i-1]==='local'&&scope){
    if(bindings.has(token))scope.restore.add(token);
    else scope.remove.add(token);
   }
   if(used)bindings.add(token);
   else bindings.delete(token);
   continue;
  }
  if(!bindings.has(token)||t[i+1]!=='.'||!id(t[i+2])||owner===null)continue;
  const verb=t[i+2],at=i+3;
  if(t[at]==='(')calls.push({verb,at:i,owner,conditional:!!conditional,args:parts(at)});
  else if(t[at]==='='&&t[at+1]!=='=')calls.push({verb,at:i,owner,conditional:!!conditional,value:at+1});
 }
 return {calls,t,end,functions,parts,literal,table};
}
module.exports={source,project,program,id};
