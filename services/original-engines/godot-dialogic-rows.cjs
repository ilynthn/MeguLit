// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Dialogic 2 timeline events, Godot RichTextLabel and Dialogic text effects.
// No GDScript, expression, or resource referenced from a script is executed.
const {add,addGroup}=require('./semantic-rows.cjs');
const {phrase}=require('./plaintext-markup.cjs');
const {clean}=require('./voice-ref.cjs');
const {characters,role}=require('./godot-dialogic-characters.cjs');
const utf8=new TextDecoder('utf-8',{fatal:true});
const styles=new Map(Object.entries({b:'bold',i:'italic',u:'underline',s:'strike',font_size:'size',font:'font',
 color:'color',bgcolor:'bgcolor',fgcolor:'fgcolor',outline_size:'outline_size',outline_color:'outline_color',
 shake:'shake',wave:'wave',tornado:'tornado',rainbow:'rainbow',pulse:'pulse',fade:'fade',
 center:'align',left:'align',right:'align',fill:'align'}));
const controls=new Set(['n','n+','input','pause','speed','lspeed','aa','ns','portrait','mood','signal','extra_data']);
// RichTextLabel formatting with no equivalent in the line model. Keep the
// enclosed text, never the link target, tooltip, or layout instructions.
const formatting=new Set(['code','indent','url','hint','dropcap','opentype_features','lang','table','cell','ul','ol','hr']);
const glyphs=new Map(Object.entries({
 br:'\n',lb:'[',rb:']',lrm:'\u200e',rlm:'\u200f',lre:'\u202a',rle:'\u202b',lro:'\u202d',rlo:'\u202e',
 pdf:'\u202c',alm:'\u061c',lri:'\u2066',rli:'\u2067',fsi:'\u2068',pdi:'\u2069',
 zwj:'\u200d',zwnj:'\u200c',wj:'\u2060',shy:'\u00ad',
}));
const duration=s=>/^(?:\d+(?:\.\d*)?|\.\d+)!?$/.test(s)?{seconds:parseFloat(s),...(s.endsWith('!')&&{absolute:true})}:{};
function attrs(s){
 const out=Object.create(null);
 for(const m of s.matchAll(/(?:^|\s|\[)(\w+)="((?:[^"\\]|\\.)*)"/g))out[m[1]]=m[2].replace(/\\"/g,'"');
 return out;
}

function inline(raw){
 const p=phrase();
 let offset=0;
 const body=raw.replace(/\[img(?:[\s=][^\]]*)?\][^\[]*\[\/img\]/g,'');
 for(const m of body.matchAll(/\\([\\[\]{}:|])|\[([^\[\]\n]+)\]|\{([^{}\n]+)\}|<([^<>/\n]+\/[^<>\n]+)>/g)){
  p.append(body.slice(offset,m.index));
  offset=m.index+m[0].length;
  if(m[1]){p.append(m[1]);continue;}
  if(m[3]){p.variable(m[3]);continue;}
  // These are computed substitutions. Do not select a random or
  // conditional rendering until an observed line binds the slot.
  if(m[4]||/^if\s+\{/.test(m[2])){p.variable(m[0]);continue;}
  const tag=/^(\/?)([\w+]+)(?:[\s=](.*))?$/.exec(m[2]);
  if(!tag){p.append(m[0]);continue;}
  const [,close,name]=tag,arg=tag[3]?.trim(),type=styles.get(name);
  if(type){
   if(close)p.close(type);
   else p.open(type,type==='align'?name:type==='size'&&/^\d+$/.test(arg)?Number(arg):arg??'true');
  }else if(name==='p'){
   if(close)p.close('align');
   else{
    const align=/(?:^|\s)align=(center|left|right|fill)\b/.exec(arg)?.[1];
    if(align)p.open('align',align);
   }
  }else if(formatting.has(name))continue;
  else if(glyphs.has(m[2]))p.append(glyphs.get(m[2]));
  else if(/^char=[\da-fA-F]{1,8}$/.test(m[2])){
   const point=parseInt(arg,16);
   p.append(point>0&&point<=0x10ffff&&(point<0xd800||point>0xdfff)?String.fromCodePoint(point):m[0]);
  }else if(name==='n'||name==='n+'||name==='input'){
   p.control('wait',{command:name});
   if(name==='n'){p.control('page');p.control('clear');}
  }else if(name==='pause')p.control('pause',duration(arg));
  else if(controls.has(name))p.control(name,arg==null?{}:{value:arg});
  else p.append(m[0]); // Literal inline brackets, e.g. [To be continued].
 }
 p.append(body.slice(offset));
 const result=p.done();
 for(const type of ['size','align']){
  const matches=result.effects?.filter(e=>e.type===type);
  if(matches?.length===1&&!matches[0].start&&matches[0].end===result.text.length)result[type]=matches[0].value;
 }
 return result;
}

function action(command,args){
 if(command==='clear'&&args.text!=='false')return {controls:[{at:0,type:'clear'}]};
 if(command==='wait_input')return {controls:[{at:0,type:'wait'}]};
 if(command==='text_input'&&args.text)return inline(args.text);
 if(command==='voice'&&args.path&&!/[{}]/.test(args.path)){
  const voice=clean(args.path);
  const track={file:args.path,...(voice&&{voice})};
  if(args.bus)track.bus=args.bus;
  if(args.volume&&Number.isFinite(+args.volume))track.volume=+args.volume;
  return {voiceTracks:[track],...(voice&&{voice})};
 }
 if(command==='wait'){
  const wait={at:0,type:'pause',...duration(args.time)};
  for(const key of ['skippable','hide_text'])if(/^(?:true|false)$/.test(args[key]))wait[key]=args[key]==='true';
  return {controls:[wait]};
 }
 if(command==='style'&&args.name)return {layout:{style:args.name}};
 return {};
}
function groupGuard(stack){
 if(!stack.length)return {};
 const tests=stack.map(t=>t.condition);
 return {conditional:true,...(tests.every(Boolean)&&{condition:tests.length===1?tests[0]:tests.map(s=>'('+s+')').join(' && ')})};
}
function option(source,context){
 const split=source.search(/(?<!\\)\||\[\s*if\s+/);
 if(split<0)return {...inline(source),...context};
 const tags=source.slice(split),args=attrs(tags);
 const test=/\[if\s+((?:[^\[\]]|\[[^\]]*\])+)\]/.exec(tags)?.[1].trim();
 const fields={...inline(source.slice(0,split).trimEnd()),...context};
 if(test){
  fields.conditional=true;
  if(args.else==='disable')fields.enabledWhen=test;
  else fields.condition=context.condition?'('+context.condition+') && ('+test+')':test;
 }
 if(args.alt_text)fields.alternative=inline(args.alt_text);
 return fields;
}

function timeline(bytes,name,names){
 const input=utf8.decode(bytes);
 if(input.includes('\0'))return null;
 const lines=input.split(/\r?\n/);
 if(lines.length>100000)return null;
 const scene={name,records:[],choices:[]},groups=[],menus=[],branches=[];
 let pending,after=-1,backlog;
 for(let i=0;i<lines.length;i++){
  const line=i,depth=lines[i].length-lines[i].trimStart().length;
  let value=lines[i].trim();
  if(!value)continue;
  const voice=pending?.depth===depth?pending.fields:{};
  pending=null;
  if(/^(?:#|\/\/)/.test(value))continue;
  while(value.endsWith('\\')&&i+1<lines.length){
   value=value.slice(0,-1)+'\n'+lines[++i].trim();
   if(value.length>32768)return null;
  }
  if(value.length>32768||depth>256)return null;
  const translation=value.indexOf('#id:');
  const tag=translation<0?{}:{translationId:value.slice(translation+4).trim()};
  if(translation>=0)value=value.slice(0,translation).trimEnd();

  const choice=value.startsWith('- ');
  if(choice||/^(?:if|elif|else|label|jump|return|do)(?:\s|:|$)/.test(value))backlog=undefined;
  while(menus.length&&(menus.at(-1).depth>depth||menus.at(-1).depth===depth&&!choice))menus.pop();
  // Associate only an immediate indented jump with a choice. A branch
  // containing additional dialogue or another condition is not a direct jump.
  const parent=menus.at(-1);
  const first=parent?.depth<depth&&parent.pending;
  if(parent)parent.pending=null;
  let prior;
  while(branches.length&&branches.at(-1).depth>=depth)prior=branches.pop();
  const context=groupGuard(branches);
  function system(command,fields){return add(scene,line,'system','',{...context,command,...fields});}

  const guard=/^(if|elif|else)(?:\s+(.+?))?:$/.exec(value);
  if(guard){
   const [,command,test]=guard;
   const previous=command==='if'?[]:prior?.depth===depth?prior.tests:[];
   if(previous.length>=128)return null;
   const condition=command==='if'?test:previous.length?
    [...previous.map(s=>'!('+s+')'),...(test?['('+test+')']:[])].join(' && '):undefined;
   branches.push({depth,condition,tests:[...previous,...(test?[test]:[])]});
   system(command,groupGuard(branches));
   continue;
  }
  if(choice){
   const fields=option(value.slice(2),context);
   if(!fields.text.trim()&&!fields.refs)continue;
   let menu=menus.at(-1);
   if(menu?.depth!==depth){
    menu={depth,after,rows:[]};
    menus.push(menu);groups.push(menu);
   }
   const row=add(scene,line,'choice','',{...fields,...tag});
   menu.rows.push(row);
   menu.pending=row;
   continue;
  }
  const special=/^(join|leave|update|jump|label|return|set|do|end|audio|setting)(?:\s+(.*))?$/.exec(value);
  if(special){
   const [,command,arg='']=special,fields={};
   if(command==='jump'&&/^[^\s{}()]+$/.test(arg)){
    fields.target=arg;fields.targetKind='label';
    if(first)Object.assign(first,fields);
   }
   if(command==='label'&&arg)fields.label=arg.split(/\s+\(/)[0];
   if(command==='set'&&arg)fields.setExpression=arg;
   system(command,fields);
   continue;
  }
  const short=/^\[(\w+)(?:\s+([^\n]*))?\]$/.exec(value);
  if(short&&!styles.has(short[1])&&!formatting.has(short[1])&&!glyphs.has(short[1])&&
     (!controls.has(short[1])||short[1]==='signal')&&!['img','if','p'].includes(short[1])){
   const command=short[1],args=attrs(short[2]||''),fields=action(command,args);
   // Dialogic HistoryEvent actions 1 and 2 explicitly pause/resume simple
   // history. Its state past control flow joins is unknown.
   if(command==='history'){
    if(/^(?:1|pause)$/.test(args.action))backlog=false;
    else if(/^(?:2|resume|start)$/.test(args.action))backlog=true;
    else if(!/^(?:0|clear)$/.test(args.action))backlog=undefined;
    if(depth)backlog=undefined;
   }
   system(command,fields);
   if(command==='voice'&&fields.voiceTracks)pending={depth,fields};
   continue;
  }
  if(value.startsWith('res://')||/^\[(?:background|audio|voice|sound|music|setting|text_input)\s/.test(value))continue;
  let actor=/^(?:"([^"\n]+)"|([^:\s()\\]+))(?:\s*\(([^)\n]*)\))?\s*:\s*/.exec(value);
  // Without a separator, only a declared or explicitly marked actor is
  // unambiguous. Preserve literal times and URLs in ordinary narration.
  if(actor&&!/\s$/.test(actor[0])&&!actor[1]&&!actor[3]&&actor[2]!=='_'&&!names?.has(actor[2]))actor=null;
  const id=actor?.[1]||actor?.[2],person=role(id,names);
  const text=value.slice(actor?.[0].length||0).replace(/^\\(?=[#\-a-zA-Z])/,'');
  const content=inline(text);
  if(!content.text.trim()&&!content.refs)continue;
  const kind=!content.text.trim()?'template':id&&id!=='_'?'dialogue':'narration';
  if(person.speaker)add(scene,line+'.name','speaker-name','',{text:person.speaker,...context});
  const face=actor?.[3];
  const row=add(scene,line,kind,'',{...content,...context,...tag,...person,...voice,...(backlog!=null&&{backlog}),
   ...(face&&names?.has(id)&&!face.includes('{')&&{face})});
  if(kind!=='template')after=row.index;
 }
 for(const g of groups)addGroup(scene,g.after,g.rows);
 return scene.records.length?scene:null;
}

function models(items,names=characters(items)){
 const out=[];
 for(const e of items){
  if(!/\.dtl$/i.test(e.name))continue;
  try{
   const bytes=e.read();
   if(bytes.length>4<<20)continue;
   const scene=timeline(bytes,e.name,names);
   if(scene)out.push(scene);
  }catch{}
 }
 return out;
}
const parse=(bytes,name)=>models([{name,read:()=>bytes}])[0]||null;
module.exports={models,parse,timeline};
