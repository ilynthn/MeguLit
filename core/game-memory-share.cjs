// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 (owner: 游戏档案少花 token，全网每部游戏只补一次) the shared game profile: what one player's language model filled in
   for a game (characters' Chinese names, gender, way of talking; terms' renderings), sent to the relay's review queue, checked and
   signed offline by us (tools/sign-game-memory.cjs, the key of tools/sign-profile.cjs), then handed to every player of that game,
   who no longer pays a model for it (services/game-memory-share.cjs, services/game-memory-job.cjs completeOnce).
   The one owner of the document's shape: the app, the relay (relay/src/game-memory.js) and the signing tool use this file.

   Document: {schema:'megulit.game-memory',version:1,key,rev,issuedAt,characters:[...],terms:[...],signature?:{alg,keyId,value}}
     key        'v<digits>' (the VNDB work) or 'exe-<64 hex>' (the SHA-256 of the program file, core/auto-profile.cjs exeKey)
     characters [{name,reading,aliases,zh,gender,style}]   terms [{ja,reading,zh,kind}]
   Nothing else: no line of the script, no counts or places in it, no path, no user. A string that looks like a path is dropped. */
const {canonical,unsigned}=require('./game-diff.cjs');
const SCHEMA='megulit.game-memory',VERSION=1,KEY=/^(?:v\d{1,9}|exe-[0-9a-f]{64})$/;
const LIMITS={characters:80,terms:200,body:64*1024};
const CHARACTER={name:60,reading:60,zh:60,style:200},TERM={ja:60,reading:60,zh:60};
const KINDS=['name','place','item','term','org','reading',''];

const text=(v,max)=>{if(typeof v!=='string')return '';const s=v.replace(/[\r\n\t]+/g,' ').trim();if(!s||s.length>max)return '';return /[\\/]|^[a-z]:|%[a-z]+%|[\u0000-\u001f]/i.test(s)?'':s;};
function character(c){
 if(!c||typeof c!=='object')return null;const name=text(c.name,CHARACTER.name);if(!name)return null;
 const out={name,reading:text(c.reading,CHARACTER.reading),aliases:[...new Set((Array.isArray(c.aliases)?c.aliases:[]).map(a=>text(a,60)).filter(Boolean))].slice(0,8),
  zh:text(c.zh,CHARACTER.zh),gender:['f','m','x'].includes(c.gender)?c.gender:'',style:text(c.style,CHARACTER.style)};
 return out.zh||out.style?out:null;
}
function term(t){
 if(!t||typeof t!=='object')return null;const ja=text(t.ja,TERM.ja),zh=text(t.zh,TERM.zh);if(!ja||!zh)return null;
 return {ja,reading:text(t.reading,TERM.reading),zh,kind:KINDS.includes(t.kind)?t.kind:''};
}
/* the characters and terms worth sharing, cleaned and bounded; one entry per name */
function entries(v){
 const once=(list,make,id,max)=>{const seen=new Set(),out=[];for(const x of Array.isArray(list)?list:[]){const e=make(x);if(e&&!seen.has(e[id])){seen.add(e[id]);out.push(e);if(out.length===max)break;}}return out;};
 return {characters:once(v?.characters,character,'name',LIMITS.characters),terms:once(v?.terms,term,'ja',LIMITS.terms)};
}
/* what a player's PC sends after its model completed the profile: from core/game-memory.cjs view(), the shareable fields only */
function submission(key,view){
 if(!KEY.test(String(key||'')))return null;const e=entries(view);
 return e.characters.length||e.terms.length?{version:VERSION,key,...e}:null;
}
/* a document from its parts (the signing tool) */
function build({key,rev=1,issuedAt=new Date().toISOString(),characters,terms}){return {schema:SCHEMA,version:VERSION,key,rev,issuedAt,...entries({characters,terms})};}
/* {ok, value} with the document reduced to its shape, or {ok:false,error}; the signature is kept as given and checked by the caller */
function validate(doc){
 if(!doc||typeof doc!=='object'||doc.schema!==SCHEMA||doc.version!==VERSION)return {ok:false,error:'SCHEMA'};
 if(!KEY.test(String(doc.key||'')))return {ok:false,error:'KEY'};
 if(!Number.isSafeInteger(doc.rev)||doc.rev<1)return {ok:false,error:'REV'};
 const e=entries(doc);if(!e.characters.length&&!e.terms.length)return {ok:false,error:'EMPTY'};
 const value={schema:SCHEMA,version:VERSION,key:doc.key,rev:doc.rev,issuedAt:typeof doc.issuedAt==='string'?doc.issuedAt.slice(0,40):'',...e};
 /* a document must already be in its clean shape: anything the cleaning would change is refused, so what is signed is what is used */
 if(canonical(value)!==canonical(unsigned(doc)))return {ok:false,error:'SHAPE'};
 return {ok:true,value};
}
const signed=d=>{const s=d?.signature;return !!s&&s.alg==='ed25519'&&/^[A-Za-z0-9_-]{1,40}$/.test(String(s.keyId||''))&&/^[A-Za-z0-9+/=]{40,200}$/.test(String(s.value||''));};
/* the bytes a signature covers */
const message=doc=>canonical(unsigned(doc));

module.exports={SCHEMA,VERSION,KEY,LIMITS,entries,submission,build,validate,signed,message,canonical,unsigned};
