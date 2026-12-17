// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 a game's progress (any game, any release), from progress sources: Steam achievements here; CG collection, endings and routes
   come from their own sources. The detail page shows a 进度 tab when any source has data, one row per source; the library card draws one
   thin line from the best-ranked source.

   A source is an object listed in SOURCES below (kept in rank order):
     id       unique name, e.g. 'steam-achievements'
     kind     'achievements' | 'endings' | 'routes' | 'cg'  (only the wording of hidden items and of "all done" depends on it)
     rank     the library card's line comes from the source with the smallest rank that has a known total and something done:
              Steam achievements 10, endings 20, routes 25, CG 30
     title    {zh,en,ja}  the row's heading
     summary(root,game)        {done,total} or null. Runs for every library game on every home request: synchronous and cheap
                               (read a small file, or a cache; core/request-cache.cjs once() shares work within one request).
                               total is a number, or null when the total is not known.
     track(root,game,locale)   {done,total,lastAt?,items:[{id,name,desc?,hidden?,done,doneAt?,icon?}]} or null, may return a Promise.
                               doneAt / lastAt are Unix seconds. A hidden item that is not done shows neither name nor description until
                               the reader asks. icon is a key the source's icons() turns into a picture; leave it out for no picture.
     icons(root,game,keys,options)   optional, Promise<{key:dataURL}> or Promise<{icons:{key:dataURL},pending}>: the pictures of items
                               (achievement icons, CG thumbnails); pending counts the pictures still being made.
   A source "has data" when it returns done > 0, or a known total > 0.
   game is a library row: {id,title,source,executable,original}. Pages ask game_progress and game_progress_icons (services/bridge.cjs);
   the library list carries summaries as game.progress (services/store.cjs). */
const fs=require('node:fs'),path=require('node:path');

/* ── Steam achievements ─────────────────────────────────────────────────────────────────────────────────────────────── */
const steamAchievements=(()=>{
 const library=()=>require('../core/library.cjs'),owned=()=>require('../core/steam-owned.cjs');
 const appidOf=game=>{let original={};try{original=typeof game.original==='string'?JSON.parse(game.original||'{}'):game.original||{};}catch{}
  const own=String(original.library?.appid||'');return /^\d+$/.test(own)?own:library().steamAppidFor(game.executable);};
 /* the Steam client folder: the one set in the library settings, else the library folder the game is installed in */
 function clients(root,game){
  const out=[],steamPath=require('../core/request-cache.cjs').once('progress-steam-path',root,()=>{try{return String(JSON.parse(fs.readFileSync(path.join(root,'data','config','library.json'),'utf8')).steamPath||'');}catch{return '';}});
  if(steamPath)out.push(path.normalize(steamPath));
  try{const own=owned().steamOf(game.executable);if(own?.steamapps)out.push(path.dirname(own.steamapps));}catch{}
  return [...new Map(out.map(p=>[p.toLowerCase(),p])).values()];
 }
 function read(root,game,locale){
  const appid=appidOf(game);if(!appid)return null;
  for(const steam of clients(root,game)){const r=require('../core/steam-achievements.cjs').read(steam,appid,locale);if(r)return r;}
  return null;
 }
 const ICON=/^[0-9a-f]{40}\.(jpg|png)$/i;
 const iconFolder=(root,appid)=>path.join(root,'cache','progress-icons','steam',appid);
 async function fetchIcon(appid,file,fetcher){
  const r=await fetcher('https://shared.fastly.steamstatic.com/community_assets/images/apps/'+appid+'/'+file,{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)return null;const bytes=Buffer.from(await r.arrayBuffer());
  const jpeg=bytes[0]===0xff&&bytes[1]===0xd8,png=bytes.subarray(0,4).toString('hex')==='89504e47';return (jpeg||png)&&bytes.length<512*1024?bytes:null;
 }
 return {id:'steam-achievements',kind:'achievements',rank:10,title:{zh:'Steam 成就',en:'Steam achievements',ja:'Steam 実績'},
  summary(root,game){const r=read(root,game,'en');return r?{done:r.unlocked,total:r.total}:null;},
  track(root,game,locale){const r=read(root,game,locale);if(!r)return null;
   return {done:r.unlocked,total:r.total,lastAt:r.lastUnlockedAt,items:r.items.map(item=>({id:item.id,name:item.name,desc:item.desc,hidden:item.hidden,done:item.unlocked,doneAt:item.unlockedAt,icon:item.unlocked?item.icon:item.iconGray||item.icon}))};},
  /* icons are cached under cache/progress-icons/steam/<appid>/ and fetched from Steam's public CDN by app id and file hash only */
  async icons(root,game,keys,{fetcher=fetch}={}){
   const appid=appidOf(game);if(!appid)return {};
   const folder=iconFolder(root,appid),wanted=[...new Set(keys.map(String))].filter(key=>ICON.test(key)),out={};
   const mime=key=>/\.png$/i.test(key)?'image/png':'image/jpeg';
   let next=0;const worker=async()=>{while(next<wanted.length){const key=wanted[next++],file=path.join(folder,key.toLowerCase());
    let bytes=null;try{bytes=fs.readFileSync(file);}catch{}
    if(!bytes){try{bytes=await fetchIcon(appid,key.toLowerCase(),fetcher);}catch{}if(bytes){fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(file,bytes);}}
    if(bytes)out[key]='data:'+mime(key)+';base64,'+bytes.toString('base64');}};
   await Promise.all(Array.from({length:Math.min(6,wanted.length)},worker));
   return out;}};
})();

/* CG collection and endings: the game's own system save, then the script and the lines read in MeguLit (services/progress-story.cjs) */
const SOURCES=[steamAchievements,...require('./progress-story.cjs').SOURCES].sort((a,b)=>a.rank-b.rank);
const hasData=r=>!!r&&(Number(r.done)>0||Number(r.total)>0);
const totalOf=r=>Number(r.total)>0?Number(r.total):null;
const titleIn=(title,locale)=>String(title?.[locale]||title?.en||title?.zh||'');
function row(db,id){const game=db.prepare('SELECT id,title,source,executable,original FROM games WHERE id=?').get(String(id||''));if(!game)throw new Error('GAME_NOT_FOUND');return game;}
/* the library list: [{source,kind,title:{zh,en,ja},done,total}] of every source with data, in rank order, or null when none has data */
function summary(root,game,sources=SOURCES){
 const out=[];
 for(const source of sources){let r=null;try{r=source.summary(root,game);}catch{}if(hasData(r))out.push({source:source.id,kind:source.kind,title:source.title,done:Number(r.done)||0,total:totalOf(r)});}
 return out.length?out:null;
}
/* the detail page: every source with data, in rank order, with its title in the page's language */
async function tracks(db,root,id,locale,sources=SOURCES){
 const game=row(db,id),out=[];
 for(const source of sources){let r=null;try{r=await source.track(root,game,locale);}catch{}
  if(hasData(r))out.push({source:source.id,kind:source.kind,title:titleIn(source.title,locale),done:Number(r.done)||0,total:totalOf(r),lastAt:r.lastAt||null,items:Array.isArray(r.items)?r.items:[]});}
 return {tracks:out};
}
async function icons(db,root,id,sourceId,keys,options={},sources=SOURCES){
 const source=sources.find(one=>one.id===sourceId);if(!source?.icons||!Array.isArray(keys))return {icons:{}};
 /* a source may answer {icons, pending, checking}: pending pictures are still being made, the page asks again for them; checking: what
    the pictures may show is still being asked (a CG thumbnail's age rating), the page asks again for all of them */
 const answer=await source.icons(root,row(db,id),keys.slice(0,400),options);
 return answer&&typeof answer.icons==='object'?{icons:answer.icons,pending:Number(answer.pending)||0,...(answer.checking?{checking:true}:{})}:{icons:answer||{}};
}
module.exports={summary,tracks,icons,SOURCES};
