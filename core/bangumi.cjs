// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-28 (owner: 作品和游戏社介绍加一个来源 Bangumi) the one owner of Bangumi (bgm.tv) lookups for library games and developers:
   the work's Chinese name, introduction, cover, score and developer, and a developer's introduction.
   - Search: the legacy search API (api.bgm.tv/search/subject, type 4 = games). The v0 search and v0 subject answer nothing for an
     R18 work without a user token (サクラノ詩 and 喫茶ステラと死神の蝶 come back empty / 404), and most galgames are R18, so v0 is only
     asked for the developer field of a work it does show.
   - Matching is strict: a Bangumi entry counts only when its Japanese name or its Chinese name equals one of the names we already know
     for the work (VNDB's original name first, then VNDB's other names, then the library's), compared without spaces, punctuation and
     width. Bangumi keeps no VNDB id, so the VNDB id reaches Bangumi through VNDB's names. Two different entries with the same name are
     no match. A near name (サクラノ詩 10th Anniversary edition for サクラノ詩) is no match. Nothing is better than another work's text.
   - Bangumi's API rules: a User-Agent naming the app and its home page, one request at a time with a gap, answers cached by the
     callers (config/synopsis.json for works, config/seed-producers.json for developers). A request gives up after 5 s, so a slow
     connection falls back to the next source instead of holding the page. Only work and developer names are sent. */
const UA='ilynthn/MeguLit (https://github.com/ilynthn/MeguLit)';
const API='https://api.bgm.tv',GAP=1100,TIMEOUT=5000,MAX_TEXT=1500;
const SOURCE='Bangumi';
let queue=Promise.resolve(),lastAt=0;
/* one request at a time, at least `gap` ms after the previous one; JSON or null for "not found"; throws on a network error.
   headers: the user's own token for their collections (services/bangumi-sync/api.cjs). write: the answer has no body, and a 404 is a refusal.
   A refusal carries its status, and Retry-After in ms when Bangumi sent one. */
function ask(url,{fetcher=globalThis.fetch,timeout=TIMEOUT,gap=GAP,method='GET',body,signal,headers={},write=false}={}){
 const run=async()=>{
  signal?.throwIfAborted();
  const wait=lastAt+gap-Date.now();if(wait>0)await require('node:timers/promises').setTimeout(wait,null,{signal});
  try{
   const deadline=AbortSignal.timeout(timeout);
   const r=await fetcher(url,{method,headers:{...headers,'User-Agent':UA,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:signal?AbortSignal.any([signal,deadline]):deadline});
   if(r.status===404&&!write)return null;
   if(!r.ok){const after=Number(r.headers?.get?.('retry-after'));throw Object.assign(Error('BANGUMI_HTTP_'+r.status),{status:r.status,retryAfter:after>0?after*1000:0});}
   if(write){await r.body?.cancel?.().catch(()=>{});return {};}
   const j=await r.json();return j&&typeof j==='object'&&!(j.code===404&&j.error)?j:null;
  }finally{lastAt=Date.now();}
 };
 const turn=queue,job=turn.then(run,run);queue=job.catch(()=>{});
 return signal?require('./wait-for-shared.cjs')(turn,signal).then(()=>job):job;
}
const fold=s=>decode(s).normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
function decode(s){return String(s||'').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,e)=>{e=e.toLowerCase();if(e[0]==='#')return String.fromCodePoint(e[1]==='x'?parseInt(e.slice(2),16):Number(e.slice(1)));return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[e]??m;});}
function clean(s){
 const t=decode(s).replace(/\r\n?/g,'\n').split('\n').map(x=>x.trim()).join('\n').replace(/\n{3,}/g,'\n\n').trim();
 if(t.length<=MAX_TEXT)return t;const cut=t.slice(0,MAX_TEXT),end=Math.max(cut.lastIndexOf('\n'),cut.lastIndexOf('。'));return (end>MAX_TEXT/2?cut.slice(0,end+1):cut).trim()+'…';
}
/* 'zh' when the opening reads as Chinese (almost no kana), else 'ja': many Bangumi game entries carry the Japanese official story text */
function language(text){const head=String(text||'').slice(0,200),kana=(head.match(/[぀-ヿ]/g)||[]).length,han=(head.match(/\p{Script=Han}/gu)||[]).length;return han>=10&&kana<=Math.max(2,han*0.08)?'zh':'ja';}
const https=u=>{const s=String(u||'');return /^https?:\/\/lain\.bgm\.tv\//i.test(s)?s.replace(/^http:/i,'https:'):'';};
const names=list=>{const seen=new Set(),out=[];for(const n of list||[]){const v=String(n||'').trim();const k=fold(v);if(v&&k.length>=2&&!seen.has(k)){seen.add(k);out.push(v);}}return out;};
/* the one entry whose name or Chinese name equals a known name; names are tried in order, and the first name that equals any entry
   decides: one entry is the match, two or more is no match */
function pick(list,known,keys=s=>[s.name,s.name_cn]){
 for(const n of known.map(fold)){
  const hits=new Map();for(const s of list||[])if(s&&s.id!=null&&keys(s).some(k=>k&&fold(k)===n))hits.set(String(s.id),s);
  if(hits.size===1)return [...hits.values()][0];if(hits.size>1)return null;
 }
 return null;
}
/* the legacy search (it lists R18 works); the keyword is part of the path */
async function find(query,type,options={}){
 const r=await ask(API+'/search/subject/'+encodeURIComponent(String(query).replace(/[\/\\]+/g,' '))+'?type='+type+'&responseGroup=large&max_results=10',options);
 return (r?.list||[]).filter(s=>Number(s.type)===type);
}
const infoValue=v=>Array.isArray(v)?v.map(x=>typeof x==='string'?x:x?.v).filter(Boolean).join(' / '):String(v||'');
/* the work: {id,url,name,nameCn,text,lang,cover,score,votes,developer,source} or null (no entry that matches, or the network failed) */
async function work(titles,options={}){
 const known=names(titles);if(!known.length||!(options.fetcher||globalThis.fetch))return null;
 try{
  for(const query of known.slice(0,4)){
   /* 2026-12-19 a slash in the name, even as %2F, splits the path and Fate/stay night finds nothing; the search reads it as a
      space just as well (find), and the names are still compared with the slash */
   const hit=pick(await find(query,4,options),known);if(!hit)continue;
   const id=String(hit.id);let developer='';
   try{const s=await ask(API+'/v0/subjects/'+id,options);const box=(s?.infobox||[]).find(i=>/^(开发|游戏开发商|开发商)$/.test(i?.key));developer=infoValue(box?.value).slice(0,120);}catch{}
   const text=clean(hit.summary);
   return {id,url:'https://bgm.tv/subject/'+id,name:decode(hit.name).slice(0,200),nameCn:decode(hit.name_cn).slice(0,200),text,lang:language(text),
    cover:https(hit.images?.large||hit.images?.common),score:Number(hit.rating?.score)||0,votes:Number(hit.rating?.total)||0,developer,source:SOURCE};
  }
 }catch(error){if(options.raise)throw error;}
 return null;
}
/* a developer (a Bangumi "person" of type 2, a company) whose name equals one of the names: {id,url,name,summary} or null.
   Both lookups answer null when the network fails, or throw with {raise:true} so a caller can tell "none" from "not asked". */
async function company(list,options={}){
 const known=names(list);if(!known.length||!(options.fetcher||globalThis.fetch))return null;
 try{
  for(const query of known.slice(0,3)){
   const r=await ask(API+'/v0/search/persons?limit=10',{...options,method:'POST',body:{keyword:query}});
   const hit=pick((r?.data||[]).filter(p=>Number(p.type)===2),known,p=>[p.name]);if(!hit)continue;
   const id=String(hit.id);return {id,url:'https://bgm.tv/person/'+id,name:decode(hit.name).slice(0,120),summary:decode(hit.summary).replace(/\r\n?/g,'\n')};
  }
 }catch(error){if(options.raise)throw error;}
 return null;
}
/* 2026-12-10 (owner: 游戏档案少花 token) the work's characters as Bangumi lists them, for the game profile's Chinese names
   (core/game-memory-build.cjs): [{name, nameCn, aliases}] from the legacy subject answer (its `crt`; the v0 character list has no
   Chinese name). Bangumi shows an R18 work's characters to no one without a user token (v0, legacy, p1 and the web page all answer
   404), so for most galgames this is empty and the profile stays as it was. Only the subject id is sent. */
const ALIAS_KEYS=/^(?:jp|kana|nick|日文名|别名|昵称|简体中文名)$/;
async function cast(id,options={}){
 if(!/^\d+$/.test(String(id||'')))return [];
 const r=await ask(API+'/subject/'+id+'?responseGroup=large',options);
 const aliases=info=>{const a=info?.alias,out=[];
  if(Array.isArray(a))for(const x of a){if(typeof x==='string')out.push(x);else if(x&&ALIAS_KEYS.test(String(x.key||'jp')))out.push(String(x.value||''));}
  else if(a&&typeof a==='object')for(const [k,v] of Object.entries(a))if(ALIAS_KEYS.test(k))out.push(String(v||''));
  return [...new Set(out.map(s=>decode(s).trim()).filter(s=>s&&/[^\x00-\x7f]/.test(s)))].slice(0,8);};
 return (Array.isArray(r?.crt)?r.crt:[]).map(c=>({name:decode(c?.name).trim().slice(0,60),nameCn:decode(c?.name_cn||c?.info?.name_cn).trim().slice(0,60),aliases:aliases(c?.info)}))
  .filter(c=>c.name&&c.nameCn).slice(0,120);
}
/* Kept in cache/bangumi-names/<key>.json with the rules of the VNDB names (core/name-reading.cjs gameNames): a cast found is used for
   a week, "no entry" or "no cast" for a day, and the old answer stays when Bangumi cannot be reached. key: the VNDB id, else a hash
   of the titles. */
const WEEK=7*24*3600e3,DAY=24*3600e3;
function castKey(vndbId,titles){
 const digits=/^v?(\d+)$/i.exec(String(vndbId||''))?.[1];if(digits)return 'v'+digits;
 const t=names(titles);return t.length?'t-'+require('node:crypto').createHash('sha1').update(t.join('\n')).digest('hex').slice(0,16):'';
}
function cachedCast(folder,key){
 if(!folder||!key)return null;
 try{const v=JSON.parse(require('node:fs').readFileSync(require('node:path').join(folder,key+'.json'),'utf8'));return v&&Array.isArray(v.characters)?v:null;}catch{return null;}
}
async function workCast(titles,{folder,key,now=Date.now(),...options}={}){
 if(!folder||!key)return [];
 const fs=require('node:fs'),path=require('node:path'),file=path.join(folder,key+'.json'),old=cachedCast(folder,key);
 if(old&&Number.isFinite(old.at)&&old.at<=now&&now-old.at<(old.characters.length?WEEK:DAY))return old.characters;
 let subject,characters;
 try{subject=await work(titles,{...options,raise:true});characters=subject?await cast(subject.id,options):[];}catch{return old?.characters||[];}
 fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify({at:now,subject:subject?subject.id:null,characters}));fs.renameSync(file+'.tmp',file);
 return characters;
}
module.exports={ask,find,API,work,company,cast,workCast,cachedCast,castKey,pick,language,clean,fold,UA,SOURCE,_reset(){queue=Promise.resolve();lastAt=0;}};
