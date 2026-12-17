// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 NSFW setting (library.json nsfw, default off; the app asks "are you 18" when it is switched on). While it is off, a cover
   VNDB rates adult is shown behind a veil (web/nsfw.js): a blur with one line of text, a click shows that one cover for now.
   Adult = the rule the Seed catalog already uses (services/seed-catalog.cjs safe): image.sexual >= 1 or image.violence >= 1, a missing
   rating counts as adult. The ratings come from VNDB by the VNDB id of each library game (only ids are sent), kept in
   data/config/cover-ratings.json (30 days; an id VNDB does not know, 7 days), asked in the background. Covers without a VNDB id
   (a picture the player chose, a Steam picture) have no rating and are never veiled.
   The app's R18 filter (native pref safe_cg, "适合录屏或给别人看") forces the veil on whatever this switch says.
   2026-12-17 the same ask also notes each VN's age verdict from its releases (two more filters on the same endpoint, ids only):
   'adult' when any release is 18+, 'all-ages' when some release has an age rating and none is 18+, otherwise 'unknown'
   (releases VNDB has no age rating for say nothing). services/story-content-rating.cjs gameRating owns what the verdict means. */
const fs=require('node:fs'),path=require('node:path');
const VNDB='https://api.vndb.org/kana/vn';
const DAY=864e5,FRESH=30*DAY,MISS=7*DAY,RETRY=10*6e4,PAGE=100,TIMEOUT=8000;
const VID=/^v\d{1,7}$/,DV=2,AGES=new Set(['adult','all-ages','unknown']);
const cacheFile=root=>path.join(root,'data','config','cover-ratings.json');
const rating=v=>typeof v==='number'&&Number.isFinite(v)?v:2;
const adult=r=>!(r&&rating(r.sexual)<1&&rating(r.violence)<1);
const vid=v=>{const s=String(v||'').trim().toLowerCase().replace(/^(?=\d)/,'v');return VID.test(s)?'v'+Number(s.slice(1)):'';};
function readJSON(f){try{const v=JSON.parse(fs.readFileSync(f,'utf8'));return v&&typeof v==='object'?v:{};}catch{return {};}}
function safeOnly(root){return readJSON(path.join(root,'data','config','native-preferences.json')).safe_cg===true;}
/* the switch as the player set it, and what is in force (the R18 filter wins) */
function setting(root){return readJSON(path.join(root,'data','config','library.json')).nsfw===true;}
function enabled(root){return setting(root)&&!safeOnly(root);}
function dev(x){return x&&typeof x==='object'&&/^p\d{1,7}$/.test(String(x.id||''))?{id:x.id,name:String(x.name||'').slice(0,120),original:String(x.original||'').slice(0,120)}:null;}
function readCache(root){const v=readJSON(cacheFile(root)),out={vn:{},failedAt:Number.isFinite(v.failedAt)?v.failedAt:0};
 for(const [id,e] of Object.entries(v.vn&&typeof v.vn==='object'?v.vn:{})){if(!VID.test(id)||!e||!Number.isFinite(e.at))continue;const dv=Number.isSafeInteger(e.dv)?e.dv:0;const known={at:e.at,dv,dev:dev(e.dev),age:AGES.has(e.age)?e.age:'unknown'};
 out.vn[id]=e.miss===true?{miss:true,at:e.at,dv}:e.image===false?{image:false,...known}:{sexual:rating(e.sexual),violence:rating(e.violence),...known};}return out;}
function writeCache(root,v){const f=cacheFile(root),tmp=f+'.'+process.pid+'.tmp';fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(tmp,JSON.stringify(v));fs.renameSync(tmp,f);}
/* every library game with a VNDB id: {id, cover basename} (the id the game page uses: a manual one first) */
function games(db){const out=[];try{for(const r of db.prepare("SELECT id,cover,original FROM games WHERE removed_at IS NULL AND cover<>''").all()){let o={};try{o=JSON.parse(r.original||'{}');}catch{}
  const id=vid(o.vndbManual||o.library?.vndbId||'');out.push({gid:String(r.id),vid:id,cover:path.win32.basename(String(r.cover)).split('?')[0]});}}catch{}return out;}
let busy=null;
/* the ids of one page that have a release matching an age filter */
async function idsWith(fetcher,part,filters,age){const r=await fetcher(VNDB,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filters:['and',filters,['release','=',['minage',...age]]],fields:'id',results:PAGE}),signal:AbortSignal.timeout(TIMEOUT)});
 if(!r.ok)throw Error('VNDB_HTTP_'+r.status);const j=await r.json();if(!Array.isArray(j?.results))throw Error('VNDB_BAD_ANSWER');return new Set(j.results.map(x=>vid(x?.id)).filter(id=>part.includes(id)));}
async function refresh(root,ids,{fetcher=globalThis.fetch,now=Date.now()}={}){const c=readCache(root);const want=[...new Set(ids)].filter(id=>{const e=c.vn[id];return !e||e.dv!==DV||now-e.at>(e.miss?MISS:FRESH);});
 if(!want.length||!fetcher||now-c.failedAt<RETRY)return false;
 try{for(let i=0;i<want.length;i+=PAGE){const part=want.slice(i,i+PAGE),filters=part.length===1?['id','=',part[0]]:['or',...part.map(id=>['id','=',id])];
   const r=await fetcher(VNDB,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filters,fields:'image.sexual,image.violence,developers.id,developers.name,developers.original',results:PAGE}),signal:AbortSignal.timeout(TIMEOUT)});
   if(!r.ok)throw Error('VNDB_HTTP_'+r.status);const j=await r.json();if(!Array.isArray(j?.results))throw Error('VNDB_BAD_ANSWER');const seen=new Set();
   const adults=await idsWith(fetcher,part,filters,['>=',18]),young=await idsWith(fetcher,part,filters,['<',18]),age=id=>adults.has(id)?'adult':young.has(id)?'all-ages':'unknown';
   for(const x of j.results){const id=vid(x?.id);if(!id||!part.includes(id))continue;seen.add(id);/* a VN VNDB has no cover for still has its releases' age verdict and its developer (Codex #2521): only the cover rating is missing */
    const known={at:now,dv:DV,dev:dev((Array.isArray(x.developers)?x.developers:[])[0]),age:age(id)};
    c.vn[id]=x.image&&typeof x.image==='object'?{sexual:rating(x.image.sexual),violence:rating(x.image.violence),...known}:{image:false,...known};}
   for(const id of part)if(!seen.has(id))c.vn[id]={miss:true,at:now,dv:DV};}
  c.failedAt=0;writeCache(root,c);return true;}catch{c.failedAt=now;try{writeCache(root,c);}catch{}return false;}}
/* the state for the page: {on, flagged:[cover file names VNDB rates adult], pending}. Answers from the cache at once; an unknown id is asked in the background. */
function state(db,root,{fetcher,now=Date.now(),wait=false}={}){
 const list=games(db),c=readCache(root),flagged=new Set(),unknown=[];
 for(const g of list){if(!g.vid||!g.cover)continue;const e=c.vn[g.vid];if(!e){unknown.push(g.vid);continue;}if(e.miss||e.image===false)continue;if(adult(e))flagged.add(g.cover);}
 const rev=saveFlags(root,flagged)?Date.now():0;
 const out={on:enabled(root),setting:setting(root),locked:setting(root)&&safeOnly(root),flagged:[...flagged].sort(),changed:rev>0,pending:unknown.length>0};
 if(wait)return refresh(root,list.map(g=>g.vid).filter(Boolean),{fetcher,now}).then(()=>state(db,root,{fetcher,now}));
 if((unknown.length||list.some(g=>g.vid&&c.vn[g.vid]&&(c.vn[g.vid].dv!==DV||now-c.vn[g.vid].at>(c.vn[g.vid].miss?MISS:FRESH))))&&!busy){busy=refresh(root,list.map(g=>g.vid).filter(Boolean),{fetcher,now}).finally(()=>{busy=null;});}
 return out;}
/* the cover files VNDB rates adult, kept in data/config/cover-flags.json so store.imageData (every cover the app serves) can tag them:
   a data: URL of such a cover ends with #r18, and web/nsfw.js veils every picture with that tag while the setting is off */
const flagsFile=root=>path.join(root,'data','config','cover-flags.json');
const flagCache=new Map();
function flags(root){const f=flagsFile(root);let st=null;try{st=fs.statSync(f);}catch{flagCache.delete(root);return new Set();}const c=flagCache.get(root);if(c&&c.mtime===st.mtimeMs)return c.set;
 const set=new Set(Array.isArray(readJSON(f).names)?readJSON(f).names.filter(x=>typeof x==='string'):[]);flagCache.set(root,{mtime:st.mtimeMs,set});return set;}
const isFlagged=(root,name)=>flags(root).has(String(name||''));
function saveFlags(root,names){const cur=[...flags(root)].sort().join(','),next=[...names].sort().join(',');if(cur===next&&fs.existsSync(flagsFile(root)))return false;
 try{const f=flagsFile(root),tmp=f+'.'+process.pid+'.tmp';fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(tmp,JSON.stringify({names:[...names].sort()}));fs.renameSync(tmp,f);flagCache.delete(root);return true;}catch{return false;}}
/* each library game's first developer (VNDB producer id, name), from the same answers: {byGame:{<game id>:{pid,name,original}}} */
function developers(db,root,{fetcher,now=Date.now()}={}){const c=readCache(root),byGame={};
 for(const g of games(db)){const e=g.vid&&c.vn[g.vid];if(e&&e.dev)byGame[g.gid]={pid:e.dev.id,name:e.dev.name,original:e.dev.original};}
 if(!busy&&games(db).some(g=>g.vid&&(!c.vn[g.vid]||c.vn[g.vid].dv!==DV)))busy=refresh(root,games(db).map(g=>g.vid).filter(Boolean),{fetcher,now}).finally(()=>{busy=null;});
 return {byGame};}
/* one game's developer for the game page; an unknown one is asked now (a few seconds at most) */
async function developerOf(db,root,id,{fetcher,now=Date.now(),wait=2500}={}){const g=games(db).find(x=>x.gid===String(id));if(!g||!g.vid)return null;
 let e=readCache(root).vn[g.vid];
 if((!e||e.dv!==DV)&&wait>0){await Promise.race([busy||refresh(root,[g.vid],{fetcher,now}),new Promise(r=>setTimeout(r,wait))]);e=readCache(root).vn[g.vid];}
 return e&&e.dev?{pid:e.dev.id,name:e.dev.name,original:e.dev.original}:null;}
/* one VN's age verdict from the cache ('unknown' when not asked yet, or VNDB does not know it); an id without one is asked in the background */
function ageOf(root,id,{fetcher,now=Date.now()}={}){const v=vid(id);if(!v)return 'unknown';const e=readCache(root).vn[v];
 if((!e||e.dv!==DV||now-e.at>(e.miss?MISS:FRESH))&&!busy&&fetcher!==null)busy=refresh(root,[v],{fetcher,now}).finally(()=>{busy=null;});
 return e&&!e.miss&&e.dv===DV?e.age:'unknown';}
/* whether one VN's age verdict is in (an id VNDB knows or does not, asked with this cache version); a game without a VNDB id has none to wait for */
function ageSettled(root,id){const v=vid(id);if(!v)return true;const e=readCache(root).vn[v];return !!e&&e.dv===DV;}
module.exports={ageOf,ageSettled,developerOf,developers,state,refresh,enabled,setting,adult,rating,readCache,games,vid,isFlagged,saveFlags};
