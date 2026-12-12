// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Offline only. Follow Monogatari's script/character tables and actions, never
// run JavaScript or read the player's language, preference or storage values.
const {structure,commands}=require('./monogatari-rows.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {decodeText}=require('./kit.cjs');
const {substitutions}=require('./scenario-events.cjs');

const sourceName=/^(.*\/)?(?:js\/(?:script(?:[-_.][^/]*)?|assets|characters|translations)|script\/[^/]+)\.js$/i;
function projects(entries){
 const roots=new Map(),files=new Map();
 for(const e of entries){
  files.set(e.name.toLowerCase(),e);
  const m=sourceName.exec(e.name);
  if(!m)continue;
  const root=(m[1]||'').toLowerCase();
  if(!roots.has(root))roots.set(root,{scripts:[]});
  roots.get(root).scripts.push(e);
 }
 for(const [root,project] of roots){
  project.index=files.get(root+'index.html')||files.get(root+'index.htm');
  // "let script" is a generic binding. A marker in a different nested
  // project cannot establish that this file belongs to Monogatari v1.
  const marker=files.get(root+'js/monogatari.js')||files.get(root+'js/monogatari.min.js')||files.get(root+'monogatari.js');
  const pair=[files.get(root+'js/options.js'),files.get(root+'js/storage.js')];
  project.markers=marker?[marker]:pair.every(Boolean)?pair:[];
 }
 return [...roots.values()];
}
function sources(entries){
 const files=projects(entries).flatMap(({scripts,index,markers})=>[...scripts,...markers,...(index?[index]:[])]);
 return [...new Set(files.map(e=>e.from||e.name))];
}

// Only whole top-level declarations and calls. A bound object is usable only
// in its declaring file and with no other uses that could change its value.
function declarations(source,name,jsStrings){
 const tokens=[];
 jsStrings(source,tokens);
 const tree=structure(tokens,true);
 if(!tree)return [];
 const {pairs,members,literal}=tree;
 const refs=new Map(),bindings=new Map(),calls=[];
 for(let i=0;i<tokens.length;i++){
  const key=tokens[i];
  if(typeof key==='string'&&tokens[i-1]!=='.'&&tokens[i+1]!==':')refs.set(key,(refs.get(key)||0)+1);
 }
 const boundary=i=>i===tokens.length||[';','monogatari','let','const','var'].includes(tokens[i]);
 for(let i=0;i<tokens.length;){
  if(tokens[i]===';'){i++;continue;}
  const key=tokens[i+1];
  if(['let','const','var'].includes(tokens[i])&&tokens[i+2]==='='&&tokens[i+3]==='{'&&boundary(pairs.get(i+3)+1)){
   bindings.set(key,i+3);
   i=pairs.get(i+3)+1;
   continue;
  }
  if(tokens[i]==='monogatari'&&key==='.'&&tokens[i+3]==='('&&boundary(pairs.get(i+3)+1)){
   const op=tokens[i+2],args=[...members(i+3)];
   if(['script','characters','character','assets','translation'].includes(op)){
    const keyed=['character','assets','translation'].includes(op);
    const id=keyed&&literal(args[0]?.[0]);
    if(args.length===(keyed?2:1)&&(!keyed||id&&args[0][1]===args[0][0]+1)){
     const [at,end]=args.at(-1);
     const value=tokens[at]==='{'&&pairs.get(at)+1===end?at:
      end===at+1&&refs.get(tokens[at])===2?bindings.get(tokens[at]):null;
     if(value!=null)calls.push({op,id,value,name,tree,tokens});
    }
   }
   i=pairs.get(i+3)+1;
   continue;
  }
  const args=tokens[i]==='function'?i+2:i+3;
  if((tokens[i]==='function'||tokens[i]==='async'&&key==='function')&&tokens[args]==='('){
   const body=pairs.get(args)+1;
   if(tokens[body]==='{'){i=pairs.get(body)+1;continue;}
  }
  // Skip the whole statement, including parentheses and callback bodies.
  while(i<tokens.length&&tokens[i]!==';')i=(pairs.get(i)??i)+1;
 }
 // v1.4.1 js/script.js defines globals rather than registering methods.
 for(const key of ['characters','voice','script']){
  if(bindings.has(key)&&refs.get(key)===1&&/\/js\/script\.js$/i.test('/'+name))
   calls.push({op:key==='voice'?'assets':key,id:key==='voice'?'voices':null,value:bindings.get(key),name,tree,tokens,legacy:true});
 }
 return calls;
}

const dynamic=/{{[^{}\s]+}}|_\([^()\s]+\)/;
const hex=/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
function register(map,key,value){
 if(!map.has(key))map.set(key,value);
 else if(map.get(key)!==value)map.set(key,null); // load order unknown
}
function tables(calls){
 const actors=new Map(),voices=new Map(),languages=new Map();
 const properties={name:'Name',color:'Color',nvl:null,default_expression:'Face',directory:'Directory'};
 for(const {op,id,value,tokens,tree:{object,literal},legacy} of calls){
  if(op==='assets'&&id==='voices'){
   for(const [key,at] of object(value))register(voices,key,literal(at));
  }else if(op==='characters'||op==='character'){
   for(const [key,at] of op==='character'?[[id,value]]:object(value)){
    if(tokens[at]!=='{')continue;
    const data=object(at),actor=actors.get(key)||new Map();
    for(const [field,old] of Object.entries(properties)){
     const index=data.get(legacy||old&&data.has(old)?old:field);
     if(index===undefined)continue;
     const v=field==='nvl'?tokens[index]:literal(index);
     register(actor,field,v);
    }
    const images=data.get(legacy||data.has('Side')?'Side':'expressions');
    if(images!==undefined&&tokens[images]!=='{')actor.set('dynamicImages',true);
    for(const [expression,index] of object(images))register(actor,'expression:'+expression,literal(index));
    actors.set(key,actor);
   }
  }else if(op==='translation'){
   const table=languages.get(id)||new Map();
   function entries(at,prefix,depth){
    for(const [key,v] of object(at)){
     if(tokens[v]==='{'&&depth<10)entries(v,prefix+key+'.',depth+1);
     else register(table,prefix+key,literal(v));
    }
   }
   entries(value,'',0);
   languages.set(id,table);
  }
 }
 return {actors,voices,languages};
}
function translate(raw,language,tables){
 if(!language||!raw)return raw;
 const words=tables.get(language),english=tables.get('English');
 return raw.replace(/_\(([^()\s]+)\)/g,(m,key)=>(words?.has(key)?words.get(key):english?.get(key))??m);
}

// TypeWriter processes its own markers only on dialog text. Names, input
// prompts and option buttons use HTML separately, without typing effects.
const effects=new Set(('bold italic big small shake shake-hard shake-slow shake-little shake-horizontal shake-vertical '+
 'wave wave-slow wave-fast fade fade-slow blur scale scale-bounce slide-up slide-down glitch glitch-hard glitch-slow '+
 'impact redacted invisible-ink handwriting strike flicker angry scared happy sad mysterious excited whisper shout '+
 'dizzy dreamy robotic static rainbow glow').split(' '));
const styles={b:'bold',strong:'bold',i:'italic',em:'italic',u:'underline',s:'strike'};
function entities(raw){
 return raw.replace(/&(amp|gt|lt|nbsp|quot|apos|#\d+|#x[\da-fA-F]+);/g,(m,k)=>{
  if(k[0]!=='#')return {amp:'&',gt:'>',lt:'<',nbsp:'\u00a0',quot:'"',apos:"'"}[k];
  const n=k[1]==='x'?parseInt(k.slice(2),16):Number(k.slice(1));
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):m;
 });
}
function render(raw,typing=false){
 const result={},open=[];
 let text='',last=0;
 // UTF-16 offsets in rendered text. Preserve unsupported syntax literally.
 for(const m of raw.matchAll(/{{([^{}\s]+)}}|_\([^()\s]+\)|\{\/?[a-z-]+(?:[:\s]\d+)?\}|<ruby>(?:<rb>)?([^<>]+)(?:<\/rb>)?(?:<rp>[^<>]*<\/rp>)?<rt>([^<>]+)<\/rt>(?:<rp>[^<>]*<\/rp>)?<\/ruby>|<\/?(?:br|b|strong|i|em|s|u|span)(?:\s+style\s*=\s*(?:"[^"]*"|'[^']*'))?\s*\/?>/gi)){
  const token=m[0];
  text+=entities(raw.slice(last,m.index));
  last=m.index+token.length;
  const at=text.length;
  if(m[1]||token.startsWith('_(')){
   (result.refs??=[]).push({start:at,end:at,ref:m[1]||token});
   for(let i=(result.controls?.length||0)-1;i>=0&&result.controls[i].at===at;i--)result.controls[i].beforeRef=true;
  }else if(m[2]&&!dynamic.test(token)){
   const base=entities(m[2]),reading=entities(m[3]);
   text+=base;
   (result.ruby??=[]).push([base,reading]);
   (result.readings??=[]).push({start:at,end:text.length,reading});
  }else if(/^<br\b/i.test(token))text+='\n';
  else{
   const marker=token[0]==='{',closing=token[1]==='/';
   const tag=/^[<{]\/?([a-z-]+)/i.exec(token)?.[1];
   const key=marker?tag:tag.toLowerCase();
   const wait=/^\{(pause|speed)[:\s](\d+)\}$/.exec(token);
   if(typing&&wait&&Number.isSafeInteger(+wait[2])){
    (result.controls??=[]).push(wait[1]==='pause'?{type:'pause',ms:+wait[2],at}:{type:'speed',percent:+wait[2],at});
    continue;
   }
   if(marker&&(!typing||!effects.has(key))||!marker&&key!=='span'&&!Object.hasOwn(styles,key)){
    text+=token;
    continue;
   }
   if(closing){
    if(open.at(-1)?.tag!==token[0]+key)continue;
    const {start,formats,firstRef}=open.pop();
    // A substituted name can be the entire styled span. Literal ranges
    // alone cannot cover the zero-width slot before it is observed.
    for(let i=firstRef;i<(result.refs?.length||0);i++){
     const ref=result.refs[i];
     for(const style of formats){
      if(style.color)ref.color??=style.color;
      else (ref.effects??=[]).push(style);
     }
    }
    if(at>start)for(const style of formats){
     const field=style.color?'colors':'effects';
     (result[field]??=[]).push({...style,start,end:at});
    }
   }else{
    const formats=[];
    if(key!=='span')formats.push({type:marker?key:styles[key],value:'true'});
    const style=/\sstyle\s*=\s*["']([^"']*)["']/i.exec(token)?.[1];
    const css=new Map((style||'').split(';').map(d=>d.split(':').map(part=>part.trim())));
    if(hex.test(css.get('color')))formats.push({color:css.get('color')});
    const size=/^(\d{1,4})px$/.exec(css.get('font-size'));
    if(size)formats.push({type:'size',value:size[1]});
    open.push({tag:token[0]+key,start:at,formats,firstRef:result.refs?.length||0});
   }
  }
 }
 return {text:text+entities(raw.slice(last)),...result};
}

function template(raw){
 const result=substitutions(raw,/({{[^{}\s]+}}|_\([^()\s]+\))/g);
 for(const r of result.refs)if(r.ref.startsWith('{{'))r.ref=r.ref.slice(2,-2);
 return result;
}
function jump(raw){
 const match=/^jump ([^ ]+)$/.exec(raw);
 if(!match)return {};
 const key=match[1];
 if(dynamic.test(key))return {targetTemplate:template(key)};
 return {target:key,targetKind:'label'};
}

function labelScene(call,label,at,language,tables,hasLog){
 const {tree:{members,object,literal,pairs},legacy}=call;
 const {actors,voices,languages}=tables;
 const translateLine=raw=>translate(raw,language,languages);
 const read=pos=>translateLine(literal(pos));
 const scene={name:call.name+'/'+(language?language+'/':'')+label,records:[],choices:[]};
 const pending=new Map();
 let current=null;
 function say(pos,raw,branch){
  if(!raw)return;
  const [head]=raw.split(' ');
  // The action words are case sensitive. "next" advances; "Next ..." is text.
  if(commands.has(head)||head==='unload'||head==='$')return;
  const [id,expression]=head.split(':');
  const named=actors.has(id),centered=!named&&id==='centered';
  const narrator=!named&&!centered&&!legacy&&actors.has('_narrator');
  const key=named?id:narrator?'_narrator':null;
  const actor=actors.get(key);
  const special=centered||!legacy&&(id==='narrator'||id==='nvl');
  const fields=render(named||special?raw.slice(head.length+1):raw,!legacy);
  if(!fields.text&&!fields.refs)return;
  const ambiguous=dynamic.test(id)&&raw.includes(' ');
  let kind=named&&key!=='_narrator'?'dialogue':'narration';
  if(ambiguous){kind='unknown';fields.role='body';}
  if(!fields.text)kind='template';
  if(centered){
   fields.window={type:'centered'};
   fields.align='center';
  }else if(!ambiguous){
   if(!legacy&&(!named&&id==='nvl'||actor?.get('nvl')==='true'))fields.window={type:'nvl'};
   else if(!actor?.has('nvl')||actor.get('nvl')==='false'||legacy)fields.window={type:'adv'};
  }
  if(actor&&!ambiguous){
   fields.speakerId=key;
   const name=translateLine(actor.get('name'));
   if(name&&!(key==='_narrator'&&fields.window?.type==='nvl')){
    const plate=render(name);
    if(plate.refs){
     if(!plate.text&&plate.refs.length===1)fields.speakerRef=plate.refs[0].ref;
     else fields.speakerTemplate={text:plate.text,refs:plate.refs};
    }else if(plate.text)fields.speaker=plate.text;
   }
   if(hex.test(actor.get('color')))fields.speakerColor=actor.get('color');
   const picture=expression??actor.get('default_expression');
   if(picture&&fields.window?.type==='adv'&&!dynamic.test(picture)){
    const mapped=actor.has('expression:'+picture)&&(!legacy||expression!==undefined);
    // Only default_expression can itself be a filename. An unknown explicit
    // expression never falls back to this file.
    const file=mapped?actor.get('expression:'+picture):expression===undefined&&!actor.get('dynamicImages')&&picture;
    const dir=actor.get('directory');
    if(file&&!dynamic.test(file)&&(!actor.has('directory')||typeof dir==='string'&&!dynamic.test(dir))){
     fields.face={...(mapped&&{id:picture}),file:dir?dir+'/'+file:file};
    }
   }
  }
  if(pending.size){
   fields.voiceTracks=Array.from(pending,([key,track])=>({key,...track,at:0,
    ...(fields.refs?.[0]?.start===0&&{beforeRef:true})}));
   if(pending.size===1&&fields.voiceTracks[0].voice)fields.voice=fields.voiceTracks[0].voice;
  }
  if(!legacy&&!branch&&hasLog)fields.backlog=true;
  if(fields.speaker)add(scene,pos+'.name','speaker-name','',{text:fields.speaker,...branch,
   ...(fields.speakerColor&&{color:fields.speakerColor})});
  return add(scene,pos,kind,'',{...fields,...branch});
 }
 function branchStatement(pos,raw,condition){
  const branch={conditional:true,condition};
  if(raw?.startsWith('jump '))add(scene,pos,'unknown','',{role:'branch',command:'jump',...branch,...jump(raw)});
  else say(pos,raw,branch);
 }
 function choice(pos,items){
  const prompt=say(pos,read(items.get('Dialog')),{command:'Choice.Dialog'});
  pending.clear();
  const rows=[],replies=[];
  for(const [key,value] of items){
   if(['Dialog','Class','Timer'].includes(key))continue;
   const option=object(value),text=read(option.get('Text'));
   if(!text)continue;
   const action=read(option.get('Do'));
   const condition=option.has('Condition')&&literal(option.get('Condition'))!=='';
   const clickable=!legacy&&option.has('Clickable');
   const row=add(scene,value,'choice','',{...render(text),selection:key,command:'Choice',...jump(action),
    ...(condition&&{conditional:true,condition:{command:'Condition',selection:key}}),
    ...(clickable&&{enabledWhen:{command:'Clickable',selection:key}})});
   rows.push(row);
   if(action&&!action.startsWith('jump '))replies.push({row,action});
  }
  addGroup(scene,prompt?.index??current?.index??-1,rows);
  for(const {row,action} of replies)branchStatement(row.lineId+'.do',action,{choiceGroup:row.choiceGroup,selection:row.selection});
 }
 function command(pos,raw){
  const [op,type,key,...params]=raw.split(' ');
  if(['play','stop','pause'].includes(op)&&type==='voice'){
   current=null;
   if(op!=='play'){
    if(!key||key==='with'||dynamic.test(key))pending.clear();
    else pending.delete(key);
   }else if(key&&key!=='with'&&!dynamic.test(key)){
    const file=voices.has(key)?voices.get(key):key;
    if(legacy)pending.clear();
    const track=file&&!dynamic.test(file)?{voice:file}:{};
    if(!legacy){
     const value=param=>params.includes(param)?params[params.indexOf(param)+1]:null;
     const volume=value('volume'),fade=value('fade');
     if(/^\d{1,3}$/.test(volume)&&+volume<=100)track.volumePercent=+volume;
     if(params.includes('loop'))track.loop=true;
     if(/^(?:\d*\.)?\d+s?$/.test(fade)&&Number.isFinite(parseFloat(fade)))track.fadeSeconds=parseFloat(fade);
    }
    pending.set(key,track);
   }else if(key&&dynamic.test(key))pending.clear();
   return;
  }
  if(op==='wait'||op==='clear'){
   const at=current?.text.length;
   const ms=/^wait +(\d+)\s*$/.exec(raw);
   if(current&&op==='clear'){
    const controls=current.controls??=[];
    if(current.window?.type==='nvl')controls.push({type:'page',at});
    controls.push({type:'clear',at});
    current=null;
   }else if(ms&&current&&Number.isSafeInteger(+ms[1]))(current.controls??=[]).push({type:'pause',at,ms:+ms[1]});
   else if(current&&type&&!key&&dynamic.test(type))(current.controls??=[]).push({type:'pause',at,valueTemplate:template(type)});
   else if(raw.trim()==='wait'&&!legacy){
    if(current)(current.controls??=[]).push({type:'wait',at});
    pending.clear();
   }
   return;
  }
  // These actions advance automatically and don't consume a voice.
  if(!legacy&&(op==='show'&&['scene','background','image','character'].includes(type)
    ||op==='play'&&['music','sound'].includes(type))){current=null;return;}
  if(op==='jump')add(scene,pos,'unknown','',{role:'branch',command:op,...jump(raw)});
  current=say(pos,raw);
  pending.clear();
 }
 for(const [pos,end] of members(at)){
  const raw=pos+1===end&&read(pos);
  if(raw){command(pos,raw);continue;}
  const item=pairs.get(pos)===end-1?object(pos):new Map();
  if(item.has('Choice'))choice(pos,object(item.get('Choice')));
  else if(item.has('Conditional')){
   pending.clear();
   const branches=object(item.get('Conditional'));
   if(branches.has('Condition'))for(const [key,index] of branches){
    if(key==='Condition'||legacy&&!['True','False'].includes(key))continue;
    branchStatement(index,read(index),{command:'Conditional',at:pos,branch:key});
   }
  }else if(item.has('Input')){
   const prompt=read(object(item.get('Input')).get('Text'));
   if(prompt)add(scene,pos,'system','',{command:'Input',...render(prompt)});
  }
  current=null;
  pending.clear();
 }
 return scene;
}

// Dialog.apply writes regular lines only to a mounted dialog-log. The file
// can contain scripts or templates that mention the tag without mounting it.
function logComponent(index){
 if(!index)return false;
 try{
  const html=decodeText(index.read()).replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  const screen=/<game-screen(?:\s[^>]*)?>([\s\S]*?)<\/game-screen\s*>/i.exec(html);
  return !!screen&&/<dialog-log(?:\s[^>]*)?>\s*<\/dialog-log\s*>/i.test(screen[1]);
 }catch{return false;}
}
// script() assigns top-level keys shallowly. A second definition in the
// same file replaces a label (or a whole language). Never use directory
// enumeration order to pick a winner between independent source files.
function scriptsByKey(calls){
 const active=new Map();
 for(const call of calls){
  if(call.op!=='script')continue;
  for(const [key,at] of call.tree.object(call.value)){
   const previous=active.get(key);
   if(active.has(key)&&previous?.call.name!==call.name)active.set(key,null);
   else active.set(key,{key,at,call});
  }
 }
 return [...active.values()].filter(Boolean);
}
function models(entries,jsStrings){
 const result=[];
 for(const {scripts,index,markers} of projects(entries)){
  const all=scripts.flatMap(e=>{
   try{return declarations(decodeText(e.read()),e.name,jsStrings);}catch{return [];}
  });
  const modern=all.some(c=>!c.legacy&&c.op==='script');
  const calls=all.filter(c=>modern?!c.legacy:markers.length&&c.legacy);
  const setup=tables(calls),hasLog=modern&&logComponent(index);
  const root=scriptsByKey(calls);
  const flat=root.some(({call,at})=>call.tokens[at]==='[');
  for(const {call,key,at} of root){
   const language=flat?null:key;
   for(const [label,pos] of flat?[[key,at]]:call.tree.object(at)){
    if(call.tokens[pos]!=='['||dynamic.test(label))continue;
    const scene=labelScene(call,label,pos,language,setup,hasLog);
    if(scene.records.length)result.push(scene);
   }
  }
 }
 return result;
}

module.exports={models,sources};
