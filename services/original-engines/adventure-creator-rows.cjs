// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const ser=require('./unity-serialized.cjs');
const {localObjects}=require('./unity-script-refs.cjs');
const {add,addGroup,rendered}=require('./semantic-rows.cjs');
const ink=require('./ink-rows.cjs');

// AC 1.86 ActionList / ActionListAsset. A ScriptableObject name, a Japanese
// TextAsset or an unattached ActionSpeech is not evidence of an event.
function has(obj,...names){
 return obj.type===114&&names.every(key=>obj.tree?.some(n=>n.level===1&&n.name===key));
}
function accept(obj){return has(obj,'actions','actionListType','isSkippable');}
const ref=id=>({m_FileID:0,m_PathID:id});
const local=ptr=>ptr?.m_FileID===0&&Number.isSafeInteger(ptr.m_PathID)?ptr.m_PathID:undefined;

// The Speech Manager's direct-reference mode (0) is distinct from its file
// naming, AssetBundle and Addressable modes. Never synthesize a filename.
function speechFiles(manager,clip){
 const lines=new Map();
 if(manager?.referenceSpeechFiles===0&&Array.isArray(manager.lines)){
  for(const row of manager.lines){
   if(row?.textType!==0||!Number.isInteger(row.lineID)||row.lineID<0)continue;
   lines.set(row.lineID,lines.has(row.lineID)?null:row);
  }
 }
 return (id,raw,actor)=>{
  const line=lines.get(id);
  if(!line||line.text!==raw||!!line.isPlayer!==!!actor.player)return {};
  if(line.owner&&!line.isPlayer&&line.owner!==actor.speakerId)return {};
  const voice=clip(line.customAudioClip);
  if(!voice)return {};
  return {voice,...(line.owner&&line.owner===actor.speakerId&&{voiceOwner:line.owner})};
 };
}

// Speech tokens in the AC manual, pp. 345–346. Count the visible UTF-16
// characters between markers, including those inside rich text and ruby.
function markup(source,fromInk=false){
 const raw=source.trim().replace(/\\n/g,'\n').replaceAll('\u0000','');
 const tokens=[],refs=[],controls=[];
 const pattern=/\[(wait|expression|var|localvar|param|token)(?::([^\[\]\r\n]+|\[param:\d+\]))?\]|\{([A-Za-z_]\w*)\}/gi;
 const marked=raw.replace(pattern,(all,key,value,variable)=>{
  if(variable&&!fromInk)return all;
  key=key?.toLowerCase();
  if(!variable&&key!=='wait'&&!value)return all;
  tokens.push(variable?{ref:variable}:key==='wait'?value?{type:'pause',value}:{type:'wait'}:
   key==='expression'?{type:key,value}:{ref:key+':'+value});
  return '\u0000';
 });
 if(!tokens.length)return {text:raw};
 const visible=rendered(marked).text;
 let at=0;
 for(const [i,part] of visible.split('\u0000').entries()){
  at+=part.length;
  const token=tokens[i];
  if(!token)break;
  if(token.ref){
   for(let j=controls.length-1;j>=0&&controls[j].at===at;j--)controls[j].beforeRef=true;
   refs.push({...token,start:at,end:at});
  }else controls.push({...token,at});
 }
 const text=marked.replaceAll('\u0000','');
 const pages=/<page\b/i.test(text)&&rendered(text).controls;
 if(pages)controls.push(...pages);
 return {text,...(refs.length&&{refs}),...(controls.length&&{controls})};
}

function speech(raw,actor,id,voice,background,fromInk=false){
 const {player,...fields}=actor;
 const value=markup(raw,fromInk);
 if(!value.text&&value.refs?.length)return {...value,kind:'template'};
 return {...value,...fields,...voice(id,raw,actor),...(background&&{mode:'background'})};
}

// AC-Ink-Integration, ActionInkRunScript.BuildActionList. The plugin splits
// on the first ASCII colon, even for choices. The runtime passes lineID to
// ActionSpeech. #audio and the stage/sound tags do not assign a voice.
function story(source,name,actors,voice=()=>({}),entries){
 const links=new Map();
 function describe(raw,choice,tags){
  // Do not reinterpret the ':' in an unevaluated Ink expression as a name.
  if(/\{(?![A-Za-z_]\w*\})/.test(raw))return {};
  const at=raw.indexOf(':'),key=at<0?'':raw.slice(0,at).trim(),text=raw.slice(at+1).trim();
  if(choice)return markup(text,true);
  const actor=at<0?{kind:'narration'}:actors.get(key)||{speakerRef:key};
  const id=tags.find(t=>/^lineid\b/i.test(t))?.match(/^lineid\s*=\s*(\d+)$/i)?.[1];
  const background=/^bg$/i.test(tags.findLast(t=>/^(?:no)?bg$/i.test(t))||'');
  return speech(text,actor,Number(id),voice,background,true);
 }
 describe.divert=(key,target)=>{
  if(!target)return;
  if(!links.has(key))links.set(key,new Set());
  links.get(key).add(target);
 };
 const scenes=ink.parse(source,name,describe);
 if(!entries)return scenes;
 const byName=new Map(scenes.map(s=>[s.name,s]));
 const seen=new Set(),out=[];
 const queue=entries.map(entry=>entry?name+'#'+entry:name);
 for(let i=0;i<queue.length;i++){
  const key=queue[i];
  if(seen.has(key))continue;
  seen.add(key);
  const scene=byName.get(key);
  if(scene)out.push(scene);
  for(const group of scene?.choices||[])for(const option of group.options)describe.divert(key,option.target);
  for(const target of links.get(key)||[]){
   const start=name+'#'+target;
   const local=key.split('#').at(-1).split('.')[0]+'.'+target;
   queue.push(byName.has(start)||links.has(start)?start:name+'#'+local);
  }
 }
 return out;
}

// Only unconditional single exits establish the next command. AC.ResultAction
// is Continue / Stop / Skip / RunCutscene. A skipped index never owns a row.
function* commands(actions,read){
 const seen=new Set();
 for(let i=0;i>=0&&i<actions.length&&!seen.has(i);){
  seen.add(i);
  const cmd=read(actions[i]);
  if(!cmd||cmd.isEnabled===0){i++;continue;}
  yield [i,cmd];
  if(!cmd.endings?.length){i++;continue;}
  if(cmd.endings.length!==1)break;
  const edge=cmd.endings[0];
  if(edge?.resultAction===0){i++;continue;}
  if(edge?.resultAction!==2)break;
  const id=local(edge.skipActionActual);
  i=id?actions.findIndex(p=>local(p)===id):id===0?edge.skipAction:-1;
 }
}

function blocks(buf,parsed,name){
 const candidates=parsed.objects.filter(accept);
 if(!candidates.length)return [];
 const {read,object,clip}=localObjects(buf,parsed),lists=new Map(),models=[];
 for(const item of candidates){
  const value=read(ref(item.id));
  if(Array.isArray(value?.actions))lists.set(item.id,value);
 }
 function one(...fields){
  const items=parsed.objects.filter(o=>has(o,...fields));
  if(items.length===1)return read(ref(items[0].id));
 }
 const manager=one('lines','referenceSpeechFiles','separateLines');
 const voice=speechFiles(manager,clip);
 const controller=one('mainStory','varID','inkChoiceMenu');
 const storyObject=object(controller?.mainStory,49);
 const entries=[],actors=new Map();
 const label=id=>name+'#AC@'+id;
 function character(ptr){
  const who=read(ptr);
  if(typeof who?.speechLabel!=='string'||!who.m_GameObject)return;
  const id=read(who.m_GameObject,1)?.m_Name;
  const speaker=who.speechLabel.trim();
  return {kind:'dialogue',...(typeof id==='string'&&id&&{speakerId:id}),...(speaker&&{speaker})};
 }
 function actor(cmd){
  if(cmd.parameterID>=0)return {kind:'unknown',role:'body',speakerRef:'param:'+cmd.parameterID};
  if(cmd.isPlayer)return {kind:'dialogue',player:true,...(cmd.playerID>=0&&{speakerRef:'player:'+cmd.playerID})};
  if(!cmd.constantID&&local(cmd.speaker)===0)return {kind:'narration'};
  return character(cmd.speaker)||{kind:'dialogue'};
 }
 function target(ptr){
  const id=local(ptr),list=lists.get(id);
  if(list?.source===1)return lists.has(local(list.assetFile))?label(local(list.assetFile)):undefined;
  if(list)return label(id);
 }
 for(const [id,list] of lists){
  // ActionListSource.AssetFile uses the referenced asset's list, not the
  // inactive in-scene copy. Local assets are already indexed separately.
  if(list.source===1)continue;
  const scene={name:label(id),records:[],choices:[]};
  let after=-1;
  for(const [pos,cmd] of commands(list.actions,read)){
   if(typeof cmd.messageText==='string'&&cmd.speaker&&Number.isInteger(cmd.lineID)&&'isPlayer' in cmd&&'isBackground' in cmd){
    if(cmd.messageParameterID>=0){
     add(scene,pos,'template','',{refs:[{ref:'param:'+cmd.messageParameterID,start:0,end:0}]});
     continue;
    }
    const who=actor(cmd);
    const parts=manager?.separateLines?cmd.messageText.split(/\r\n?|\n/):[cmd.messageText];
    for(const [i,raw] of parts.entries()){
     const line=parts.length===1?cmd.lineID:undefined;
     const {text,...fields}=speech(raw,who,line,voice,cmd.isBackground);
     if(!text&&fields.kind!=='template')continue;
     const key=parts.length===1?pos:pos+'.'+i;
     if(fields.speaker)add(scene,key+'.name','speaker-name',fields.speaker);
     const row=add(scene,key,fields.kind,text,fields);
     if(row.kind!=='template')after=row.index;
    }
   }else if(cmd.conversation&&'overrideOptions' in cmd&&cmd.parameterID<0){
    const conversation=read(cmd.conversation);
    if(!Array.isArray(conversation?.options))continue;
    const rows=[];
    for(const [i,opt] of conversation.options.entries()){
     if(typeof opt?.label!=='string'||!Number.isInteger(opt.ID)||!('isOn' in opt))continue;
     const {text,...fields}=markup(opt.label);
     if(!text&&!fields.refs?.length)continue;
     const origin=conversation.interactionSource;
     const next=cmd.overrideOptions?undefined:target(origin===0?opt.dialogueOption:origin===1?opt.assetFile:null);
     rows.push(add(scene,pos+'.'+i,'choice',text,{...fields,...(next&&{target:next}),
      ...((!opt.isOn||opt.linkToInventory||opt.autoTurnOff)&&{conditional:true})}));
    }
    addGroup(scene,after,rows);
   }else if(storyObject&&typeof cmd.knot==='string'&&'newStory' in cmd&&
    [cmd.actors,cmd.markers,cmd.sounds,cmd.cameras,cmd.objects].every(Array.isArray)){
    // One mainStory can be resumed by several actions. Do not grant it
    // an actor from a different call site when their casts disagree.
    const cast=new Map();
    for(const ptr of cmd.actors){
     const person=character(ptr),key=person?.speakerId;
     if(!key)continue;
     cast.set(key,cast.has(key)?null:person);
    }
    if(!entries.length){
     for(const [key,person] of cast)if(person)actors.set(key,person);
    }else for(const [key,person] of actors){
     if(!cast.get(key)||cast.get(key).speaker!==person.speaker)actors.delete(key);
    }
    entries.push(cmd.knot.trim());
   }
  }
  if(scene.records.length)models.push(scene);
 }
 if(entries.length&&parsed.little&&storyObject.size<=16*1024*1024){
  const item=ser.textAsset(buf,storyObject);
  if(item){
   const source=item.text.toString('utf8').replace(/^\uFEFF/,'');
   // ACInkIntegration starts Ink.Runtime.Story from the compiled JSON.
   models.push(...story(source,name+'#ink@'+storyObject.id+'.json',actors,voice,entries));
  }
 }
 return models;
}
module.exports={accept,blocks,story};
