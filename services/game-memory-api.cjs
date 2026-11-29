// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile for the page that shows and edits it (bridge actions game_memory_get / game_memory_edit; the page is
   the main window's). Owner: 「用户可查看可编辑」. The profile itself is core/game-memory.cjs; this only shapes it for the page and
   checks what the page asks to change. The id is the library game id (the work key services/reader.cjs uses for a library game).

   game_memory_get  {id}
     → {id, exists, updatedAt, title:{ja,zh}, characters:[Character], terms:[Term], deleted:{characters:[{id,name}], terms:[{id,ja}]}}
   game_memory_edit {id, kind:'characters'|'terms', entry?:string, changes:{field:value|null, deleted?:true|null}}
     → the same shape as game_memory_get, after the change
   Character: {id, name, reading, aliases[], zh, gender:'f'|'m'|'x'|'', firstPerson[], calls:{name:form}, tics[], style, note, lines,
     firstSeen:{scene,line}|null, edited:boolean, changed:[fields the user set], auto:{the same fields as built from the script},
     completed:'' or the engine:model that filled some fields in}
   Term: {id, ja, reading, zh, kind:'name'|'place'|'item'|'term'|'org'|'reading'|'', note, count, firstSeen, edited, changed, auto, completed}
   A field set to null goes back to the automatic value; {deleted:true} hides the entry (kept, listed under deleted), {deleted:null}
   brings it back with the user's earlier changes. Without `entry` a new entry is made (characters need a name, terms a ja).
   Errors (thrown, the message is the code): GAME_MEMORY_ID, GAME_MEMORY_KIND, GAME_MEMORY_FIELD, GAME_MEMORY_VALUE,
   GAME_MEMORY_ENTRY (no entry with that id), GAME_MEMORY_NAME (a new entry without a name / ja). */
const fs=require('node:fs');
const memory=require('../core/game-memory.cjs');
const EDITABLE={characters:['name','reading','aliases','zh','gender','firstPerson','calls','tics','style','note'],terms:['ja','reading','zh','kind','note']};
const LISTS=new Set(['aliases','firstPerson','tics']);

function idOf(request){const id=String(request?.id??'');if(!/^[A-Za-z0-9_.-]{1,120}$/.test(id))throw Error('GAME_MEMORY_ID');return id;}
function shapeEntry(kind,raw){
 const u=raw.user||{},{user,model,...autoFields}=raw,{by,at,...filled}=model||{};
 const pick=src=>Object.fromEntries(EDITABLE[kind].filter(k=>k in src).map(k=>[k,src[k]]));
 const auto={...pick(autoFields),...pick(filled)};
 const shown={...auto,...pick(u)};
 const base=kind==='characters'?{name:'',reading:'',aliases:[],zh:'',gender:'',firstPerson:[],calls:{},tics:[],style:'',note:''}:{ja:'',reading:'',zh:'',kind:'',note:''};
 const changed=Object.keys(u).filter(k=>k!=='deleted');
 return {id:raw.id,...base,...shown,...(kind==='characters'?{lines:raw.lines||0}:{count:raw.count||0}),firstSeen:raw.firstSeen||null,edited:changed.length>0,changed,auto:{...base,...auto},completed:by||''};
}
function get(root,request){
 const id=idOf(request),stored=memory.load(root,id);let exists=false;try{exists=fs.existsSync(memory.file(root,id));}catch{}
 const live=kind=>stored[kind].filter(e=>!e.user?.deleted).map(e=>shapeEntry(kind,e));
 return {id,exists,updatedAt:stored.updatedAt||0,title:stored.title||{},characters:live('characters'),terms:live('terms'),
  deleted:{characters:stored.characters.filter(e=>e.user?.deleted).map(e=>({id:e.id,name:e.user?.name||e.name||''})),terms:stored.terms.filter(e=>e.user?.deleted).map(e=>({id:e.id,ja:e.user?.ja||e.ja||''}))}};
}
function checkValue(kind,field,v){
 if(v===null)return;
 const ok=LISTS.has(field)?Array.isArray(v)&&v.length<=12&&v.every(x=>typeof x==='string'&&x.length<=60)
  :field==='calls'?v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length<=40&&Object.entries(v).every(([a,b])=>a.length<=60&&typeof b==='string'&&b.length<=60)
  :field==='gender'?['f','m','x',''].includes(v)
  :field==='kind'?['name','place','item','term','org','reading',''].includes(v)
  :typeof v==='string'&&v.length<=(['note','style'].includes(field)?400:120);
 if(!ok)throw Error('GAME_MEMORY_VALUE');
}
function edit(root,request){
 const id=idOf(request),kind=request?.kind;if(!['characters','terms'].includes(kind))throw Error('GAME_MEMORY_KIND');
 const changes=request?.changes;if(!changes||typeof changes!=='object'||Array.isArray(changes))throw Error('GAME_MEMORY_FIELD');
 for(const [k,v] of Object.entries(changes)){
  if(k==='deleted'){if(v!==true&&v!==null)throw Error('GAME_MEMORY_VALUE');continue;}
  if(!EDITABLE[kind].includes(k))throw Error('GAME_MEMORY_FIELD');checkValue(kind,k,v);
 }
 const stored=memory.load(root,id);let entry=request?.entry;
 if(entry!==undefined&&entry!==null){entry=String(entry);if(!stored[kind].some(e=>e.id===entry))throw Error('GAME_MEMORY_ENTRY');}
 else{const name=kind==='characters'?changes.name:changes.ja;if(typeof name!=='string'||!name.trim())throw Error('GAME_MEMORY_NAME');entry='user:'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
 memory.edit(root,id,kind,entry,changes);
 return get(root,{id});
}
module.exports={get,edit,EDITABLE};
