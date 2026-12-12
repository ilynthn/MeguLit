// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Tuesday JS (Kirilllive/tuesday-js): doc_runetime.html describes the
// file/data launchers. tuesday_visual.html also builds a self-contained
// index.html. Bind the literal loader to its page without executing scripts.
const {add,addGroup}=require('./semantic-rows.cjs');
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const utf8=new TextDecoder('utf-8',{fatal:true});
const pathOK=name=>name&&!/[\\:?#%]|^\/|(?:^|\/)\.\.?(?:\/|$)/i.test(name);
function launch(html){
 const parser=require('../vendor/sax/sax.js').parser(false,{lowercase:true,strictEntities:true});
 let mount=0,script,runtime,loader,variable,n=0;
 function setLoader(code){
  if(loader)throw Error('multiple loaders');
  const file=/^load_story\(\s*(['"])file\1\s*,\s*(['"])([^'"]+\.json)\2\s*\)\s*;?$/.exec(code);
  const data=/^load_story\(\s*(['"])data\1\s*,\s*([\w$]+)\s*\)\s*;?$/.exec(code);
  if(file)loader={file:file[3]};
  else if(data)loader={key:data[2]};
  else throw Error('dynamic loader');
 }
 function library(src){
  if(runtime)throw Error('multiple runtimes');
  runtime=src;
 }
 parser.onerror=error=>{throw error;};
 parser.onopentag=({name,attributes:a})=>{
  if(++n>32000||['template','noscript'].includes(name))throw Error('unsupported page');
  if(name==='div'&&a.id==='tuesday')mount++;
  if(name==='body'&&a.onload)setLoader(a.onload.trim());
  if(name!=='script')return;
  script=null;
  if(a.type&&!/^text\/javascript$/i.test(a.type))return;
  if(!a.src)script='';
  else if(/(?:^|\/)tuesday\.js$/i.test(a.src))library(a.src);
 };
 parser.onscript=s=>{if(script!=null)script+=s;};
 parser.onclosetag=name=>{
  if(name!=='script'||script==null)return;
  const code=script.trim();
  script=null;
  if(/^var tue_text_view,tue_text_block,/.test(code)&&code.includes('function load_story(')&&
    code.includes('story_json[tue_story][scene].dialogs[dialog]'))return library(true);
  const match=/^(?:let|const|var)\s+([a-z_$][\w$]*)\s*=\s*(\{[\s\S]*\})(?:\s*;\s*(load_story\([\s\S]+)?)?$/.exec(code);
  if(!match)return;
  if(variable)throw Error('ambiguous data');
  variable={key:match[1],json:match[2]};
  if(match[3])setLoader(match[3]);
 };
 parser.write(html).close();
 if(mount!==1||!runtime||!loader)return;
 if(loader.key&&variable?.key!==loader.key)return;
 return {runtime,file:loader.file,json:loader.key&&variable.json};
}

function projects(entries){
 const files=new Map(entries.map(e=>[e.name,e])),out=[];
 let total=0;
 function read(e){
  if(!e||!(e.size>0)||e.size>32*1024*1024||(total+=e.size)>48*1024*1024)throw Error('size');
  const bytes=e.read();
  if(bytes.length!==e.size)throw Error('incomplete');
  return utf8.decode(bytes);
 }
 for(const page of entries){
  if(!/(^|\/)index\.html?$/i.test(page.name)||!pathOK(page.name))continue;
  if(out.length>=16||total>48*1024*1024)break;
  const prefix=page.name.slice(0,page.name.lastIndexOf('/')+1);
  function local(src){
   const path=src.replace(/^\.\//,'');
   return pathOK(path)&&files.get(prefix+path);
  }
  try{
   const binding=launch(read(page));
   if(!binding)continue;
   const sources=[page];
   if(binding.runtime!==true&&binding.runtime!=='https://kirilllive.github.io/tuesday-js/tuesday.js'){
    const runtime=local(binding.runtime);
    if(!runtime?.size)continue;
    sources.push(runtime);
   }
   const file=binding.file?local(binding.file):page;
   const script=JSON.parse(binding.file?read(file):binding.json);
   const p=script?.parameters;
   if(!object(p?.text_panel)||typeof p.launch_story!=='string'||!p.launch_story||
     !Array.isArray(script[p.launch_story])||!addressable(script[p.launch_story][0]))continue;
   // The runtime spells this languares. The guide spells it languages.
   const langs=p.languares??p.languages;
   if(!Array.isArray(langs)||!langs.length)continue;
   const lang=langs.includes('ja')?'ja':langs[0];
   if(typeof lang!=='string'||!/^[a-z]{2}(?:-[a-z\d]{1,8})*$/i.test(lang))continue;
   if(file!==page)sources.push(file);
   out.push({name:file.name,script,sources,lang});
  }catch{}
 }
 return out;
}

// values_in_text / values_button use <variable> and <base=reading>.
// Backslash-n is literal after JSON decoding. Actual newlines are rendered.
function content(raw){
 const refs=[],readings=[],ruby=[];
 let text='',at=0;
 for(const m of raw.matchAll(/<([^<>\n]+)>/g)){
  text+=raw.slice(at,m.index);
  at=m.index+m[0].length;
  const start=text.length,[base,reading]=m[1].split('=');
  if(reading===undefined)refs.push({start,end:start,ref:base});
  else{
   text+=base;
   if(base&&reading){
    readings.push({start,end:text.length,reading});
    ruby.push([base,reading]);
   }
  }
 }
 return {text:text+raw.slice(at),...(refs.length&&{refs}),...(readings.length&&{ruby,readings})};
}
const px=value=>typeof value==='string'&&/^\d{1,5}px$/i.test(value)?parseInt(value,10):undefined;
function display(body,color,size){
 if(size)body.size=size;
 if(body.text&&typeof color==='string'&&/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(color)){
  body.colors=[{start:0,end:body.text.length,color}];
 }
}
function panel(p){
 const window={id:'tue_text_block'};
 for(const [key,value] of [['x',p.position?.[0]],['y',p.position?.[2]],['w',p.size?.[0]],['h',p.size?.[1]]]){
  if(px(value)!=null)window[key]=px(value);
 }
 return window;
}

const operand=v=>typeof v==='string'||Number.isFinite(v);
const formula=(v,ops)=>Array.isArray(v)&&v.length===3&&typeof v[0]==='string'&&
 !!v[0]&&ops.includes(v[1])&&operand(v[2]);
const comparison=v=>formula(v,['=','<','>']);
// These tuples run on the containing event. Keep them intact: the right
// operand may refer to another variable. Never borrow the target's writes.
function assignment(fields,list){
 if(Array.isArray(list)&&list.length&&list.every(v=>formula(v,['set','add'])))
  fields.setExpression=JSON.stringify(list);
}

// creation_scene gives random_choice and legacy_choice precedence over
// dialogs. Neither is a player menu. No condition is executed here.
const routes=new WeakMap();
function branches(part){
 const command=part?.random_choice?'random_choice':part?.legacy_choice?'legacy_choice':null;
 if(!command)return;
 if(routes.has(part))return routes.get(part);
 const list=part[command],result=[];
 routes.set(part,[]);
 if(!Array.isArray(list)||list.length>200000)return [];
 for(const [i,item] of list.entries()){
  let go,condition;
  if(command==='random_choice'){
   if(!Array.isArray(item)||item.length!==2||item[0]!=='go_to')return [];
   go=item[1];
  }else if(object(item)&&i===list.length-1)go=item.go_to;
  else{
   if(!Array.isArray(item)||item.length!==4||!comparison(item.slice(0,3)))return [];
   go=item[3];
   condition=item.slice(0,3);
  }
  if(typeof go!=='string'||!go)return [];
  result.push({command,go,...(condition&&{condition})});
 }
 routes.set(part,result);
 return result;
}
function addressable(part,index=0){
 const routes=branches(part);
 return routes?!Number(index)&&routes.length>0:Array.isArray(part?.dialogs)&&object(part.dialogs[index]);
}

function models({name,script,lang}){
 const p=script.parameters,panelStyle=p.text_panel,window=panel(panelStyle);
 const local=v=>typeof v==='string'?v:typeof v?.[lang]==='string'?v[lang]:'';
 const scenes=[],todo=new Set([p.launch_story]);
 let events=0;
 // go_to accepts either a block ID or block,scene,dialog. Resolve only
 // script addresses and follow each reachable block once, even on loops.
 function target(go){
  if(typeof go!=='string'||go==='tue_go')return {};
  const m=/^([^,]+)(?:,(0|[1-9]\d*),(0|[1-9]\d*))?$/.exec(go);
  if(!m||!Array.isArray(script[m[1]]))return {};
  if(!addressable(script[m[1]][m[2]||0],m[3]))return {};
  todo.add(m[1]);
  return {target:go,targetKind:'label'};
 }
 for(const key of todo){
  const model={name:name+'#'+key,records:[],choices:[]};
  let after=-1;
  for(const [s,part] of script[key].entries()){
   const arms=branches(part);
   if(arms){
    for(const [i,{go,...fields}] of arms.entries()){
     if(++events>200000)return [];
     add(model,s+'.branch'+i,'unknown','',{role:'branch',conditional:true,...fields,...target(go)});
    }
    after=-1;
    continue;
   }
   if(!Array.isArray(part?.dialogs))continue;
   for(const [i,d] of part.dialogs.entries()){
    if(++events>200000)return [];
    if(!object(d))continue;
    const pos=s+'.'+i;
    const jump=target(d.go_to);
    const command=local(d.text)?'text':'text_add',raw=local(d[command]);
    if(raw){
     const body={...content(raw),...jump,command,window,lang};
     assignment(body,d.variables);
     if(command==='text_add')body.mode='append';
     display(body,d.color_text||panelStyle.color_text,px(panelStyle.size_text||p.font_size));
     const id=typeof d.name==='string'&&object(p.characters)&&Object.hasOwn(p.characters,d.name)?d.name:null;
     const actor=id?p.characters[id]:d.name;
     if(id)body.speakerId=id;
     const label=local(actor);
     if(label&&(object(actor)||!/[<>]/.test(label))){
      const speaker=content(label);
      if(speaker.refs){
       if(!speaker.text&&speaker.refs.length===1)body.speakerRef=speaker.refs[0].ref;
       else body.speakerTemplate=speaker;
      }else if(speaker.text){
       body.speaker=speaker.text;
       display(speaker,actor.color_text,px(p.name_panel?.size_text||p.font_size));
       add(model,pos+'.name','speaker-name','',speaker);
      }
     }
     if(body.text)after=add(model,pos,d.name?'dialogue':'narration','',body).index;
     else if(body.refs)add(model,pos,'template','',body);
    }
    if(!Array.isArray(d.choice))continue;
    const rows=[];
    for(const [n,opt] of d.choice.entries()){
     if(++events>200000)return [];
     if(!object(opt)||opt.url||opt.text_from)continue;
     const go=opt.go_to;
     if(go==='load'||(typeof go==='string'&&go.startsWith('tue_')&&go!=='tue_go'))continue;
     const jump=opt.js?{}:target(go),label=local(opt.text);
     if(!label)continue;
     const choice={...content(label),...jump,command:'choice',lang};
     if(!choice.text)continue;
     if(!opt.js)assignment(choice,opt.variables);
     if(opt.show_if){
      choice.conditional=true;
      const test=opt.show_if;
      if(Array.isArray(test)&&test.length>1&&typeof test[0]==='boolean'&&test.slice(1).every(comparison))
       choice.condition=test;
     }
     display(choice,opt.color_text,px(opt.size_text||p.font_size));
     rows.push(add(model,pos+'.option'+n,'choice','',choice));
    }
    addGroup(model,after,rows);
   }
  }
  if(model.records.length)scenes.push(model);
 }
 return scenes;
}
module.exports={
 sources:entries=>[...new Set(projects(entries).flatMap(p=>p.sources))],
 scenes:entries=>projects(entries).flatMap(models)
};
