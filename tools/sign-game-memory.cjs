// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-10 (owner: 游戏档案少花 token，全网每部游戏只补一次) our offline review and signing of shared game profiles
   (core/game-memory-share.cjs, relay/src/game-memory.js). The key is the one tools/sign-profile.cjs signs game diffs with
   (MEGULIT_PROFILE_KEY, a PEM outside the repository; MEGULIT_PROFILE_KEY_ID), and the app trusts services/profile-keys.json.
   The relay token is MEGULIT_ADMIN_TOKEN.

   node tools/sign-game-memory.cjs pending <relay base> <out folder>
        the games waiting for review: <key>.submissions.json (what players sent) and <key>.draft.json (a document from the latest
        submission, rev one above the current one). Read and correct the draft by hand.
   node tools/sign-game-memory.cjs sign <draft.json> > signed.json     sign one reviewed draft (refused when its shape is not clean)
   node tools/sign-game-memory.cjs upload <relay base> <signed.json>    hand it out; the game's queue is cleared
   node tools/sign-game-memory.cjs reject <relay base> <key>            clear a game's queue without a document
   node tools/sign-game-memory.cjs check <signed.json>                  shape and signature as the app checks them */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const share=require('../core/game-memory-share.cjs'),{privateKey,keyId}=require('./sign-profile.cjs');
const UA={'user-agent':'MeguLit-sign-game-memory'};
const auth=env=>{const t=String(env.MEGULIT_ADMIN_TOKEN||'');if(!t)throw Error('MEGULIT_ADMIN_TOKEN is not set');return {...UA,authorization:'Bearer '+t};};
const base=b=>String(b||'').replace(/\/$/,'');

function sign(draft,key,id){
 const v=share.validate(draft);if(!v.ok)throw Error('invalid: '+v.error);
 return {...v.value,signature:{alg:'ed25519',keyId:id,value:crypto.sign(null,Buffer.from(share.message(v.value)),key).toString('base64')}};
}
async function pending(relay,out,{fetcher=globalThis.fetch,env=process.env,now=new Date()}={}){
 const r=await fetcher(base(relay)+'/api/game-memory/pending',{headers:auth(env)});if(!r.ok)throw Error('pending HTTP '+r.status);
 const {items=[]}=await r.json();fs.mkdirSync(out,{recursive:true});const done=[];
 for(const item of items){
  if(!share.KEY.test(String(item?.key||''))||!item.submissions?.length){done.push({key:item?.key,state:'refused'});continue;}
  fs.writeFileSync(path.join(out,item.key+'.submissions.json'),JSON.stringify(item.submissions,null,1));
  const latest=item.submissions[0],draft=share.build({key:item.key,rev:(Number(item.rev)||0)+1,issuedAt:now.toISOString(),characters:latest.characters,terms:latest.terms});
  fs.writeFileSync(path.join(out,item.key+'.draft.json'),JSON.stringify(draft,null,1));
  done.push({key:item.key,submissions:item.submissions.length,state:'draft'});
 }
 return done;
}
async function post(relay,route,body,{fetcher=globalThis.fetch,env=process.env}={}){
 const r=await fetcher(base(relay)+route,{method:'POST',headers:{...auth(env),'content-type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw Error(route+' HTTP '+r.status+' '+await r.text().catch(()=>''));return r.json();
}
const upload=(relay,doc,o)=>post(relay,'/api/game-memory/signed',{doc},o);
const reject=(relay,key,o)=>post(relay,'/api/game-memory/reject',{key},o);
function check(doc){return require('../services/game-memory-share.cjs').verified(doc,doc?.key)?'ok':share.validate(doc).ok?'bad signature':'invalid: '+share.validate(doc).error;}

if(require.main===module){const [cmd,a,b]=process.argv.slice(2);const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
 (async()=>{
  if(cmd==='pending')console.log(JSON.stringify(await pending(a,b),null,1));
  else if(cmd==='sign')console.log(JSON.stringify(sign(read(a),privateKey(),keyId()),null,1));
  else if(cmd==='upload')console.log(JSON.stringify(await upload(a,read(b))));
  else if(cmd==='reject')console.log(JSON.stringify(await reject(a,b)));
  else if(cmd==='check'){const r=check(read(a));console.log(r);process.exitCode=r==='ok'?0:1;}
  else{console.error('usage: pending <relay> <out> | sign <draft.json> | upload <relay> <signed.json> | reject <relay> <key> | check <signed.json>');process.exitCode=2;}
 })().catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={sign,pending,upload,reject,check};
