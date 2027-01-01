// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner: 仓库根目录「The Seed/」是正式产物，随 GitHub main 发布、随安装包内置；以后改游戏只改 seed) the built-in
   game diffs (The Seed/README.md, docs/diff-layers.md "当前权威接口"):
     The Seed/<engine>/<slug>/game.json                  a megulit.game-diff document, layer 'game' (core/game-diff.cjs), key =
                                                         the game identity, prints = pack / script / steam / vndb / title
                                                         (core/game-print.cjs), plus the seed fields status, slug, builds
     The Seed/<engine>/<slug>/versions/<exeSha256>.json  layer 'version', key = the exe's SHA-256, prints = exe / head / pe
   Built-in seeds ship with the code: official, no signature. status says how the client uses a game seed:
     verified / owner-ok   used as the official game layer
     read                  used as the official game layer, in read mode
     skeleton              identity + pinned values only: a low layer (where a repository game file stands), so this PC's
                           calibration goes over it and the self-check gate decides as for any unknown game
   A file that fails check() is left out and listed by errors(); validation/the-seed.test.cjs keeps the folder clean. */
const fs=require('node:fs'),path=require('node:path');
const gameDiff=require('../game-diff.cjs'),gamePrint=require('../game-print.cjs');
const SEED_DIR=path.join(__dirname,'..','..','The Seed');
const SLUG=/^[a-z0-9][a-z0-9-]{1,62}$/,HEX=/^[0-9a-f]{64}$/,ENGINE=/^[a-z0-9]{2,40}$/,STATUS=['verified','owner-ok','read','skeleton'];
const SEED_FIELDS=['status','slug','builds','match','sourceLangs','seedFormat','ext'];
/* 2026-11-21 (owner: seed 格式带版本号和扩展区，向前兼容) seedFormat: the seed format this file was written for (absent = 1).
   ext: an extension area ({<name>: anything}) a client that does not know <name> ignores. Unknown top-level fields and unknown
   settings keys are ignored too (an older client reading a newer seed); known fields and keys are checked strictly. */
const SEED_FORMAT=1;
const GAME_DIFF_FIELDS=new Set(['evidence','schema','version','key','layer','prints','rev','source','mode','settings','exe','engine','app','issuedAt','agree','reporters','cost','signature']);
const {clean,DOMAINS}=require('./domains.cjs');
/* the document as this client understands it: known fields only, settings without unknown keys; ignored = what was left out */
function known(d){const ignored=[],doc={};for(const [k,v] of Object.entries(d)){if(GAME_DIFF_FIELDS.has(k)||SEED_FIELDS.includes(k))doc[k]=v;else ignored.push(k);}
 const c=clean(plain(d.settings)?d.settings:{});const bad=[];for(const r of c.rejected){if(DOMAINS[r])bad.push(r);else ignored.push('settings.'+r);}
 if(plain(d.settings))doc.settings=c.value;return {doc,ignored,bad};}
const LANG=/^[a-z]{2,3}(?:-[A-Za-z]{2,8})*$/;
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
/* a path, a drive, a user folder or an e-mail never belongs in a seed */
const PRIVATE=/[A-Za-z]:[\\/]|\\\\|\/(?:home|Users)\/|\\Users\\|@[a-z0-9-]+\.[a-z]{2,}/i;
const strip=d=>{const o={...d};for(const k of SEED_FIELDS)delete o[k];return o;};
/* {ok, errors[]}; where = {engine, slug} from the folder (game.json) or {file} (versions/<sha>.json) */
function check(d0,{engine,slug,file}={}){const e=[];const bad=m=>e.push(m);
 if(!plain(d0))return {ok:false,errors:['not an object'],ignored:[]};
 const K=known(d0),d=K.doc;for(const k of K.bad)bad('settings '+k+' out of its domain');
 if(d.seedFormat!==undefined&&!(Number.isInteger(d.seedFormat)&&d.seedFormat>=1))bad('seedFormat');
 if(d.ext!==undefined&&!plain(d.ext))bad('ext is an object');
 const isGame=d.layer==='game';
 const v=gameDiff.validate(strip(d));if(!v.ok)bad('game-diff '+v.error+(v.rejected?' '+v.rejected.join(','):''));
 if('signature' in d)bad('a built-in seed is not signed');
 if(!ENGINE.test(String(d.engine||'')))bad('engine');else if(engine&&d.engine!==engine)bad('engine differs from its folder');
 if(isGame){
  if(!STATUS.includes(d.status))bad('status');
  if(!SLUG.test(String(d.slug||'')))bad('slug');else if(slug&&d.slug!==slug)bad('slug differs from its folder');
  if(d.builds!==undefined&&(!Array.isArray(d.builds)||d.builds.length>64||!d.builds.every(b=>HEX.test(b))))bad('builds');
  if(d.mode==='read'!==(d.status==='read'))bad('status read <-> mode read');
  if(d.prints&&['exe','head','pe'].some(k=>k in d.prints))bad('a game seed has no exe prints');
  /* 2026-11-21 (owner: 兼容英文作品 + 多语言译文) the languages the game's own text comes in, BCP 47 ('ja', 'en', 'zh-Hans'); absent = ['ja'] */
  if(d.sourceLangs!==undefined&&(!Array.isArray(d.sourceLangs)||!d.sourceLangs.length||d.sourceLangs.length>8||!d.sourceLangs.every(x=>typeof x==='string'&&LANG.test(x))))bad('sourceLangs');
  /* match: readable names the hashes cannot carry (a renamed Chinese-patch exe, the titles a library may hold) */
  const m=d.match,list=(v,len)=>v===undefined||Array.isArray(v)&&v.length<=20&&v.every(x=>typeof x==='string'&&x&&x.length<=len);
  if(m!==undefined&&(!plain(m)||Object.keys(m).some(k=>!['exe','titles','notTitles'].includes(k))||!list(m.exe,80)||!list(m.titles,120)||!list(m.notTitles,120)||(m.exe||[]).some(x=>/[\/]/.test(x))))bad('match {exe, titles, notTitles}');}
 else{
  if(d.layer!=='version')bad('layer');
  for(const k of SEED_FIELDS)if(k in d)bad(k+' belongs to game.json');
  if(!HEX.test(String(d.key||'')))bad('key');else if(file&&file!==d.key+'.json')bad('file name is not <key>.json');
  if(d.prints&&(d.prints.exe!==undefined&&d.prints.exe!==d.key||['pack','steam','vndb','title'].some(k=>k in d.prints)||d.prints.script&&!d.evidence))bad('a version seed has its own exe prints only');
  if(d.exe&&/[\\/]/.test(d.exe))bad('exe is a file name');}
 if(d.prints!==undefined){const p=gamePrint.check(d.prints);if(Object.keys(p).length!==Object.keys(d.prints).length)bad('prints');}
 if(PRIVATE.test(JSON.stringify(d)))bad('a path, user folder or address');
 /* pinning (docs/diff-layers.md 当前权威接口): a seed pins non-null behaviour keys only; null (the kernel decides), calibrate.* and
    selfCheck.* stay out, or a verified seed would cover this PC's calibration, the shared layers and the gate thresholds */
 const warnings=[];const S=d.settings||{};for(const g of ['calibrate','selfCheck'])if(plain(S[g])&&Object.keys(S[g]).length)warnings.push('pins '+g+'.*');
 const nulls=(o,at)=>{for(const [k,v] of Object.entries(o||{})){const p=at?at+'.'+k:k;if(v===null)warnings.push('pins '+p+' = null');else if(plain(v)&&p!=='lang')nulls(v,p);}};nulls(S,'');
 return {ok:!e.length,errors:e,warnings,ignored:K.ignored,doc:d};}

let cache=null;
/* the folders load() reads, in its order: [{engine, slug, files: the versions/*.json names}]; null when the folder cannot be listed */
function plan(dir){
 // Publication history has its own signed-chain validator and never supplies profile settings.
 let engines;try{engines=fs.readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()&&d.name!=='history').map(d=>d.name);}catch{return null;}
 const out=[];
 for(const engine of engines){let slugs=[];try{slugs=fs.readdirSync(path.join(dir,engine),{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name);}catch{}
  for(const slug of slugs){let files=[];try{files=fs.readdirSync(path.join(dir,engine,slug,'versions')).filter(f=>f.endsWith('.json'));}catch{}out.push({engine,slug,files});}}
 return out;}
/* the seed files of a plan as load() opens them, relative and with '/' */
const planned=p=>p.flatMap(({engine,slug,files})=>[...files.map(f=>engine+'/'+slug+'/versions/'+f),engine+'/'+slug+'/game.json']);
function load(dir=SEED_DIR){const p=plan(dir);if(!p)return {games:[],versions:new Map(),errors:[],dir};return fromIndex(dir,p)||parse(dir,p);}
function parse(dir,p){const games=[],versions=new Map(),errors=[];
 const read=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8').replace(/^﻿/,''));}catch(x){errors.push(path.relative(dir,f)+': '+x.message);return null;}};
 for(const {engine,slug,files} of p){const base=path.join(dir,engine,slug);
   for(const f of files){const v0=read(path.join(base,'versions',f));if(!v0)continue;const r=check(v0,{engine,file:f});if(!r.ok){errors.push(engine+'/'+slug+'/versions/'+f+': '+r.errors.join('; '));continue;}const v=r.doc;versions.set(v.key,{...v,slug});}
   const g0=read(path.join(base,'game.json'));if(!g0)continue;const r=check(g0,{engine,slug});if(!r.ok){errors.push(engine+'/'+slug+'/game.json: '+r.errors.join('; '));continue;}const g=r.doc;
   /* builds: its own version files and the shared ones it lists; their exe names also name the game (a generic name only weakly) */
   const builds=[...new Set([...(g.builds||[]),...files.map(f=>f.slice(0,-5))])];
   games.push({key:slug,engine:g.engine,seed:true,...(plain(g.ext)?{ext:g.ext}:{}),status:g.status,seedRev:Number.isInteger(g.rev)?g.rev:null,sourceLangs:g.sourceLangs||['ja'],mode:g.mode,gameId:g.key,prints:g.prints||{},settings:g.settings||{},
    match:{exeSha256:builds,exe:[...new Set([...builds.map(b=>versions.get(b)?.exe).filter(Boolean),...(g.match?.exe||[])])],titles:g.match?.titles||[],notTitles:g.match?.notTitles||[],steamAppId:g.prints?.steam||undefined,prints:g.prints||{}}});}
 /* a version file filed under one game may serve others (builds): its game is the one that lists it */
 for(const g of games)for(const b of g.match.exeSha256){const v=versions.get(b);if(v&&!v.game)v.game=g.key;}
 /* 2026-11-27 MeguLit-Adapter: game.json ext.versionPrints {<exe sha>: {head, pe, data, pack}} records what else names that build, so
    a patched or renamed exe of the same build still finds its version layer (versionFor: by the program's own version and link
    stamp, and by every print when the game's profile says source.versionMatch 'prints'). An entry of a version this game does not list, or a malformed print, is left out */
 const byPrint=new Map();
 for(const g of games){const vp=g.ext?.versionPrints;if(!plain(vp))continue;
  for(const [sha,pr] of Object.entries(vp)){if(!HEX.test(sha)||!versions.has(sha)||!g.match.exeSha256.includes(sha)||!plain(pr))continue;
   for(const kind of PRINT_KINDS){const v=String(pr[kind]||'').toLowerCase();if(!v||!PRINT_RULES[kind].test(v))continue;const k=g.key+'|'+kind+'|'+v;if(!byPrint.has(k))byPrint.set(k,sha);}}}
 return {games,versions,errors,dir,byPrint};}
/* 2026-12-18 (owner: The Seed 预建索引，省掉启动时逐个读取和校验) a packaged build carries The Seed/index.json, made when the package is
   built (tools/seed-index.cjs, run by Release.ps1; never written on the user's machine): parse()'s result for exactly these files under
   exactly these rules. load() takes it only when the folder lists the same seed files in the same order, each the same size, and the
   rule sources below hash the same. Otherwise (no index, unreadable, another format, a seed added, gone or resized, other rules) it
   reads the files as before. An edit that keeps a file's size is not seen: on a user's machine only the installer and hot updates
   write The Seed, and both carry the index made from the files they write. */
const INDEX='index.json',INDEX_FORMAT=1;
/* the code parse() runs; validation/seed-index.test.cjs keeps the list complete */
const RULES=['profiles/seed.cjs','game-diff.cjs','game-print.cjs','game-print-schema.cjs','seed-evidence.cjs','profiles/domains.cjs','profiles/defaults.cjs'];
function rulesStamp(){const h=require('node:crypto').createHash('sha256');for(const f of RULES)h.update(f+'\0').update(fs.readFileSync(path.join(__dirname,'..',f))).update('\0');return h.digest('hex');}
/* JSON keeps neither a key whose value is undefined nor an object reached twice: the index lists both, so the result read back is the same */
function shape(value){const seen=new Map(),holes=[],aliases=[];
 const walk=(v,at)=>{if(!v||typeof v!=='object')return;if(seen.has(v)){aliases.push([at,seen.get(v)]);return;}seen.set(v,at);
  for(const [k,x] of Object.entries(v)){const p=[...at,k];if(x===undefined)holes.push(p);else walk(x,p);}};
 walk(value,[]);return {holes,aliases};}
/* the index of a seed folder (tools/seed-index.cjs); a folder with a seed that fails check() gets none */
function indexOf(dir=SEED_DIR){const p=plan(dir);if(!p)throw Error('SEED_DIR_UNREADABLE');const s=parse(dir,p);if(s.errors.length)throw Error('SEED_ERRORS '+s.errors.join(' | '));
 const data={games:s.games,versions:[...s.versions],byPrint:[...s.byPrint]};
 return {format:INDEX_FORMAT,rules:rulesStamp(),files:planned(p).map(rel=>[rel,fs.statSync(path.join(dir,rel)).size]),...data,...shape(data)};}
function fromIndex(dir,p){let x;try{x=JSON.parse(fs.readFileSync(path.join(dir,INDEX),'utf8'));}catch{return null;}
 if(!plain(x)||x.format!==INDEX_FORMAT||![x.files,x.games,x.versions,x.byPrint,x.holes,x.aliases].every(Array.isArray))return null;
 const rels=planned(p);if(rels.length!==x.files.length)return null;
 for(let i=0;i<rels.length;i++){const e=x.files[i];if(!Array.isArray(e)||e[0]!==rels[i])return null;let st;try{st=fs.statSync(path.join(dir,rels[i]));}catch{return null;}if(!st.isFile()||st.size!==e[1])return null;}
 try{if(x.rules!==rulesStamp())return null;
  const data={games:x.games,versions:x.versions,byPrint:x.byPrint},at=keys=>keys.reduce((o,k)=>o[k],data);
  for(const h of x.holes)at(h.slice(0,-1))[h.at(-1)]=undefined;
  for(const [to,from] of x.aliases)at(to.slice(0,-1))[to.at(-1)]=at(from);
  return {games:data.games,versions:new Map(data.versions),errors:[],dir,byPrint:new Map(data.byPrint)};}catch{return null;}}
/* a program without a version whose link stamp is empty or the constant old Delphi writes: names no build */
const UNSTAMPED=/^0\.0\.0\.0@(?:00000000|2a425e19)$/;
/* the version layer of this copy: the exe hash first, then the recorded prints, most exact first: all of them for a game whose
   profile asks for it, else `pe` alone (the same program, edited or renamed by the player: another hash, the same build). -> {doc, match:'exe'|'head'|'pe'|'data'|'pack'} | null. prints: {head, pe, data, pack} of the running copy */
const PRINT_KINDS=['head','pe','data','pack'],PRINT_RULES={head:HEX,pe:/^\d{1,5}\.\d{1,5}\.\d{1,5}\.\d{1,5}@[0-9a-f]{8}$/,data:HEX,pack:HEX};
function versionFor({exeSha256='',gameKey='',prints={},fallback=false,kinds=PRINT_KINDS}={},s=seeds()){const exact=s.versions.get(String(exeSha256||''));if(exact)return {doc:exact,match:'exe'};
 if(!fallback||!gameKey)return null;
 for(const kind of kinds){const v=String(prints?.[kind]||'').toLowerCase();if(!v||kind==='pe'&&UNSTAMPED.test(v))continue;const sha=s.byPrint?.get(gameKey+'|'+kind+'|'+v);if(sha&&s.versions.has(sha))return {doc:s.versions.get(sha),match:kind};}
 return null;}
/* MEGULIT_SEED_DIR: another The Seed folder (tests of the matching rules run against their own seeds, never the repository's) */
function seeds(){return cache||(cache=load(process.env.MEGULIT_SEED_DIR||SEED_DIR));}
function reload(){cache=null;}
module.exports={SEED_DIR,SEED_FORMAT,STATUS,INDEX,RULES,check,known,load,indexOf,seeds,reload,versionFor,PRINT_KINDS,versionOf:key=>seeds().versions.get(String(key||''))||null};
