// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {scenario}=require('./scenario-events.cjs');
const {add}=require('./semantic-rows.cjs');
const {line:markup}=require('./yarn-line.cjs');

// A source expression becomes a numbered slot in the localization table.
// Keep non-variable expressions as numbered slots without guessing a name.
function variables(text){
 const refs=[];
 for(const m of text.matchAll(/\\.|\{([^{}]*)\}|[{}]/gu)){
  if(m[1]!==undefined)refs.push(/^\s*\$([\p{L}_][\p{L}\p{N}_]*)\s*$/u.exec(m[1])?.[1]??String(refs.length));
  else if(m[0][0]!=='\\')return [];
 }
 return refs;
}

// Hashtags need no separating space (including after >>). An escaped #
// belongs to the text, and a colour attribute belongs to its enclosing tag.
function sourceLine(raw,localized,keys){
 let tags='';
 for(const token of raw.matchAll(/\\.|<<.*?>>|<[^<>]*>|#/g)){
  if(token[0]!=='#')continue;
  tags=raw.slice(token.index);
  raw=raw.slice(0,token.index).trimEnd();
  break;
 }
 const ids=[...tags.matchAll(/#(?:line|shadow):([^\s#$<]+)/g)];
 const key=ids.length===1?'line:'+ids[0][1]:undefined;
 if(key)keys?.add(key);
 const guard=/<<\s*(?:if\s+(.+?)|(once(?:\s+if\s+.+?)?))\s*>>$/.exec(raw);
 const text=guard?raw.slice(0,guard.index).trimEnd():raw;
 const translation=localized?.get(key),slots=translation?variables(text):[];
 const fields=markup(translation??text,slots.length);
 if(slots.length){
  if(/^\d+$/.test(fields.speakerRef))fields.speakerRef=slots[+fields.speakerRef];
  for(const ref of fields.refs||[])if(/^\d+$/.test(ref.ref))ref.ref=slots[+ref.ref];
 }
 if(key)fields.key=key;
 if(guard)fields.condition=(guard[1]||guard[2]).trim();
 if(!fields.text&&fields.refs?.length)fields.kind='template';
 else if(!fields.speaker&&fields.speakerId)fields.kind='dialogue';
 return fields;
}

// Preserve each authored condition without evaluating expressions or
// deciding which saliency candidate the game will actually choose.
function guarded(fields,guards,selection){
 const conditions=fields.condition?[...guards,fields.condition]:guards;
 if(conditions.length||selection)fields.conditional=true;
 if(conditions.length)fields.condition=conditions.length===1?conditions[0]:conditions.slice();
 if(selection)fields.selection=selection;
 return fields;
}
function destination(raw){
 const m=/^<<\s*(jump|detour)\s+(.+?)\s*>>$/.exec(raw);
 if(!m)return;
 const command=m[1],value=m[2];
 if(/^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(value))return {command,target:value,targetKind:'label'};
 const ref=/^\{\s*\$([\p{L}_][\p{L}\p{N}_]*)\s*\}$/u.exec(value)?.[1];
 return {command,...(ref&&{targetTemplate:{text:'',refs:[{start:0,end:0,ref}]}})};
}

// Localization tables are dictionaries. Only a node gives its lines an
// execution position, including repeated references to the same line key.
function parseNodes(source,localized,splitSpeaker,semantic=false,keys,names=new Map()){
 const scenes=[];
 let title='',body=null,when=[];
 function line(raw){
  if(semantic)return sourceLine(raw,localized,keys);
  const key=/(?:^|\s)#(line:[\w.-]+)/.exec(raw)?.[1];
  const text=raw.replace(/\s+#.*$/,'').replace(/\s*<<if\s+.*?>>\s*$/,'').trim();
  const {speaker,body}=splitSpeaker(localized?.get(key)??text);
  return {key,speaker,text:body.trim().replace(/<br\s*\/?>|｜/gi,'\n')};
 }
 function node(){
  const n=semantic?(names.get(title)||0):0;
  if(semantic)names.set(title,n+1);
  const name=when.length||n?title+'@'+n:title;
  const out=scenario(name),{model}=out.result();
  function block(first,last,depth,inherited=when,selection=when.length?title:undefined){
   if(depth>64)return;
   const guards=inherited.slice();
   for(let i=first;i<last;){
    const {pos,indent,raw}=body[i++];
    if(raw.startsWith('<<')){
     if(!semantic)continue;
     const cmd=/^<<\s*(if|once|elseif|else|endif|endonce)(?:\s+(.+?))?\s*>>$/.exec(raw);
     if(cmd){
      if(cmd[1]==='if'||cmd[1]==='once'){
       if(guards.length>=64)return;
       guards.push(cmd[1]==='if'?cmd[2]:raw.slice(2,-2).trim());
      }
      else if(guards.length>inherited.length){
       if(cmd[1].startsWith('end'))guards.pop();
       else guards[guards.length-1]={previous:guards.at(-1),arm:raw.slice(2,-2).trim()};
      }
     }
     const branch=destination(raw);
     if(branch)add(model,pos,'system','',guarded(branch,guards,selection));
     continue;
    }
    if(semantic&&raw.startsWith('=>')){
     // Like shortcuts these can each have an indented body, but there
     // is no player menu. The runtime selects one eligible line.
     const group=name+'@'+pos;
     let item=body[i-1];
     for(;;){
      const {speaker,text,...fields}=guarded(line(item.raw.slice(2).trim()),guards,group);
      out.message(item.pos,text,speaker,null,fields);
      const start=i;
      while(i<last&&body[i].indent>indent)i++;
      if(i>start)block(start,i,depth+1,fields.condition?[].concat(fields.condition):guards,group);
      if(i===last||body[i].indent!==indent||!body[i].raw.startsWith('=>')||body[i].blank)break;
      item=body[i++];
     }
     continue;
    }
    if(!raw.startsWith('->')){
     const {speaker,text,...fields}=line(raw);
     out.message(pos,text,speaker,null,guarded(fields,guards,selection));
     continue;
    }
    const options=[],arms=[];
    let label=raw;
    for(;;){
     const start=i;
     while(i<last&&body[i].indent>indent)i++;
     const {text,speaker,kind,...fields}=line(label.slice(2).trim());
     const jump=semantic&&start<i&&destination(body[start].raw);
     if(!semantic&&start<i)fields.target=/^<<jump\s+([\w.-]+)\s*>>$/.exec(body[start].raw)?.[1];
     if(jump?.command==='jump')Object.assign(fields,jump);
     options.push({text,...guarded(fields,guards,selection)});
     arms.push([jump?.command==='jump'?start+1:start,i,fields.condition?[].concat(fields.condition):guards]);
     if(i===last||body[i].indent!==indent||!body[i].raw.startsWith('->')||body[i].blank)break;
     label=body[i++].raw;
    }
    out.select(pos,options);
    for(const [start,end,arm] of arms)block(start,end,depth+1,arm,selection);
   }
  }
  block(0,body.length,0);
  if(model.records.length)scenes.push(model);
 }
 let blank=false;
 for(const [pos,s] of source.split(/\r?\n/).entries()){
  const raw=(semantic?s.replace(/\s+\/\/.*$/,''):s).trim();
  if(!raw||raw.startsWith('//')){
   if(semantic&&!s.trim()&&body)blank=true;
   continue;
  }
  if(!body){
   const header=/^title:\s*([^\s]+)$/.exec(raw);
   if(header)title=header[1];
   else if(semantic&&/^when:\s*\S/.test(raw))when.push(raw.slice(5).trim());
   else if(title&&raw==='---')body=[];
  }else if(raw==='==='){
   node();body=null;title='';when=[];
  }else body.push({pos,raw,blank,indent:s.length-s.trimStart().length});
  blank=false;
 }
 return scenes;
}
module.exports={parseNodes};
