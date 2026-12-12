// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');
const {instruction,inlined,flag,literal,position,voice,delay}=require('./naninovel-commands.cjs');
const authorPrefix=/^([\p{L}_][\p{L}\p{M}\p{N}_-]*(?:\.[\p{L}\p{N}_-]+)?): /u;
const inlineText=s=>s.replace(/\\([\\\[\]{}":])|\[([^\]\n]*)\]/g,(_,literal,command)=>
 literal??(/^br$/i.test(command.trim())?'\n':''));

function audio(fields,e,preceding){
 const tracks=[...preceding,...(e.tracks||[])], ids=e.voiceIds||new Set();
 if(tracks.length)fields.voiceTracks=tracks;
 // The localization key and PlayVoice must not contradict each other.
 if(ids.size>1||tracks.length>1)return;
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
  if(e.kind==='choice'){
   if(e.handler||e.position)fields.window={...(e.handler&&{id:e.handler}),...e.position};
   return;
  }
  if(!e.modify&&!body&&!e.reset&&!e.printer)return;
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

function rows(name,events){
 const scene={name,records:[],choices:[]},groups=new Map(),parents=[];
 const windowOf=windows();
 let lastBody=-1,previousDepth=0,pending=[],previous;
 function flush(depth){
  for(const [key,g] of groups){
   if(g.depth<depth)continue;
   addGroup(scene,g.after,g.rows);
   groups.delete(key);
  }
 }
 for(const e of events){
  const {id,text='',depth=0}=e;
  let {kind}=e;
  if(kind==='comment'){add(scene,id,kind,text);continue;}
  // Indented choice bodies run after selection. A wait in one cannot display its parent's pending choices.
  while(parents.length&&parents.at(-1).depth>=depth)parents.pop();
  const parent=parents.at(-1);
  if(parent&&!parent.nested){
   // A nested callback takes precedence over goto/gosub/set on @choice.
   parent.nested=true;
   delete parent.row.target;delete parent.row.targetKind;delete parent.row.setExpression;
  }
  if(parent && !parent.row.target && ((e.condition && e.target) || (e.jump && depth!==parent.depth+1)
      || /^(?:if|unless|return)$/i.test(e.op)))parent.ambiguous=true;
  if(depth<previousDepth)flush(depth+1);
  if(e.block)flush(depth);
  const body=kind==='dialogue'||kind==='narration';
  if(depth!==previousDepth)previous=undefined;
  if(depth!==previousDepth||e.condition)pending=[];
  previousDepth=depth;
  const fields={};
  if(e.op)fields.command=e.op;
  if(e.langs){fields.langs=e.langs;fields.official=true;}
  if(e.append){
   e.speaker=previous?.speaker;
   e.speakerId=previous?.speakerId;
   e.speakerRef=previous?.speakerRef;
   if(previous)kind=previous.kind;
  }
  if(e.speaker){
   add(scene,id+':name','speaker-name',e.speaker);
   fields.speaker=e.speaker;
  }
  if(e.speakerId)fields.speakerId=e.speakerId;
  if(e.speakerRef)fields.speakerRef=e.speakerRef;
  if(e.refs)fields.refs=e.refs;
  if(e.track){
   Object.assign(fields,e.track);
   if(!e.block&&!e.condition)pending.push(e.track);
   else pending=[];
  }else{
   if(body)audio(fields,e,pending);
   pending=[];
  }
  windowOf(e,depth,fields,body);
  if(typeof e.waitInput==='boolean')fields.pageControl=e.waitInput?'wait':'noWait';
  if(e.target){fields.target=e.target;fields.targetKind='label';}
  if(e.condition){fields.conditional=true;fields.condition=e.condition;}
  if(e.setExpression)fields.setExpression=e.setExpression;
  if(flag(e.lock)===true)fields.enabledWhen=false;
  else if(typeof e.lock==='string'&&e.lock&&flag(e.lock)===undefined)fields.enabledWhen='!('+e.lock+')';
  const row=add(scene,id,kind,text,fields);
  finish(row,e);
  previous=body?row:undefined;
  if(body)lastBody=row.index;
  if(kind==='choice'){
   const key=JSON.stringify([depth,e.handler||'']);
   if(!groups.has(key))groups.set(key,{depth,after:lastBody,rows:[]});
   groups.get(key).rows.push(row);
   parents.push({row,depth});
  }else if(e.jump&&parent?.depth===depth-1&&!parent.ambiguous){
   if(!parent.row.target)parent.row.target=e.jump;
  }
 }
 flush(0);
 return scene;
}

const param=p=>p?.hasValue?p.value:undefined;
const coords=(p,unit)=>position(param(p)?.map?.(n=>typeof n==='number'?n:param(n)),unit);
function destination(value){
 if(typeof value==='string')return literal(value);
 const name=param(value?.name)||'',label=param(value?.value)||'';
 return literal(name&&label?name+'.'+label:name||label);
}
function playlist(asset,localizations=[]){
 const {keys,values}=asset.textMap.idToText;
 const texts=new Map(keys.map((k,i)=>[k,values[i]]));
 const refs=new Map(asset.references.RefIds.map(r=>[r.rid,r]));
 function text(p){
  if(typeof param(p)==='string')return param(p);
  return (param(p)?.parts||[]).map(v=>v.id?texts.get(v.id)||'':v.text).join('');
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
   condition:param(d.ConditionalExpression)};
  if(op==='AddChoice'){
   Object.assign(e,{kind:'choice',text:text(d.ChoiceSummary),langs:localized(d.ChoiceSummary),handler:param(d.HandlerId),
    lock:param(d.Lock),setExpression:param(d.SetExpression),position:coords(d.ButtonPosition,'local'),
    target:destination(param(d.GotoPath)||param(d.GosubPath))});
  }else if(['PrintText','PrintTextModified','PrintDebateText'].includes(op)){
   const speakerId=literal(param(d.AuthorId)),speaker=d.AuthorLabel?.hasValue?text(d.AuthorLabel):speakerId;
   const waitInput=flag(param(d.WaitForInput));
   Object.assign(e,{speaker,speakerId,voiceIds:voiceIds(d.Text),printer:param(d.PrinterId),waitInput,
    text:text(d.Text),langs:localized(d.Text),kind:speaker||speakerId||op==='PrintDebateText'?'dialogue':'narration',
    block:waitInput??op!=='PrintDebateText',append:flag(param(d.Append)),reset:flag(param(d.ResetPrinter)),
    default:flag(param(d.DefaultPrinter)),speed:param(d.RevealSpeed),position:coords(d.ScenePosition,'unknown')});
  }else if(op==='PlayVoice'){
   e.track=voice(param(d.VoicePath),param(d.AuthorId),param(d.GroupPath));
   e.block=flag(param(d.Wait))===true;
  }else if(op==='ModifyTextPrinter'){
   const named=param(d.IdAndAppearance);
   e.modify=true;
   e.printer=param(d.Id)||param(named?.name);
   e.position=coords(d.ScenePosition,'%')||coords(d.Position,'world');
   e.autoPosition=flag(param(d.Anchor));
   e.default=flag(param(d.MakeDefault));
  }else if(op==='ResetText'||op==='ShowPrinter'){
   e.reset=op==='ResetText';
   e.printer=param(d.PrinterId);
  }else if(op==='Wait'||op==='WaitForInput'){
   const control=delay(op==='WaitForInput'?'i':param(d.WaitMode));
   if(control)e.controls=[control];
   e.block=true;
  }else if(op==='ShowToastUI'){
   e.kind='ui';e.text=text(d.Text);e.langs=localized(d.Text);
  }else if(op==='ShowUI'||op==='HideUI'){
   e.kind='ui';e.text=(param(d.UINames)||[]).map(param).join(', ');
  }else if(op==='Goto'||op==='GotoModified'||op==='Gosub'){
   e.target=destination(param(d.Path));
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
 return rows(asset.path,events);
}

function source(name,script){
 const events=[],indents=[0];
 for(const [line,raw] of script.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
  const s=raw.trim();if(!s)continue;
  const width=raw.match(/^\s*/)[0].replace(/\t/g,'    ').length;
  while(indents.at(-1)>width)indents.pop();
  if(width>indents.at(-1))indents.push(width);
  const e={id:String(line),depth:indents.length-1,kind:'system'};
  if(s.startsWith(';')){e.kind='comment';e.text=s.slice(1).trim();}
  else if(s.startsWith('#')){e.text=s.slice(1).trim();e.op='LabelScriptLine';}
  else if(s.startsWith('@'))instruction(e,s.slice(1));
  else{
   const m=authorPrefix.exec(s)||/^([\p{L}_][\p{L}\p{M}\p{N}_-]*(?:,[\p{L}_][\p{L}\p{M}\p{N}_-]*)+): /u.exec(s);
   e.speaker=e.speakerId=m?.[1].split('.')[0];
   inlined(e,s.slice(m?.[0].length||0));
   e.kind=e.speaker||e.speakerId||e.speakerRef?'dialogue':'narration';
   e.block=e.waitInput!==false;
  }
  events.push(e);
 }
 return rows(name,events);
}
module.exports={source,playlist,inlineText,authorPrefix};
