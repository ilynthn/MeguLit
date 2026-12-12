// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {tokens,literalArgs}=require('./lua-event-tokens.cjs');
const {source}=require('./web-lua-project.cjs');
const {phrase}=require('./plaintext-markup.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const {clean}=require('./voice-ref.cjs');
const id=v=>typeof v==='string'&&/^[_\p{ID_Start}][_\p{ID_Continue}]*$/u.test(v);
const match=(t,i,...keys)=>keys.every((value,j)=>t[i+j]===value);
const audio=/\.(?:ogg|wav|mp3|m4a|opus|flac|aac)$/i;

// The program is LuaJIT, not a sequence of quoted messages. Keep each
// compound literal intact, but do not interpret callbacks or run expressions.
function statements(raw){
 const positions=[],t=tokens(raw,{unicode:true,positions}),out=[];
 if(t.length>250000)return [];
 let depth=0,start=0;
 for(let i=0;i<t.length;i++){
  if(!depth&&(t[i]===';'||i&&raw.slice(positions[i-1],positions[i]).includes('\n'))){
   if(start<i)out.push(t.slice(start,i));
   start=i+Number(t[i]===';');
  }
  if(['{','(','['].includes(t[i]))depth++;
  if(['}',')',']'].includes(t[i]))depth--;
  if(depth<0||depth>64)return [];
 }
 if(depth)return [];
 if(start<t.length)out.push(t.slice(start));
 return out;
}

function textFields(value,style){
 const p=phrase();
 const active=new Set();
 let offset=0;
 const append=s=>p.append(s.replace(/&lt;/g,'<').replace(/&gt;/g,'>'));
 function set(name,value){active.add(name);p.set(name,value);}
 for(const m of value.matchAll(/\$\{([^{}\n]+)\}|<([^<>\n]*)>/g)){
  append(value.slice(offset,m.index));offset=m.index+m[0].length;
  if(m[1]){p.variable(m[1]);continue;}
  const tags=m[2].split(/\s+/);
  const combined=tags[0]==='font';
  if(combined&&tags.length===1){
   for(const key of active)p.close(key);
   active.clear();continue;
  }
  for(const tag of combined?tags.slice(1):tags.slice(0,1)){
   if(/^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(tag))set('color',tag);
   else if(/^\d+$/.test(tag))set('size',Number(tag));
   else if(/^(?:no-)?(?:italic|bold|underline|strike|outline|shadow|glow)$/.test(tag)){
    if(tag.startsWith('no-'))p.close(tag.slice(3));else set(tag,'true');
   }else if(combined&&tag)set('font',tag);
  }
 }
 append(value.slice(offset));
 if(style.wait)p.control('wait',{mode:'normal'});
 if(style.clear)p.control('clear');
 const fields=p.done();
 const sizes=fields.effects?.filter(e=>e.type==='size');
 if(sizes?.length===1&&!sizes[0].start&&sizes[0].end===fields.text.length)fields.size=sizes[0].value;
 else if(style.size)fields.size=style.size;
 return fields;
}

function actor(t){
 if(t[0]!=='Character')return;
 if(t[1]==='('&&t.at(-1)===')')t=t.slice(2,-1);
 else t=t.slice(1);
 if(t[0]!=='{'||t.at(-1)!=='}')return;
 const fields={};
 let depth=0;
 for(let i=1;i<t.length-1;i++){
  if(depth===0&&match(t,i,'name','=')&&[',',';','}'].includes(t[i+3])){
   if(t[i+2]?.text!=null)fields.speaker=t[i+2].text;
   else if(id(t[i+2])&&t[i+2]!=='nil')fields.speakerRef=t[i+2];
  }
  if(['{','(','['].includes(t[i]))depth++;
  if(['}',')',']'].includes(t[i]))depth--;
 }
 return fields;
}
function args(t,i){
 const result=[];
 while(i<t.length){
  if(t[i]?.text!=null){result.push(t[i++].text);continue;}
  if(t[i]==='('&&t[i+1]?.text!=null&&t[i+2]===')'){result.push(t[i+1].text);i+=3;continue;}
  return [];
 }
 return result;
}
function choice(t,i){
 if(t[i++]!=='Choice')return;
 const wrapped=t[i]==='(';
 if(wrapped)i++;
 if(t[i++]!=='{')return;
 const labels=[];
 while(i<t.length&&t[i]!=='}'){
  if(!t[i]?.text?.trim())return;
  labels.push(t[i++].text);
  if([',',';'].includes(t[i]))i++;
  else if(t[i]!=='}')return;
 }
 if(t[i++]!=='}'||wrapped&&t[i++]!==')'||!labels.length)return;
 return {labels,i};
}
function jump(t){
 if(t[0]==='return')t=t.slice(1);
 if(t[0]!=='storyJumpTo')return;
 const call=literalArgs(t,1);
 const file=t[1]?.text&&t.length===2?t[1].text:call?.end===t.length&&call.args.length===1&&call.args[0];
 if(typeof file==='string'&&file&&!/[{}]/.test(file))return {target:file,targetKind:'label'};
}

function timeline(raw,name,style,findAudio){
 const scene={name,records:[],choices:[]},menus=[],stack=[];
 let actors=new Map(style.narrator?[['_',{narrator:true}]]:[]),after=-1,selected,pending,skip=0;
 function restore(frame){
  actors=new Map(frame.before);
  for(const key of frame.changes)if(actors.has(key))actors.set(key,{});
  for(const key of frame.rebound)actors.delete(key);
 }
 function choose(pos,parsed,variable){
  const rows=parsed.labels.map((text,i)=>add(scene,pos+'.choice'+i,'choice','',{text,command:'Choice',selection:i+1}));
  const menu={after,rows,variable,used:new Set()};
  menus.push(menu);return menu;
 }
 for(let [pos,t] of statements(raw).entries()){
  const local=t[0]==='local';
  if(local)t=t.slice(1);
  const prev=pending;pending=null;
  if(t.includes('function')){
   const target=t[0]==='function'?t[1]:t[1]==='='?t[0]:undefined;
   if(!skip&&id(target)&&!['.',':'].includes(t[2]))actors.delete(target);
   if(t.at(-1)!=='end')skip++;
   continue;
  }
  if(skip){
   if(t[0]==='end'||t[0]==='until')skip--;
   else if(['then','do','repeat'].includes(t.at(-1))&&t[0]!=='elseif')skip++;
   continue;
  }
  if(stack.length>64||actors.size>4096)return;
  const block=stack.at(-1);
  if(t[0]==='end'||t[0]==='until'){
   if(block){restore(block);stack.pop();}
   selected=undefined;continue;
  }
  if(t[0]==='if'||t[0]==='elseif'||t[0]==='else'||t[0]==='repeat'||t.at(-1)==='do'){
   let frame=block;
   if(t[0]==='elseif'||t[0]==='else'){
    if(!frame)continue;
    actors=new Map(frame.before);
   }else{
    frame={before:new Map(actors),changes:new Set(),rebound:new Set()};
    stack.push(frame);
   }
   const parsed=choice(t,1);
   if(parsed)frame.menu=choose(pos,parsed);
   else if(selected?.variable&&t[1]===selected.variable)frame.menu=selected;
   const menu=frame.menu,operator=parsed?parsed.i:2;
   let selection;
   if(menu&&!frame.ambiguous&&t[0]==='else'){
    const unused=menu.rows.filter(r=>!menu.used.has(r.selection));
    if(unused.length===1&&menu.used.size)selection=unused[0].selection;
   }else if(menu&&(parsed||menu.variable===t[1])&&match(t,operator,'=','=')&&t[operator+3]==='then'){
    selection=t[operator+2];
   }
   frame.option=undefined;
   if(menu&&Number.isInteger(selection)&&menu.rows[selection-1]&&!menu.used.has(selection)){
    frame.option=menu.rows[selection-1];
    menu.used.add(selection);
   }else if(menu)frame.ambiguous=true;
   frame.at=pos+1;
   continue;
  }
  const ctx=stack.length?{conditional:true,...(block.option&&{selection:block.option.selection})}:{};
  const dest=jump(t);
  if(dest){
   add(scene,pos,'system','',{command:'storyJumpTo',...ctx,...dest});
   if(block?.option&&block.at===pos)Object.assign(block.option,dest);
   continue;
  }
  const key=t[0];
  if(!id(key))continue;
  const assign=t[1]==='='&&t[2]!=='=';
  const menu=choice(t,assign?2:0);
  if(menu&&menu.i===t.length){
   if(assign)actors.delete(key);
   selected=choose(pos,menu,assign?key:undefined);
   continue;
  }
  if(assign){
   if(selected?.variable===key)selected=undefined;
   const info=actor(t.slice(2));
   if(info)actors.set(key,info);else actors.delete(key);
   if(!local)for(const f of stack)f.rebound.add(key);
   continue;
  }
  if(local){actors.delete(key);continue;}
  if(actors.has(key)&&match(t,1,'.','name','=')){
   actors.set(key,t.length===5&&t[4]?.text!=null?{speaker:t[4].text}:{});
   for(const f of stack)f.changes.add(key);
   continue;
  }
  if(!actors.has(key))continue;
  const narrator=actors.get(key).narrator;
  const values=args(t,1);
  if(!values.length||values.length>2)continue;
  let clip=prev?.key===key?prev.clip:null;
  if(audio.test(values[0])){
   const filename=values.shift();
   clip=findAudio(filename)?filename:null;
   if(!values.length){pending={key,clip};continue;}
  }
  if(values.length!==1||audio.test(values[0])||!values[0].trim())continue;
  const content=textFields(values[0],style);
  if(!content.text&&!content.refs)continue;
  const person=narrator?{}:{speakerId:key,...actors.get(key)};
  if(person.speaker)add(scene,pos+'.name','speaker-name','',{text:person.speaker,...ctx});
  const track=clip&&{voice:clean(clip)||clip,...(!narrator&&{voiceOwner:key})};
  const kind=!content.text?'template':narrator?'narration':'dialogue';
  const row=add(scene,pos,kind,'',{command:'Character',...ctx,...person,...content,window:style.window,
   ...(track&&{...track,voiceTracks:[{...track,file:clip}]})});
  if(kind!=='template')after=row.index;
 }
 for(const menu of menus)addGroup(scene,menu.after,menu.rows);
 return scene.records.length?scene:undefined;
}

// Script-local constants only. Never borrow a character sprite's x/y as
// coordinates for the message box.
function display(raw,constants,character){
 const scene=tokens(raw),window={id:'textBox'},style={window};
 const values=new Map();
 for(const t of [constants,scene]){
  for(let i=0;i<t.length;i++){
   if(id(t[i])&&t[i+1]==='='&&Number.isInteger(t[i+2])&&!['.','+','-','*','/'].includes(t[i+3]))values.set(t[i],t[i+2]);
  }
 }
 const number=x=>Number.isInteger(x)?x:values.get(x);
 for(let i=0;i<scene.length;i++){
  if(match(scene,i,'textBox','=','RichTextEx',':','create','{')){
   for(let j=i+6;j<scene.length&&scene[j]!=='}';j++){
    if(match(scene,j,'size','=','const','.','DEFAULT_FONT_SIZE'))style.size=values.get('DEFAULT_FONT_SIZE');
    else if(match(scene,j,'size','=')&&Number.isInteger(scene[j+2]))style.size=scene[j+2];
   }
  }
  if(match(scene,i,'textBox',':','setContentSize','(')&&scene[i+5]===','){
   const w=number(scene[i+4]);
   let h=number(scene[i+6]);
   if(scene[i+7]==='+'&&scene[i+9]===')')h+=number(scene[i+8]);
   else if(scene[i+7]!==')')continue;
   if(w>0&&h>0)Object.assign(window,{w,h,unit:'content'});
  }
 }
 for(let i=0;i<character.length;i++){
  if(match(character,i,'export','(')&&character[i+2]?.text==='_')style.narrator=true;
  if(match(character,i,'routine','.','wait','(')&&character[i+4]?.text==='any_touch')style.wait=true;
  if(match(character,i,'_textObject',':','clear','(',')'))style.clear=true;
 }
 return style;
}
function project(files){
 const init=files.filter(e=>/(?:^|\/)novel\/init\.lua$/.test(e.name));
 if(init.length!==1)return;
 const prefix=init[0].name.slice(0,-'novel/init.lua'.length);
 const named=new Map(files.map(e=>[e.name,e]));
 const need=['novel/init.lua','novel/character.lua','novel/sceneNovel.lua','const.lua'].map(n=>named.get(prefix+n));
 const imports=tokens(source(need[0])),character=tokens(source(need[1])),constants=tokens(source(need[3]));
 const modules=new Set();
 for(let i=0;i<imports.length;i++)if(imports[i]==='require')modules.add(imports[i+1]?.text??literalArgs(imports,i+1)?.args[0]);
 if(!['novel.character','novel.choice','novel.system','novel.commands'].every(m=>modules.has(m)))return;
 if(!character.some((v,i)=>v==='export'&&character[i+1]==='('&&character[i+2]?.text==='Character'))return;
 const i=constants.indexOf('STORY_SCRIPT_DIRECTORY');
 const folder=constants[i+1]==='='&&constants[i+2]?.text;
 if(!folder||!/^[\w-]+(?:\/[\w-]+)*$/.test(folder))return;
 const base=prefix+folder+'/';
 const stories=files.filter(e=>e.name.startsWith(base)&&!e.name.slice(base.length).includes('/'));
 if(!stories.length)return;
 return {stories,style:display(source(need[2]),constants,character),sources:need.filter(Boolean).concat(stories)};
}

// Character_call treats an existing file as a sound and returns the same
// actor for a chained utterance. Validate only a named audio asset within
// the current project. An added or removed clip changes semanticSources.
function clipReader(dir,needed){
 const cache=new Map();
 function candidate(file){
  const names=file.split('/');
  if(names.length>8||names.some(n=>!n||/[ .]$|[<>:"\\|?*\x00-\x1f]|^\.|^(?:saves?|savedata|user|profiles?|logs?|cache)$/i.test(n)))return;
  let root=dir;
  for(const [i,n] of names.entries()){
   root=path.join(root,n);
   try{
    const st=fs.lstatSync(root);
    if(st.isSymbolicLink()||(i===names.length-1?!st.isFile():!st.isDirectory()))return;
   }catch{return;}
  }
  return root;
 }
 return raw=>{
  const file=raw.replace(/\\/g,'/');
  if(cache.has(file))return cache.get(file);
  if(file.length>300||cache.size>=20000)return false;
  const asset=candidate('res/'+file)||candidate(file);
  if(asset)needed.add(asset);
  cache.set(file,!!asset);
  return !!asset;
 };
}
function install(entries){
 function read(dir){
  const files=entries(dir,true,true).filter(e=>/\.lua$/i.test(e.name)&&!/(?:^|\/)(?:\.\.?|saves?|users?|profiles?|logs?)(?:\/|$)/i.test(e.name));
  if(files.length>4096||files.reduce((sum,e)=>sum+e.size,0)>48<<20)return;
  const game=project(files);
  if(!game)return;
  const needed=new Set(game.sources.map(e=>e.from||e.name)),find=clipReader(dir,needed),models=[];
  for(const e of game.stories){
   const scene=timeline(source(e),e.name,game.style,e.packed?()=>false:find);
   if(scene)models.push(scene);
  }
  return {models,sources:[...needed]};
 }
 return {semanticScenes:dir=>read(dir)?.models||[],semanticSources:dir=>read(dir)?.sources||[]};
}
module.exports={install};
