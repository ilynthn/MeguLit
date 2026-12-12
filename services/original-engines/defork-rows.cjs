// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {program,project,source,id}=require('./web-lua-project.cjs');
const {phrase}=require('./plaintext-markup.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// Twison tags are arbitrary. A tag denotes a speaker only if the script
// passes that exact getTags()[i] to createOnePanelText's speaker operand.
function presentation(lua){
 const {calls,t,end,literal}=lua,byPosition=new Map(calls.map(c=>[c.at,c]));
 const panels=new Map(),variables=new Map();
 let width,rich=false;
 function expr([a,b]){
  if(!id(t[a]))return;
  for(let j=a+1;j<b;j+=2)if(t[j]!=='.'||j+1>=b||!id(t[j+1]))return;
  return t.slice(a,b).join('');
 }
 function sourceCall(range,owner,at){
  if(!range)return;
  const [a,b]=range,c=byPosition.get(a);
  if(c&&(end.get(a+3)===b||c.verb==='getTags'&&end.get(a+3)===b-3))return c;
  const key=expr(range);
  const ref=key&&variables.get(owner+'#'+key);
  if(!ref||at-ref.at>1024)return;
  for(let j=ref.at+1;j<at-1;j++){
   if(t[j]==='='&&t[j-1]===t[b-1]&&t[j+1]!=='=')return;
  }
  return ref;
 }
 function node(c){
  if(!c?.args)return;
  if(!c.args.length)return 'current';
  const [a,b]=c.args[0];
  if(a+1===b&&/^[1-9]\d*$/.test(t[a]?.text??t[a]))return Number(t[a]?.text??t[a]);
  const getter=byPosition.get(a);
  if(getter?.verb==='getStartNodeID'&&end.get(a+3)===b)return 'start';
  if(getter?.verb==='getCurrentNodeID'&&end.get(a+3)===b)return 'current';
 }
 for(const c of calls){
  const {at,owner,verb,args}=c;
  if(!args)continue;
  if((verb==='getText'||verb==='getTags')&&t[at-1]==='='){
   const begin=at-(t[at-3]==='.'?4:2),key=expr([begin,at-1]);
   if(key)variables.set(owner+'#'+key,c);
  }
  if(verb==='showRichtext')rich=true;
  if(verb==='setRichtextSettings'){
   const object=args[0]&&expr(args[0]);
   if(!object||c.conditional)continue;
   for(let j=at-1;j>=Math.max(at-128,0);j--){
    if(t[j]!==object||t[j+1]!=='.'||t[j+2]!=='width'||t[j+3]!=='=')continue;
    if(typeof t[j+4]==='number'&&!['*','/','-','+','.'].includes(t[j+5]))width=t[j+4];
    break;
   }
  }
  if(verb!=='createOnePanelText'||args.length<3)continue;
  const body=sourceCall(args[0],owner,at);
  if(body?.verb!=='getText')continue;
  const mode=node(body);
  if(!mode)continue;
  const fields={name:literal(args[2]),color:literal(args[3])};
  const tags=sourceCall(args[2],owner,at);
  if(tags?.verb==='getTags'&&node(tags)===mode){
   const p=end.get(tags.at+3);
   if(t[p]==='['&&Number.isInteger(t[p+1])&&t[p+1]>0&&t[p+2]===']')fields.tag=t[p+1]-1;
  }
  panels.set(mode,panels.has(mode)?null:fields);
 }
 return {panels,rich,width};
}

const effects=new Map(Object.entries({b:'bold',i:'italic',size:'scale',font:'font',color:'color',shadow:'shadow',
 outline:'outline',nobr:'nobr',shine:'shine',shout:'shout',author:'author'}));
function markup(text,rich){
 if(!rich)return {text};
 const p=phrase();
 let offset=0;
 for(const m of text.matchAll(/<(\/?)([a-z_]+)(?:=([^<>]*?))?(\/?)>/g)){
  p.append(text.slice(offset,m.index));offset=m.index+m[0].length;
  const [,close,tag,arg,single]=m,type=effects.get(tag);
  if(single&&tag==='br')p.append('\n');
  if(!type)continue;
  if(close)p.close(type);
  else if(!single)p.open(type,arg??'true');
 }
 p.append(text.slice(offset));
 return p.done();
}
function dialogue(raw,name,view){
 let data;
 try{data=JSON.parse(raw);}catch{return;}
 const nodes=data?.passages,start=Number(data?.startnode);
 const valid=n=>Number.isInteger(n)&&n>=1&&n<=nodes.length;
 if(!Array.isArray(nodes)||nodes.length>50000||!valid(start))return;
 // The opening panel may explicitly override the speaker. On a loop
 // back to this same pid the current-node handler can choose a different one.
 const entry=view.panels.has('start')&&view.panels.has('current');
 const scene={name,records:[],choices:[]},visited=new Set([entry?'start':start]);
 // Defork indexes passages using Lua's 1-based numeric pid. Retain it
 // on each line and every link, including cycles, without running a path.
 for(const slot of visited){
  const pid=slot==='start'?start:slot;
  const node=nodes[pid-1],links=node?.links??[];
  if(typeof node?.text!=='string'||Number(node.pid)!==pid||!Array.isArray(links))return;
  const body=node.text.split('[[');
  if(body.length!==links.length+1)return;
  const key=view.panels.has(pid)?pid:slot==='start'||pid===start&&!entry&&view.panels.has('start')?'start':'current';
  const panel=view.panels.get(key);
  const speaker=panel?.name??(Array.isArray(node.tags)?node.tags[panel?.tag]:undefined);
  const named=typeof speaker==='string'&&!!speaker.trim();
  const window=view.rich?{window:{id:'RichText',...(view.width&&{w:view.width})}}:{};
  const text=markup(body[0].trim(),view.rich);
  let after=-1;
  if(text.text){
   if(named)add(scene,slot+'.name','speaker-name','',{text:speaker,...(panel.color&&{color:panel.color})});
   const row=add(scene,slot,named?'dialogue':'unknown','',{command:'getText',...window,...text,
    ...(named?{speaker}:{role:'body'})});
   after=row.index;
  }
  const rows=[];
  for(const [i,link] of links.entries()){
   if(typeof link?.name!=='string'||!link.name.trim())continue;
   const target=Number(link.pid),options={};
   if(valid(target)&&Number(nodes[target-1]?.pid)===target){
    options.target=target;options.targetKind='index';visited.add(target);
   }
   rows.push(add(scene,slot+'.'+i,'choice','',{...markup(link.name.trim(),view.rich),...options}));
  }
  addGroup(scene,after,rows);
 }
 return scene.records.length?scene:undefined;
}

function resources(files){
 const config=files.filter(e=>/(?:^|\/)game\.project$/.test(e.name));
 if(config.length!==1)return [];
 const prefix=config[0].name.slice(0,-12);
 const section=source(config[0]).split(/^\[/m).find(s=>s.startsWith('project]'));
 const setting=section&&/^custom_resources\s*=\s*([^\r\n]+)/m.exec(section)?.[1];
 if(!setting)return [];
 const roots=setting.split(',').map(s=>s.trim().replace(/^\/|\/$/g,'')).filter(Boolean);
 return files.filter(e=>e.name.startsWith(prefix)&&(!/\.json$/i.test(e.name)||roots.some(r=>e.name===prefix+r||e.name.startsWith(prefix+r+'/'))));
}
function models(files){
 const config=files.find(e=>/(?:^|\/)game\.project$/.test(e.name));
 if(!config)return [];
 const prefix=config.name.slice(0,-12),byName=new Map(files.map(e=>[e.name,e])),mapped=new Map();
 for(const e of files){
  if(!/\.(?:lua|script|gui_script)$/.test(e.name))continue;
  const lua=program(source(e),/^defork\.defork$/);
  if(!lua?.calls.some(c=>c.verb==='getText'))continue;
  const loads=lua.calls.filter(c=>c.verb==='load');
  for(const load of loads){
   const file=load.args&&lua.literal(load.args[0]);
   if(!file||!/^\/[^\\:]+\.json$/.test(file))continue;
   const entry=byName.get(prefix+file.slice(1));
   if(!entry)continue;
   mapped.set(entry,loads.length===1&&!mapped.has(entry)?presentation(lua):{panels:new Map()});
  }
 }
 const out=[];
 for(const [entry,view] of mapped){
  const scene=dialogue(source(entry,4<<20),entry.name,view);
  if(scene)out.push(scene);
 }
 return out;
}
const install=entries=>project(entries,/\.(?:project|lua|script|gui_script|json)$/i,resources,models);
module.exports={install};
