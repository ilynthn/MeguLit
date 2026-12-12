// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup,unityRuby,rendered,formattedSlots}=require('./semantic-rows.cjs');
const {localObjects}=require('./unity-script-refs.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');
const {conversation,characterLookup,flag}=require('./fungus-conversation.cjs');

// Fungus Writer processes brace tags before handing rich text to Unity.
// {punch} affects a screen/GameObject, not a range of glyphs. {audio}
// triggers a sound effect, never the Say command's voice-over.
function markup(raw,display=false){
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
   const start=display?text.length:offset;
   refs.push({ref:tag.slice(1),start,end:start});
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
 if(display){
  const value=refs.length?formattedSlots(text,refs):rendered(text);
  if(controls.length){
   for(const control of controls)control.at=Math.min(control.at,value.text.length);
   value.controls=[...(value.controls||[]),...controls].sort((a,b)=>a.at-b.at);
  }
  return value;
 }
 return {text,...(controls.length&&{controls}),...(refs.length&&{refs})};
}

// Menu uses SubstituteVariables and a text adapter, not the Say writer.
// A literal {w} in a button label must not turn into an automatic pause.
function label(raw){
 const slots=[];
 let text='',last=0;
 for(const m of raw.matchAll(/\{\$([^{}]+)\}/g)){
  text+=raw.slice(last,m.index);
  slots.push({ref:m[1],start:text.length});
  last=m.index+m[0].length;
 }
 return slots.length?formattedSlots(text+raw.slice(last),slots):rendered(raw);
}

function blocks(buf,parsed,name){
 const candidates=parsed.objects.filter(o=>o.type===114&&o.tree?.some(n=>n.name==='commandList'));
 if(!candidates.length)return [];
 const {read,clip}=localObjects(buf,parsed),models=[],byId=new Map(),labels=new Set(),ambiguous=new Set();
 let lookup;
 for(const obj of candidates){
  const data=read({m_FileID:0,m_PathID:obj.id});
  if(data?.blockName&&typeof data.blockName==='string'&&Array.isArray(data.commandList)&&Number.isInteger(data.itemId)){
   byId.set(obj.id,data);
   if(labels.has(data.blockName))ambiguous.add(data.blockName);
   labels.add(data.blockName);
  }
 }
 function target(ptr){
  const label=ptr?.m_FileID===0&&byId.get(ptr.m_PathID)?.blockName;
  if(label&&!ambiguous.has(label))return label;
 }
 function dialogName(ptr){return read(read(ptr)?.m_GameObject,1)?.m_Name;}
 for(const [id,block] of byId){
  const scene={name:name+'#'+block.blockName+'@'+id,records:[],choices:[]};
  let after=-1,options=[];
  function flush(){
   if(!options.length)return;
   addGroup(scene,after,options);
   options=[];
  }
  function say(pos,raw,actor,kind,cmd,{page,wait,pause}){
   const fields=markup(raw,true);
   if(!fields.text&&!fields.refs?.length)return;
   fields.command=cmd?'Say':'Conversation';
   if(!fields.text)kind='template';
   if(kind==='unknown')fields.role='body';
   const speakerId=read(actor?.m_GameObject,1)?.m_Name;
   if(typeof speakerId==='string'&&speakerId)fields.speakerId=speakerId;
   // SayDialog uses the GameObject name only for an explicitly blank nameText.
   const display=actor?.nameText===''?fields.speakerId:actor?.nameText;
   if(typeof display==='string'&&display){
    const {text,refs}=label(display);
    if(refs?.length){
     if(!text&&refs.length===1)fields.speakerRef=refs[0].ref;
     else fields.speakerTemplate={text,refs};
    }else if(text){
     add(scene,pos+'.name','speaker-name',text);
     fields.speaker=text;
    }
   }
   if(cmd){
    const voice=clip(cmd.voiceOverClip);
    if(voice){
     fields.voice=voice;
     if(fields.speakerId)fields.voiceOwner=fields.speakerId;
    }
    if(cmd.showAlways===0)fields.conditional=true;
   }
   if(page!==undefined)fields.page=page;
   const windowId=dialogName(cmd?.setSayDialog?.m_PathID?cmd.setSayDialog:actor?.setSayDialog);
   if(typeof windowId==='string'&&windowId)fields.window={id:windowId};
   const row=add(scene,pos,kind,'',fields);
   if(kind!=='template')after=row.index;
   if(row.controls?.some(c=>c.type==='noWait'))return;
   const at=row.text.length;
   if(pause)(row.controls??=[]).push({at,type:'pause',value:pause});
   if(wait)(row.controls??=[]).push({at,type:'wait'});
   else if(wait===false)row.pageControl='noWait';
   if(cmd?.waitForVO)(row.controls??=[]).push({at,type:'waitVoice'});
  }
  for(const [pos,ref] of block.commandList.entries()){
   const cmd=read(ref);
   if(cmd?.m_Enabled===0)continue;
   if(typeof cmd?.text==='string'&&cmd.targetBlock&&'hideIfVisited' in cmd){
    const hide=cmd.hideThisOption;
    const variable=hide?.booleanRef?.m_PathID;
    if((!variable&&hide?.booleanVal)||!cmd.text.trim())continue;
    const dest=target(cmd.targetBlock),enabled=flag(cmd.interactable);
    const windowId=dialogName(cmd.setMenuDialog);
    options.push(add(scene,pos,'choice','',{
     ...label(cmd.text),command:'Menu',...(dest&&{target:dest}),
     ...((cmd.hideIfVisited&&cmd.targetBlock.m_PathID||variable)&&{conditional:true}),
     ...(enabled!==undefined&&{enabledWhen:enabled}),...(windowId&&{window:{id:windowId}}),
    }));
    continue;
   }
   const shuffled=options.length&&(cmd?.shuffleMode===0||cmd?.shuffleMode===1);
   flush();
   if(shuffled){
    add(scene,pos,'system','',{command:'MenuShuffle',mode:cmd.shuffleMode?'Once':'Every'});
    continue;
   }
   if(cmd?.targetBlock&&cmd.targetFlowchart&&cmd.startLabel&&Number.isInteger(cmd.startIndex)&&Number.isInteger(cmd.callMode)){
    // A nonzero start index or a runtime label does not identify the top
    // of a block. Keep the command, without inventing an entry point.
    const dest=cmd.targetFlowchart.m_FileID===0&&cmd.startIndex===0&&cmd.startLabel.stringRef?.m_PathID===0&&
     cmd.startLabel.stringVal===''&&target(cmd.targetBlock);
    const mode=['Stop','Continue','WaitUntilFinished','StopThenCall'][cmd.callMode];
    add(scene,pos,'system','',{command:'Call',...(mode&&{mode}),...(dest&&{target:dest,targetKind:'label'})});
    continue;
   }
   if(cmd?.conversationText&&cmd.clearPrevious&&cmd.waitForInput&&cmd.waitForSeconds){
    lookup??=characterLookup(parsed,read);
    conversation(cmd,lookup,(line,text,actor,options)=>say(pos+'.'+line,text,actor,actor?'dialogue':'unknown',null,options));
    continue;
   }
   if(typeof cmd?.storyText!=='string'||!cmd.character||!cmd.voiceOverClip||!('waitForClick' in cmd))continue;
   if(cmd.showAlways===0&&cmd.showCount<=0)continue;
   const actor=read(cmd.character);
   say(pos,cmd.storyText,typeof actor?.nameText==='string'?actor:undefined,cmd.character.m_PathID?'dialogue':'narration',cmd,{
    page:cmd.extendPrevious==null?undefined:!cmd.extendPrevious,wait:!!cmd.waitForClick,
   });
  }
  flush();
  if(scene.records.length)models.push(scene);
 }
 return models;
}
module.exports={blocks,markup};
