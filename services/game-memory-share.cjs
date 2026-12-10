// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 (owner: 游戏档案少花 token，全网每部游戏只补一次) the app's side of the shared game profile (core/game-memory-share.cjs),
   the way services/auto-profile-feed.cjs does it for game diffs:
   - lookup(root, key): the relay's signed document for this game (GET /api/game-memory?key=), kept in
     data/config/game-memory-shared/<key>.json (a day; "none" 6 hours; the old answer when the relay cannot be reached). Checked
     here whatever the relay said: the shape and the Ed25519 signature by one of our profile keys (services/profile-keys.json, the
     keys auto-profile-feed trusts). Anything else is no document.
   - submit(root, key, view): after this PC's own model completed the profile, its characters and terms (nothing else) go to the
     relay's review queue (POST /api/game-memory/submit). Only with 共享适配 on (services/shared-adaptation.cjs enabled); off, nothing
     is sent. A string carrying this PC's user name is left out. Fetching is not an upload and is always on. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const share=require('../core/game-memory-share.cjs');
const TIMEOUT=15000,FRESH_MS=24*3600000,NONE_MS=6*3600000;
const dir=root=>path.join(root,'data','config','game-memory-shared');
const endpoints=(root,route)=>{try{return require('./relay-config.cjs').endpoints(root,route);}catch{return [];}};
const feed=()=>require('./auto-profile-feed.cjs');

/* the work's share key: its VNDB id, else the program file's SHA-256 */
async function shareKey(root,{vndb='',exe=''}={}){
 const v=/^v?(\d{1,9})$/i.exec(String(vndb||''))?.[1];if(v)return 'v'+v;
 if(!exe)return '';const hash=await require('../core/auto-profile.cjs').exeKey(root,exe);return hash?'exe-'+hash:'';
}
function verified(doc,key){
 const v=share.validate(doc);if(!v.ok||v.value.key!==key||!share.signed(doc))return null;
 const s=doc.signature,k=feed().keys().find(x=>x.id===s.keyId);if(!k)return null;
 try{return crypto.verify(null,Buffer.from(share.message(doc)),crypto.createPublicKey({key:Buffer.from(k.publicKey,'base64'),format:'der',type:'spki'}),Buffer.from(s.value,'base64'))?v.value:null;}catch{return null;}
}
function cached(root,key){try{const v=JSON.parse(fs.readFileSync(path.join(dir(root),key+'.json'),'utf8'));return v&&typeof v==='object'?v:null;}catch{return null;}}
function store(root,key,value){const f=path.join(dir(root),key+'.json');fs.mkdirSync(path.dirname(f),{recursive:true});const tmp=f+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,f);}
/* the verified shared document for key, or null */
async function lookup(root,key,{fetcher=globalThis.fetch,now=Date.now()}={}){
 if(!share.KEY.test(String(key||'')))return null;
 const old=cached(root,key);
 if(old&&Number.isFinite(old.at)&&old.at<=now&&now-old.at<(old.doc?FRESH_MS:NONE_MS))return old.doc?verified(old.doc,key):null;
 for(const url of endpoints(root,'/api/game-memory?key='+encodeURIComponent(key))){
  let r;try{r=await fetcher(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(TIMEOUT)});}catch{continue;}
  if(r.status===404){store(root,key,{at:now,doc:null});return null;}
  if(!r.ok)continue;
  let doc=null;try{doc=(await r.json())?.doc||null;}catch{continue;}
  if(!verified(doc,key))doc=null;store(root,key,{at:now,doc});return doc?verified(doc,key):null;
 }
 return old?.doc?verified(old.doc,key):null;
}
/* sends this PC's completion to the review queue; {sent, reason?} */
async function submit(root,key,view,{fetcher=globalThis.fetch}={}){
 const shared=require('./shared-adaptation.cjs');
 if(!shared.enabled(root))return {sent:false,reason:'off'};
 const names=v=>typeof v==='string'&&v&&!shared.safe(v,200)?'':v;
 const scrub=e=>Object.fromEntries(Object.entries(e).map(([k,v])=>[k,Array.isArray(v)?v.map(names).filter(Boolean):names(v)]));
 const body=share.submission(key,view&&{characters:(view.characters||[]).map(scrub),terms:(view.terms||[]).map(scrub)});
 if(!body)return {sent:false,reason:'empty'};
 for(const url of endpoints(root,'/api/game-memory/submit')){
  try{const r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(TIMEOUT)});if(r.ok)return {sent:true};}catch{}
 }
 return {sent:false,reason:'network'};
}
/* the shared document into the stored profile (read again right before writing): each matching entry's `model` fields, as the
   user's own model would have written them (core/game-memory-complete.cjs apply), so the user's own edits still win */
function apply(root,key,doc,{now=Date.now()}={}){
 const memory=require('../core/game-memory.cjs'),stored=memory.load(root,key),by='shared:'+doc.key+'#'+doc.rev;let n=0;
 const forms=c=>[c.name,...(c.aliases||[])].filter(Boolean);
 for(const s of doc.characters){const names=new Set(forms(s));const e=stored.characters.find(x=>forms(x).some(f=>names.has(f)));if(!e)continue;
  e.model={...(s.zh?{zh:s.zh}:{}),...(s.gender&&!e.gender&&s.gender!=='x'?{gender:s.gender}:{}),...(s.style?{style:s.style}:{}),by,at:now};n++;}
 for(const s of doc.terms){const e=stored.terms.find(x=>x.ja===s.ja);if(!e)continue;e.model={zh:s.zh,by,at:now};n++;}
 stored.sources={...stored.sources,shared:{key:doc.key,rev:doc.rev,at:now}};stored.updatedAt=now;
 memory.save(root,key,stored);return n;
}

module.exports={shareKey,lookup,submit,apply,verified,cached,dir};
