// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (店主: 工具界面…包括清理缓存啊什么的): the Tools page's cache cleaner.
   scan() measures each cache kind; clear() empties the kinds the user ticked, only after the page's second confirmation.
   Only the folders listed in KINDS are ever touched, each checked to sit inside the install root and outside PROTECTED
   (the database, settings, covers, saved scenes and voice, dictionaries, game memory, translations the user paid for,
   offline novel chapters, Anki media, secrets). Links and junctions are never followed. Everything here is something
   MeguLit downloads or derives again by itself; nothing is backed up because nothing in it is the user's own. */
const fs=require('node:fs'),path=require('node:path');

/* user data: never inside a target, never a target. The cleaner refuses to start if a kind ever points here. */
const PROTECTED=['data/megulit.sqlite','data/megulit.sqlite-wal','data/megulit.sqlite-shm','data/tome.sqlite','data/config','data/assets','data/sentence-scenes',
 'data/saved-voice','data/user-dictionaries','data/game-memory','data/novel-translations','data/novel-cache','data/cache/anki-media','data/original-text',
 'data/scene-shots','data/screenshots','data/cards','data/backups','data/ui-state.json','data/window-state.json','secrets','anki','Anki','migration',
 'cache/update/hot-rollback','cache/game-fonts','cache/unity-font','cache/game-launch','cache/unity-shadow','logs',
 /* not caches: the text stream HookBridge remembers per game (native/HookBridge.cs, E520: the first line is replaced after a
    restart), the installed voice separation models and pylib, the CG ratings */
 'data/hook-streams','data/vocal-sep','data/cg-rating'];
/* WebView keeps localStorage and IndexedDB next to its HTTP cache; only these cache folders inside a profile are touched */
const WEBVIEW_PROFILES=['cache/webview-profile','cache/webview-profile-admin','cache/moji-web-profile','cache/kanji-go-profile'];
const WEBVIEW_CACHE=new Set(['cache','code cache','gpucache','dawncache','dawngraphitecache','dawnwebgpucache']);
const WEBVIEW_SHARED=new Set(['grshadercache','shadercache','graphitedawncache']);

/* kind: dirs are emptied (the folder itself stays), files are deleted; when: a busy check that skips the kind */
const KINDS=[
 {id:'online',dirs:['data/cache/avatars','data/cache/banners','data/cache/forum-images','data/cache/charts-img','data/cache/charts','data/cache/daily-img','data/cache/daily-article',
  'cache/vndb-names','cache/bangumi-names','data/cache/home-feed-img'],files:['data/cache/daily-translate.json','data/cache/daily-last.json','data/cache/front-releases.json','data/cache/reading-works.json','data/cache/video-recommend.json','data/cache/home-feed.json','data/cache/home-games.json','data/cache/home-subjects.json','data/cache/home-volumes.json']},
 {id:'cg',dirs:['data/cg-cache']},
 {id:'voice',dirs:['data/voice-cache'],when:'game'},
 {id:'script',dirs:['cache/script-model','cache/kirikiri-scn','cache/garbro','cache/adapt-original-text','cache/engine-font-scan','cache/font-probe','cache/novel-folder-index'],when:'game'},
 {id:'webview',webview:true},
 {id:'downloads',dirs:['data/cache/anki-installer'],update:true,when:'update'},
 {id:'temp',dirs:['cache/owner-temp'],prefixed:[['cache','backup-export-']],when:'game'},
 {id:'diagnostics',dirs:['data/diagnostics']}
];
const UPDATE_LEFTOVER=/\.(?:zip|part|tmp|download)$/i;
const USER_DATA=['data/megulit.sqlite','data/config','data/assets','data/sentence-scenes','data/saved-voice','data/user-dictionaries','data/game-memory','data/novel-translations','data/novel-cache','data/cache/anki-media','data/original-text','data/scene-shots','data/cards','data/backups'];

const norm=p=>path.resolve(p).replace(/[\\/]+$/,'').toLowerCase();
const inside=(child,parent)=>{const c=norm(child),p=norm(parent);return c===p||c.startsWith(p+path.sep);};
const at=(root,rel)=>path.join(root,...rel.split('/'));
const lstat=p=>{try{return fs.lstatSync(p);}catch{return null;}};
const entries=dir=>{try{return fs.readdirSync(dir,{withFileTypes:true});}catch{return [];}};

/* a target is usable only inside root, outside every protected path, and reached without a link on the way */
function safeTarget(root,full){
 if(!inside(full,root)||norm(full)===norm(root))return false;
 for(const rel of PROTECTED){const p=at(root,rel);if(inside(full,p)||inside(p,full))return false;}
 for(let p=full;inside(p,root)&&norm(p)!==norm(root);p=path.dirname(p)){const s=lstat(p);if(s?.isSymbolicLink())return false;}
 return true;
}

/* → [{path, dir}] for one kind; missing folders are left out */
function targets(root,kind){
 const out=[];const push=(full,dir)=>{if(lstat(full)&&safeTarget(root,full))out.push({path:full,dir});};
 for(const rel of kind.dirs||[])push(at(root,rel),true);
 for(const rel of kind.files||[])push(at(root,rel),false);
 for(const [parent,prefix] of kind.prefixed||[])for(const e of entries(at(root,parent)))if(e.isDirectory()&&e.name.toLowerCase().startsWith(prefix))push(path.join(at(root,parent),e.name),true);
 if(kind.update)for(const e of entries(at(root,'cache/update')))if(e.isFile()&&UPDATE_LEFTOVER.test(e.name))push(path.join(at(root,'cache/update'),e.name),false);
 if(kind.webview){
  const profiles=WEBVIEW_PROFILES.map(rel=>at(root,rel));
  for(const e of entries(at(root,'data/cache')))if(e.isDirectory()&&/^webview-profile/i.test(e.name))profiles.push(path.join(at(root,'data/cache'),e.name));
  for(const profile of profiles){const ebw=path.join(profile,'EBWebView');
   for(const e of entries(ebw)){if(!e.isDirectory())continue;const sub=path.join(ebw,e.name);
    if(WEBVIEW_SHARED.has(e.name.toLowerCase())){push(sub,true);continue;}
    for(const c of entries(sub))if(c.isDirectory()&&WEBVIEW_CACHE.has(c.name.toLowerCase()))push(path.join(sub,c.name),true);}}
 }
 return out;
}

/* size of a file or folder, links not followed */
function sizeOf(full){
 const s=lstat(full);if(!s||s.isSymbolicLink())return {bytes:0,files:0};
 if(!s.isDirectory())return {bytes:s.size,files:1};
 let bytes=0,files=0;const stack=[full];
 while(stack.length){const dir=stack.pop();for(const e of entries(dir)){const p=path.join(dir,e.name);if(e.isSymbolicLink())continue;
  if(e.isDirectory())stack.push(p);else{const t=lstat(p);if(t){bytes+=t.size;files++;}}}}
 return {bytes,files};
}

/* deletes file by file so a locked file (WebView in use, a running game) is skipped, not fatal; → {bytes, files, locked} */
function empty(full,keepSelf){
 let bytes=0,files=0,locked=0;
 const s=lstat(full);if(!s||s.isSymbolicLink())return {bytes,files,locked};
 if(!s.isDirectory()){try{fs.unlinkSync(full);bytes+=s.size;files++;}catch{locked++;}return {bytes,files,locked};}
 for(const e of entries(full)){const p=path.join(full,e.name);
  if(e.isSymbolicLink()){continue;}
  if(e.isDirectory()){const r=empty(p,false);bytes+=r.bytes;files+=r.files;locked+=r.locked;}
  else{const t=lstat(p);try{fs.unlinkSync(p);bytes+=t?.size||0;files++;}catch{locked++;}}}
 if(!keepSelf){try{fs.rmdirSync(full);}catch{}}
 return {bytes,files,locked};
}

/* what is in flight right now: a game, an app update, the one-click Anki install (its .msi.part sits in anki-installer) */
function busyState({gamePid,update=()=>require('./update.cjs').status(),anki=()=>require('../core/anki-installer.cjs').status()}={}){
 const ankiPhase=anki()?.phase||'idle';
 return {game:!!gamePid,update:['downloading','ready','installing'].includes(update()?.phase)||!['idle','done','error'].includes(ankiPhase)};
}

function busyReason(kind,busy={}){
 if(kind.when==='game'&&busy.game)return 'GAME_RUNNING';
 if(kind.when==='update'&&busy.update)return 'UPDATE_BUSY';
 return '';
}

/* → {kinds:[{id, bytes, files, busy}], total, userData, root} */
function scan(root,{busy}={}){
 const kinds=KINDS.map(kind=>{let bytes=0,files=0;for(const t of targets(root,kind)){const s=sizeOf(t.path);bytes+=s.bytes;files+=s.files;}return {id:kind.id,bytes,files,busy:busyReason(kind,busy)};});
 let userData=0;for(const rel of USER_DATA)userData+=sizeOf(at(root,rel)).bytes;
 return {kinds,total:kinds.reduce((n,k)=>n+k.bytes,0),userData};
}

/* the page asks twice; a call without confirmed:true is refused before anything is read */
function clear(root,{ids,confirmed,busy}={}){
 if(confirmed!==true)throw Error('CONFIRM_REQUIRED');
 const wanted=new Set(Array.isArray(ids)?ids.map(String):[]);if(!wanted.size)throw Error('NOTHING_SELECTED');
 for(const id of wanted)if(!KINDS.some(k=>k.id===id))throw Error('UNKNOWN_CACHE_KIND');
 const results=[];
 for(const kind of KINDS){if(!wanted.has(kind.id))continue;
  const reason=busyReason(kind,busy);if(reason){results.push({id:kind.id,bytes:0,files:0,locked:0,skipped:reason});continue;}
  let bytes=0,files=0,locked=0;
  for(const t of targets(root,kind)){const r=empty(t.path,t.dir);bytes+=r.bytes;files+=r.files;locked+=r.locked;}
  results.push({id:kind.id,bytes,files,locked,skipped:''});}
 return {results,freed:results.reduce((n,r)=>n+r.bytes,0)};
}

module.exports={scan,clear,busyState,targets,safeTarget,KINDS,PROTECTED,USER_DATA};
