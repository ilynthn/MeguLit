// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup,formattedSlots}=require('./semantic-rows.cjs');
const {stripRichText,richTextColors}=require('../../core/rich-text.cjs');
const {instruction,inlined,flag,literal,position,voice,delay,clearChoice,printerVisibility,setNameplate}=require('./naninovel-commands.cjs');
const authorPrefix=/^([\p{L}_][\p{L}\p{M}\p{N}_-]*(?:\.[\p{L}\p{N}_-]+)?): /u;
const inlineText=s=>s.replace(/\\([\\\[\]{}":])|\[([^\]\n]*)\]/g,(_,literal,command)=>
 literal??(/^br$/i.test(command.trim())?'\n':''));

function audio(fields,e,preceding){
 const tracks=[...preceding,...(e.tracks||[])], ids=e.voiceIds||new Set();
 if(tracks.length)fields.voiceTracks=tracks;
 // The localization key and PlayVoice must not contradict each other.
 if(ids.size>1||tracks.length>1||tracks[0]?.loop)return;
 const clip=tracks[0], ref=ids.values().next().value;
 if(clip&&ref&&clip.voice!==ref)return;
 if(clip||ref)fields.voice=clip?.voice||ref;
 if(clip?.voiceOwner)fields.voiceOwner=clip.voiceOwner;
}
function windows(){
 const scopes=[];
 let nested;
 return (e,depth,fields,body)=>{
  if(/^(?:labelscriptline|goto(?:modified)?|gosub|return|else|endif)$/i.test(e.op))scopes.length=0;
  while(scopes.length>depth+1)scopes.pop();
  if(!scopes[depth]){
   const outer=scopes[depth-1];
   scopes[depth]={id:nested||outer?.id,positions:new Map(outer?.positions)};
  }
  nested=undefined;
  const scope=scopes[depth];
  if(e.kind==='choice'||e.clearChoices){
   if(e.handler||e.position)fields.window={...(e.handler&&{id:e.handler}),...e.position};
   return;
  }
  if(e.dynamicPrinter||(!e.modify&&!body&&!e.reset&&!e.printer&&!e.defaultPrinter))return;
  const id=e.printer||scope.id;
  if(e.modify&&!e.condition)nested=id; // @printer binds all authors in its indented block.
  if(e.default)scope.id=e.condition?undefined:id;
  if(id&&e.modify){
   if(e.condition||e.autoPosition)scope.positions.delete(id);
   else if(e.position)scope.positions.set(id,e.position);
  }
  const pos=e.position||scope.positions.get(id);
  if(id||pos)fields.window={...(id&&{id}),...pos};
 };
}
function finish(row,e){
 if(e.reset)(row.controls??=[]).unshift({type:'clear',at:0});
 for(const c of e.controls||[])(row.controls??=[]).push({...c,at:Math.min(c.at,row.text.length)});
 if(e.waitInput)(row.controls??=[]).push({type:'wait',at:row.text.length});
 for(const effect of e.effects||[])(row.effects??=[]).push(effect);
 if(e.speed!=null&&Number.isFinite(+e.speed)&&row.text)
  (row.effects??=[]).push({type:'speed',value:String(e.speed),start:0,end:row.text.length});
}

// A generic line can compile to Print, Wait, Append, ... with a final
// Append that only closes a TMP span and waits for input. Keep command
// positions intact, carrying open spans only across that exact sequence.
function continuationStyles(events){
 const open=[];
 let previous;
 for(const e of events){
  const same=previous&&previous.line===e.line&&previous.depth===e.depth&&!e.condition;
  if(same&&(e.op==='Wait'||e.op==='WaitForInput'))continue;
  const print=e.kind==='dialogue'||e.kind==='narration';
  if(!print||e.condition||e.dynamicPrinter||e.display){
   open.length=0;
   previous=undefined;
   continue;
  }
  if(!same||!e.append||e.reset||e.printer!==previous.printer)open.length=0;
  previous=e;
  const raw=e.text||'';
  if(open.length)e.text=open.map(t=>t.tag).join('')+raw;
  if(!raw.includes('<'))continue;
  let closed=false;
  const {text}=richTextColors(raw,tag=>{
   const m=/^<(\/?)(size|color|colour|b|i|u|align|font-weight|pos)(?:=[^<>]+)?\s*>$/i.exec(tag);
   if(!m)return;
   const name=m[2].toLowerCase().replace('colour','color');
   if(m[1]){
    const i=open.findLastIndex(t=>t.name===name);
    if(i>=0){open.splice(i,1);closed=true;}
   }else if(open.length<64)open.push({name,tag});
  });
  if(e.append&&closed&&!text.trim()&&!e.speaker&&!e.speakerId)e.formatOnly=true;
 }
}

function rows(name,events,live){
 const scene={name,records:[],choices:[]},groups=new Map(),parents=[];
 const windowOf=windows();
 let lastBody=-1,previousDepth=0,pending=[],previous;
 function flush(depth,handler){
  for(const [key,g] of groups){
   if(g.depth<depth)continue;
   if(handler!==undefined&&handler!=='*'&&handler!==g.handler)continue;
   addGroup(scene,g.after,g.rows);
   groups.delete(key);
  }
 }
 for(const e of events){
  const {id,text='',depth=0}=e;
  let {kind}=e;
  if(kind==='comment'){add(scene,id,kind,text);continue;}
  // Indented choice bodies run after selection. A wait in one cannot display its parent's pending choices.
  while(parents.length&&parents.at(-1).depth>=depth){
   const callback=parents.pop();
   // Sibling menus cannot follow a line that only runs after picking one arm.
   if(!live)lastBody=callback.after;
  }
  const parent=parents.at(-1);
  if(!live&&parent&&!parent.nested){
   // A nested callback takes precedence over goto/gosub/set on @choice.
   parent.nested=true;
   delete parent.row.target;delete parent.row.targetKind;delete parent.row.targetTemplate;delete parent.row.setExpression;
  }
  const jump=/^(?:goto(?:modified)?|gosub)$/i.test(e.op);
  if(!live && parent && !parent.row.target && !parent.row.targetTemplate
      && (/^(?:beginif|if|elseif|unless|while|return)$/i.test(e.op)
      || (jump&&(e.condition||depth!==parent.depth+1||(!e.target&&!e.targetTemplate)))))parent.ambiguous=true;
  if(depth<previousDepth)flush(depth+1);
  if(e.block)flush(depth);
  // Retain the choices shown before @clearChoice as a separate group. A
  // targeted clear must not split other handlers' menus.
  if(e.clearChoices)flush(depth,e.handler||'');
  if(e.formatOnly)kind='system';
  const body=kind==='dialogue'||kind==='narration';
  if(depth!==previousDepth)previous=undefined;
  if(depth!==previousDepth||e.condition)pending=[];
  previousDepth=depth;
  const fields={};
  if(e.op)fields.command=e.op;
  if(e.langs){fields.langs=e.langs;fields.official=true;}
  if(e.append&&!e.formatOnly){
   e.speaker=previous?.speaker;
   e.speakerId=previous?.speakerId;
   e.speakerRef=previous?.speakerRef;
   e.speakerTemplate=previous?.speakerTemplate;
   if(previous)kind=previous.kind;
  }
  if(e.speaker){
   add(scene,id+':name','speaker-name',e.speaker);
   fields.speaker=e.speaker;
  }
  if(e.speakerId)fields.speakerId=e.speakerId;
  if(e.speakerRef)fields.speakerRef=e.speakerRef;
  if(e.speakerTemplate)fields.speakerTemplate=e.speakerTemplate;
  if(e.selection)fields.selection=e.selection;
  if(e.display)Object.assign(fields,e.display);
  if(e.track){
   fields.voice=e.track.voice;
   if(e.track.voiceOwner)fields.voiceOwner=e.track.voiceOwner;
   if(e.track.group)fields.group=e.track.group;
   fields.voiceTracks=[e.track];
   if(!e.block&&!e.condition&&!e.track.loop)pending.push(e.track);
   else pending=[];
  }else{
   if(body)audio(fields,e,e.controls?.some(c=>c.type==='stopVoice'&&c.at===0)?[]:pending);
   pending=[];
  }
  windowOf(e,depth,fields,body||e.formatOnly);
  if(typeof e.waitInput==='boolean')fields.pageControl=e.waitInput?'wait':'noWait';
  if(e.target){fields.target=e.target;fields.targetKind='label';}
  if(e.targetTemplate)fields.targetTemplate=e.targetTemplate;
  if(e.condition){fields.conditional=true;fields.condition=e.condition;}
  if(e.setExpression)fields.setExpression=e.setExpression;
  if(flag(e.lock)===true)fields.enabledWhen=false;
  else if(typeof e.lock==='string'&&e.lock&&flag(e.lock)===undefined)fields.enabledWhen='!('+e.lock+')';
  const row=add(scene,id,kind,e.display?'':text,fields);
  finish(row,e);
  previous=body?row:undefined;
  if(body)lastBody=row.index;
  if(kind==='choice'){
   const key=JSON.stringify([depth,e.handler||'']);
   if(!groups.has(key))groups.set(key,{depth,handler:e.handler||'',after:lastBody,rows:[]});
   groups.get(key).rows.push(row);
   parents.push({row,depth,after:lastBody});
  }else if(jump&&parent?.depth===depth-1&&!parent.ambiguous&&!parent.row.target&&!parent.row.targetTemplate){
   if(e.jump){parent.row.target=e.jump;parent.row.targetKind='label';}
   else if(e.targetTemplate)parent.row.targetTemplate=e.targetTemplate;
  }
 }
 flush(0);
 return scene;
}

const param=p=>p?.hasValue?p.value:undefined;
const coords=(p,unit)=>position(param(p)?.map?.(n=>typeof n==='number'?n:param(n)),unit);
function destination(value,live=false){
 if(typeof value==='string')return live?value:literal(value);
 const name=param(value?.name)||'',label=param(value?.value)||'';
 const target=name&&label?name+'.'+label:name||label;
 return live?target:literal(target);
}
function playlist(asset,localizations=[],options){
 const live=options?.live===true;
 const {keys,values}=asset.textMap.idToText;
 const texts=new Map(keys.map((k,i)=>[k,values[i]]));
 const refs=new Map(asset.references.RefIds.map(r=>[r.rid,r]));
 function text(p){
  if(!live&&typeof param(p)==='string')return param(p);
  return (param(p)?.parts||[]).map(v=>v.id?texts.get(v.id)||'':v.text).join('');
 }
 // Serialized dynamic parameters leave value empty and retain the literal,
 // localized and expression segments in raw.parts. Preserve slots without
 // evaluating functions or treating a missing localized ID as a literal.
 function template(p,body=false){
  if(live)return;
  const parts=p?.hasValue&&p.raw?.parts;
  if(!Array.isArray(parts)||!parts.some(t=>t.expression))return;
  let text='';
  const refs=[];
  for(const part of parts){
   if(part.expression){
    refs.push({ref:part.expression,start:text.length,end:text.length});
   }else if(part.id){
    if(!texts.has(part.id))return;
    text+=texts.get(part.id);
   }else text+=part.text||'';
  }
  if(!body)return {text,refs};
  const display=formattedSlots(text,refs);
  return {text,display,refs:display.refs};
 }
 function message(p){
  return template(p,true)||{text:text(p),langs:localized(p)};
 }
 function path(p){
  const targetTemplate=template(p);
  return targetTemplate?{targetTemplate}:{target:destination(param(p))};
 }
 // Match only voice keys explicitly attached to the same localized text ID.
 // Ambiguous tracks and composed lines have no single proven clip.
 function voiceIds(p){
  const parts=param(p)?.parts;
  if(parts?.length!==1||!parts[0].id)return;
  return new Set(localizations.map(l=>l.blocks.get(parts[0].id)?.voice).filter(Boolean));
 }
 function localized(p){
  const parts=param(p)?.parts||[],langs={};if(!parts.length)return;
  for(const {lang,blocks} of localizations){
   const pieces=parts.map(v=>v.id?blocks.get(v.id)?.dst?.join('\n'):v.text);
   if(pieces.every(Boolean))langs[lang]=stripRichText(pieces.join(''));
  }
  if(Object.keys(langs).length)return langs;
 }
 const events=[];
 for(const {rid} of asset.playlist.commands){
  const ref=refs.get(rid),op=ref.type.class,d=ref.data,spot=d.playbackSpot;
  const e={id:spot.lineIndex+'.'+spot.inlineIndex,line:spot.lineIndex,depth:d.indent,op,kind:'system',
   condition:!live&&param(d.ConditionalExpression)};
  if(op==='AddChoice'){
   Object.assign(e,{kind:'choice',...message(d.ChoiceSummary),handler:param(d.HandlerId)});
   if(live)e.target=destination(param(d.GotoPath)||param(d.GosubPath),true);
   else Object.assign(e,{lock:param(d.Lock),setExpression:param(d.SetExpression),position:coords(d.ButtonPosition,'local'),
    ...path(d.GotoPath?.hasValue?d.GotoPath:d.GosubPath)});
  }else if(['PrintText','PrintTextModified','PrintDebateText'].includes(op)){
   Object.assign(e,message(d.Text));
   if(live){
    // In-game sync still uses the original localized label or AuthorId.
    // Raw expressions have no static text in the installed model.
    e.speaker=text(d.AuthorLabel)||param(d.AuthorId);
    e.kind=e.speaker||op==='PrintDebateText'?'dialogue':'narration';
    e.block=param(d.WaitForInput)??op!=='PrintDebateText';
    events.push(e);
    continue;
   }
   const dynamicAuthor=template(d.AuthorId),speakerId=dynamicAuthor?undefined:literal(param(d.AuthorId));
   const label=template(d.AuthorLabel,true);
   if(label?.refs)setNameplate(e,{text:label.display.text,refs:label.refs});
   else e.speaker=d.AuthorLabel?.hasValue?text(d.AuthorLabel):speakerId;
   const waitInput=flag(param(d.WaitForInput));
   Object.assign(e,{speakerId,voiceIds:voiceIds(d.Text),printer:param(d.PrinterId),dynamicPrinter:!!template(d.PrinterId),waitInput,
    kind:e.speaker||label||dynamicAuthor||speakerId||op==='PrintDebateText'?'dialogue':'narration',
    block:waitInput??op!=='PrintDebateText',append:flag(param(d.Append)),reset:flag(param(d.ResetPrinter)),
    default:flag(param(d.DefaultPrinter)),speed:param(d.RevealSpeed),position:coords(d.ScenePosition,'unknown')});
  }else if(op==='ShowToastUI'){
   Object.assign(e,{kind:'ui',...message(d.Text)});
  }else if(op==='ShowUI'||op==='HideUI'){
   e.kind='ui';e.text=(param(d.UINames)||[]).map(param).join(', ');
  }else if(live){
   if(op==='Goto'||op==='GotoModified'){
    if(!param(d.ConditionalExpression))e.jump=destination(param(d.Path),true);
   }else e.block=['Wait','WaitForInput','Stop','StopForChoice'].includes(op)||param(d.Wait)===1;
  }else if(op==='ClearChoiceHandler'){
   clearChoice(e,param(d.HandlerId),param(d.Id),param(d.Hide));
  }else if(op==='BeginIf'||op==='ElseIf'){
   e.condition=param(d.Expression)||e.condition;
  }else if(op==='PlayVoice'){
   e.track=voice(param(d.VoicePath),param(d.AuthorId),param(d.GroupPath),
    {loop:param(d.Loop),volume:param(d.Volume),pitch:param(d.Pitch)});
   e.block=flag(param(d.Wait))===true;
  }else if(op==='StopVoice'||op==='ClearBacklog'){
   e.controls=[{type:op==='StopVoice'?'stopVoice':'clearBacklog',at:0}];
  }else if(op==='ModifyTextPrinter'){
   const named=param(d.IdAndAppearance);
   e.modify=true;
   e.printer=param(d.Id)||param(named?.name);
   e.position=coords(d.ScenePosition,'%')||coords(d.Position,'world');
   e.autoPosition=flag(param(d.Anchor));
   e.default=flag(param(d.MakeDefault));
  }else if(op==='ShowPrinter'||op==='HidePrinter'){
   printerVisibility(e,op==='ShowPrinter',param(d.PrinterId),param(d.Duration));
   e.dynamicPrinter=!!template(d.PrinterId);
   e.block=flag(param(d.Wait))===true;
  }else if(op==='ResetText'){
   e.reset=true;
   e.printer=param(d.PrinterId);
  }else if(op==='Wait'||op==='WaitForInput'){
   const valueTemplate=op==='Wait'&&template(d.WaitMode);
   const control=valueTemplate?{at:0,type:'waitMode',valueTemplate}:delay(op==='WaitForInput'?'i':param(d.WaitMode));
   if(control)e.controls=[control];
   e.block=true;
  }else if(op==='Goto'||op==='GotoModified'||op==='Gosub'){
   Object.assign(e,path(d.Path));
   if(!e.condition)e.jump=e.target;
  }else e.block=['Stop','StopForChoice'].includes(op)||flag(param(d.Wait))===true;
  events.push(e);
 }
 for(const {rid} of asset.lines){
  const {type,data}=refs.get(rid);
  if(type.class==='CommentScriptLine'||type.class==='LabelScriptLine'){
   const comment=type.class==='CommentScriptLine';
   events.push({id:data.lineIndex+':line',line:data.lineIndex,depth:data.indent,op:type.class,
    kind:comment?'comment':'system',text:comment?data.commentText:data.labelText});
  }
 }
 events.sort((a,b)=>a.line-b.line);
 if(!live)continuationStyles(events);
 return rows(asset.path,events,live);
}

function source(name,script,options){
 const live=options?.live===true;
 const events=[],indents=[0];
 for(const [line,raw] of script.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
  const s=raw.trim();if(!s)continue;
  const width=raw.match(/^\s*/)[0].replace(/\t/g,'    ').length;
  while(indents.at(-1)>width)indents.pop();
  if(width>indents.at(-1))indents.push(width);
  const e={id:String(line),depth:indents.length-1,kind:'system'};
  if(s.startsWith(';')){e.kind='comment';e.text=s.slice(1).trim();}
  else if(s.startsWith('#')){e.text=s.slice(1).trim();if(!live)e.op='LabelScriptLine';}
  else if(s.startsWith('@'))instruction(e,s.slice(1),live);
  else if(live){
   const m=authorPrefix.exec(s);
   Object.assign(e,{speaker:m?.[1].split('.')[0],kind:m?'dialogue':'narration',text:s.slice(m?.[0].length||0),block:true});
  }
  else{
   const m=authorPrefix.exec(s)||/^([\p{L}_][\p{L}\p{M}\p{N}_-]*(?:,[\p{L}_][\p{L}\p{M}\p{N}_-]*)+): /u.exec(s);
   e.speaker=e.speakerId=m?.[1].split('.')[0];
   inlined(e,s.slice(m?.[0].length||0));
   e.kind=e.speaker||e.speakerId||e.speakerRef||e.speakerTemplate||e.dynamicAuthor?'dialogue':'narration';
   e.block=e.waitInput!==false;
  }
  if(live&&['dialogue','narration','choice'].includes(e.kind))e.text=inlineText(e.text);
  events.push(e);
 }
 return rows(name,events,live);
}
module.exports={source,playlist,inlineText,authorPrefix};
