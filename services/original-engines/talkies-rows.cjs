// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {program,source,project,id}=require('./web-lua-project.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');

function style(lua,key,range){
 const {t,table,end,parts}=lua;
 if(!range)return;
 const [start,stop]=range;
 if(key==='padding'||key==='height'){
  if(start+1===stop&&typeof t[start]==='number')return t[start];
 }else if(key==='font'){
  if(t.slice(start,start+6).join('')!=='love.graphics.newFont('||end.get(start+5)!==stop)return;
  const args=parts(start+5),size=args.at(-1);
  if(size?.[1]===size?.[0]+1&&typeof t[size[0]]==='number')return t[size[0]];
 }else if(key==='messageColor'||key==='titleColor'){
  const channels=table(range)?.map(([a,b])=>{
   const value=t.slice(a,b).join('');
   return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?Number(value):NaN;
  });
  if([3,4].includes(channels?.length)&&channels.every(n=>n>=0&&n<=1))
   return '#'+channels.map(n=>Math.round(255*n).toString(16).padStart(2,'0')).join('');
 }
}
function theme(lua,args,defaults){
 const options=new Map(),values={...defaults};
 for(const [a,b] of lua.table(args[2])||[]){
  const key=lua.t[a];
  if(id(key)&&lua.t[a+1]==='=')options.set(key,[a+2,b]);
 }
 for(const key of ['font','padding','messageColor','titleColor'])if(options.has(key))values[key]=style(lua,key,options.get(key));
 const window={id:'message'};
 if(values.padding!=null)window.x=values.padding;
 if(values.height!=null)window.h=values.height;
 return {window,...(values.font&&{size:values.font}),...(values.messageColor&&{color:values.messageColor}),
  titleColor:values.titleColor,options:lua.table(options.get('options'))};
}
function callback(lua,handler){
 const {t,end,functions}=lua;
 if(!handler)return;
 let [a,b]=handler;
 if(t[a]==='function'&&end.get(a)===b&&t[a+1]==='('&&t[a+2]===')'){
  a+=3;b--;
  if(t[b-1]===';')b--;
  if(t[b-2]!=='('||t[b-1]!==')')return;
  b-=2;
 }
 if(!id(t[a]))return;
 for(let i=a+1;i<b;i+=2)if(t[i]!=='.'||i+1>=b||!id(t[i+1]))return;
 const name=t.slice(a,b).join('');
 if(Number.isInteger(functions.get(name)))return name;
}

function parse(raw,name){
 if(!raw.toLowerCase().includes('talkies'))return [];
 const lua=program(raw,/(?:^|[./])talkies$/i);
 if(!lua)return [];
 const {t,table,literal,end}=lua;
 const contexts=new Map();
 for(const call of lua.calls){
  const {at,verb,owner,conditional,args,value}=call;
  if(owner&&lua.functions.get(owner)==null)continue;
  if(!contexts.has(owner))contexts.set(owner,{scene:{name:name+(owner?'#'+owner:''),records:[],choices:[]},defaults:{}});
  const {scene,defaults}=contexts.get(owner);
  const context={command:'Talkies.'+verb,...(conditional&&{conditional:true})};
  if(value!=null){
   if(!['messageColor','titleColor','height','padding','font'].includes(verb))continue;
   const stop=verb==='font'?end.get(value+5):end.get(value)??value+1;
   const dynamic=['+','-','*','/','^','%','.','[','and','or'].includes(t[stop]);
   defaults[verb]=conditional||dynamic?undefined:style(lua,verb,[value,stop]);
   continue;
  }
  if(verb==='clearMessages'&&!args.length){
   add(scene,at,'system','',{...context,controls:[{at:0,type:'clear'}]});
   continue;
  }
  if(verb!=='say'||args.length<2||args.length>3)continue;
  const messages=(table(args[1])||[args[1]]).map(literal);
  if(!messages.length||messages.some(m=>typeof m!=='string'||!m.trim()))continue;
  if(owner&&!scene.records.length)add(scene,lua.functions.get(owner),'system','',{command:'function',label:owner});
  const {options,titleColor,...fields}=theme(lua,args,defaults);
  // The title can identify a tutorial or a screen just as well as an
  // actor. talkSound is a short typing sound, not a recorded voice line.
  const title=literal(args[0]);
  if(title)add(scene,at+'.title','title','',{...context,text:title,window:{id:'title'},...(titleColor&&{color:titleColor})});
  let last;
  for(const [i,message] of messages.entries()){
   const p=phrase();
   for(const [index,part] of message.split('--').entries()){
    if(index)p.control('wait');
    p.append(part);
   }
   if(i+1<messages.length){p.control('wait');p.control('page');}
   if(!p.text.trim())continue;
   last=add(scene,at+'.'+i,'unknown','',{...context,...fields,...p.done(),role:'body'});
  }
  if(!last||!options)continue;
  const rows=[];
  for(const [i,range] of options.entries()){
   const item=table(range);
   const text=item&&literal(item[0]);
   if(!text?.trim())continue;
   const target=callback(lua,item[1]);
   rows.push(add(scene,at+'.choice'+i,'choice','',{...context,text,...(target&&{target,targetKind:'label'})}));
  }
  addGroup(scene,last.index,rows);
 }
 return [...contexts.values()].map(c=>c.scene).filter(s=>s.records.length);
}

function install(entries){
 return project(entries,/\.lua$/i,all=>{
  const main=all.filter(e=>/(?:^|\/)main\.lua$/i.test(e.name));
  if(main.length!==1)return [];
  const base=main[0].name.slice(0,-8);
  const files=all.filter(e=>e.name.startsWith(base));
  if(!files.some(e=>e.name===base+'conf.lua')&&!/\.love$/i.test(main[0].from)&&
    !/\blove\.(?:load|update|draw|keypressed)\b/.test(source(main[0])))return [];
  return files;
 },files=>files.flatMap(e=>parse(source(e),e.name)));
}
module.exports={install,parse};
