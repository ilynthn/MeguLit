// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup,unityRuby}=require('./semantic-rows.cjs');
const {localObjects}=require('./unity-script-refs.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');

// Fungus Writer processes brace tags before handing rich text to Unity.
// {punch} affects a screen/GameObject, not a range of glyphs. {audio}
// triggers a sound effect, never the Say command's voice-over.
function markup(raw){
 const source=raw.trim().replace(/\\n/g,'\n');
 const controls=[],refs=[];
 let at=0,text='',offset=0,trim=false;
 function append(part){
  if(trim&&part){part=part.trimStart();trim=false;}
  text+=part;
  offset+=stripRichText(part.replace(unityRuby,'$3')).length;
 }
 for(const m of source.matchAll(/\{([^{}]+)\}/g)){
  append(source.slice(at,m.index));
  at=m.index+m[0].length;
  const tag=m[1],[key,value]=tag.split('=');
  if(tag.startsWith('$')){
   for(let i=controls.length-1;i>=0&&controls[i].at===offset;i--)controls[i].beforeRef=true;
   refs.push({ref:tag.slice(1),start:offset,end:offset});
  }else if(/^\/?(?:b|i|color|size|link)$/.test(key))text+='<'+tag+'>';
  else if(tag==='wc'||tag==='wi'||tag==='c'){
   if(tag!=='c')controls.push({at:offset,type:'wait'});
   if(tag!=='wi'){controls.push({at:offset,type:'clear'});trim=true;}
  }else if(tag==='x'){
   controls.push({at:offset,type:'noWait'});
   at=source.length;
   break;
  }else if(/^(?:w|wvo|[vh]?punch|flash|\/?wp|\/?s)$/.test(key)){
   controls.push({at:offset,type:key==='w'?'pause':key==='wvo'?'waitVoice':key,...(value&&{value})});
  }else if(!/^(?:audio(?:loop|pause|stop)?|m)$/.test(key))append(m[0]);
 }
 append(source.slice(at));
 return {text,...(controls.length&&{controls}),...(refs.length&&{refs})};
}

function blocks(buf,parsed,name){
 const candidates=parsed.objects.filter(o=>o.type===114&&o.tree?.some(n=>n.name==='commandList'));
 if(!candidates.length)return [];
 const {read,clip}=localObjects(buf,parsed),models=[],byId=new Map();
 for(const obj of candidates){
  const data=read({m_FileID:0,m_PathID:obj.id});
  if(data?.blockName&&typeof data.blockName==='string'&&Array.isArray(data.commandList)&&Number.isInteger(data.itemId))byId.set(obj.id,data);
 }
 for(const [id,block] of byId){
  const scene={name:name+'#'+block.blockName+'@'+id,records:[],choices:[]};
  let after=-1,options=[];
  function flush(){
   if(!options.length)return;
   addGroup(scene,after,options);
   options=[];
  }
  for(const [pos,ref] of block.commandList.entries()){
   const cmd=read(ref);
   if(typeof cmd?.text==='string'&&cmd.targetBlock&&'hideIfVisited' in cmd){
    const hide=cmd.hideThisOption;
    const variable=hide?.booleanRef?.m_PathID;
    if((!variable&&hide?.booleanVal)||!cmd.text.trim())continue;
    const target=cmd.targetBlock.m_FileID===0&&byId.get(cmd.targetBlock.m_PathID)?.blockName;
    options.push(add(scene,pos,'choice',cmd.text,{
     ...(target&&{target}),...((cmd.hideIfVisited||variable)&&{conditional:true}),
    }));
    continue;
   }
   flush();
   if(typeof cmd?.storyText!=='string'||!cmd.character||!cmd.voiceOverClip||!('waitForClick' in cmd))continue;
   if(cmd.showAlways===0&&cmd.showCount===0)continue;
   const {text,...fields}=markup(cmd.storyText);
   if(!text)continue;
   const actor=read(cmd.character),speaker=actor?.nameText;
   const speakerId=read(actor?.m_GameObject,1)?.m_Name;
   if(typeof speaker==='string'&&speaker){
    add(scene,pos+'.name','speaker-name',speaker);
    fields.speaker=speaker;
   }
   if(typeof speakerId==='string'&&speakerId)fields.speakerId=speakerId;
   const voice=clip(cmd.voiceOverClip);
   if(voice){
    fields.voice=voice;
    if(fields.speakerId)fields.voiceOwner=fields.speakerId;
   }
   if(cmd.extendPrevious!=null)fields.page=!cmd.extendPrevious;
   const dialog=read(cmd.setSayDialog?.m_PathID?cmd.setSayDialog:actor?.setSayDialog);
   const windowId=read(dialog?.m_GameObject,1)?.m_Name;
   if(typeof windowId==='string'&&windowId)fields.window={id:windowId};
   const row=add(scene,pos,cmd.character.m_PathID?'dialogue':'narration',text,fields);
   after=row.index;
   if(!row.controls?.some(c=>c.type==='noWait')){
    if(cmd.waitForClick)(row.controls??=[]).push({at:row.text.length,type:'wait'});
    else row.pageControl='noWait';
   }
  }
  flush();
  if(scene.records.length)models.push(scene);
 }
 return models;
}
module.exports={blocks,markup};
