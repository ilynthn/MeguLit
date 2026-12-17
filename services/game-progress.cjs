// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17 a game's progress, from progress sources. A source answers for one kind of progress (achievements now; CG and endings later):
     id       'steam-achievements'
     kind     'achievements' | 'cg' | 'endings'  (the detail page names a track by its kind)
     summary(root,game)          {done,total} or null: cheap, for every game in the library list (core/request-cache.cjs keeps it once a request)
     track(root,game,locale)     {done,total,lastAt,items:[{id,name,desc,hidden,done,doneAt,icon}]} or null, for the detail page
     icons(root,game,keys)       Promise<{key:dataURL}>, the pictures of items (icon is such a key)
   game is a library row: {id,source,executable,original}. The detail page asks game_progress and game_progress_icons (services/bridge.cjs). */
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
 return {id:'steam-achievements',kind:'achievements',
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

const SOURCES=[steamAchievements];
function row(db,id){const game=db.prepare('SELECT id,source,executable,original FROM games WHERE id=?').get(String(id||''));if(!game)throw new Error('GAME_NOT_FOUND');return game;}
/* the library list: the first source with progress, as {source,kind,done,total} */
function summary(root,game,sources=SOURCES){
 for(const source of sources){let r=null;try{r=source.summary(root,game);}catch{}if(r&&r.total>0)return {source:source.id,kind:source.kind,done:r.done,total:r.total};}
 return null;
}
/* the detail page: every source with progress, as tracks in source order */
function tracks(db,root,id,locale,sources=SOURCES){
 const game=row(db,id),out=[];
 for(const source of sources){let r=null;try{r=source.track(root,game,locale);}catch{}if(r&&r.total>0)out.push({source:source.id,kind:source.kind,...r});}
 return {tracks:out};
}
async function icons(db,root,id,sourceId,keys,options={},sources=SOURCES){
 const source=sources.find(one=>one.id===sourceId);if(!source||!Array.isArray(keys))return {icons:{}};
 return {icons:await source.icons(root,row(db,id),keys.slice(0,400),options)};
}
module.exports={summary,tracks,icons,SOURCES};
