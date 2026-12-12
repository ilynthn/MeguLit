// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const {add,addGroup}=require('./semantic-rows.cjs');
const {commands,literal}=require('./web-scenario-rows.cjs');

// RenJS 2's Setup, GUI and Config documents are declarations. Only use a
// single definition in the story's own directory, falling back to the
// corresponding story root for language-specific subdirectories.
const scalar=raw=>literal(raw.trim(),true);
const children=node=>node?.children||[];
function property(node,key){
 const hits=children(node).filter(r=>r.raw.startsWith(key+':'));
 return hits.length===1?hits[0]:null;
}
function field(node,key){
 const r=property(node,key);
 return r?scalar(r.raw.slice(key.length+1)):'';
}
const rgb=s=>/^#[a-f0-9]{6}$/i.test(s)?s:undefined;
function actors(root){
 const map=new Map();
 for(const actor of children(property(root,'characters'))){
  const id=/^([\w-]+):$/.exec(actor.raw)?.[1];
  if(!id)continue;
  const name=field(actor,'displayName');
  map.set(id,map.has(id)?null:{
   name:!name.includes('{')&&name,box:field(actor,'messageBox'),plate:field(actor,'nameBox'),
   color:rgb(field(actor,'speechColour')||field(actor,'color')),
  });
 }
 return map;
}
function hud(root){
 const boxes=new Map();
 function xy(node){
  const coordinates={};
  for(const key of ['x','y']){
   const n=field(node,key);
   if(/^-?\d{1,6}$/.test(n))coordinates[key]=Number(n);
  }
  return coordinates;
 }
 for(const box of children(property(property(root,'config'),'hud'))){
  const kind=box.raw.startsWith('- type:')&&scalar(box.raw.slice(7));
  const id=field(box,'id');
  if(!id||!['messageBox','nameBox','choices'].includes(kind))continue;
  const key=kind+'/'+id;
  const text=property(box,'text'),style=property(text,'style');
  const size=/^(\d{1,3})(?:px)?$/.exec(field(style,'fontSize'));
  const align=field(style,kind==='nameBox'?'boundsAlignH':'align');
  const area=xy(text),window={id,...xy(box)};
  if(Object.keys(area).length)window.textOffset=area;
  const width=field(style,'wordWrapWidth');
  if(field(style,'wordWrap')==='true'&&/^\d{1,6}$/.test(width))window.maxLineWidth=Number(width);
  const color=rgb(field(style,'fill'));
  const fields={window,...(size&&+size[1]&&{size:+size[1]}),...(color&&{color}),
   ...(['left','center','right'].includes(align)&&{align})};
  boxes.set(key,boxes.has(key)?null:{fields,tint:field(box,'tintStyle')});
 }
 return boxes;
}

function textFields(raw,markup=true){
 const fields={},open=[];
 let text='',start=0;
 function close(){
  const span=open.pop(),end=text.length;
  if(!span||span.start===end)return;
  if(span.color)(fields.colors??=[]).push({...span,end});
  else (fields.effects??=[]).push({...span,end});
 }
 // The engine interprets parenthesized directives, not Unity <tags>.
 for(const match of raw.matchAll(/\{([^{}\n]+)\}|\((bold|italic|color:#[a-f\d]{6}|end|pause:\s*(?:click|\d+))\)/gi)){
  if(!match[1]&&!markup)continue;
  text+=raw.slice(start,match.index);
  start=match.index+match[0].length;
  const at=text.length;
  if(match[1]){
   (fields.refs??=[]).push({start:at,end:at,ref:match[1]});
   for(let i=(fields.controls||[]).length-1;i>=0&&fields.controls[i].at===at;i--)fields.controls[i].beforeRef=true;
   continue;
  }
  const tag=match[2].toLowerCase();
  if(tag==='end')close();
  else if(tag.startsWith('pause:')){
   const duration=tag.slice(6).trim();
   (fields.controls??=[]).push(duration==='click'?{type:'wait',at}:{type:'pause',at,ms:Number(duration)});
  }else open.push(tag.startsWith('color:')?{start:at,color:tag.slice(6)}:{start:at,type:tag,value:'true'});
 }
 text+=raw.slice(start);
 while(open.length)close();
 return {...fields,text};
}

function parse(source,name,setup,boxes,backlog){
 const scene={name,records:[],choices:[]};
 const rows=commands(source,true);
 function layout(kind,id){
  if(!id||!/^[\w-]+$/.test(id))return {};
  return boxes.get(kind+'/'+id)?.fields||{window:{id}};
 }
 const history=backlog==null?{}:{backlog};
 let after=-1;
 for(const row of rows){
  const {pos,raw}=row;
  if(row.option){
   if(!row.menu)continue;
   const {kind,box,options}=row.menu;
   const records=options.map(({pos,...fields})=>add(scene,pos,'choice','',{
    ...layout('choices',box),...fields,command:kind,...history,
    ...(kind==='interrupt'&&{mode:'interrupt'})}));
   addGroup(scene,after,records);
   continue;
  }
  if(!row.depth&&/^[^-].*:$/.test(raw))after=-1;
  const menu=/^- (choice|interrupt|visualchoice)(?: IN ([\w-]+))?:$/.exec(raw);
  if(menu){
   let first;
   const options=[];
   for(const child of row.children){
    const key=/^- (.+):$/.exec(child.raw);
    if(!key)continue;
    child.option=true;
    if(menu[1]==='visualchoice')continue; // visual assets, not captions
    const caption=scalar(key[1]);
    const conditional=caption.indexOf('!if');
    const condition=conditional>=0?caption.slice(conditional+3).trim():'';
    const fields=textFields(conditional>=0?caption.slice(0,conditional).trim():caption,false);
    if(!fields.text&&!fields.refs)continue;
    const action=child.children[0]?.raw;
    if(action?.startsWith('- scene:')){
     const target=scalar(action.slice(8));
     if(/^[\w.-]+$/.test(target))Object.assign(fields,{target,targetKind:'label'});
    }
    if(conditional>=0)Object.assign(fields,{conditional:true,...(condition&&{condition})});
    options.push({pos:child.pos,...fields});
    first??=child;
   }
   // A leading say/text action belongs in the dialogue stream before the
   // menu. Attach once, just before the first actual option's actions.
   if(first)first.menu={kind:menu[1],box:menu[2]||'default',options};
   continue;
  }
  if(/^- interrupt(?: IN [\w-]+)?:\s+hide$/.test(raw)){
   add(scene,pos,'system','',{command:'interrupt',mode:'hide'});
   continue;
  }
  const m=/^- (?:([\w-]+) says(?: (?!IN\b)[\w-]+)?|text)(?: IN ([\w-]+))?:\s+(.+)$/.exec(raw);
  if(!m)continue;
  const id=m[1],actor=setup.get(id),body=textFields(scalar(m[3]));
  if(!body.text&&!body.refs)continue;
  const fields={...layout('messageBox',m[2]||actor?.box||'default'),...body,...history,
   command:id?'says':'text',pageControl:'wait'};
  if(id)fields.speakerId=id;
  if(actor?.name){
   const plate=actor.plate||'default',style=layout('nameBox',plate);
   const useColor=boxes.get('nameBox/'+plate)?.tint==='text';
   add(scene,pos+'.name','speaker-name','',{...style,text:actor.name,...(useColor&&actor.color&&{color:actor.color})});
   fields.speaker=actor.name;
  }
  const r=add(scene,pos,body.text?id?'dialogue':'narration':'template','',fields);
  if(r.text)after=r.index;
 }
 return scene.records.length?[scene]:[];
}

function models(entries,read){
 const configs=new Map(),stories=[];
 for(const e of entries){
  const file=/^(.*?story\/)(.*\/)?([^/]+)\.ya?ml$/i.exec(e.name);
  if(!file)continue;
  const [,root,sub='',base]=file;
  if(!/^(setup|gui|config)$/i.test(base)){stories.push({e,root,sub});continue;}
  const key=root+sub+base.toLowerCase();
  const rows=commands(read(e),true);
  configs.set(key,configs.has(key)?null:{children:rows.filter(r=>!r.depth)});
 }
 return stories.flatMap(({e,root,sub})=>{
  const conf=k=>configs.has(root+sub+k)?configs.get(root+sub+k):configs.get(root+k);
  const log=field(conf('config'),'keepStoryLog');
  return parse(read(e),e.name,actors(conf('setup')),hud(conf('gui')),log==='true'?true:log==='false'?false:null);
 });
}
module.exports={models};
