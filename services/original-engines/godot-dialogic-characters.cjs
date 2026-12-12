// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const utf8=new TextDecoder('utf-8',{fatal:true});

// Godot Variant text is not JSON. Extract only top-level string pairs.
// Nested portraits, custom_info and constructors (NodePath, Color, ...)
// cannot change the character identity or turn into lines of dialogue.
function dictionary(text){
 const entries=new Map();
 let depth=0,key;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){
   const start=i;
   while(++i<text.length&&text[i]!=='"')if(text[i]==='\\')i++;
   if(depth!==1)continue;
   const value=JSON.parse(text.slice(start,i+1));
   if(key==null)key=value;
   else{
    if(entries.has(key))return null;
    entries.set(key,value);
    key=null;
   }
  }else if('{[('.includes(c))depth++;
  else if('}])'.includes(c)){
   if(--depth===0)return c==='}'?entries:null;
  }else if(depth===1&&c===',')key=null;
 }
 return null;
}

function projectText(bytes){
 const settings=utf8.decode(bytes).split(/^\[/m).find(s=>s.startsWith('dialogic]'));
 const prefix=settings&&/^directories\/dch_directory\s*=\s*(?=\{)/m.exec(settings);
 return prefix?dictionary(settings.slice(prefix.index+prefix[0].length)):undefined;
}

// Godot 4 project.binary (ECFG). Do not deserialize arbitrary variants.
// Only dialogic/directories/dch_directory, Dictionary(27) of String(4).
function projectBinary(bytes){
 if(bytes.toString('ascii',0,4)!=='ECFG')return null;
 let p=4;
 function word(){const n=bytes.readUInt32LE(p);p+=4;return n;}
 function string(end){
  if(word()!==4)throw Error('Invalid character directory');
  const size=word(),start=p;
  p+=size+(4-size%4)%4;
  if(p>end)throw Error('Truncated character directory');
  return utf8.decode(bytes.subarray(start,start+size));
 }
 const count=word();
 if(count>65536)return null;
 for(let i=0;i<count;i++){
  const size=word(),start=p;
  p+=size;
  const length=word(),end=p+length;
  if(end>bytes.length)return null;
  if(bytes.toString('utf8',start,start+size)==='dialogic/directories/dch_directory'){
   if(word()!==27)return null;
   const entries=new Map(),n=word();
   if(n>4096)return null;
   for(let j=0;j<n;j++)entries.set(string(end),string(end));
   return entries.size===n&&p===end?entries:null;
  }
  p=end;
 }
 return undefined;
}

function characters(items){
 const project=items.find(e=>e.name==='project.binary')||items.find(e=>e.name==='project.godot');
 let directory;
 try{
  if(project)directory=project.name==='project.binary'?projectBinary(project.read()):projectText(project.read());
 }catch{return null;}
 if(directory===null)return null;
 const names=new Map(),resources=new Map();
 for(const e of items){
  if(!/\.dch$/i.test(e.name))continue;
  let display;
  try{
   const data=dictionary(utf8.decode(e.read()));
   if(data?.get('@path')==='res://addons/dialogic/Resources/character.gd')display=data.get('display_name');
  }catch{}
  resources.set('res://'+e.name,display);
  if(!directory){
   const id=e.name.split('/').pop().slice(0,-4);
   names.set(id,names.has(id)?undefined:display);
  }
 }
 if(directory)for(const [id,file] of directory)names.set(id,resources.get(file));
 return names;
}

function role(id,names){
 if(!id||id==='_')return {};
 const fields={},dynamic=id.includes('{');
 if(!dynamic)fields.speakerId=id;
 // Dialogic creates an on-the-fly character with display_name=id if the
 // identifier has no resource. Ambiguous or unreadable resources stay unknown.
 const display=dynamic?id:names&&(!names.has(id)?id:names.get(id));
 const ref=display&&/^\{([^{}]+)\}$/.exec(display);
 if(ref)fields.speakerRef=ref[1];
 else if(display&&!display.includes('{'))fields.speaker=display;
 return fields;
}

module.exports={characters,role};
