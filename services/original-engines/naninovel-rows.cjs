// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup}=require('./semantic-rows.cjs');
const {stripRichText}=require('../../core/rich-text.cjs');
const authorPrefix=/^([\p{L}_][\p{L}\p{M}\p{N}_-]*(?:\.[\p{L}\p{N}_-]+)?): /u;
const inlineText=s=>s.replace(/\\([\\\[\]{}":])|\[([^\]\n]*)\]/g,(_,literal,command)=>
 literal??(/^br$/i.test(command.trim())?'\n':''));

function rows(name,events){
 const scene={name,records:[],choices:[]},groups=new Map(),parents=[];
 let lastBody=-1,previousDepth=0;
 function flush(depth){
  for(const [key,g] of groups){
   if(g.depth<depth)continue;
   addGroup(scene,g.after,g.rows);
   groups.delete(key);
  }
 }
 for(const e of events){
  const {id,kind,text='',depth=0}=e;
  if(kind==='comment'){add(scene,id,kind,text);continue;}
  // Indented choice bodies run after selection. A wait in one cannot display its parent's pending choices.
  while(parents.length&&parents.at(-1).depth>=depth)parents.pop();
  if(depth<previousDepth)flush(depth+1);
  if(e.block)flush(depth);
  previousDepth=depth;
  const fields={};
  if(e.op)fields.command=e.op;
  if(e.langs){fields.langs=e.langs;fields.official=true;}
  if(e.speaker){
   add(scene,id+':name','speaker-name',e.speaker);
   fields.speaker=e.speaker;
  }
  if(e.speakerId)fields.speakerId=e.speakerId;
  if(e.voice)fields.voice=e.voice;
  if(e.printer)fields.window={id:e.printer};
  if(typeof e.waitInput==='boolean')fields.pageControl=e.waitInput?'wait':'noWait';
  if(e.target)fields.target=e.target;
  const row=add(scene,id,kind,text,fields);
  if(kind==='dialogue'||kind==='narration')lastBody=row.index;
  if(kind==='choice'){
   const key=JSON.stringify([depth,e.handler||'']);
   if(!groups.has(key))groups.set(key,{depth,after:lastBody,rows:[]});
   groups.get(key).rows.push(row);
   parents.push({row,depth});
  }else if(e.jump&&parents.at(-1)?.depth===depth-1){
   const parent=parents.at(-1);
   if(!parent.row.target)parent.row.target=e.jump;
  }
 }
 flush(0);
 return scene;
}

const param=p=>p?.hasValue?p.value:undefined;
function destination(value){
 if(typeof value==='string')return value;
 const name=param(value?.name)||'',label=param(value?.value)||'';
 return name&&label?name+'.'+label:name||label;
}
function playlist(asset,localizations=[]){
 const {keys,values}=asset.textMap.idToText;
 const texts=new Map(keys.map((k,i)=>[k,values[i]]));
 const refs=new Map(asset.references.RefIds.map(r=>[r.rid,r]));
 function text(p){
  return (param(p)?.parts||[]).map(v=>v.id?texts.get(v.id)||'':v.text).join('');
 }
 // Match only voice keys explicitly attached to the same localized text ID.
 // Ambiguous tracks and composed lines have no single proven clip.
 function voice(p){
  const parts=param(p)?.parts;
  if(parts?.length!==1||!parts[0].id)return;
  const ids=new Set(localizations.map(l=>l.blocks.get(parts[0].id)?.voice).filter(Boolean));
  if(ids.size===1)return ids.values().next().value;
 }
 function localized(p){
  const parts=param(p)?.parts||[],langs={};if(!parts.length)return;
  for(const {lang,blocks} of localizations){
   const pieces=parts.map(v=>v.id?blocks.get(v.id)?.dst.join('\n'):v.text);
   if(pieces.every(Boolean))langs[lang]=stripRichText(pieces.join(''));
  }
  if(Object.keys(langs).length)return langs;
 }
 const events=[];
 for(const {rid} of asset.playlist.commands){
  const ref=refs.get(rid),op=ref.type.class,d=ref.data,spot=d.playbackSpot;
  const e={id:spot.lineIndex+'.'+spot.inlineIndex,line:spot.lineIndex,depth:d.indent,op,kind:'system'};
  if(op==='AddChoice'){
   Object.assign(e,{kind:'choice',text:text(d.ChoiceSummary),langs:localized(d.ChoiceSummary),handler:param(d.HandlerId),target:destination(param(d.GotoPath)||param(d.GosubPath))});
  }else if(['PrintText','PrintTextModified','PrintDebateText'].includes(op)){
   const speaker=text(d.AuthorLabel)||param(d.AuthorId);
   Object.assign(e,{speaker,speakerId:param(d.AuthorId),voice:voice(d.Text),printer:param(d.PrinterId),waitInput:param(d.WaitForInput),text:text(d.Text),langs:localized(d.Text),kind:speaker||op==='PrintDebateText'?'dialogue':'narration',block:param(d.WaitForInput)??op!=='PrintDebateText'});
  }else if(op==='ShowToastUI'){
   e.kind='ui';e.text=text(d.Text);e.langs=localized(d.Text);
  }else if(op==='ShowUI'||op==='HideUI'){
   e.kind='ui';e.text=(param(d.UINames)||[]).map(param).join(', ');
  }else if(op==='Goto'||op==='GotoModified'){
   if(!param(d.ConditionalExpression))e.jump=destination(param(d.Path));
  }else e.block=['Wait','WaitForInput','Stop','StopForChoice'].includes(op)||param(d.Wait)===1;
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
  else if(s.startsWith('#'))e.text=s.slice(1).trim();
  else if(s.startsWith('@')){
   const [,op,rest]=/^@(\S+)\s*(.*)$/.exec(s);
   const args={},unnamed=[];
   for(const m of rest.matchAll(/(?:([^\s:"]+):)?(?:"((?:\\.|[^"\\])*)"|(\S+))/g)){
    const v=(m[2]??m[3]).replace(/\\(["\\])/g,'$1');
    if(m[1])args[m[1].toLowerCase()]=v;else unnamed.push(v);
   }
   e.op=op;
   switch(op.toLowerCase()){
    case 'choice': Object.assign(e,{kind:'choice',text:unnamed.join(' '),handler:args.handler,target:args.goto||args.gosub});break;
    case 'print': case 'printdebate': Object.assign(e,{kind:args.author?'dialogue':'narration',speaker:args.author,speakerId:args.author,printer:args.printer,waitInput:({true:true,false:false,1:true,0:false})[args.waitinput],text:unnamed.join(' '),block:args.waitinput!=='false'&&args.waitinput!=='0'});break;
    case 'showui': case 'hideui': e.kind='ui';e.text=unnamed.join(' ');break;
    case 'goto': if(!args.if)e.jump=unnamed.join(' ');break;
    default: e.block=['stop','stopforchoice','wait','waitinput'].includes(op.toLowerCase())||args.wait==='true';
   }
  }else{
   const m=authorPrefix.exec(s);
   Object.assign(e,{speaker:m?.[1].split('.')[0],speakerId:m?.[1].split('.')[0],kind:m?'dialogue':'narration',text:s.slice(m?.[0].length||0),block:true});
  }
  if(['dialogue','narration','choice'].includes(e.kind))e.text=inlineText(e.text);
  events.push(e);
 }
 return rows(name,events);
}
module.exports={source,playlist,inlineText,authorPrefix};
