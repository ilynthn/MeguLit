// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner: 每部游戏按 exe 哈希一份差分；官方差分优先，自动校准兜底；签名下发，客户端验签) game diffs from the relay
   (relay/src/auto-profile.js, docs/auto-profile.md). Hot update: nothing is rebuilt or reinstalled, a fetched diff is a profile
   layer the next time (or the moment) the game starts.
   - report(root, record): after a calibration or a gate step-down this PC's result goes to /api/game-profile/report (the
     共享适配 switch, shared-adaptation.cjs). A step-down also puts the exe in the maintainer's repair queue.
   - cached(root, key) / refresh(root, key): the relay's answer per exe key, kept in data/config/auto-profiles-feed/<key>.json
     (a day; a "none" answer 6 hours).
   - layer(answer, key): the answer as a layer, or null. Checked here, whatever the relay said: the document shape and every
     value (core/game-diff.cjs, core/profiles/domains.cjs), and its Ed25519 signature by one of our profile keys
     (services/profile-keys.json; we sign offline, tools/sign-profile.cjs, the relay holds no key). Anything else is ignored, so a
     broken or poisoned relay can at worst hand out nothing. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const auto=require('../core/auto-profile.cjs'),gameDiff=require('../core/game-diff.cjs');
const ordinary=require('../core/ordinary-seed.cjs');
const TIMEOUT=15000,FRESH_MS=24*3600000,NONE_MS=6*3600000;
/* 2026-11-21 (owner: 存放下发差分的文件夹叫「The Seed」) the relay's answers for this PC's exes: data/The Seed/<exe SHA-256>.json */
const dir=root=>path.join(root,'data','The Seed');
/* 2026-11-21 (owner: 「这两个可以都开了 我已经和他们说了 全答应了」) uploading calibrations has its own switch, library.json
   autoProfileShare, on unless the player turns it off (=== false), on top of 共享适配 (sharedAdaptation, used by other features, untouched).
   Fetching diffs is not an upload and is always on. */
function sharing(root){if(require('../core/owner-tests.cjs').privateMode(root))return false;let lib={};try{lib=JSON.parse(fs.readFileSync(path.join(root,'data','config','library.json'),'utf8'))||{};}catch{}if(lib.autoProfileShare===false)return false;try{return require('./shared-adaptation.cjs').enabled(root);}catch{return false;}}
function ownerReport(root){return require('../core/owner-tests.cjs').privateMode(root)&&require('./relay-config.cjs').seedBases(root,'report').length>0;}
function calibrationSharing(root){return sharing(root)||ownerReport(root);}
function reportEndpoints(root,route){return ownerReport(root)?require('./relay-config.cjs').seedBases(root,'report').map(base=>base+route):endpoints(root,route);}
function setSharing(root,on){const f=path.join(root,'data','config','library.json');let lib={};try{lib=JSON.parse(fs.readFileSync(f,'utf8'))||{};}catch{}fs.mkdirSync(path.dirname(f),{recursive:true});const tmp=f+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify({...lib,autoProfileShare:on===true},null,2));fs.renameSync(tmp,f);return sharing(root);}
function endpoints(root,route){try{return require('./relay-config.cjs').endpoints(root,route);}catch{return [];}}
function keyList(file){try{const raw=JSON.parse(fs.readFileSync(path.join(__dirname,file),'utf8'));return (Array.isArray(raw.keys)?raw.keys:[]).filter(k=>k&&k.alg==='ed25519'&&typeof k.id==='string'&&typeof k.publicKey==='string'&&!k.revoked);}catch{return [];}}
let trusted=null;
let ordinaryTrust=null;
function _trustOrdinary(list){ordinaryTrust=list||null;}
/* {official:[maintainer keys], auto:[relay keys + maintainer keys]} */
function keys(){return trusted||keyList('profile-keys.json');}
/* tests trust their own keys */
function _trust(v){trusted=v||null;}
function verify(doc,list){const s=doc?.signature;if(!s||s.alg!=='ed25519'||typeof s.keyId!=='string'||typeof s.value!=='string')return false;const k=list.find(x=>x.id===s.keyId);if(!k)return false;
 try{return crypto.verify(null,Buffer.from(gameDiff.canonical(gameDiff.unsigned(doc))),crypto.createPublicKey({key:Buffer.from(k.publicKey,'base64'),format:'der',type:'spki'}),Buffer.from(s.value,'base64'));}catch{return false;}}
/* the relay's answer as layers, or null (docs/diff-layers.md). Version 2 (multi-level match, core/game-print.cjs):
     {versionLayer:{match:'exe'|'head'|'pe',key,diff}|null, gameLayer:{match:'pack'|'script'|'steam'|'vndb'|'title',key,diff}|null}
   (relay/src/auto-profile.js; 'version' is the feed's own format number)
   version 1: {diff} for this exe. Each document is checked (shape, values, layer, signature); a bad one is left out.
   A version document counts only on an exe-level match (exe / head / pe) and, matched by exe, only for this exe; a game document
   on any match. -> {source, mode, match, exact, settings, version:{source,mode,settings,rev}|null, game:{...}|null, stamp}
   exact: this exe's own hash matched the version layer; anything else is a candidate the self-check gate has to accept first. */
const VERSION_MATCH=['exe','head','pe'],GAME_MATCH=['exe','head','pe','pack','script','steam','vndb','title'];
function docOk(d){
 if(!ordinary.signed(d))return gameDiff.validate(d).ok&&verify(d,keys());
 const s=d.signature,allowed=(ordinaryTrust||keyList('ordinary-seed-keys.json')).filter(k=>k.id===s.keyId&&k.alg==='ed25519'&&!k.revoked);
 return allowed.length===1&&Object.keys(s).length===3&&/^[A-Za-z0-9+/]{86}==$/.test(s.value)&&ordinary.valid(gameDiff.unsigned(d))&&verify(d,allowed);
}
const exactOrdinary=(answer,key)=>{const d=answer?.versionLayer?.diff||answer?.diff;return ordinary.signed(d)&&d.key===key?d:null;};
const ordinaryHash=d=>crypto.createHash('sha256').update(gameDiff.canonical(d)).digest('hex');
const revokeFile=(root,key)=>path.join(dir(root),key+'.ordinary-revoked.json');
function ordinaryAllowed(root,key,d){if(!root||!ordinary.signed(d))return true;try{return d.rev>JSON.parse(fs.readFileSync(revokeFile(root,key),'utf8')).revision;}catch(e){return e.code==='ENOENT';}}
function revokeOrdinary(root,key,hash){if(!gameDiff.KEY.test(key))return false;const d=exactOrdinary(cached(root,key),key);if(!d||!docOk(d)||ordinaryHash(d)!==hash)return false;
 if(ordinaryAllowed(root,key,d)){const file=revokeFile(root,key),tmp=file+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify({revision:d.rev,hash}));fs.renameSync(tmp,file);}return true;}
const part=d=>({source:d.source,mode:d.mode||'hide',settings:d.settings||{},rev:d.rev|0,issuedAt:d.issuedAt||'',agree:d.agree|0,reporters:d.reporters|0});
const torchLayers=new WeakMap(),cachedRoots=new WeakMap(),layerDocuments=new WeakMap();
function forExe(value,key,exe,{pinned=false}={}){
 const proof=layerDocuments.get(value);
 if(value?.ordinaryHash){
  const doc=proof?.documents.find(x=>x.slot==='version')?.document;
  if(!doc||doc.key!==key||!ordinaryAllowed(proof.root,key,doc))return null;
  if(proof.root&&exe&&(doc.prints?.script||'')!==require('./original-text.cjs').contributionScript(proof.root,exe))return null;
 }
 if(!value?.torchBound)return value;
 const binding=torchLayers.get(value);
 if(!binding||binding.key!==key||!binding.root)return null;
 const answer=pinned?binding.answer:cached(binding.root,key);
 return answer?.torchRelease?layer(answer,key,{exe,torchTrust:binding.torchTrust}):null;
}
/* engine: this copy's engine (the library's name or the profile's id). 2026-12-10 发行版混用: a game document the relay found by the
   work alone (VNDB id, title) and made on another engine is another release's (CLANNAD: the 2004 release is RealLive, the Steam
   release SiglusEngine); it is left out, as core/profiles matchScore leaves out a built-in seed. Found by archive, script, Steam app
   id or exe it is this release's whatever the engine label says. */
function layer(answer,key,{torchTrust,exe,script,engine}={}){if(!answer||answer.schema!=='megulit.game-diff-feed'||answer.key!==key)return null;
 if(ordinary.signed(answer.gameLayer?.diff)||[answer.diff,answer.versionLayer?.diff].some(d=>ordinary.signed(d)&&
    (d.key!==key||!ordinaryAllowed(cachedRoots.get(answer),key,d)||answer.version===2&&(answer.versionLayer?.match!=='exe'||answer.versionLayer.key!==key))))return null;
 // An observation-bearing profile needs the checked release's local script binding.
 if(answer.versionLayer?.diff?.evidence||answer.diff?.evidence&&(!answer.torchRelease||answer.version!==1))return null;
 if(answer.torchRelease&&!require('./torch-receive.cjs').compatibleCached(answer,key,torchTrust,{exe}))return null;
 let v=null,g=null,vm='',gm='';
 if(answer.version===2){const V=answer.versionLayer,G=answer.gameLayer;
  if(V&&V.diff&&VERSION_MATCH.includes(V.match)&&V.diff.layer!=='game'&&(V.match!=='exe'||V.diff.key===key)&&docOk(V.diff)){v=V.diff;vm=V.match;}
  if(G&&G.diff&&GAME_MATCH.includes(G.match)&&G.diff.layer==='game'&&docOk(G.diff)){const {split}=require('../core/profiles/domains.cjs');if(!Object.keys(split(G.diff.settings).version).length){g=G.diff;gm=G.match;}}}
 if(!v&&!g&&answer.diff){const d=answer.diff;if(d.layer==='game'){if(docOk(d)){g=d;gm='title';}}else if(d.key===key&&docOk(d)){v=d;vm='exe';}}
 if(g&&engine&&g.engine&&(gm==='vndb'||gm==='title')){const P=require('../core/profiles/index.cjs'),own=P.engineId(g.engine);if(own&&P.engineId(engine)&&!P.sameEngine(engine,own)){g=null;gm='';}}
 if(ordinary.signed(v)){
  const root=cachedRoots.get(answer);
  const local=script??(root&&exe?require('./original-text.cjs').contributionScript(root,exe):'');
  if((v.prints?.script||'')!==local)return null;
 }
 if(!answer.torchRelease&&[v,g].some(d=>d?.source==='auto'&&d.prints?.script)){
  const root=cachedRoots.get(answer);
  const local=script??(root&&exe?require('./original-text.cjs').contributionScript(root,exe):'');
  if(v?.source==='auto'&&v.prints?.script&&v.prints.script!==local)v=null;
  if(g?.source==='auto'&&g.prints?.script&&g.prints.script!==local)g=null;
 }
 if(!v&&!g)return null;
 let capabilityStatus;
 if (v?.evidence?.trials) {
  const root=cachedRoots.get(answer), shared=require('./shared-adaptation.cjs');
  const context={originalExe:key,runtimeExe:key,script:answer.torchRelease.review.identity.script,
   reader:root && shared.appVersion(root),stream:root && shared.streamDigest(shared.readStream(root,exe))};
  const evidence=require('../core/seed-evidence.cjs');
  capabilityStatus=evidence.status(v,context);
 }
 const P={version:v?{...part(v),...(answer.torchRelease?{source:'official'}:{})}:null,game:g?part(g):null};
 if (capabilityStatus) P.version=require('../core/seed-evidence.cjs').applyStatus(P.version,capabilityStatus);
 const lead=P.version||P.game;
 const merged=JSON.parse(JSON.stringify(P.game?.settings||{}));const deep=(a,b)=>{for(const [k,x] of Object.entries(b||{}))a[k]=x&&typeof x==='object'&&!Array.isArray(x)&&a[k]&&typeof a[k]==='object'?deep(a[k],x):x;return a;};deep(merged,P.version?.settings);
 const mode=(P.version&&P.version.mode==='read')||(P.game&&P.game.mode==='read')?'read':'hide';
 const result={...(ordinary.signed(v)?{ordinaryHash:ordinaryHash(v)}:{}),...(capabilityStatus?{capabilityStatus}:{}),source:lead.source,mode,match:v?vm:VERSION_MATCH.includes(gm)?gm:'game:'+gm,exact:vm==='exe'||!v&&gm==='exe',settings:merged,version:P.version,game:P.game,agree:lead.agree,reporters:lead.reporters,issuedAt:lead.issuedAt,
  stamp:(v?v.key+'@'+(v.rev|0)+'@'+(v.issuedAt||''):'-')+'|'+(g?g.key+'@'+(g.rev|0)+'@'+(g.issuedAt||''):'-')};if(answer.torchRelease){result.torchBound=true;torchLayers.set(result,{answer,key,torchTrust,root:cachedRoots.get(answer)});}layerDocuments.set(result,{root:cachedRoots.get(answer),snapshot:gameDiff.canonical(result),documents:[...(v?[{document:v,slot:'version',match:vm}]:[]),...(g?[{document:g,slot:'game',match:gm}]:[])]});return result;}
function documentsFor(value,key,exe){const current=forExe(value,key,exe),proof=current&&layerDocuments.get(current);return proof&&proof.snapshot===gameDiff.canonical(current)?proof.documents.filter(x=>docOk(x.document)):[];}
/* a candidate (not this exe's own hash) the self-check gate refused on this PC: not applied again until the relay hands out another */
const rejectFile=(root,key)=>path.join(dir(root),key+'.rejected.json');
function rejected(root,key,l){if(!l||l.exact)return false;try{return JSON.parse(fs.readFileSync(rejectFile(root,key),'utf8')).stamp===l.stamp;}catch{return false;}}
function reject(root,key,l,why=''){if(!l||l.exact)return;try{fs.mkdirSync(dir(root),{recursive:true});fs.writeFileSync(rejectFile(root,key),JSON.stringify({stamp:l.stamp,match:l.match,why:String(why).slice(0,200),at:new Date().toISOString()}));}catch{}}
/* the query of GET /api/game-profile: every print (core/game-print.cjs check) + the revisions this PC has */
function query(key,prints,old,{exe}={}){const p={...require('../core/game-print.cjs').check(prints||{}),exe:key};const q=new URLSearchParams();for(const k of ['exe','head','pe','pack','script','steam','vndb','title','engine'])if(p[k])q.set(k,p[k]);
 const ord=exactOrdinary(old,key);if(ord&&docOk(ord)&&ordinaryAllowed(cachedRoots.get(old),key,ord))q.set('ordinary',ordinaryHash(ord));
 const l=old&&!old.none?layer(old,key,{exe,script:p.script}):null;if(l?.version)q.set('have',String(l.version.rev));if(l?.game)q.set('haveGame',String(l.game.rev));return '?'+q.toString();}
function cached(root,key){if(!gameDiff.KEY.test(String(key||'')))return null;try{const v=JSON.parse(fs.readFileSync(path.join(dir(root),key+'.json'),'utf8'));if(!v||typeof v!=='object')return null;cachedRoots.set(v,path.resolve(root));return v;}catch{return null;}}
function keep(root,key,v){const old=cached(root,key),protectedRelease=old?.torchRelease;if(old?.torchQuarantined||protectedRelease&&docOk(protectedRelease.profile)&&verify(protectedRelease,keys()))return old;
 const exact=a=>a?.version===2&&a.versionLayer?.match==='exe'&&a.versionLayer.diff?.key===key?a.versionLayer.diff:a?.diff?.key===key?a.diff:null,prev=exact(old),next=exact(v);
 if(next&&!ordinaryAllowed(root,key,next))return old;
 if(prev&&next&&docOk(prev)&&docOk(next)&&(next.rev<prev.rev||next.rev===prev.rev&&gameDiff.canonical(next)!==gameDiff.canonical(prev)))return old;
 fs.mkdirSync(dir(root),{recursive:true});const f=path.join(dir(root),key+'.json'),tmp=f+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v));fs.renameSync(tmp,f);cachedRoots.set(v,path.resolve(root));return v;}
async function refresh(root,key,{fetcher=globalThis.fetch,now=Date.now(),force=false,prints=null,exe}={}){if(!gameDiff.KEY.test(String(key||''))||!fetcher)return null;
 const old=cached(root,key);if(!force&&old&&now-(old.fetchedAt||0)<(old.none?NONE_MS:FRESH_MS))return old;
 for(const url of endpoints(root,'/api/game-profile'+query(key,prints,old,{exe}))){try{const r=await fetcher(url,{headers:{'user-agent':'MeguLit',accept:'application/json'},signal:AbortSignal.timeout(TIMEOUT)});
   if(r.status===410){const v=await r.json();if(v.error==='ORDINARY_REVOKED'&&revokeOrdinary(root,key,v.hash))return cached(root,key);continue;}
   if(r.status===304&&old&&!old.none){if(old.torchRelease)return cached(root,key);const v={...old,fetchedAt:now};return keep(root,key,v);}
   if(r.status===404){const v={none:true,key,fetchedAt:now};return keep(root,key,v);}
   if(!r.ok)continue;const text=await r.text();if(text.length>64*1024)continue;const v=JSON.parse(text);if(Object.keys(v).some(k=>k.startsWith('torch'))||!layer(v,key,{exe,script:prints?.script}))continue;v.fetchedAt=now;return keep(root,key,v);}catch{}}
 return cached(root,key);}
/* 2026-11-21 this PC's calibration of the exe reached the relay: data/The Seed/<key>.sent.json (the game page's first-player card turns into its thank-you) */
const sentFile=(root,key)=>path.join(dir(root),key+'.sent.json');
/* the marker keeps this PC's credit for the diff: {torchNo, name|null, at} as the relay answered, plus localName/synced when a name could not reach the
   relay yet (an older relay without the credit routes): the card shows it and the next ask retries */
function readSent(root,key){if(!gameDiff.KEY.test(String(key||'')))return null;try{const v=JSON.parse(fs.readFileSync(sentFile(root,key),'utf8'));return v&&typeof v==='object'?v:null;}catch{return null;}}
function writeSent(root,key,v){try{fs.mkdirSync(dir(root),{recursive:true});const f=sentFile(root,key),tmp=f+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(v));fs.renameSync(tmp,f);}catch{}}
function markSent(root,key,credit=null){const old=readSent(root,key)||{};writeSent(root,key,{...old,key,at:old.at||new Date().toISOString(),...(credit?{credit}:{})});}
function sent(root,key){return gameDiff.KEY.test(String(key||''))&&fs.existsSync(sentFile(root,key));}
/* a credit name: plain text, at most 20 characters, no control characters; empty = none (anonymous) */
const CREDIT_MAX=30;
const BAD_CP=c=>c<32||c===127||c===0x2028||c===0x2029||(c>=0x202a&&c<=0x202e)||(c>=0x2066&&c<=0x2069);
function cleanName(v){if(typeof v!=='string')return null;const t=[...v].map(ch=>BAD_CP(ch.codePointAt(0))?' ':ch).join('').replace(/\s+/g,' ').trim();const c=[...t].slice(0,CREDIT_MAX).join('').trim();return c||null;}
/* what the relay says about a credit: {torchNo, name|null, at} or null */
const {displayAlias,fallbackAlias,protagonists}=require('../core/torch-alias.cjs');
function libraryAlias(root){
 const filename=path.join(root,'data',require('./brand-migration.cjs').databaseName);
 if(!fs.existsSync(filename))return null;
 let db;
 try{
  db=new (require('node:sqlite').DatabaseSync)(filename,{readOnly:true});
  const rows=db.prepare(`SELECT DISTINCT CASE WHEN json_valid(original) THEN
    coalesce(nullif(json_extract(original,'$.vndbManual'),''),json_extract(original,'$.library.vndbId'))
    END AS vn FROM games WHERE removed_at IS NULL AND hidden_at IS NULL`).all();
  const names=rows.filter(({vn})=>Object.hasOwn(protagonists,vn)).map(({vn})=>protagonists[vn]);
  return names.length?names[crypto.randomInt(names.length)]:null;
 }catch{return null;}finally{db?.close();}
}
function cleanCredit(c){if(!c||typeof c!=='object')return null;const no=c.torchNo;if(typeof no!=='number'&&(typeof no!=='string'||!/^\d+$/.test(no)))return null;const n=Number(no);if(!Number.isSafeInteger(n)||n<0)return null;const at=typeof c.at==='string'||Number.isFinite(c.at)?c.at:'',name=cleanName(c.name);return {torchNo:n,name,at,...(typeof c.engraved==='boolean'?{engraved:c.engraved}:{}),...(!name?{alias:displayAlias(cleanName(c.alias))||fallbackAlias(n)}:{})};}
/* this PC's credit of the diff it sent: the relay's last answer, or the local one still waiting for the relay */
function creditOf(root,key){const m=readSent(root,key);if(!m)return null;const c=cleanCredit(m.credit)||cleanCredit(m);
 if(m.localName!==undefined){const local=c?cleanCredit({...c,name:m.localName}):{torchNo:0,name:cleanName(m.localName),at:m.at||''};return {...local,synced:false};}return c?{...c,synced:true}:{torchNo:0,name:null,at:m.at||'',synced:true};}
/* PUT /api/game-profile/credit {key, name|null}: change or withdraw the credit. -> {state:'saved'|'local'|'failed', credit}.
   An old relay (no such route: 404 / 405) or no network keeps the name here (state 'local') and tries again at the next ask. */
async function setCredit(root,key,name,{fetcher=globalThis.fetch}={}){if(!gameDiff.KEY.test(String(key||''))||!sent(root,key))return {state:'failed',credit:null};const want=cleanName(name);
 if(!fetcher)return keepLocal(root,key,want);let refused=false;
 for(const url of endpoints(root,'/api/game-profile/credit')){try{const r=await require('./account.cjs').torchRequest(root,url,{method:'PUT',headers:{'content-type':'application/json','user-agent':'MeguLit'},body:JSON.stringify({key,name:want}),signal:AbortSignal.timeout(TIMEOUT)},fetcher);
   if(r.ok){let j=null;try{j=await r.json();}catch{}const c=cleanCredit(j&&(j.credit||j))||cleanCredit({...(readSent(root,key)?.credit||{}),name:want});
    const old=readSent(root,key)||{};delete old.localName;writeSent(root,key,{...old,key,credit:c||{...(old.credit||{}),name:want}});return {state:'saved',credit:creditOf(root,key)};}
   if(r.status>=400&&r.status<500&&r.status!==404&&r.status!==405&&r.status!==429)refused=true;}catch{}}
 return refused?{state:'failed',credit:creditOf(root,key)}:keepLocal(root,key,want);}
function keepLocal(root,key,want){const old=readSent(root,key)||{};writeSent(root,key,{...old,key,localName:want});return {state:'local',credit:creditOf(root,key)};}
/* send a name that was kept here (the relay had no credit route then) */
async function syncCredit(root,key,opts){const m=readSent(root,key);if(!m||m.localName===undefined)return null;return setCredit(root,key,m.localName,opts);}
async function report(root,record,{fetcher=globalThis.fetch,prints=null,credit:creditName=null}={}){const credit=cleanName(creditName);if(!record||!calibrationSharing(root))return {state:'skipped'};const isolated=ownerReport(root);const block=auto.diagnostic(record)?.profile;if(!block||!gameDiff.KEY.test(String(block.key||'')))return {state:'skipped'};
 /* Cardinal's score of this exe goes with the calibration when it has not reached the relay yet */
 const presentation=require('./presentation.cjs').read(root,block.key,prints?.script);
 if(presentation)block.settings={...block.settings,page:{...block.settings?.page,presentation}};
 if(!isolated)pendingScore(root,block.key,fetcher);
 const pr=prints?require('../core/game-print.cjs').check(prints):null;const candidate=ordinary.normalize({key:block.key,mode:block.mode,settings:block.settings});
 if(isolated&&(!candidate||block.source==='gate'))return {state:'skipped'};
 const profile=isolated?{...candidate,source:'calibration'}:block;
 const sharedPrints=isolated?(pr?.script?{script:pr.script}:null):pr;
 const alias=!isolated&&!credit&&!sent(root,block.key)?libraryAlias(root):null;
 const body=JSON.stringify({version:1,profile,...(candidate?{ordinary:candidate}:{}),...(!isolated&&credit?{credit:{name:credit}}:{}),...(alias?{libraryAlias:alias}:{}),...(sharedPrints&&Object.keys(sharedPrints).length?{prints:sharedPrints}:{})});
 for(const url of reportEndpoints(root,'/api/game-profile/report')){try{const r=await require('./account.cjs').torchRequest(root,url,{method:'POST',redirect:'error',credentials:'omit',headers:{'content-type':'application/json','user-agent':'MeguLit'},body,signal:AbortSignal.timeout(TIMEOUT)},fetcher);if(r.ok){let j=null;try{j=await r.clone().json();}catch{}const c=cleanCredit(j&&(j.credit||j));markSent(root,block.key,c);
 const seed=seedStatus(j?.seed);
 const ordinary=gameDiff.KEY.test(j?.ordinary?.id||'')?{id:j.ordinary.id,state:j.ordinary.state}:null;
 if(seed||ordinary)writeSent(root,block.key,{...readSent(root,block.key),seed,ordinary});
 return {state:'sent',...(seed?{seed}:{}),...(c?{credit:c}:{})};}if(r.status>=400&&r.status<500&&r.status!==429)return {state:'refused',status:r.status};}catch{}}
 return {state:'failed'};}
/* 2026-11-21 Cardinal (services/cardinal.cjs): POST /api/cardinal/score, the body is the record as core/cardinal/score.cjs record made it
   (schema megulit.cardinal-score, relay/src/cardinal.js checks every field): the exe hash, the seed revision, the app version and
   the scores, no identity. The same switch as the calibration (共享适配 + autoProfileShare) */
const SCORE_FIELDS=['schema','version','key','seedRev','source','app','lines','scores','total','cardinalRev','at'];
async function reportScore(root,record,{fetcher=globalThis.fetch}={}){if(!record||record.schema!=='megulit.cardinal-score'||!gameDiff.KEY.test(String(record.key||''))||!sharing(root)||!fetcher)return {state:'skipped'};
 const body=JSON.stringify(Object.fromEntries(SCORE_FIELDS.map(k=>[k,record[k]])));
 for(const url of endpoints(root,'/api/cardinal/score')){try{const r=await fetcher(url,{method:'POST',headers:{'content-type':'application/json','user-agent':'MeguLit'},body,signal:AbortSignal.timeout(TIMEOUT)});if(r.ok)return {state:'sent'};if(r.status>=400&&r.status<500&&r.status!==429)return {state:'refused',status:r.status};}catch{}}
 return {state:'failed'};}
function pendingScore(root,key,fetcher){let doc=null;try{doc=require('./cardinal.cjs').load(root,key);}catch{}if(doc?.sent||!require('../core/cardinal/upload.cjs').eligible(doc))return;
 reportScore(root,doc.record,{fetcher}).then(r=>{if(r.state!=='sent')return;try{const cur=require('./cardinal.cjs').load(root,key);if(cur?.record?.at===doc.record.at){const f=require('./cardinal.cjs').fileOf(root,key);fs.writeFileSync(f,JSON.stringify({...cur,sent:true,upload:{state:'sent'}},null,1));}}catch{}}).catch(()=>{});}
function seedStatus(seed){
 if(!gameDiff.KEY.test(seed?.id||'')||typeof seed.state!=='string'||seed.state.length>64)return null;
 return {id:seed.id,state:seed.state,steps:{scan:seed.steps?.scan,review:seed.steps?.review},notificationKey:seed.id};
}
async function sharedState(root,key,fetcher){
 const saved=readSent(root,key), seed=seedStatus(saved?.seed);
 if(!seed)return {ordinary:await ordinaryState(root,key,fetcher)};
 if(fetcher&&calibrationSharing(root)){
  for(const url of reportEndpoints(root,'/api/game-profile/seed-status?id='+seed.id)){
   try{
    const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(2000)});
    if(!response.ok)continue;
    const next=seedStatus(await response.json());
    if(next?.id!==seed.id)continue;
    const latest=readSent(root,key);
    if(latest?.seed?.id!==seed.id)return {seed:latest?.seed||null};
    if(JSON.stringify(next)!==JSON.stringify(seed))writeSent(root,key,{...latest,seed:next});
    return {seed:next};
   }catch{}
  }
 }
 return {seed};
}
async function ordinaryState(root,key,fetcher){
 const record=readSent(root,key)?.ordinary;
 if(!record||!gameDiff.KEY.test(record.id)||!calibrationSharing(root))return null;
 if(record.state!=='pending'||!fetcher)return record.state;
 for(const url of reportEndpoints(root,'/api/game-profile/ordinary-status?id='+record.id)){
  try{const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(2000)});if(!r.ok)continue;
   const job=await r.json();if(job.id!==record.id||!['pending','quarantined','blocked','superseded','published'].includes(job.state))continue;
   const latest=readSent(root,key);if(latest?.ordinary?.id===record.id&&job.state!==record.state)writeSent(root,key,{...latest,ordinary:{id:record.id,state:job.state}});
   return job.state;
  }catch{}
 }
 return record.state;
}
module.exports={sharedState,calibrationSharing,_trustOrdinary,ordinaryState,revokeOrdinary,ordinaryAllowed,documentsFor,reportScore,sent,markSent,creditOf,setCredit,syncCredit,cleanName,cleanCredit,CREDIT_MAX,cached,refresh,report,layer,forExe,verify,keys,_trust,dir,sharing,setSharing,rejected,reject,query};
