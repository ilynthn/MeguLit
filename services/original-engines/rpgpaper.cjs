// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const kit=require('./kit.cjs');
const {ENGINES}=require('./makers.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');

// RPG Paper Maker 2.0.11 (Content/Datas). Read the command operands in
// event/state reactions only. Strings in object names, editor comments,
// UI tables, script expressions and PlaySound aren't ShowText operands.
const SHOW=1,DISPLAY=31,CHOICE=32,END=33,OPTIONS=38,COMMENT=48;
const list=v=>Array.isArray(v)?v:[];
const literal=(k,v)=>[3,7,12].includes(k)&&Number.isFinite(v)?v:undefined;
function language(name){
 const value=String(name).trim().toLowerCase();
 if(/^(?:ja(?:-jp)?|japanese|日本語)$/.test(value))return 'ja';
 if(/^(?:zh-(?:cn|hans)|简体中文|簡体中文|简体中国語)$/.test(value))return 'zh-Hans';
 if(/^(?:zh-(?:tw|hant)|繁體中文|繁体中文)$/.test(value))return 'zh-Hant';
 if(/^(?:en(?:-us)?|english|英語)$/.test(value))return 'en';
}
function tables(system,langs){
 const colors=new Map(),sizes=new Map(),names=new Map();
 for(const c of list(system.colors)){
  if(c&&[c.r,c.g,c.b].every(v=>Number.isInteger(v)&&v>=0&&v<256)&&(c.a==null||c.a===1))
   colors.set(c.id,'#'+[c.r,c.g,c.b].map(v=>v.toString(16).padStart(2,'0')).join(''));
 }
 for(const f of list(system.fs)){
  const size=literal(f?.s?.k,f?.s?.v);
  if(size>0)sizes.set(f.id,size);
 }
 for(const l of list(langs.langs))if(Number.isInteger(l?.id))names.set(l.id,language(l.name));
 const preferred=[...names].find(([,code])=>code==='ja')?.[0];
 return {colors,sizes,names,preferred};
}

// Every optional operand in SetDialogBoxOptions starts with a presence
// flag. Face placement and outline are booleans, the others are [kind,value].
// Only retain literals in the current straight-line sequence.
function setOptions(args,state){
 const result={...state};
 const keys=['skin','x','y','w','h',null,null,null,null,null,null,null,null,'color',null,null,'size'];
 let pos=0;
 for(let i=0;i<keys.length;i++){
  if(pos===args.length)return result;
  const flag=args[pos++];
  if(flag===0)continue;
  if(flag!==1)return {};
  if(i===9||i===12){pos++;continue;}
  if(pos+1>=args.length)return {};
  const value=literal(args[pos],args[pos+1]);
  pos+=2;
  if(keys[i]){
   if(value===undefined)delete result[keys[i]];
   else result[keys[i]]=value;
  }
 }
 return result;
}

function message(raw,t,state){
 const effects=[],colors=[],refs=[],active=new Map();
 let text='',pos=0;
 const styles={b:'bold',i:'italic',l:'align',c:'align',r:'align',size:'size',font:'font',
  textcolor:'palette',backcolor:'backcolor',strokecolor:'strokecolor'};
 const align={l:'left',c:'center',r:'right'};
 // Close and resume spans around nested changes to the same attribute.
 function change(tag,arg,close){
  const key=styles[tag],stack=active.get(key)||[],top=stack.at(-1);
  if(close&&top?.tag!==tag)return;
  if(top&&top.start<text.length){
   const {start,value,type}=top,end=text.length;
   if(type==='color')colors.push({start,end,color:value});
   else effects.push({start,end,type,value});
  }
  if(close){
   stack.pop();
   if(stack.length)stack.at(-1).start=text.length;
  }else{
   let type=key,value=align[tag]??arg??'true';
   if(tag==='textcolor'&&t.colors.has(+arg)){type='color';value=t.colors.get(+arg);}
   if(tag==='size'){
    if(t.sizes.has(+arg))value=String(t.sizes.get(+arg));
    else type='sizeId';
   }
   stack.push({tag,type,value,start:text.length});
   active.set(key,stack);
  }
 }
 if(state.color!=null)change('textcolor',String(state.color));
 const token=/\[(\/?)(b|i|l|c|r|size|font|textcolor|backcolor|strokecolor|var|par|pro|hname|ico)(?:=(\d+)(?:;\d+;\d+)?)?\]/g;
 for(const m of raw.matchAll(token)){
  const [,end,tag,arg]=m;
  text+=raw.slice(pos,m.index);pos=m.index+m[0].length;
  if(styles[tag]&&(end||arg!=null||tag.length===1))change(tag,arg,!!end);
  else if(!end&&arg!=null){
   if(tag!=='ico')refs.push({start:text.length,end:text.length,ref:tag+'='+arg});
  }else text+=m[0];
 }
 text+=raw.slice(pos);
 for(const stack of active.values())while(stack.length)change(stack.at(-1).tag,null,true);
 const full=effects.find(e=>e.type==='align'&&e.start===0&&e.end===text.length);
 return {text,...(refs.length&&{refs}),...(effects.length&&{effects}),...(colors.length&&{colors}),
  ...(full&&{align:full.value}),...(t.sizes.has(state.size)&&{size:t.sizes.get(state.size)})};
}

// Translatable stores pairs of language ID and string. An unlabeled
// multilingual command does not establish which locale is the original.
function localized(args,t,state,choice=false){
 if(!args.length||args.length%2)return;
 const variants=new Map();
 for(let i=0;i<args.length;i+=2){
  const key=args[i];
  if(!(Number.isInteger(key)||typeof key==='string'&&/^(?:0|[1-9]\d*)$/.test(key))||typeof args[i+1]!=='string')return;
  variants.set(Number(key),args[i+1]);
 }
 const id=t.preferred??(variants.size===1?Number(args[0]):null);
 if(!variants.get(id))return;
 // In 2.x DisplayChoice uses centered Graphic.Text, not Graphic.Message.
 const render=raw=>choice?{text:raw,align:'center'}:message(raw,t,state);
 const body=render(variants.get(id));
 if(!body.text&&!body.refs)return;
 for(const [other,raw] of variants){
  const code=t.names.get(other);
  if(other===id||!code||!raw)continue;
  const alt=render(raw);
  if(alt.text)(body.langs??={})[code]=alt.text;
 }
 return body;
}

function choices(args,commands,i,t,state){
 // DisplayChoice starts with cancel and row-count dynamic values. Each
 // dash introduces another localized caption. A literal "-" caption
 // occupies the value slot and is not a separator.
 const options=[];
 for(let p=4;p<args.length;){
  if(args[p++]!=='-')return [];
  const start=p;
  while(p<args.length&&args[p]!=='-')p+=2;
  const body=localized(args.slice(start,p),t,state,true);
  if(!body)return [];
  options.push({...body,selection:options.length});
 }
 // The reaction interpreter advances selection+1 sibling commands,
 // excluding comments. Targets use the JSON list's original indices.
 const targets=[];
 let at=i;
 while(at<commands.length){
  while(commands[++at]?.kind===COMMENT){}
  if(commands[at]?.kind!==CHOICE||commands[at].d)break;
  targets.push(at);
 }
 if(commands[at]?.kind===END&&targets.length===options.length){
  options.forEach((o,k)=>{o.target=targets[k];o.targetKind='index';});
 }
 return options;
}

function reaction(name,commands,t){
 const model={name,records:[],choices:[]};
 function visit(nodes,prefix,depth){
  if(depth>64)return;
  let state={},after=-1;
  for(const [i,node] of nodes.entries()){
   if(!node||node.d||node.kind===COMMENT)continue;
   const pos=prefix+i,args=list(node.command);
   if(node.kind===OPTIONS)state=setOptions(args,state);
   else if(node.kind===SHOW){
    const [kind,value,face,x,y]=args;
    if(![kind,face,x,y].every(Number.isInteger))continue;
    const body=localized(args.slice(5),t,state);
    if(!body)continue;
    const speaker=kind===8&&typeof value==='string'?value:'';
    const ref=({4:'var',5:'par',6:'pro'})[kind];
    const speakerRef=ref&&Number.isInteger(value)?ref+'='+value:'';
    if(speaker)add(model,pos+'.name','speaker-name','',{text:speaker});
    const {size,color,...window}=state;
    after=add(model,pos,speaker||speakerRef?'dialogue':'unknown','',{
     ...body,...(speaker?{speaker}:speakerRef?{speakerRef}:{role:'body'}),
     ...(face>=0&&{face:{id:face,x,y}}),...(Object.keys(window).length&&{window}),
     controls:[{type:'wait',at:body.text.length}],
    }).index;
   }else if(node.kind===DISPLAY){
    const options=choices(args,nodes,i,t,state);
    addGroup(model,after,options.map((o,j)=>add(model,pos+'.'+j,'choice','',o)));
   }else state={};
   if(Array.isArray(node.children)){
    visit(node.children,pos+'.',depth+1);
    state={};
   }
  }
 }
 visit(commands,'',0);
 return model;
}

function sources(dir){
 return ENGINES.rpgpaper.scenes(dir).filter(s=>/^Content\/Datas\/(?:commonEvents|troops|system|langs|Maps\/MAP\d{4,}\/(?:infos|-?\d+_-?\d+_-?\d+))\.json$/i.test(s.name));
}
function json(s){
 if(!s||kit.size(s.file)>(32<<20))return {};
 try{return JSON.parse(s.read().toString('utf8').replace(/^\uFEFF/,''))||{};}catch{return {};}
}
function semanticScenes(dir){
 const files=sources(dir),models=[];
 const t=tables(json(files.find(s=>/\/system\.json$/i.test(s.name))),json(files.find(s=>/\/langs\.json$/i.test(s.name))));
 for(const file of files){
  if(/\/(?:system|langs)\.json$/i.test(file.name))continue;
  const data=json(file);
  function append(key,r){
   if(!Array.isArray(r?.c))return;
   const model=reaction(file.name+'/'+key,r.c,t);
   if(model.records.length)models.push(model);
  }
  function object(key,obj){
   for(const [i,event] of list(obj?.events).entries()){
    if(!event?.r||typeof event.r!=='object')continue;
    for(const [state,r] of Object.entries(event.r)){
     if(/^\d+$/.test(state))append(key+'.events.'+i+'.r.'+state,r);
    }
   }
  }
  if(/\/commonEvents\.json$/i.test(file.name)){
   list(data.commonReactors).forEach((r,i)=>append('commonReactors.'+i,r));
   list(data.commonObjects).forEach((o,i)=>object('commonObjects.'+i,o));
  }else if(/\/troops\.json$/i.test(file.name)){
   list(data.troops).forEach((troop,i)=>list(troop?.reactions).forEach((r,j)=>append('troops.'+i+'.reactions.'+j,r)));
  }else if(/\/infos\.json$/i.test(file.name))object('so',data.so);
  else list(data.objs?.list).forEach((o,i)=>object('objs.'+i+'.v',o?.v));
 }
 return models;
}
module.exports={semanticSources:dir=>sources(dir).map(s=>s.file),semanticScenes};
