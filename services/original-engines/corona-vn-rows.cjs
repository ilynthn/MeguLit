// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {source,project,program,id}=require('./web-lua-project.cjs');
const {tokens,literalArgs}=require('./lua-event-tokens.cjs');
const {add}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');

// Corona Visual Novel Engine. A scene passes a numbered line to a
// particular dialogue box. Strings in the localization file are not events.
const match=(t,i,...keys)=>keys.every((key,j)=>t[i+j]===key);
function dictionary(raw){
 const t=tokens(raw),lines=new Map();
 if(t.at(-2)!=='return'||!id(t.at(-1)))return lines;
 for(let i=0;i<t.length;i++){
  if(!match(t,i,t.at(-1),'[')||!Number.isInteger(t[i+2])||!match(t,i+3,']','=')||t[i+5]==='=')continue;
  const key=t[i+2],text=t[i+5]?.text;
  lines.set(key,lines.has(key)||t[i+6]==='.'?undefined:text);
 }
 return lines;
}
function languages(files){
 const t=tokens(source(files.get('scripts/script.lua'))),imports=new Map(),tables=new Map();
 for(let i=0;i<t.length;i++){
  if(id(t[i])&&match(t,i+1,'=','require')){
   const name=t[i+3]?.text??literalArgs(t,i+3)?.args[0];
   if(typeof name==='string'&&/^localization\.[\w-]+$/.test(name))imports.set(t[i],name);
  }
  if(!match(t,i,'string','.','gsub','(')||!imports.has(t[i+4])||t[i+5]!=='['||
     !id(t[i+6])||!match(t,i+7,']',',')||!id(t[i+9]?.text)||t[i+10]!==','||!id(t[i+11])||t[i+12]!==')')continue;
  const module=imports.get(t[i+4]),lang=module.split('.')[1].toLowerCase();
  const lines=dictionary(source(files.get(module.replace('.','/')+'.lua')));
  if(lines.size)tables.set(lang,{lines,marker:t[i+9].text,ref:t[i+11]});
 }
 return tables;
}
function appearance(raw){
 const positions=[],t=tokens(raw,{positions});
 const sizes=new Map();
 let getter=false,updatable=false,draw=false,text,window={},size,color;
 for(let i=0;i<t.length;i++){
  if(match(t,i,'function','dialogue','.','drawdbox','('))draw=true;
  if(match(t,i,'name','.','.','script','.','get','('))getter=true;
  if(match(t,i,'group','.','updatetext','=','updatetext'))updatable=true;
  if(match(t,i-2,'box','=','display','.','newImageRect','(','group',',')&&t[i+6]?.text&&t[i+7]===','&&
     Number.isInteger(t[i+8])&&t[i+9]===','&&Number.isInteger(t[i+10])&&t[i+11]===')'){
   window={w:t[i+8],h:t[i+10],unit:'content'};
  }
  if(id(t[i])&&match(t,i+1,'=','{')){
   sizes.delete(t[i]);
   for(let j=i+3;j<Math.min(t.length,i+200)&&!['{','}'].includes(t[j]);j++){
    if(match(t,j,'fontSize','=')&&Number.isInteger(t[j+2])&&[',','}'].includes(t[j+3]))sizes.set(t[i],t[j+2]);
   }
  }
  if(match(t,i-1,'text','=','display','.','newText','(')&&t[i+6]===')'){
   text=t[i-1];size=sizes.get(t[i+5]);
  }
  if(text&&match(t,i,text,':','setFillColor','(')){
   // Token positions preserve 0.02 versus 0.2, which share numeric tokens.
   const args=/^\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/.exec(raw.slice(positions[i+3],positions[i+3]+96));
   const rgb=args?.slice(1).map(Number);
   if(rgb?.every(x=>x>=0&&x<=1))color='#'+rgb.map(x=>Math.round(255*x).toString(16).padStart(2,'0')).join('');
  }
 }
 if(draw&&getter)return {updatable,window,...(size&&{size}),...(color&&{color})};
}

function expand(table,key,player){
 const message=table.lines.get(key);
 if(!message)return;
 const p=phrase();
 for(const [i,s] of message.split(table.marker).entries()){
  if(i){
   if(player!=null)p.append(player);
   else p.variable(table.ref);
  }
  p.append(s);
 }
 return p.done();
}
function scene(file,tables,style){
 const raw=source(file),lua=program(raw,/^scripts\.dialogue$/);
 if(!lua)return;
 const names=program(raw,/^scripts\.script$/)?.calls.filter(c=>c.verb==='setPlayerName')||[];
 const {calls,t}=lua,events=new Map([...calls.filter(c=>c.verb==='drawdbox'),...names].map(c=>[c.at,c]));
 // A callback may capture a local box, but a parameter of the same
 // name or a separate scene method does not refer to that instance.
 const windows=new Set(),branches=[],scopes=[];
 function local(name){
  const previous=scopes.at(-1)?.previous;
  if(previous&&!previous.has(name))previous.set(name,windows.has(name));
  windows.delete(name);
 }
 function closeScope(scope){
  for(const [name,bound] of scope.previous){
   if(bound)windows.add(name);else windows.delete(name);
  }
  scope.previous.clear();
  player=scope.player;
 }
 const model={name:file.name,records:[],choices:[]};
 const {updatable,window,...display}=style;
 let player;
 for(let i=0;i<t.length;i++){
  while(branches.length&&branches.at(-1)<=i)branches.pop();
  while(scopes.length&&scopes.at(-1).until<=i)closeScope(scopes.pop());
  if(['if','do','repeat'].includes(t[i]))branches.push(lua.end.get(i));
  if(['if','do','repeat','function'].includes(t[i])){
   scopes.push({until:lua.end.get(i),player,previous:new Map()});
   if(t[i]==='function'){
    let at=i+1;
    while(at<t.length&&(id(t[at])||t[at]==='.'||t[at]===':'))at++;
    if(t[at]==='(')for(const [first] of lua.parts(at))local(t[first]);
   }
  }
  if(scopes.length&&(t[i]==='else'||t[i]==='elseif'))closeScope(scopes.at(-1));
  if(t[i-1]==='local'&&id(t[i]))local(t[i]);
  const event=events.get(i);
  if(event?.verb==='setPlayerName'){
   // A conditional setter cannot fix the name beyond this path.
   for(const scope of scopes)scope.player=undefined;
   player=event.conditional?undefined:literalArgs(t,i+3)?.args[0];
   if(typeof player!=='string')player=undefined;
   continue;
  }
  if(t[i+1]==='='&&t[i+2]!=='='&&t[i-1]!=='.')windows.delete(t[i]);
  let box,command;
  if(event?.verb==='drawdbox'){
   command='drawdbox';
   if(t[i-1]==='='&&id(t[i-2])){
    box=t[i-2];windows.add(box);
   }
  }else if(updatable&&windows.has(t[i])&&match(t,i+1,':','updatetext','(')&&t[i-1]!=='function'){
   command='updatetext';box=t[i];
  }else continue;
  const args=literalArgs(t,i+3)?.args;
  if(!args||!Number.isInteger(args[0])||args.length>2)continue;
  const key=args[0],speaker=typeof args[1]==='string'?args[1].trim():'';
  const translated=new Map();
  for(const [lang,table] of tables){
   const content=expand(table,key,player);
   if(content)translated.set(lang,content);
  }
  const lang=['ja','jp','ja-jp'].find(l=>translated.has(l))||(translated.size===1?translated.keys().next().value:null);
  const content=translated.get(lang);
  if(!content||!content.text.trim()&&!content.refs)continue;
  const langs=Object.fromEntries([...translated].filter(([l,v])=>l!==lang&&!v.refs).map(([l,v])=>[l,v.text]));
  const kind=!content.text.trim()?'template':speaker?'dialogue':'unknown';
  const context=branches.length?{conditional:true}:{};
  if(speaker)add(model,i+'.name','speaker-name','',{text:speaker,...context});
  add(model,i,kind,'',{command,scriptNumber:key,lang,...content,...display,window:{...window,...(box&&{id:box})},
   ...(Object.keys(langs).length&&{langs}),...(kind==='unknown'&&{role:'body'}),...(speaker&&{speaker}),
   ...context});
 }
 if(model.records.length)return model;
}
function select(files){
 const main=files.filter(e=>e.name==='main.lua');
 if(main.length!==1||!files.some(e=>e.name==='config.lua'))return [];
 return files.filter(e=>/^(?:(?:main|config)|scripts\/(?:dialogue|script)|localization\/[\w-]+|scenes\/.+)\.lua$/.test(e.name));
}
function models(files){
 const byName=new Map(files.map(e=>[e.name,e]));
 const style=appearance(source(byName.get('scripts/dialogue.lua')));
 if(!style)return [];
 const tables=languages(byName);
 if(!tables.size)return [];
 return files.filter(e=>/^(?:main\.lua|scenes\/)/.test(e.name)).map(e=>scene(e,tables,style)).filter(Boolean);
}
const install=entries=>project(entries,/\.lua$/i,select,models);
module.exports={install};
