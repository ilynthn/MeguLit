// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 layered game profile: kernel defaults <- engine diff <- game diff, one frozen settings object per running game.
   profileFor({engine,exe,title,folder,files,steamAppId,auto}) -> frozen {gameKey,engine,layers,placement,page,choice,hide,safeMode}

   gameKey: the file name of games/<gameKey>.cjs, a hand-picked slug ('senren-banka'), never derived from a path, so it stays the
   same for the retail, Steam, patched and renamed copies of one work. Which copy is which game is told by the game file's
   `match` (see matchScore): Steam app id, fingerprint files of the game folder, program names and titles. A program name
   alone is not enough when it is a generic engine name (BGI.exe, Game.exe, SiglusEngine.exe ...): it needs a second sign.
   A pirated or renamed copy keeps its data files and its window/library title, so files or title still name it; a Chinese
   patch that renames the exe is listed in exe or found by title. A game without a game file gets an 'auto-' key (hash of the
   program name and title) and only the core+engine layers. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const DEFAULTS=require('./defaults.cjs');
const ENGINE_DIR=path.join(__dirname,'engines'),GAME_DIR=path.join(__dirname,'games');
const KEY=/^[a-z0-9][a-z0-9-]{1,62}$/;
/* names the engine detectors use (services/original-engines/registry.cjs names, hook page engines, probe ids) -> engine file id */
const ALIASES={'bgi':'bgi','ethornell':'bgi','bgi/ethornell':'bgi','yuris':'yuris','yu-ris':'yuris','kirikiri':'kirikiri','kirikiriz':'kirikiri','krkr':'kirikiri','krkrz':'kirikiri','krkr2':'kirikiri','tvpx':'kirikiri','siglus':'siglus','siglusengine':'siglus','reallive':'reallive','catsystem2':'catsystem2','cs2':'catsystem2','artemis':'artemis','malie':'malie','advhd':'advhd','willplus':'advhd','kogado':'kogado','majiro':'majiro','qlie':'qlie','softpal':'softpal','nexas':'nexas','system3x':'system3','system3':'system3','system4':'system4','shiinario':'shiinario','entis':'entis','cotopha':'entis','nscripter':'nscripter','livemaker':'livemaker','stuffscript':'stuffscript','unity':'unity','renpy':'renpy','tyrano':'tyrano','tyranoscript':'tyrano','tyranobuilder':'tyrano','rpgmaker':'rpgmaker','rpgmakermvmz':'rpgmaker','rpgmakermv':'rpgmaker','rpgmakermz':'rpgmaker','rpgmv':'rpgmaker','rpgmz':'rpgmaker','mages':'mages','wolf':'wolf','avg32':'reallive','unknown':'','rpgm':'rpgmaker','rmmv':'rpgmaker','rmmz':'rpgmaker'};
/* 2026-12-10 seed engine folders the adapter names apart from the library's engine names (tools/megulit-adapter/engines.cjs ALIAS):
   The Seed/nitropak/ is the library's "Nitroplus (NPA)" */
ALIASES.nitropak='nitroplus';
ALIASES.aokana='unity';/* the script archives of a Unity game (蒼の彼方のフォーリズム（苍之彼方的四重奏）), not another engine: without a label its seed got no Unity layer at all */
Object.assign(ALIASES,{wolf:'wolf',wolfrpg:'wolf',wolfrpgeditor:'wolf',dxlib:'dxlib',ddsystem:'ddsystem',bootup:'ddsystem',lightvn:'lightvn','light.vn':'lightvn',horkeye:'horkeye',med:'med',keptglyphs:'keptglyphs',luca:'luca',lucasystem:'luca',hunex:'hunex',hunexgge:'hunex',rugp:'rugp',ages:'rugp',gdi:'gdi'/* what the engine side calls a game nobody knows (native/megulithook/GdiGlyphBody.h) */,silky:'silky'/* only what the engine side says (native/megulithook/SilkyBody.h): the library's "Silky's" is a family, and its older programs stay as they are */});/* the library's names (services/original-engines/registry.cjs) */
Object.assign(ALIASES,{rgss:'rgss',rgss1:'rgss',rgss2:'rgss',rgss3:'rgss',rgss13:'rgss',rpgmakerxp:'rgss',rpgmakervx:'rgss',rpgmakervxace:'rgss',rpgmakervxxp:'rgss'});
/* program names many unrelated games share: they count as a weak sign only */
const GENERIC_EXE=new Set(['game.exe','bgi.exe','siglusengine.exe','advhd.exe','malie.exe','cs2.exe','start.exe','launcher.exe','system.exe','reallive.exe','krkr.exe','krkrz.exe','tvpwin32.exe','nscripter.exe','nscr.exe','gamepro.exe','main.exe','play.exe','run.exe','setup.exe','config.exe','avg32.exe','avg3216d.exe','avg3217d.exe','sys4.exe','system4.exe','livemaker.exe','windows.exe','nw.exe','ruby.exe','soft.exe','pal.exe','renpy.exe','python.exe','cmvs32.exe','cmvs64.exe','cmvs.exe','siglusengine_steam.exe']);

/* 2026-12-08 (perf, docs/perf-baseline.md): findGame scores every seed for every game of the library (store.games: 2000
   games x 120 seeds per home request), so the pure string work it repeats is remembered: an engine name the alias table
   resolves, a folded title. Names the alias table does not know still ask loadEngine every time (an adapter component can
   add an engine later). */
const memoLimit=20000;
function remember(map,key,make){let v=map.get(key);if(v===undefined){v=make(key);if(map.size>=memoLimit)map.clear();map.set(key,v);}return v;}
const aliasMemo=new Map(),foldMemo=new Map();
function aliasOf(raw){return remember(aliasMemo,raw,()=>{const head=raw.split(/\s*[/(]\s*/)[0];
 for(const s of [raw,head])for(const v of [s.replace(/[^a-z0-9]/g,''),s.replace(/[^a-z0-9-]/g,'')])if(v in ALIASES)return ALIASES[v];return null;});}
function engineId(name){const raw=String(name||'').toLowerCase().trim();if(!raw)return '';const alias=aliasOf(raw);if(alias)return alias;const head=raw.split(/\s*[/(]\s*/)[0];
 const id=head.replace(/[^a-z0-9]/g,'');return /^[a-z0-9]{2,40}$/.test(id)?(loadEngine(id)?.parent||id):'';}
const foldText=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s　・*＊\-_:：!！?？~〜「」『』【】()（）\[\]'"`.,、。]/g,'');
const fold=s=>typeof s==='string'?remember(foldMemo,s,foldText):foldText(s);
const exeName=p=>path.win32.basename(String(p||'')).toLowerCase();

const cache={engines:new Map(),games:null};
function readDir(dir){try{return fs.readdirSync(dir).filter(f=>f.endsWith('.cjs')).sort();}catch{return [];}}
function loadEngine(id){if(!id)return null;const component=require('../../services/adapt-components.cjs').engineProfile(id);if(component!==undefined)return component;if(cache.engines.has(id))return cache.engines.get(id);let e=null;const file=path.join(ENGINE_DIR,id+'.cjs');if(fs.existsSync(file))e=require(file);cache.engines.set(id,e);return e;}
// The scenario framework of a Unity program, from each framework's own matches(exe). load: the engine module loader of the caller.
function unityFramework(exe,load=loadEngine){return ['utage','higurashi','naninovel'].find(id=>load(id).matches(exe))||'';}
// A Unity program's own text component that no scenario framework covers (KEMCO's message glyphs): advice for an uncalibrated game only.
function unityComponent(exe,load=loadEngine){return ['kemco'].find(id=>load(id).matches(exe))||'';}
// The registry reports e.g. Unity (Utage). A matched Seed also names the framework
// when only the parent engine or the executable is known at startup.
function frameworkFor(label,parent,seedFramework){
 const name=String(label||'').trim().toLowerCase();
 const qualified=/^([a-z0-9]+)\s*\(([a-z0-9]+)\)$/.exec(name);
 const id=qualified?.[2]||((name&&name!==parent)?name:seedFramework);
 if(!/^[a-z0-9]{2,40}$/.test(id||''))return null;
 const framework=loadEngine(id);
 return framework?.parent===parent?framework:null;
}
/* the games the repository knows: The Seed/ (built-in seeds, data, core/profiles/seed.cjs) and core/profiles/games/<key>.cjs (only
   for the rare game whose diff needs code); a seed and a games/ file of one key: the games/ file wins */
function games(){if(cache.games)return cache.games;const files=readDir(GAME_DIR).map(f=>{const g=require(path.join(GAME_DIR,f));return {...g,key:f.slice(0,-4)};});
 const have=new Set(files.map(g=>g.key));cache.games=[...files,...require('./seed.cjs').seeds().games.filter(g=>!have.has(g.key))];return cache.games;}
function reload(){for(const dir of [ENGINE_DIR,GAME_DIR])for(const f of readDir(dir))delete require.cache[path.join(dir,f)];windowMemo.clear();cache.engines.clear();cache.games=null;require('./seed.cjs').reload();}

/* how strongly a running copy looks like game g: steam 3, all fingerprint files 3, a distinctive exe 3, a generic exe 1,
   a title 3 (2 when the title only contains it), the same known engine +1. An engine both sides know that differs
   rules the game out; a title listed in notTitles (fan disc, sequel) never counts. Accepted at 3 or more. */
/* 2026-12-10 发行版混用: the library labels a scenario framework inside an engine "<engine> (<framework>)" (Unity (Aokana)) and a
   seed may be filed under the framework ('aokana'): the same engine. Engine ids only, never program names. */
function sameEngine(label,own){if(engineId(label)===own)return true;const q=/\(([^)]+)\)\s*$/.exec(String(label||''));return !!q&&q[1].toLowerCase().replace(/[^a-z0-9]/g,'')===own;}
function matchScore(g,input){const m=g.match||{};let score=0;const why=[];
 const eng=engineId(input.engine),own=engineId(g.engine),same=!!eng&&!!own&&sameEngine(input.engine,own);
 /* the program's SHA-256 is the version itself: a listed hash names the game whatever the file is called */
 if(Array.isArray(m.exeSha256)&&input.exeSha256&&m.exeSha256.map(x=>String(x).toLowerCase()).includes(String(input.exeSha256).toLowerCase())){score+=10;why.push('sha256');}
 /* the game prints of a seed (core/game-print.cjs) against the running game's: an archive or script print names the game */
 const mp=m.prints||{},ip={...(input.prints||{})};
 for(const k of ['pack','script'])if(mp[k]&&ip[k]&&mp[k]===ip[k]){score+=10;why.push(k);}
 /* 2026-12-10 发行版混用: an engine both sides know that differs rules the game out (CLANNAD: the 2004 release is RealLive, the Steam
    release SiglusEngine), unless this build's exe hash or archive / script print is the seed's own: those name the release
    whatever the engine label says */
 if(eng&&own&&!same&&!score)return {score:0,why:['engine '+eng+'!='+own]};
 if(m.steamAppId&&String(input.steamAppId||'')===String(m.steamAppId)){score+=3;why.push('steam');}
 {if(!ip.title&&input.title&&mp.title)try{ip.title=require('../game-print.cjs').titleHash(input.title);}catch{}
  if(!ip.vndb&&input.vndb)ip.vndb=String(input.vndb).toLowerCase();
  for(const [k,w] of [['vndb',3],['title',3]])if(mp[k]&&ip[k]&&mp[k]===ip[k]){score+=w;why.push(k);}}
 /* 2026-12-10 发行版混用: a title is one sign however many places name it (the seed's title print and its match.titles): counted
    twice, a title alone outweighed the program name of another release of the same work (沙耶の唄: Saya_Steam.exe) */
 const titled=why.includes('title');
 if(Array.isArray(m.files)&&m.files.length&&input.folder){const ok=m.files.every(f=>{try{return fs.existsSync(path.join(input.folder,f));}catch{return false;}});if(ok){score+=3;why.push('files');}}
 else if(Array.isArray(m.files)&&m.files.length&&Array.isArray(input.files)){const have=new Set(input.files.map(f=>String(f).toLowerCase().replace(/\\/g,'/')));if(m.files.every(f=>have.has(String(f).toLowerCase())))
  {score+=3;why.push('files');}}
 const exe=exeName(input.exe);if(exe&&(m.exe||[]).some(x=>String(x).toLowerCase()===exe)){const w=GENERIC_EXE.has(exe)?1:3;score+=w;why.push(w>1?'exe':'exe(generic)');}
 const t=fold(input.title),exact=(m.titles||[]).some(x=>!(x instanceof RegExp)&&fold(x)&&fold(x)===t);
 if(t&&!titled&&!(m.notTitles||[]).some(x=>fold(x)&&t.includes(fold(x)))&&(exact||(m.titles||[]).some(x=>x instanceof RegExp?x.test(String(input.title).normalize('NFKC')):(fold(x)&&t.includes(fold(x)))))){score+=exact?3:2;why.push(exact?'title':'title~');}
 if(score&&same){score+=1;why.push('engine');}
 return {score,why};}
function findGame(input){input=withTitlePrint(input);let hits=candidates(input);
 /* 2026-12-10 发行版混用: seeds of several releases of one work share title and VNDB id; when more than one game is in the running
    and one of them records its archive print, this copy's own biggest archive (read once per program file state) decides */
 if(hits.length>1&&!input.prints?.pack&&hits.some(h=>h.game.match?.prints?.pack)){const pack=copyPack(input);if(pack){input={...input,prints:{...(input.prints||{}),pack}};hits=candidates(input);}}
 if(hits.length>1&&!hits.some(h=>h.why.includes('script')))preferScriptData(hits,input);
 /* on equal scores, a seed that records a Steam app id is the Steam release: a copy that shows none goes to the other release */
 const steamOnly=h=>!!h.game.match?.steamAppId&&!input.steamAppId;
 let best=null;for(const h of hits)if(!best||h.score>best.score||h.score===best.score&&steamOnly(best)&&!steamOnly(h))best=h;return best;}
function candidates(input){const out=[];for(const g of games()){const r=matchScore(g,input);if(r.score>=3)out.push({game:g,...r});}return out;}
// A translated edition can change just the loose scripts. Only read them for
// competing seeds of the same build. An exe-keyed cache would survive a script swap.
function preferScriptData(hits,input){
 const exe=String(input.exe||'');
 if(!path.isAbsolute(exe))return;
 const sha=String(input.exeSha256||'').toLowerCase(),byBuild=new Map();
 for(const hit of hits){
  if(!hit.why.includes(sha?'sha256':'pack'))continue;
  for(const build of hit.game.match.exeSha256||[]){
   if(sha&&build!==sha)continue;
   const data=hit.game.ext?.versionPrints?.[build]?.data;
   if(typeof data!=='string'||!/^[a-f0-9]{64}$/.test(data)||!require('./seed.cjs').versionOf(build))continue;
   if(!byBuild.has(build))byBuild.set(build,[]);
   byBuild.get(build).push({hit,data});
  }
 }
 const groups=[...byBuild.values()].filter(group=>new Set(group.map(x=>x.data)).size>1);
 if(!groups.length)return;
 const dir=input.folder||path.dirname(exe);
 let data;
 try{data=require('../game-print.cjs').dataPrint(dir,require('../../services/original-engines/registry.cjs').readersFor(dir));}catch{return;}
 for(const group of groups)for(const candidate of group){
  if(candidate.data!==data||candidate.hit.why.includes('data'))continue;
  candidate.hit.score+=10;
  candidate.hit.why.push('data');
 }
}
const packMemo=new Map();
function copyPack(input){const exe=String(input.exe||'');if(!exe||!path.isAbsolute(exe))return '';let st;try{st=fs.statSync(exe);}catch{return '';}
 const dir=String(input.folder||path.dirname(exe)),k=exe.toLowerCase()+'|'+dir.toLowerCase()+'|'+st.size+'|'+st.mtimeMs;if(packMemo.has(k))return packMemo.get(k);
 let print='';try{const GP=require('../game-print.cjs'),pack=GP.mainPack(dir);if(pack)print=GP.headTail(pack,1<<20);}catch{}
 if(packMemo.size>=memoLimit)packMemo.clear();packMemo.set(k,print);return print;}
/* the title print matchScore would hash again for every seed that has one: hashed once per search */
function withTitlePrint(input){if(!input?.title||input.prints?.title||!games().some(g=>g.match?.prints?.title))return input;
 let title;try{title=require('../game-print.cjs').titleHash(input.title);}catch{return input;}return title?{...input,prints:{...(input.prints||{}),title}}:input;}
function autoKey(input){const exe=exeName(input.exe),t=fold(input.title);if(!exe&&!t)return 'none';return 'auto-'+crypto.createHash('sha1').update(exe+'|'+t).digest('hex').slice(0,10);}

const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&!(v instanceof RegExp);
/* open maps: dictionaries whose entries are data, not kernel keys (draw.roleMap: identity -> role). A layer adds or overrides entries,
   the entries of the layers under it stay */
const OPEN=new Set(['lang']);
/* keys a layer may set: the kernel tree only (a typo or an unknown key is an error, found by validation/games-regression) */
function unknownKeys(settings,base=DEFAULTS,at=''){const out=[];for(const [k,v] of Object.entries(settings||{})){if(!(k in base)){out.push(at+k);continue;}if(plain(base[k])){if(!plain(v))out.push(at+k);else if(!OPEN.has(at+k))out.push(...unknownKeys(v,base[k],at+k+'.'));}}return out;}
/* an open map (lang): entries add up across layers, one entry's own fields too (lang.ja.annotation from one layer, pairing from another) */
function mergeOpen(a,b){const out={...a};for(const [k,v] of Object.entries(b))out[k]=plain(v)&&plain(a[k])?{...a[k],...v}:v;return out;}
function merge(a,b,at=''){if(!plain(b))return a;const out={...a};for(const [k,v] of Object.entries(b)){if(!(k in a))continue;out[k]=OPEN.has(at+k)&&plain(v)?mergeOpen(plain(a[k])?a[k]:{},v):plain(a[k])&&plain(v)?merge(a[k],v,at+k+'.'):Array.isArray(v)?v.slice():v;}return out;}
function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.freeze(v);for(const x of Object.values(v))freeze(x);}return v;}
const clone=v=>JSON.parse(JSON.stringify(v));
/* only the kernel keys of a layer (an auto layer read from disk may carry stale or unknown keys: they are dropped, not errors) */
function known(settings,base=DEFAULTS,at=''){const out={};if(!plain(settings))return out;for(const [k,v] of Object.entries(settings)){if(!(k in base))continue;if(plain(base[k])){if(plain(v))out[k]=OPEN.has(at+k)?{...v}:known(v,base[k],at+k+'.');}else out[k]=v;}return out;}
/* one more layer over a profile (same rule as profileFor): a new frozen profile, layers +name */
function apply(profile,layer,name){const meta={application:profile.application,vndbLayout:profile.vndbLayout,gameKey:profile.gameKey,engine:profile.engine,exeSha256:profile.exeSha256||'',match:profile.match||'none',layers:profile.layers,matched:profile.matched,rejected:profile.rejected||''};const base={};for(const k of Object.keys(DEFAULTS))base[k]=clone(profile[k]);
 const s=merge(base,clone(known(layer)));return freeze({...meta,layers:name?meta.layers+'+'+name:meta.layers,...s});}

/* layers, each over the one before (docs/diff-layers.md):
     core <- engine <- game (repo) <- shared-game / shared (relay, the players' agreed diff: game layer, then this exe's
     version layer) <- auto (this PC's calibration)
     <- official-game (relay, our signed diff for every version of the game) <- official (relay, our signed diff of this exe
     version) <- user (the engine switches the player turned on for this exe in its detail page, services/engine-options.cjs)
     <- stepdown (this PC's gate step-down: always last, so a
     game that broke here can always fall back)
   Layers from outside the repo are data: input.sharedGame / shared / auto / officialGame / official / stepDown are settings objects
   (services/self-check-live.cjs inputOf picks them; the signed documents are checked by services/auto-profile-feed.cjs).
   Each is checked again against core/profiles/domains.cjs here; one key or value outside its domain leaves that layer out
   whole (profile.rejected names it). input.exeSha256: the program's SHA-256, shown in the trace. */
/* the prints of the running copy that can name its build (core/game-print.cjs), read once per exe file state; {} without an exe */
const printMemo=new Map();
const peMemo=new Map();
function copyPe(input){const exe=String(input.exe||'');if(!path.isAbsolute(exe))return '';let st;try{st=fs.statSync(exe);}catch{return '';}const k=exe.toLowerCase()+'|'+st.size+'|'+st.mtimeMs;
 if(!peMemo.has(k)){if(peMemo.size>=memoLimit)peMemo.clear();peMemo.set(k,require('../game-print.cjs').peVersion(exe));}return peMemo.get(k);}
function copyPrints(input){const exe=String(input.exe||'');if(!exe||!path.isAbsolute(exe))return {};let st;try{st=fs.statSync(exe);}catch{return {};}const k=exe.toLowerCase()+'|'+st.size+'|'+st.mtimeMs;if(printMemo.has(k))return printMemo.get(k);
 const GP=require('../game-print.cjs'),dir=String(input.folder||path.dirname(exe)),out={};try{out.head=GP.headTail(exe,64<<10);}catch{}const pe=GP.peVersion(exe);if(pe)out.pe=pe;
 const pack=GP.mainPack(dir);if(pack)try{out.pack=GP.headTail(pack,1<<20);}catch{}
 try{out.data=GP.dataPrint(dir,require('../../services/original-engines/registry.cjs').readersFor(dir));}catch{}
 printMemo.set(k,out);return out;}
/* Parsed coordinates belong to the installed resources. Cache misses too, but never share mutable boxes with profiles. */
const windowMemo=new Map();
function messageWindow(engine,folder){
 const eng=loadEngine(engine);if(!eng?.messageWindow||!folder)return null;
 try{
  const dir=path.resolve(folder),key=engine+'|'+dir;
  const {stat}=require('../../services/original-engines/file-key.cjs');
  const stamp=eng.windowFiles(dir).map(n=>n+'|'+stat(path.join(dir,n))).join('\n');
  const hit=windowMemo.get(key);if(hit?.stamp===stamp)return hit.value&&clone(hit.value);
  let window;try{window=eng.messageWindow(dir);}catch{}
  const fits=r=>r&&Array.isArray(r.client)&&r.client.length===2&&r.client.every(n=>Number.isInteger(n)&&n>0&&n<=16384)&&
   [r.x,r.y,r.w,r.h].every(Number.isInteger)&&r.x>=0&&r.y>=0&&r.w>=40&&r.h>=12&&r.x+r.w<=r.client[0]&&r.y+r.h<=r.client[1];
  const value=fits(window?.dialogueArea)&&(window.noSpeaker===true||fits(window.speakerArea))?window:null; // noSpeaker: this window has no text for the name (a picture)
  windowMemo.set(key,{stamp,value});if(windowMemo.size>64)windowMemo.delete(windowMemo.keys().next().value);
  return value&&clone(value);
 }catch{return null;}
}
/* a profile whose places are to come from an engine, glyph or GPU layer, and that gives way when none does (input.noPlaces) */
/* settings that leave `base` as it is. What the readings are made from and what the text of a page is known by (a notice drawn as a picture) is not
   about reading or hiding the dialogue; `also`: other keys that are not */
const ASIDE=['lang.ja.annotation','page.ocrNotice'];
function saysNothing(base,settings,also=[]){
 const skip=[...ASIDE,...also];
 const walk=(b,o,at)=>Object.entries(o||{}).every(([k,v])=>{const key=at+k;if(skip.includes(key))return true;
  return plain(v)?walk(plain(b?.[k])?b[k]:{},v,key+'.'):JSON.stringify(b?.[k])===JSON.stringify(v);});
 return walk(base,settings,'');
}
const placesGivenUp=p=>String(p?.layers||'').split('+').includes('no-places');
/* 2026-12-25 not for a game this PC's calibration hides (auto or verified-local, calibrate.hideMethod 'hide': the gate saw it hidden): it
   was hidden from its first line before this check, as it is now */
const placesExpected=p=>{const on=String(p?.layers||'').split('+');return p?.placement?.calibrateThenHide!==true&&!p?.placement?.dialogueArea&&
 (on.includes('engine-uncalibrated')&&!(on.some(l=>/^(auto|verified-local)$/.test(l))&&p?.calibrate?.hideMethod==='hide')||on.includes('seed-skeleton')&&!on.some(l=>/^(shared|auto|official|verified|seed$|seed-game|seed-version)/.test(l)));};
const OUTSIDE=[['sharedGame','shared-game'],['shared','shared'],['auto','auto'],['officialGame','official-game'],['official','official'],['verifiedLocal','verified-local'],['user','user'],['stepDown','stepdown']];
function profileFor(input={}){input=input||{};const hit=findGame(input);const game=hit?.game||null;const {clean}=require('./domains.cjs');
 const engine=engineId(input.engine)||engineId(game?.engine)||require('./emulators.cjs').emulatorEngine(input.exe)||(input.folder?lunaEngine(input.folder):'');const eng=loadEngine(engine);
  let s=clone(DEFAULTS);const layers=['core'],rejected=[];if(eng?.settings){s=merge(s,clone(eng.settings));layers.push('engine');}
 /* built-in seeds (The Seed/) stand where the downloaded official diff of their layer stands; a downloaded one with a higher rev
    replaces them (input.officialGameRev / input.officialRev from services/self-check-live.cjs inputOf) */
 const seedVersion=/^[0-9a-f]{64}$/.test(String(input.exeSha256||''))?require('./seed.cjs').versionOf(input.exeSha256):null;
 /* `uncalibrated` = what an engine file recommends for a game nobody calibrated; anything a player or a later diff sets wins. A game is
    calibrated when a repo game file or a seed of any status names it (skeletons too: they pin what their build was measured with), a
    seed version file names its exe, or a diff somebody made for it comes in from the relay (shared, official) or was verified on this
    PC. This PC's own first-play calibration (auto) and the player's switches (user) are made while the game runs with this layer and
    stay over it; so does a calibration verified here whose record says it was measured over it (input.verifiedLocalBase, from
    core/auto-profile.cjs record base). One verified by a build before this layer has no such mark: as before, it ends the advice.
    input.advice===false: this run showed that the game's build is not one the engine file's advice fits (core/hook-native.cjs runInput); what holds for
    every engine stays. */
 const overAdvice=f=>f==='verifiedLocal'&&input.verifiedLocalBase==='engine-uncalibrated';
 const relayDiff=['sharedGame','shared','officialGame','official','verifiedLocal'].some(f=>plain(input[f])&&!clean(input[f]).rejected.length&&!overAdvice(f));
 /* an engine file whose advice holds for one family of its games only gives it as a function of the input (Nitroplus: the games
    whose folder holds N2System's script archive) and returns nothing for the others.
    2026-12-23 the same layer carries what holds for every engine (./uncalibrated.cjs), under the engine file's own block: a game of an
    engine with no block, and a running program whose engine nobody knows (input.exe), get that part alone. */
 /* a skeleton seed that knows this game by its name only, while the running exe is none of the builds it was measured with (a trial, a
    new release): once the engine side says it found this build's own text layout (input.layoutReady), nothing measured on the other
    build decides, and the seed's values go in under the advice.
    2026-12-25: not where an archive or script print says this copy holds the data the seed was made from (only its program is another file). */
 const anyPrint=(game?.settings?.source?.versionMatch??s.source.versionMatch)==='prints';
 const named=!game?.seed||seedVersion?null:anyPrint?require('./seed.cjs').versionFor({exeSha256:input.exeSha256,gameKey:game.key,prints:input.versionPrints||copyPrints(input),fallback:true}):
  /* 2027-01-01 a program the player edited (another hash) keeps its version and link stamp: the same build, the same version layer */
  Object.values(game.ext?.versionPrints||{}).some(p=>p?.pe)?require('./seed.cjs').versionFor({exeSha256:input.exeSha256,gameKey:game.key,prints:{pe:input.versionPrints?.pe||copyPe(input)},fallback:true,kinds:['pe']}):null;
 /* ext.engineLayout: a seed that measured nothing of where the game's text stands, or in what colour, because the engine itself says it (素晴らしき日々,
    2026-12-25: its seed kept the game off the layer that knows, and the line stood 60 px below the game's, white for black). It says so for
    every build it names: found by the engine side, the layout decides, and the seed's values go in under the advice. */
 /* 2026-12-31 (蒼の彼方のフォーリズム（苍之彼方的四重奏）: 「这个游戏暂时不能隐藏原文」): an engine whose advice waits for no `ready` (Unity: the hook follows the
    text component itself) gives its layout from the start. A seed could not ask for it, and its game was worse off than one nobody knows. */
 /* 2027-01-01 (ほたるゆき -SnowSky Edition-: its own text stayed up and ours was fragments of a code page conversion; 陰キャラブコメ: the line before
    was drawn): a skeleton seed nobody ever ran the game for (no setting at all, or written by the adapter from the files alone) whose
    settings are all what the engine runs with anyway says who the game is and nothing about how it is read. It kept the game off the
    engine's layout and gave it nothing instead. Where the engine side finds the layout, such a game runs as one nobody knows, with the
    seed's values under it. A build measured on a running game keeps its seed. */
 const unrun=!Object.keys(game?.settings||{}).length||game?.ext?.adapter?.tool==='megulit-adapter skeleton';
 const blankSeed=!!game?.seed&&game.status==='skeleton'&&unrun&&!!eng?.uncalibratedReady&&saysNothing(s,game.settings)&&saysNothing(s,seedVersion?.settings,eng.tableReads?[]:['draw.engineTable']);
 const seedLayout=!!game?.seed&&(game.ext?.engineLayout===true||blankSeed)&&!!(eng?.uncalibratedReady||eng?.uncalibrated)&&input.advice!==false;
 const layoutDecides=seedLayout||!!game?.seed&&game.status==='skeleton'&&!seedVersion&&!named&&!!eng?.uncalibratedReady&&input.advice!==false&&/^[0-9a-f]{64}$/.test(String(input.exeSha256||''))&&!game.match.exeSha256.includes(input.exeSha256)&&
  !hit.why.some(w=>w==='script'||w==='pack'),
  otherBuild=layoutDecides&&(input.layoutReady===engine||seedLayout&&!eng.uncalibratedReady);
 if(otherBuild){s=merge(s,clone(game.settings||{}));if(seedLayout&&seedVersion)s=merge(s,clone(seedVersion.settings||{}));layers.push(seedLayout?'seed-engine-layout':'seed-other-build');}
 const uncalibrated=(!game||otherBuild)&&(!seedVersion||seedLayout)&&!relayDiff,advice=uncalibrated&&(eng||input.exe)?[require('./uncalibrated.cjs'),input.advice!==false&&(typeof eng?.uncalibrated==='function'?eng.uncalibrated(input):eng?.uncalibrated)].filter(part=>plain(part)&&Object.keys(part).length):[];
 if(advice.length){for(const part of advice)s=merge(s,clone(part));layers.push('engine-uncalibrated');if(input.advice===false)layers.push('advice-off');}
  /* what holds only while the engine's own text layout hides the dialogue (hide.preflight, drawsHidden, glyphTrial): a build whose layout
     was not found is measured and calibrated like any other game. input.layoutReady: the engine that said it found it (HookNative layoutFound) */
  if(advice.length&&input.advice!==false&&eng?.uncalibratedReady&&input.layoutReady===engine){s=merge(merge(s,{placement:{calibrateThenHide:false}}),clone(eng.uncalibratedReady));layers.push('engine-uncalibrated-ready');}
  /* this PC's own calibration (auto, or verified over this advice) that hides the game (calibrate.hideMethod 'hide') and was measured
     without calibrate-then-hide (on a build before it, or over an engine block that says false): it hid the game from its first line,
     and still does. input.localThenHide: it was measured with it on (core/auto-profile.cjs record thenHide) */
  const hidesHere=c=>plain(c?.calibrate)&&c.calibrate.hideMethod==='hide';
  const hiddenHere=hidesHere(input.auto)||overAdvice('verifiedLocal')&&hidesHere(input.verifiedLocal);
  /* the typed text of a game nobody knows is looked for in the program itself (draw.glyphWatch): not in one this PC hides already */
  if(advice.length&&input.exe&&!hiddenHere&&(!eng||engine==='gdi'||engine==='keptglyphs'))s=merge(s,{draw:{glyphWatch:true}});
  if(advice.length&&input.localThenHide!==true&&hiddenHere)s=merge(s,{placement:{calibrateThenHide:false}});
 if(uncalibrated&&input.advice!==false&&(!engine||engine==='unity')&&input.exe){const id=unityComponent(input.exe);if(id){s=merge(s,clone(loadEngine(id).uncalibrated));layers.push('engine-'+id+'-uncalibrated');}}
 const family=eng?.families?.find(f=>f.matches(game?.key,exeName(input.exe)));
 if(family){s=merge(s,clone(family.settings));layers.push('engine-'+family.id);}
 // A Unity library entry can have a more specific scenario engine.
 if((!engine||engine==='unity')&&input.exe){
  const id=unityFramework(input.exe);
  if(id){s=merge(s,loadEngine(id).settings);layers.push(id);}
 }
 /* a repository game file, or a skeleton seed (identity + pinned values: under this PC's calibration, the gate decides) */
 const framework=frameworkFor(input.engine,engine,game?.ext?.framework);
 if(framework){s=merge(s,clone(framework.settings));layers.push('engine-'+framework.engine);}
 if(game&&!otherBuild&&(!game.seed||game.status==='skeleton')){s=merge(s,clone(game.settings||{}));layers.push(game.seed?'seed-skeleton':'game');}
 /* this run hid several lines and no layer said where one character is (HookNative placesDue): calibrated from the game's picture. A
    skeleton names a game, it does not say its places were ever seen */
 if(input.noPlaces===true&&!seedVersion&&!relayDiff&&(advice.length||game?.seed&&game.status==='skeleton'&&!plain(input.auto))){s=merge(s,{placement:{calibrateThenHide:true}});layers.push('no-places');}
 /* 2026-11-27 MeguLit-Adapter: the exe hash missed: the version layer the seed's recorded prints name (a no-DVD / updated / renamed exe of the same build) is a candidate only, so it goes in low, where a skeleton
    seed goes (under this PC's calibration; the self-check gate decides), never in the official slot */
 let candidate=null;
 if(named&&named.match!=='exe'){candidate=named;s=merge(s,clone(known(named.doc.settings||{})));layers.push('seed-version~'+named.match);}
 const take=(seedDoc,field,rev)=>seedDoc&&(!plain(input[field])||!(Number(input[rev])>Number(seedDoc.rev||0)));
 const seedGame=game?.seed&&game.status!=='skeleton'&&!(seedLayout&&uncalibrated)?game:null;
 // A bundled revision has no checked runtime/script binding at this stage.
 const evidence=require('../seed-evidence.cjs');
 const scoped=seedVersion?.evidence?.trials;
 const bundled=scoped ? evidence.applyStatus(seedVersion,evidence.status(seedVersion,null)) : seedVersion;
 const useBundled=take(seedVersion,'official','officialRev') && !(seedLayout&&uncalibrated) &&
  !(scoped && input.verifiedTrialRevision===seedVersion.rev && input.officialRev===seedVersion.rev);
 const slots={officialGame:take(seedGame,'officialGame','officialGameRev')?['seed-game',game.settings]:null,official:useBundled?['seed',bundled.settings]:null};
 const owners=new Map(),revisions=new Map();
 function remember(settings,name,prefix=''){for(const [k,v] of Object.entries(settings)){const key=prefix+k;if(plain(v))remember(v,name,key+'.');else owners.set(key,name);}}
 if(game?.seed&&game.status==='skeleton'&&!otherBuild){remember(game.settings,'seed-skeleton');revisions.set('seed-skeleton',game.seedRev);}
 for(const [field,name0] of OUTSIDE){let v=input[field],name=name0;if(slots[field]){[name,v]=slots[field];}if(!plain(v))continue;const c=clean(v);if(c.rejected.length){rejected.push(name+': '+c.rejected.slice(0,3).join(','));continue;}s=merge(s,c.value);layers.push(name);remember(c.value,name);
 if(name==='seed'||name==='seed-game'||name.startsWith('official'))revisions.set(name,name==='seed'?seedVersion.rev:name==='seed-game'?game.seedRev:input[field+'Rev']);}
 /* the engine side of some engines follows the sentences only when it is asked to, and says that it found the layout only once it does. A game
    that waits for that word asks (readyAsks): 陰キャラブコメ never got it, for its seed asked for nothing (2027-01-01) */
 if(layoutDecides&&!otherBuild&&eng.readyAsks)s=merge(s,clone(eng.readyAsks));
 // Use the existing writable stream from the first dialogue line only with a complete
 // window. Never override a calibrated box, a version decision or an explicit step-down.
 if(s.placement.messageWindow&&eng?.messageWindow&&input.folder&&!s.placement.dialogueArea&&!s.placement.speakerArea){
  const window=messageWindow(engine,input.folder);
  if(window){
   s.placement.dialogueArea=window.dialogueArea;
   s.placement.speakerArea=window.speakerArea||null;
   if(!owners.has('hide.glyphTrial')&&s.hide.glyphTrial===null)s.hide.glyphTrial=false;
  }
 }
 if(['adv','nvl','mixed'].includes(input.confirmedPresentation)){s.page.presentation=input.confirmedPresentation;owners.set('page.presentation','personal');}
 if(process.env.MEGULIT_DIAG_GPU_DRAW==='0')s.diagnostics.gpuDrawProbe=false;
 const keysFor=layer=>[...owners].filter(([,owner])=>owner===layer).map(([key])=>key);
 const application={values:Object.fromEntries([...owners.keys()].map(key=>[key,get(s,key,null)])),layers:[...revisions].map(([layer,revision])=>({layer,revision:revision||null,keys:keysFor(layer)})),personal:[...keysFor('personal'),...keysFor('user'),...keysFor('auto'),...keysFor('verified-local'),...keysFor('stepdown')]};
 const exe=/^[0-9a-f]{64}$/.test(String(input.exeSha256||''))?String(input.exeSha256):'';
 /* how the game was recognised, most exact first (docs/diff-layers.md): input.match is the relay's ('exe' | 'bin' | 'game:<basis>');
    else the repo game file's ('exe' when it lists this exe hash, game:<why> otherwise); else 'engine' or 'none' */
 const match=/^(exe|head|pe|game:[a-z~(),]{2,40})$/.test(String(input.match||''))?String(input.match):hit?(hit.why.includes('sha256')?'exe':'game:'+hit.why.filter(w=>w!=='sha256').map(w=>/^exe/.test(w)?'name':w.replace('~','')).join(',')):eng?'engine':'none';
 return freeze({application,versionMatch:seedVersion?'exe':candidate?candidate.match:'',vndbLayout:exe&&input.vndbLayoutKey===exe&&['adv','nvl','mixed'].includes(input.vndbLayout)?input.vndbLayout:null,gameKey:game?game.key:autoKey(input),seedStatus:game?.seed?game.status:'',sourceLangs:game?.sourceLangs||['ja'],engine:engine||'unknown',exeSha256:exe,match,layers:layers.join('+'),matched:hit?hit.why.join(','):'',rejected:rejected.join('; '),...(layoutDecides&&!otherBuild&&{layoutDecides:true}/* the engine's `ready` makes it again (core/hook-native.cjs readyMissing) */),...s});}
/* the trace line every run writes once (hook-events.log), so the owner's log tells which layers this game ran with */
const traceLine=p=>'profile '+p.gameKey+' match='+(p.match||'none')+' exe='+(p.exeSha256?p.exeSha256.slice(0,8):'-')+' layers='+p.layers+' engine='+p.engine+(p.rejected?' rejected='+p.rejected:'');
/* a dotted key of a profile, with the fallback when the profile or the key is missing */
function get(p,key,fallback){let v=p;for(const k of String(key).split('.')){if(v==null||typeof v!=='object')return fallback;v=v[k];}return v===undefined||v===null?fallback:v;}
/* the language block of a profile for the source language the reader reads ('ja', 'en', 'zh-Hans' -> 'zh-Hans', else 'zh'), {} when the
   profile has none: the caller then keeps the language-free settings */
function forLang(p,tag){const L=p?.lang||{};const t=String(tag||'ja');return L[t]||L[t.split('-')[0]]||{};}
/* 2026-11-29 a game folder the library names no engine for: the engine file that declares a LunaHook engine class (`lunaHook`) whose
   static check matches the folder (services/original-engines/registry.cjs lunaHook). Only engine files that declare one take part, so
   every other engine keeps the library's answer alone. '' when none */
function lunaEngine(dir){if(!dir)return '';const owners=[];for(const f of readDir(ENGINE_DIR)){const e=loadEngine(f.slice(0,-4));if(Array.isArray(e?.lunaHook)&&e.lunaHook.length)owners.push(e);}if(!owners.length)return '';
 let hits=[];try{hits=require('../../services/original-engines/registry.cjs').lunaHook(dir);}catch{return '';}
 for(const h of hits){const e=owners.find(o=>o.lunaHook.includes(h.cls));if(e)return e.engine;}return '';}
/* the RegExps of choice.filters (bad sources are skipped) */
function choiceFilters(p){const out=[];for(const src of get(p,'choice.filters',[]))try{out.push(new RegExp(String(src),'u'));}catch{}return out;}
module.exports={messageWindow,placesGivenUp,placesExpected,DEFAULTS,OPEN,forLang,profileFor,unityFramework,unityComponent,merge,apply,known,engineId,sameEngine,lunaEngine,matchScore,findGame,games,loadEngine,unknownKeys,traceLine,get,choiceFilters,reload,GENERIC_EXE,ENGINE_DIR,GAME_DIR};
