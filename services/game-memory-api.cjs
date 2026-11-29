// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile for the page that shows and edits it (bridge actions game_memory_get / game_memory_edit; the page is
   the main window's). Owner: 「用户可查看可编辑」. The profile itself is core/game-memory.cjs; this only shapes it for the page and
   checks what the page asks to change.

   id: the library game id (games.id, 'game-…', not legacy_id): the reader keeps a library game's profile under it. A game played
   without being in the library has its profile under 'exe-<sha256 of its program>', which the page has no way to know: not shown.

   game_memory_get  {id}
     → {id, state:'missing'|'ok'|'unreadable', exists, updatedAt, title:{ja,zh}, characters:[Character], terms:[Term],
        deleted:{characters:[{id,name}], terms:[{id,ja}]}}
       missing: never built (empty lists); unreadable: a file is there that this version cannot read (damaged, or from a newer
       MeguLit): empty lists, and every edit is refused, so it is never written over. updatedAt changes with edits and with builds.
   game_memory_edit {id, kind:'characters'|'terms', entry?:string, changes:{field:value|null, deleted?:true|null}}
     → the same as game_memory_get, plus entry: the id of the entry changed or made
       Without entry a new entry is made: characters need a name, terms a ja (not blank).
       A field set to null goes back to its automatic value (from the script, or filled in by the user's model once that is on,
       PR #1481): Character.auto / Term.auto show it. {deleted:true} hides an entry (kept, listed under deleted); {deleted:null}
       brings it back with the user's earlier changes. calls replaces the whole map: send all of it.
       A user-made entry whose fields are all set back to null has nothing left and goes at the next build.
   Character: {id, name, reading, aliases[], zh, gender:'f'|'m'|'x'|'', firstPerson[], calls:{name:form}, tics[], style, note, lines,
     firstSeen:{scene,line}|null, edited:boolean, changed:[the fields the user set], auto:{the same fields, automatic},
     completed:'' or the engine:model that filled some fields in (PR #1481)}
   Term: {id, ja, reading, zh, kind:'name'|'place'|'item'|'term'|'org'|'reading'|'' (the term's kind, not the request's), note, count,
     firstSeen, edited, changed, auto, completed}
   Entry ids can change when the profile is rebuilt (name:雪菜 becomes vndb:c123 once VNDB data is there; the user's changes move
   with it): on GAME_MEMORY_ENTRY, load the profile again. The reader sends reader-event {type:'gameMemory', key} after a build.
   Errors (the message is the code): GAME_MEMORY_ID, GAME_MEMORY_KIND, GAME_MEMORY_FIELD (a field that cannot be edited),
   GAME_MEMORY_VALUE (wrong type, too long, an empty item or key), GAME_MEMORY_ENTRY (no entry with that id), GAME_MEMORY_NAME (a
   blank name / ja), GAME_MEMORY_UNREADABLE; from the service itself SERVICE_FAILED (disk) and PERSISTENT_RUNTIME_REQUIRED. */
const fs=require('node:fs');
const memory=require('../core/game-memory.cjs');
const EDITABLE={characters:['name','reading','aliases','zh','gender','firstPerson','calls','tics','style','note'],terms:['ja','reading','zh','kind','note']};
const LISTS=new Set(['aliases','firstPerson','tics']);

function idOf(request){const id=String(request?.id??'');if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/.test(id)||/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(id))throw Error('GAME_MEMORY_ID');return id;}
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
 const id=idOf(request),state=memory.state(root,id),stored=state==='ok'?memory.load(root,id):memory.empty(id),exists=state!=='missing';
 const live=kind=>stored[kind].filter(e=>!e.user?.deleted).map(e=>shapeEntry(kind,e));
 return {id,state,exists,updatedAt:stored.updatedAt||0,title:stored.title||{},characters:live('characters'),terms:live('terms'),
  deleted:{characters:stored.characters.filter(e=>e.user?.deleted).map(e=>({id:e.id,name:e.user?.name||e.name||''})),terms:stored.terms.filter(e=>e.user?.deleted).map(e=>({id:e.id,ja:e.user?.ja||e.ja||''}))}};
}
function checkValue(kind,field,v){
 if(v===null)return;
 const ok=LISTS.has(field)?Array.isArray(v)&&v.length<=12&&v.every(x=>typeof x==='string'&&x.trim()&&x.length<=60)
  :field==='calls'?v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length<=40&&Object.entries(v).every(([a,b])=>a.trim()&&a!=='__proto__'&&a.length<=60&&typeof b==='string'&&b.trim()&&b.length<=60)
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
  /* the name of a character, the ja of a term: never blank */
  if((k==='name'||k==='ja')&&(v===null?false:!v.trim()))throw Error('GAME_MEMORY_NAME');
 }
 const clean=Object.fromEntries(Object.entries(changes).map(([k,v])=>[k,typeof v==='string'?v.trim():Array.isArray(v)?v.map(x=>x.trim()):v]));
 if(memory.state(root,id)==='unreadable')throw Error('GAME_MEMORY_UNREADABLE');
 const stored=memory.load(root,id);let entry=request?.entry;
 if(entry!==undefined&&entry!==null){entry=String(entry);if(!stored[kind].some(e=>e.id===entry))throw Error('GAME_MEMORY_ENTRY');}
 else{const name=kind==='characters'?clean.name:clean.ja;if(typeof name!=='string'||!name)throw Error('GAME_MEMORY_NAME');if(clean.deleted)throw Error('GAME_MEMORY_VALUE');entry='user:'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);}
 memory.edit(root,id,kind,entry,clean);
 return {...get(root,{id}),entry};
}
module.exports={get,edit,EDITABLE};
