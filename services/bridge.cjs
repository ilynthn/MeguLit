// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const crypto=require('node:crypto');
const store=require('./store.cjs');
/* loaded when a remembered-settings request needs it, like the other services this file calls */
const uiKeysModule=()=>require('./ui-state-keys.cjs');
/* Node gives each address of a host 250 ms to connect. VNDB and Bangumi are farther away than that from China, so every
   direct request ended in ETIMEDOUT and a fresh install opened on an empty home page. */
require('node:net').setDefaultAutoSelectFamilyAttemptTimeout(2500);
/* 2026-11-13 every relay call goes through one gate: short GET cache, Retry-After on 429, backoff (services/relay-gate.cjs) */
require('./relay-gate.cjs').install();
const root=(process.env.MEGULIT_ROOT||process.env.TOME_FINAL_ROOT)?path.resolve(process.env.MEGULIT_ROOT||process.env.TOME_FINAL_ROOT):path.resolve(__dirname,'..');
const MAX_INPUT=512*1024;
const siteUpdatesUrls=['https://cn.megulit.com/assets/updates.json','https://megulit.com/assets/updates.json',
  'https://raw.githubusercontent.com/ilynthn/MeguLit/main/site/public/assets/updates.json'];
let siteUpdatesPending;
function compareSiteUpdates(a,b){
  const version=rows=>rows.map(row=>/^(\d+)\.(\d+)\.(\d+)\s*[:：]/.exec(row?.text)).find(Boolean)?.slice(1).map(Number)||[0,0,0];
  const x=version(a),y=version(b);
  return x[0]-y[0]||x[1]-y[1]||x[2]-y[2]||String(a[0]?.date||'').localeCompare(String(b[0]?.date||''));
}
function readUpdateRows(file){
  try { const rows=JSON.parse(fs.readFileSync(file,'utf8'));return Array.isArray(rows)?rows.slice(0,300):[]; } catch { return []; }
}
function localSiteUpdates(){
  const shipped=readUpdateRows(path.join(root,'setup','site-updates.json'));
  const cached=readUpdateRows(path.join(root,'data','cache','site-updates.json'));
  return compareSiteUpdates(shipped,cached)>0?shipped:cached;
}
async function readSiteUpdates(){
  const file=path.join(root,'data','cache','site-updates.json');
  const cached=localSiteUpdates();
  const responses=await Promise.allSettled(siteUpdatesUrls.map(async url=>{
    const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(!response.ok)return [];
    const rows=await response.json();return Array.isArray(rows)?rows.slice(0,300):[];
  }));
  const fresh=responses.filter(r=>r.status==='fulfilled'&&r.value.length).map(r=>r.value).sort((a,b)=>compareSiteUpdates(b,a))[0];
  if(!fresh||compareSiteUpdates(fresh,cached)<0)return cached;
  try{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(fresh));fs.renameSync(file+'.tmp',file);}catch{}
  return fresh;
}
function cleanUiState(values){
  const out={};let total=0;
  if(!values||typeof values!=='object')return out;
  /* the marker is read first and is never counted: a long state must not push it out */
  if(values[uiKeysModule().MARK]==='1')out[uiKeysModule().MARK]='1';
  const renamed=new Set(Object.keys(values).map(uiKeysModule().currentName));
  for(const[key,value]of Object.entries(values)){
    if(key===uiKeysModule().MARK||!uiKeysModule().isStateKey(key)||typeof value!=='string'||value.length>50000)continue;
    /* a renamed key and the old key it was made from are one setting: only one of them counts toward the size limit */
    if(renamed.has(key)){out[key]=value;continue;}
    total+=value.length;if(total>400000)continue;out[key]=value;
  }
  return out;
}
/* what the page gets: the renamed keys are filled from the old ones (see ui-state-keys.cjs) */
function readUiState(file,legacy){
  const missing=Symbol(),value=store.readJSON(file,missing);
  const saved=value!==missing?value:legacy?store.readJSON(legacy):{};
  return uiKeysModule().upgradeUiState(cleanUiState(saved));
}
/* the first write that carries renamed keys keeps the file as it was, once, so nothing is lost if the new names ever misbehave */
function writeUiState(file,values){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const keep=file+'.pre-megulit';try{if(fs.existsSync(file)&&!fs.existsSync(keep))fs.copyFileSync(file,keep);}catch{}
  const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(uiKeysModule().upgradeUiState(values),null,2));fs.renameSync(tmp,file);
}
function updateOnboarding(file,patch){
  const values=readUiState(file);let saved={};
  try{const v=JSON.parse(values['megulit-onboarding']||'null');if(v&&typeof v==='object'&&!Array.isArray(v))saved=v;}catch{}
  const text=JSON.stringify({...saved,...patch});
  values['megulit-onboarding']=text;
  uiKeysModule().syncUiAliases(values,'onboarding',text);
  writeUiState(file,values);
}

function savePreferences(request) {
  const current=store.publicPreferences(root),patch=request.values || {};
  const next={...current};
  if(['zh','ja','en'].includes(patch.language))next.language=patch.language;
  if(/^#[0-9a-f]{6}$/i.test(patch.accent))next.accent=patch.accent;
  if(Array.isArray(patch.accentPresets))next.accentPresets=[...new Set(patch.accentPresets.filter(v=>/^#[0-9a-f]{6}$/i.test(v)).map(v=>v.toLowerCase()))].slice(0,8);
  if(typeof patch.closeToTray==='boolean')next.closeToTray=patch.closeToTray;
  if(typeof patch.closeAsk==='boolean')next.closeAsk=patch.closeAsk;
  if(typeof patch.glow==='boolean')next.glow=patch.glow;
  if(Number.isFinite(patch.homeFontScale))next.homeFontScale=store.normalizeHomeFontScale(patch.homeFontScale);
  if(Number.isFinite(patch.glassLines))next.glassLines=Math.max(0,Math.min(1,patch.glassLines));
  if(Number.isFinite(patch.glowSpeed))next.glowSpeed=Math.max(.25,Math.min(3,patch.glowSpeed));
  if(/^#[0-9a-f]{6}$/i.test(patch.barColor))next.barColor=patch.barColor.toLowerCase();
  if(patch.glassColor===''||/^#[0-9a-f]{6}$/i.test(patch.glassColor))next.glassColor=String(patch.glassColor).toLowerCase();
  if(patch.goldColor===''||/^#[0-9a-f]{6}$/i.test(patch.goldColor))next.goldColor=String(patch.goldColor).toLowerCase();
  if(typeof patch.username==='string')next.username=patch.username.slice(0,80);
  if(typeof patch.fontFamily==='string' && !/[<>{};]/.test(patch.fontFamily))next.fontFamily=patch.fontFamily.slice(0,120);
  if(Number.isFinite(patch.backgroundDim))next.backgroundDim=Math.max(0,Math.min(1,patch.backgroundDim));
  if(typeof patch.homeBackground==='boolean')next.homeBackground=patch.homeBackground?'background.jpg':'';
  /* v1.1.0 ships a default background: the first save turns it on once, a later toggle-off is kept */
  if(!next.defaultBackground110){if(typeof patch.homeBackground!=='boolean')next.homeBackground=next.homeBackground||'background.jpg';next.defaultBackground110=true;}
  if(['dark','black','light'].includes(patch.themeMode))next.themeMode=patch.themeMode;
  {const veils={...(current.pageVeils||{})};let touched=false;const take=(page,part,value)=>{if(!/^[a-z]{1,24}$/.test(page)||!Number.isFinite(value))return;veils[page]={...(veils[page]||{}),[part]:Math.max(0,Math.min(part==='b'?40:1,value))};touched=true;};
   if(patch.pageVeils&&typeof patch.pageVeils==='object')for(const [page,v] of Object.entries(patch.pageVeils))if(v&&typeof v==='object'){take(page,'a',v.a);take(page,'s',v.s);take(page,'b',v.b);}
   for(const [key,value] of Object.entries(patch)){const m=/^veil_([a-z]{1,24})_(a|s|b)$/.exec(key);if(m)take(m[1],m[2],value);}
   if(touched)next.pageVeils=veils;}
  /* the global page glass: a preset, the custom values, and which pages leave it (veilFollow_<page> false = its own values) */
  if(['clear','standard','rich','custom'].includes(patch.pageVeilPreset))next.pageVeilPreset=patch.pageVeilPreset;
  {const custom={...(current.pageVeilCustom||{})},src=patch.pageVeilCustom&&typeof patch.pageVeilCustom==='object'?patch.pageVeilCustom:{};let touched=false;
   for(const part of ['a','s','b']){const value=Number.isFinite(patch['pageVeilCustom_'+part])?patch['pageVeilCustom_'+part]:src[part];if(Number.isFinite(value)){custom[part]=Math.max(0,Math.min(part==='b'?40:1,value));touched=true;}}
   if(touched)next.pageVeilCustom=custom;}
  {const own=new Set(Array.isArray(patch.pageVeilOwn)?patch.pageVeilOwn:current.pageVeilOwn||[]);let touched=Array.isArray(patch.pageVeilOwn);
   for(const [key,value] of Object.entries(patch)){const m=/^veilFollow_([a-z]{1,24})$/.exec(key);if(m&&typeof value==='boolean'){value?own.delete(m[1]):own.add(m[1]);touched=true;}}
   if(touched)next.pageVeilOwn=Object.keys(next.pageVeils||current.pageVeils||{}).filter(k=>own.has(k));}
  if(patch.homeShowcase&&typeof patch.homeShowcase==='object')next.homeShowcase=store.cleanHomeShowcase(patch.homeShowcase);
  const file=path.join(root,'data','preferences.json'),temporary=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(temporary,JSON.stringify(next,null,2));fs.renameSync(temporary,file);
  return next;
}
/* 2026-11-12 the Windows feature a game could not start without, per game, for the install button (windows_feature_install) */
const neededFeature=new Map();
/* real launch progress for the detail page's button: the milestones below are the stages launch() actually passes (the same ones game-launch.log records);
   the page polls launch_progress and fills the button up to the latest milestone */
const LAUNCH_MILESTONES={prepare:.08,features:.16,'process-check':.26,request:.36,'process-start':.5,started:.64,'window-wait':.7,ready:1};
const launchProgress=new Map();
function markLaunch(id,key,extra={}){const p=LAUNCH_MILESTONES[key];if(p===undefined&&!extra.state)return;const prev=launchProgress.get(id);const keep=prev&&!extra.state&&prev.state==='run'&&prev.p>p?prev.p:p;
 launchProgress.set(id,{p:extra.state==='failed'?(prev?.p||0):keep,key,state:extra.state||(key==='ready'?'done':'run'),error:extra.error||'',at:Date.now(),next:Object.values(LAUNCH_MILESTONES).find(v=>v>keep)||1});}
async function launch(db,id,runtime=null,windowsLaunch=false,{retried=false,redirected=false,launchToken,playOnly=false,prepareScripts}={}) {
  const disabled=()=>playOnly||require('../core/library-mode.cjs').libraryOnly(root);
  const game=db.prepare('SELECT * FROM games WHERE id=? AND removed_at IS NULL').get(id);
  if(!game)throw Error('GAME_NOT_FOUND');
  /* 2026-11-12 a folder used as another game's Japanese original starts that game (services/import-source.cjs) */
  if(!disabled()){let target='';try{const sources=require('./import-source.cjs');sources.backfill(db);target=sources.targetOf(db,db.prepare('SELECT original FROM games WHERE id=?').get(id));}catch{}if(target&&target!==id&&!redirected)return launch(db,target,runtime,windowsLaunch,{redirected:true});}
   /* #2601: the Unity plugin was left off for this start (core/text-paths-launch.cjs); the launch result says so */
   let launchNotice='';
   const trace=(stage,extra={})=>{if(stage==='text-paths-unity-skipped'&&['UNITY_SHADOW_UNSAFE','UNITY_SHADOW_MOVE_FAILED'].includes(extra.error))launchNotice=extra.error;try{fs.mkdirSync(path.join(root,'logs'),{recursive:true});fs.appendFileSync(path.join(root,'logs','game-launch.log'),JSON.stringify({at:new Date().toISOString(),gameId:id,stage,...extra})+'\n');}catch{}};
  /* 2026-12-10 恶性 (Fate/stay night REMASTERED): an earlier switch to Japanese replaced the player's program or DLL (it then
     needed Steam). Those files go back before this start, and the game starts the program it had (services/patch-swap.cjs). */
  if(require('./patch-swap.cjs').replacedProgram(root,id)){
   if(playOnly)throw Error('PATCH_RECOVERY_REQUIRED');
   try{require('./game-language.cjs').select(db,id,'zh',undefined,root);if(require('./patch-swap.cjs').replacedProgram(root,id))throw Error('PATCH_RECOVERY_REQUIRED');}catch(error){trace('patch-program-restore-failed',{error:String(error?.message||error).slice(0,160)});throw error;}
   trace('patch-program-restored');return launch(db,id,runtime,windowsLaunch,{retried,redirected,launchToken,playOnly});
  }
  let componentGame, unityChild, preparedGeneration;
  let stage='launch-preflight',featureWatch=null,endStartHold=null,drmPlan=null;const launchBegan=Date.now();if(!retried)markLaunch(id,'prepare');
  let launcherRun=null,launchLease=null,textPath=null,ownerSteam=null,ownerPending=null,ownerAbort=null,ownerPreparation=null,ownerPublisher=null,ownerPublisherGrant=null;/* the DRM launcher this start runs (services/launcher-cleanup.cjs) */try{
  if(game.executable&&!fs.existsSync(game.executable)){
   /* on a network drive this administrator process does not see (core/mapped-drive.cjs). The network path starts the game; what the
      library keeps about it (scripts, progress) is found by the drive's path, so only a start without reading takes that way */
   const away=await require('../core/mapped-drive.cjs').finder()(game.executable);
   if(away){
    const reachable=disabled()&&await fs.promises.access(away.network).then(()=>true,()=>false);trace('mapped-drive-hidden',{drive:away.drive,reachable});
    if(!reachable)throw Object.assign(Error('NETWORK_DRIVE_HIDDEN'),{detail:away.drive});
    game.executable=away.network;
   }
  }
  if(!game.executable||!fs.existsSync(game.executable))throw Error('EXECUTABLE_MISSING');
  /* 2026-12-19 a file the program loads at start is gone (core/launcher-imports.cjs): say which one instead of starting a
     program Windows will stop at once (サノバウィッチ, patch4.xp3 moved aside by the Japanese restore: 0xC0000135) */
  {const lack=require('../core/launcher-imports.cjs').missing(game.executable);if(lack.length)throw Object.assign(Error(lack.some(x=>x.backup)?'LAUNCHER_FILE_IN_BACKUP':'LAUNCHER_FILE_MISSING'),{detail:lack.map(x=>x.file).join(',')});}
  const studyExe=!disabled()&&runtime?.launchChoice?.id===id&&runtime.launchChoice.languages?game.executable:'';
  const restoreStudy=studyExe&&require('../core/launch-script-transaction.cjs').hasJournal(path.dirname(studyExe));
  launchLease=require('./embedded-japanese-jobs.cjs').reserveLaunch(path.dirname(game.executable),launchToken,!disabled());
  stage='background-stop';trace('background-stop');await require('./background-games.cjs').foreground();trace('background-stopped');if(disabled()&&(!playOnly||!runtime?.setLaunchMode))await runtime?.stopReading?.();
  let original={};try{original=JSON.parse(game.original||'{}')||{};}catch{}const profile=original.library || {};let localeAdvice=true;const localeJapanese=()=>localeAdvice&&require('./locale-launch.cjs').mode(profile)==='japanese';
  /* 2026-12-08 a Switch game in yuzu (or a fork): the emulator starts it with -g <game file> (services/emulator-games.cjs) */
  const emulatorPlan=require('./emulator-games.cjs').launchPlan(game,profile);
  /* E-SteamOwned: a game Steam installed (appmanifest lists its folder) starts through Steam even when it was added by hand or by a folder scan (core/steam-owned.cjs) */
  const steamAppid=(()=>{try{return require('../core/steam-owned.cjs').launchAppid(game.executable,profile);}catch{return '';}})();if(steamAppid)trace('steam-owned',{appid:steamAppid,source:profile.source||''});
  const ownerEngine=require('../core/profiles/index.cjs').engineId(profile.engine),Owner=!disabled()&&process.env.MEGULIT_OWNER_TESTS==='1'&&process.env.MEGULIT_SIDE_BY_SIDE==='1'?require('../core/owner-tests.cjs'):null,privateSteamPolicy=Owner?.launchPolicy(root,game.executable,ownerEngine)==='private-steam',privatePublisherPolicy=Owner?.launchPolicy(root,game.executable,ownerEngine)==='publisher-launch',privateLaunchPolicy=privateSteamPolicy||privatePublisherPolicy;if(privateSteamPolicy&&!steamAppid)throw Error('OWNER_STEAM_APPID');
  if(privateLaunchPolicy){ownerAbort=new AbortController();ownerPending={async stop(){ownerAbort.abort();if(ownerPublisherGrant)Owner.revoke(ownerPublisherGrant);if(ownerPreparation)await ownerPreparation.catch(()=>{});}};runtime?.trackTextPath?.({session:ownerPending});}
  if(!disabled()&&require('./game-language.cjs').originalExecutable(db,id,root).blocked)throw Error('JAPANESE_EXECUTABLE_REQUIRED');
  /* E-DRM (user 2026-11-15, 死に逝く君、館に芽吹く憎悪): a DRM-wrapped program (SoftDenchi's SdWrap, DMM, DLsite) quits on
     its own when started directly. The record is corrected once to the engine program, and a crack / translation launcher
     beside it starts it (core/drm-wrap.cjs). The game's process and window stay the engine program's. */
  let launchVia='';
  /* a launch script the user chose (.bat/.cmd/.lnk, services/launch-script.cjs) starts the game, like a DRM launcher: the record,
     the process MeguLit waits for and binds, the hook and play time stay the game program's. A script that could not be read
     that far is started here once and the program that appears under it becomes the record's (never cmd.exe). */
  let scriptPlan=null,scriptStarted=null;
  if(!privateLaunchPolicy&&!windowsLaunch&&profile.launchScript){
   const LS=require('./launch-script.cjs');scriptPlan=LS.plan(profile.launchScript);if(!scriptPlan)throw Error('EXECUTABLE_MISSING');
   trace('launch-script',{script:path.basename(scriptPlan.script),executable:path.basename(scriptPlan.exe||''),...(scriptPlan.via?{via:scriptPlan.via}:{})});
   if(!scriptPlan.exe){
    const known=/\.exe$/i.test(game.executable)?game.executable:'';
    const lookup=known?()=>require('./game-process.cjs').gameProcesses(root,known).then(rows=>rows[0]).catch(()=>null):null;
    // Let the normal focus path handle an existing game before a dynamic script can start a second copy.
    if(lookup&&await lookup())scriptPlan.exe=known;
    else{
     stage='script-discover';markLaunch(id,'process-start');const {startProcess}=require('./game-readiness.cjs');
     // Discovery itself starts the process. Never switch under the discovered game.
     if(prepareScripts&&!retried&&!emulatorPlan)await prepareScripts(path.dirname(game.executable));
     scriptStarted=await LS.discover(scriptPlan,{start:(file,args,cwd)=>startProcess(file,args,cwd,'GAME_LAUNCH_FAILED'),trace,known,lookup});
     scriptPlan.exe=scriptStarted.exe;
    }
   }
   if(String(game.executable).toLowerCase()!==scriptPlan.exe.toLowerCase()){
    const dir=path.dirname(scriptPlan.exe);launchLease.extend(dir);game.executable=scriptPlan.exe;
    original.library={...profile,exe:scriptPlan.exe,dir,executableSignature:require('./library.cjs').signature(scriptPlan.exe)};
    db.prepare('UPDATE games SET executable=?,original=? WHERE id=?').run(scriptPlan.exe,JSON.stringify(original),id);
    Object.assign(profile,original.library);trace('launch-script-corrected',{executable:path.basename(scriptPlan.exe)});
    if(!disabled()&&require('./game-language.cjs').originalExecutable(db,id,root).blocked)throw Error('JAPANESE_EXECUTABLE_REQUIRED');}
   launchVia=scriptPlan.file;}
  if(privatePublisherPolicy){ownerPreparation=(async()=>{const token=await Owner.resolve(root,{exe:game.executable,engine:ownerEngine,signal:ownerAbort.signal});ownerPublisherGrant=token;if(ownerAbort.signal.aborted){if(token)Owner.revoke(token);throw Error('OWNER_PUBLISHER_CANCELLED');}const p=Owner.publisherLaunch(token,{exe:game.executable,engine:ownerEngine});if(!p)throw Error('OWNER_PUBLISHER_IDENTITY_UNVERIFIED');return p;})();ownerPublisher=await ownerPreparation;launchVia=ownerPublisher.launcher;}
  if(!privateLaunchPolicy&&!scriptPlan&&profile.drmKept!==true){let plan=null;try{plan=require('../core/drm-wrap.cjs').plan(game.executable,{allowTranslated:require('../core/library.cjs').isTranslated(path.dirname(game.executable))||profile.contentLanguage==='zh',source:steamAppid?'steam':profile.source,chosen:profile.executableChosen===true,savedDrm:profile.drm,savedLaunchVia:profile.launchVia});}catch(error){trace('drm-check-failed',{error:String(error?.message||error).slice(0,160)});}
   if(plan){drmPlan=plan;trace('drm-wrapped',{kind:plan.kind,wrapped:path.basename(plan.wrapped||''),executable:path.basename(plan.executable||''),launcher:path.basename(plan.launchVia||''),changed:plan.changed});
    if(plan.ignoredUpdaters?.length)trace('drm-updaters-ignored',{files:plan.ignoredUpdaters,restoredPreviousLauncher:plan.restoredFromUpdater===true});
    if(plan.changed&&plan.executable&&fs.existsSync(plan.executable)){
     const before=String(game.executable),same=before.toLowerCase()===plan.executable.toLowerCase(),record=profile.drm||{};
     if(!same||String(profile.launchVia||'')!==plan.launchVia||record.kind!==plan.kind){
      launchLease.extend(path.dirname(plan.executable));game.executable=plan.executable;
      original.library={...profile,exe:plan.executable,launchVia:plan.launchVia,drm:{kind:plan.kind,wrapped:plan.wrapped,from:record.from||before,at:Date.now()}};
      db.prepare('UPDATE games SET executable=?,original=? WHERE id=?').run(plan.executable,JSON.stringify(original),id);
      Object.assign(profile,original.library);trace('drm-corrected',{from:path.basename(before),executable:path.basename(plan.executable),launcher:path.basename(plan.launchVia||'')});}
     launchVia=plan.launchVia||'';}}}
  // Discovery can replace the launch script with the actual engine program.
  // Discard evidence for the earlier entry before the reader can bind.
  if(restoreStudy||studyExe&&studyExe!==game.executable)await require('./launch-options.cjs').refreshStudy(db,root,runtime,id);
  const elevation=require('./locale-launch.cjs').requiresAdministrator(game.executable);if(privateLaunchPolicy&&(elevation||windowsLaunch))throw Error(privatePublisherPolicy?'OWNER_PUBLISHER_ELEVATION_UNSUPPORTED':'OWNER_STEAM_ELEVATION_UNSUPPORTED');
  /* E370: a first launch with nothing saved here starts from a matching shared adaptation record (stream memory before the Hook starts, locale mode for this launch) */
  if(!disabled())try{const before=profile.localeMode,shared=require('./shared-adaptation.cjs');shared.importFor(root,{executable:game.executable,engine:profile.engine||'',library:profile,styleSync:runtime?.reader?.gal?.styleSync});if(profile.localeMode!==before){original.library=profile;db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(original),id);}}catch{}
  const canUseLanguageLauncher=!privateLaunchPolicy&&!steamAppid&&!launchVia;
  let wheelLaunch=canUseLanguageLauncher&&!elevation&&!windowsLaunch&&
   !disabled()?require('./fata-wheel.cjs').launchPlan(game.executable):null;
  if(wheelLaunch&&require('./locale-launch.cjs').requiresAdministrator(wheelLaunch.executable))wheelLaunch=null;
  const languageTarget=canUseLanguageLauncher&&!wheelLaunch
   ?require('./original-engines/krkr-lang.cjs').launchTarget(game.executable)?.executable:null;
  let gameProcessExe=canUseLanguageLauncher?require('./original-engines/krkr-lang.cjs').gameProgram(game.executable):game.executable;
  if(languageTarget){
   launchVia=game.executable;
   trace('language-launcher-target',{launcher:path.basename(launchVia),executable:path.basename(languageTarget)});
  }
  if(!privateLaunchPolicy)require('../core/game-handoff.cjs').forget(root,gameProcessExe);
  // Let the reader bind as soon as the game window appears, including after a language launcher hands off to the engine.
  if(!privateLaunchPolicy&&!playOnly){
   runtime?.prepareGame(gameProcessExe,{enter:true});
   preparedGeneration=runtime?.bindGeneration;
  }
  else preparedGeneration=runtime?.bindGeneration;
  const currentLaunch=()=>preparedGeneration===runtime?.bindGeneration;
  const followStart=({pid,exit,since})=>require('../core/game-handoff.cjs').follower({exe:game.executable,pid,exit,since,
    list:()=>require('./game-process.cjs').processList(root),query:exe=>gameProcesses(root,exe),skip:require('../core/steam-owned.cjs').notGame,trace,
    found:exe=>{gameProcessExe=exe;try{require('../core/game-handoff.cjs').remember(root,exe,game.executable);}catch(error){trace('handoff-not-kept',{error:error.message});}
     if(!playOnly&&currentLaunch()){runtime?.prepareGame(exe,{enter:true});preparedGeneration=runtime?.bindGeneration;}}});
  const bindReady=state=>{
   /* switching learning mode on while the game runs binds it (launch-options.cjs reconnect), however it was started */
   if(runtime&&!privateLaunchPolicy&&Number(state?.pid)>0)runtime.playing={id,executable:gameProcessExe,pid:Number(state.pid),started:state.started};
   if(playOnly||!currentLaunch())return;
   runtime?.prepareGame(gameProcessExe);
   preparedGeneration=runtime?.bindGeneration;
   runtime?.bindLaunched?.(state?.pid,state?.started);
  };
  /* E590 automatic Japanese: self-check an earlier automatic switch, then switch a localized build once */
  if(!privateLaunchPolicy&&!disabled()){
  const japaneseRestoreOptions=require('./japanese-restore-options.cjs').forExecutable(game.executable);
  try{const fix=require('../core/japanese-restore.cjs').repairNameColumns(path.dirname(game.executable),japaneseRestoreOptions);if(fix.repaired)trace('japanese-name-columns-repaired',fix);}catch(error){trace('japanese-restore-repair-failed',{error:error.message,detail:error.detail});throw error;}
  if(!retried&&!(runtime?.launchChoice?.id===id&&runtime.launchChoice.languages))require('./japanese-auto-run.cjs').beforeLaunch(root,id,path.dirname(game.executable),trace,japaneseRestoreOptions);
  /* Japanese restore tables written before 1.2.2 crash Siglus games on start: rewrite them before launching */
  try{const fix=require('../core/japanese-restore.cjs').repairShared(path.dirname(game.executable),japaneseRestoreOptions);if(fix.repaired||fix.skipped)trace('japanese-restore-repaired',fix);}catch(error){trace('japanese-restore-repair-failed',{error:String(error?.message||error).slice(0,200),detail:error.detail});if(error.message==='JAPANESE_REPAIR_BLOCKED')throw error;}
  /* E333 (user 2026-11-10, 女装山脈): a YU-RIS Chinese patch (update*.ypf) is still in place while the Japanese program is started: the game shows the Chinese text as garbage. Say so instead of launching. */
  {let plan=null;try{plan=require('../core/japanese-restore.cjs')._internal.yurisPlan(path.dirname(game.executable));}catch{}const exeName=path.basename(game.executable);if(plan?.updates?.length&&!/(cn\d|chs|汉化|中文)/i.test(exeName)&&require('../core/launcher-language.cjs').languageHint(exeName)!=='zh')throw Error('CHINESE_PATCH_ACTIVE');}
  /* 2026-11-12 (user: 沙耶の唄 opened a Windows DirectPlay install window that then wanted a restart) the game's own folder
     gets what it loads from DirectPlay, so no Windows window and no restart (core/directplay.cjs) */
  }
  stage='windows-features';markLaunch(id,'features');
  const gameDir=path.dirname(game.executable);
  if(!privateLaunchPolicy){let dp=null;try{dp=require('../core/directplay.cjs').prepare(gameDir,{root,exe:game.executable});if(dp.copied.length||dp.declined.length||dp.missing.length)trace('directplay',dp);}catch(error){trace('directplay-failed',{error:String(error?.message||error).slice(0,160)});}
   try{const configs=require('../core/windows-features.cjs').prepareDotnet(gameDir);if(configs.length)trace('dotnet-runtime-config',{files:configs});}catch(error){trace('dotnet-config-failed',{error:String(error?.message||error).slice(0,160)});}
   if(dp?.missing?.length){neededFeature.set(id,'DirectPlay');throw Object.assign(Error('DIRECTPLAY_REQUIRED'),{detail:dp.missing.join(',')});}}
  stage='process-check';markLaunch(id,'process-check');
  const {gameProcesses}=require('./game-process.cjs');
  const rgssPath=require('../core/profiles/index.cjs').engineId(profile.engine)==='rgss',existingRgss=rgssPath?require('../core/text-paths-rgss.cjs').existingShadow({exe:game.executable,shadowRoot:path.join(root,'data','rgss-shadow')}):null;let focusExe=gameProcessExe;
  /* every wait below: the game's own process means it is still starting, however long its window takes, until the player cancels */
  const cancelled=()=>runtime?.launchCancelled===true;
  const waitForVisibleGame=(query,options)=>require('./game-readiness.cjs').waitForVisibleGame(query,{alive:rows=>rows.length>0,cancelled,...options});
  const ready=options=>waitForVisibleGame(()=>gameProcesses(root,focusExe),options);
  /* 2026-12-24 a program made for Japanese Windows only stands at 「This Game is Japan Only」 with 日文区域 off as well: that copy is
     closed and the Japanese environment starts it, for this launch only */
  const japaneseStart=async(exe,refused,options={})=>{
   trace('locale-fallback',{reason:'japanese-windows-only',pid:refused.pid});stage='locale-start';
   const lib=runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs')),start=()=>lib.locale.launch(exe,{trace,playOnly:disabled(),cancelled,...options,replace:refused.pid});
   let result=await start();if(result.needLocaleEmulator){await lib.locale.ensure();result=await start();if(result.needLocaleEmulator)throw Error('LOCALE_EMULATOR_REQUIRED');}
   return {pid:result.gamePid,started:result.started,locale:'japanese'};
  };
  // Paths are passed as literal process arguments, never interpolated into a shell.
  /* If MeguLit cannot query processes here, launch anyway: a single-instance game handles a second start itself (v1.1.0). */
  let processQueryFailed=false,focused='absent';if(privateSteamPolicy){const running=await gameProcesses(root,game.executable);if(running.length)throw Error('RESTART_FROM_OWNER_TEST_ENTRY');}else if(!scriptStarted)try{focused=await require('./game-process.cjs').gameProcess(root,focusExe,{focus:true});}catch(error){if(error.message!=='PROCESS_QUERY_FAILED')throw error;processQueryFailed=true;trace('process-check-unavailable');}
  if(focused==='absent'&&!privateLaunchPolicy){
   /* a Unity game can have a copy in both places (#2601): the running one is looked for in each */
   let shadows=[existingRgss];
   if(!existingRgss){const U=require('../core/text-paths-unity.cjs');shadows=U.shadowRoots(root).map(base=>U.existingLegacyShadow(game.executable,base)).filter(Boolean);if(!shadows.length)shadows=require('../core/nw-link.cjs').existingShadows(game.executable,root);}
   for(const shadow of shadows){if(!shadow||focused!=='absent')continue;focused=await require('./game-process.cjs').gameProcess(root,shadow,{focus:true});if(focused==='focused'||focused==='running')focusExe=shadow;}
   /* the program on record ended after starting the game (core/game-handoff.cjs): that one is the running game */
   if(focused==='absent'&&!steamAppid)for(const program of require('../core/game-handoff.cjs').programsOf(root,game.executable)){
    focused=await require('./game-process.cjs').gameProcess(root,program,{focus:true});
    if(focused!=='absent'){focusExe=gameProcessExe=program;break;}
   }
  }
  /* an emulator already open on its list or on another game cannot be told to switch (no such command line); bringing it to
     the front would look like a start of this game, so say what to do instead */
  if((focused==='focused'||focused==='running')&&profile.emulator?.key&&!require('./emulator-games.cjs').sameGame(profile.emulator,require('./emulator-games.cjs').current(game.executable))){trace('emulator-running-other');throw Error('EMULATOR_RUNNING_OTHER');}
  if(focused==='focused'||focused==='running') {
    // An earlier instance that never showed (or lost) its window blocks single-instance games: say so (E215.2, user:
    // サノバウィッチ 'would not start' while a hidden copy from a Japanese-locale launch kept running).
    let readyState=null;try{const state=await ready({alive:rows=>require('./game-readiness.cjs').startingUp(rows)});readyState=state;trace('existing-window-ready',state);markLaunch(id,'ready');if(!disabled())try{require('../core/japanese-auto.cjs').launchResult(root,id,true);}catch{}}catch(error){trace('existing-window-not-ready',{error:error.message});throw error.message==='GAME_WINDOW_NOT_READY'?Object.assign(Error('GAME_RUNNING_HIDDEN'),{detail:path.basename(game.executable),pendingProcess:error.pendingProcess}):error;}
    db.prepare('UPDATE games SET last_launched_at=? WHERE id=?').run(Math.floor(Date.now()/1000),id);
    await require('./background-games.cjs').unmute(root,readyState?.pid);if(ownerPublisher){if(!Number.isSafeInteger(readyState?.pid)||readyState.pid<1||readyState.unverified)throw Error('OWNER_PUBLISHER_CHILD_UNCONFIRMED');if(ownerAbort.signal.aborted||!Owner.publisherLaunch(ownerPublisherGrant,{exe:game.executable,engine:ownerEngine}))throw Error('OWNER_PUBLISHER_IDENTITY_UNVERIFIED');}bindReady(readyState);return {action:focused,connected:false};
  }
  /* owner test entries (private Steam / publisher) keep the installed engine code */
  if (!processQueryFailed && focused === 'absent' && runtime && !privateLaunchPolicy && !disabled()) {
    componentGame = require('./adapt-components.cjs').start(root, gameProcessExe, profile.engine || game.engine, {
      resolveWork:() => require('./game-detail.cjs').workIdentity(root, game, original).vndbId
    });
  }
  if(emulatorPlan?.missing)throw Error('EMULATOR_GAME_FILE_UNKNOWN');if(emulatorPlan){require('./emulator-games.cjs').setCurrent(game.executable,emulatorPlan.identity);trace('emulator-game-file',{ext:path.extname(emulatorPlan.file).toLowerCase()});}
  if(prepareScripts&&!scriptStarted&&!retried&&!emulatorPlan)await prepareScripts(gameDir);
  /* a game that opens on its first line waits at its window for the hooks (core/start-hold.cjs) */
  if(focused==='absent'&&runtime&&!privateLaunchPolicy&&!scriptStarted&&!rgssPath&&!profile.emulator?.key&&!disabled())try{
   const StartHold=require('../core/start-hold.cjs'),held=await require('./self-check-live.cjs').launchProfile(root,gameProcessExe,{original,title:game.title,gameId:id});
   if(StartHold.wanted(held,gameProcessExe))endStartHold=await StartHold.arm({root,exes:[gameProcessExe,...require('../core/game-handoff.cjs').programsOf(root,game.executable)],trace});
  }catch(error){trace('start-hold-failed',{error:String(error?.message||error).slice(0,120)});}
  trace('launch-request',{windowsLaunch});markLaunch(id,'request');
  /* a Windows feature install window the game still opens is closed at once (the game goes on as if it was cancelled);
     DirectPlay is prepared while the game runs, anything else is remembered for this folder */
  if(!privateLaunchPolicy)featureWatch=require('../core/windows-features.cjs').watch(gameDir,{trace,onFeature:feature=>{if(/^directplay$/i.test(feature)){const dp=require('../core/directplay.cjs').prepare(gameDir,{root,exe:game.executable,all:true});trace('directplay',dp);}}});
  const prepareEnginePath=async()=>{if(disabled())return;try{let ownerTestGrant=null;try{const P=require('../core/profiles/index.cjs'),engine=P.engineId(profile.engine||game.engine||require('../core/library.cjs').engineOf(path.dirname(game.executable))?.name);ownerTestGrant=await require('../core/owner-tests.cjs').resolve(root,{exe:game.executable,engine});}catch{}let prefs={};try{prefs=JSON.parse(fs.readFileSync(path.join(root,'data','preferences.json'),'utf8'))||{};}catch{}textPath=await require('../core/text-paths-launch.cjs').prepare({root,exe:game.executable,profile,original,gameId:game.id,title:game.title,ownerTestGrant,unityPlugin:name=>require('./adapt-components.cjs').useNative(componentGame,'runtime/unity-text/'+name),enabled:prefs.ownTextOutput===true||(()=>{try{return JSON.parse(fs.readFileSync(path.join(root,'data','config','gal-preferences.json'),'utf8')).textRenderer==='compositor';}catch{return false;}})(),trace});}catch(error){textPath=null;trace('text-paths-failed',{error:String(error?.message||error).slice(0,160)});}};
  const processGone=pid=>require('./process-gone.cjs').watchGone(pid,{list:()=>require('./game-process.cjs').processList(root)});
  /* gone() gives the game's exit code once it has ended, null while it runs */
  const joinEnginePath=gone=>{try{const tp=require('../core/text-paths-launch.cjs');const join=(n=0)=>{if(!currentLaunch()||disabled()){textPath.session.stop();return;}const hook=runtime?.reader?.gal?.hooks;if(hook){if(textPath.path==='web')textPath.owner=state;tp.attach(textPath,hook);return;}if(n<20)setTimeout(()=>join(n+1),1500).unref?.();};join();textPath.connect().catch(()=>{});
    const exitWatch=setInterval(()=>{const code=gone();if(code!==null){clearInterval(exitWatch);try{textPath.session.exited(code);Promise.resolve(textPath.session.stop()).then(()=>runtime?.forgetTextPath?.(textPath.session),()=>{});}catch{}}},2000);exitWatch.unref?.();}catch(error){trace('text-paths-attach-failed',{error:String(error?.message||error).slice(0,160)});}};
  if(rgssPath&&!launchVia&&!elevation&&!windowsLaunch){await prepareEnginePath();if(componentGame)require('./adapt-components.cjs').bindAlias(textPath?.exe,componentGame);}
  let state;
  // "Japanese system environment": non-Unicode Japanese games (WA2) show their own dialogs garbled under a Chinese locale.
  /* The scan's recommendation is followed when the locale helper is there or can be set up now. Only the user's own choice stops a
     launch over a missing helper: a scanned game started without it before, and many run fine that way. */
  if(!profile.localeMode&&localeJapanese()&&require('../core/locale-emulator.cjs').x86(wheelLaunch?.executable||game.executable)){
   try{await (runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs'))).locale.ensure();}
   catch(error){localeAdvice=false;trace('locale-advice-unavailable',{error:String(error?.message||error).slice(0,80)});}
  }
  if(wheelLaunch&&localeJapanese()&&require('../core/locale-emulator.cjs').x86(wheelLaunch.executable)){
   stage='locale-start';
   const lib=runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));
   const options={trace,args:wheelLaunch.args,cancelled};
   let result=await lib.locale.launch(wheelLaunch.executable,options);
   if(result.needLocaleEmulator){await lib.locale.ensure();result=await lib.locale.launch(wheelLaunch.executable,options);if(result.needLocaleEmulator)throw Error('LOCALE_EMULATOR_REQUIRED');}
   state={pid:result.gamePid,started:result.started,locale:'japanese'};
   trace('language-launcher-window-wheel',{executable:path.basename(wheelLaunch.executable),pid:state.pid,locale:state.locale});
  }else if(wheelLaunch){
   stage='process-start';markLaunch(id,'process-start');
   const {startProcess}=require('./game-readiness.cjs');
   const child=await startProcess(wheelLaunch.executable,wheelLaunch.args,path.dirname(wheelLaunch.executable),'GAME_LAUNCH_FAILED');
   trace('language-launcher-window-wheel',{executable:path.basename(wheelLaunch.executable),pid:child.pid});markLaunch(id,'started');
   stage='window-wait';markLaunch(id,'window-wait');
   state=await waitForVisibleGame(()=>gameProcesses(root,gameProcessExe),{
    helper:true,helperError:'GAME_LAUNCH_FAILED',exit:()=>child.exit,trace
   });
  }else if(launchVia&&!windowsLaunch){
   /* E-DRM: the launcher may first show its own banner (live test: 打开游戏.exe 「Made By 2DJGAME」 waits for OK), so the
      engine program's window is waited for up to 90 s; the launcher's own windows never count as the game. */
   stage='launcher-start';markLaunch(id,'process-start');
   if(ownerPublisher){
    if(ownerAbort.signal.aborted||!Owner.publisherLaunch(ownerPublisherGrant,{exe:game.executable,engine:ownerEngine}))throw Error('OWNER_PUBLISHER_IDENTITY_UNVERIFIED');
    if(require('./locale-launch.cjs').requiresAdministrator(launchVia))throw Error('OWNER_PUBLISHER_ELEVATION_UNSUPPORTED');
   }else if(!languageTarget&&!scriptPlan){
    const list=exe=>gameProcesses(root,exe);
    await require('./launcher-cleanup.cjs').endHidden({launchVia,gameExe:gameProcessExe,list,trace});
    launcherRun={launchVia,since:Date.now()};
   }
   const {startProcess}=require('./game-readiness.cjs');
   let child={exit:null};
   const LE=require('../core/locale-emulator.cjs');
   if(scriptStarted)child=scriptStarted.child;
   /* 日文区域 with a launch script: Locale Emulator does not reach the programs cmd.exe starts (tested: the game a script started
      under LEProc still ran in code page 936), so the game program itself starts in the Japanese environment, with the
      arguments and variables the script gives it */
   else if(scriptPlan&&localeJapanese()&&!steamAppid&&LE.x86(game.executable)&&!LE.steamApi(game.executable)){
    stage='locale-start';const lib=runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));
    const options={trace,args:scriptPlan.args,env:{...process.env,...scriptPlan.env},playOnly:disabled(),cancelled};
    trace('launch-script-locale',{executable:path.basename(game.executable),args:scriptPlan.args.length,variables:Object.keys(scriptPlan.env).length,skipped:scriptPlan.skipped||0});
    let result=await lib.locale.launch(game.executable,options);
    if(result.needLocaleEmulator){await lib.locale.ensure();result=await lib.locale.launch(game.executable,options);if(result.needLocaleEmulator)throw Error('LOCALE_EMULATOR_REQUIRED');}
   }
   else if(localeJapanese()&&require('../core/locale-emulator.cjs').x86(launchVia)){
    const lib=runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));
    try{const result=await lib.locale.launch(launchVia,{trace,alsoExe:gameProcessExe,playOnly:disabled(),cancelled});if(result.needLocaleEmulator){await lib.locale.ensure();const retry=await lib.locale.launch(launchVia,{trace,alsoExe:gameProcessExe,playOnly:disabled(),cancelled});if(ownerPublisher&&retry.needLocaleEmulator)throw Error('LOCALE_EMULATOR_REQUIRED');}}catch(error){if(ownerPublisher)throw error;trace('launcher-locale-wait',{error:error.message});}
   }else if(require('./locale-launch.cjs').requiresAdministrator(launchVia))await require('./game-process.cjs').shellOpen(root,launchVia);
   else child=scriptPlan?await startProcess(launchVia,scriptPlan.fileArgs,scriptPlan.fileCwd,'GAME_LAUNCH_FAILED'):await startProcess(launchVia,[],path.dirname(launchVia),'GAME_LAUNCH_FAILED');
   trace('launcher-started',{launcher:path.basename(launchVia),pid:child.pid});markLaunch(id,'started');
   stage='window-wait';markLaunch(id,'window-wait');
   /* a script's own exit code says nothing about the game (its last command's errorlevel): only the game's window counts */
   state=await waitForVisibleGame(()=>gameProcesses(root,gameProcessExe),{
    helper:true,helperError:'GAME_LAUNCH_FAILED',exit:()=>scriptPlan?null:child.exit,trace,
    ...(languageTarget?{}:{attempts:360,timeout:90000})
   });
  }else if(!windowsLaunch&&localeJapanese()&&!steamAppid&&require('../core/locale-emulator.cjs').x86(game.executable)&&!(require('../core/locale-emulator.cjs').steamApi(game.executable)&&(trace('locale-skipped-steam',{}),true))){
   stage='locale-start';const lib=runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));
   /* 2026-12-23 a program that asks for administrator rights (RealLive ships <exe>.manifest) starts in the Japanese environment too: the
      Windows start below carries no locale, and the game stopped at 「This Game is Japan Only」. LEProc passes MeguLit's rights on, and
      asks Windows itself when MeguLit has none. */
   /* a web game's page is read through its debugging port, whichever way the program is started */
   if(!rgssPath&&!privateLaunchPolicy&&require('../core/text-paths-web.cjs').chromiumShell(game.executable)){await prepareEnginePath();if(textPath){runtime?.trackTextPath?.(textPath);if(disabled()){await textPath.session.stop();textPath=null;}}}
   const localeExe=['rgss','web'].includes(textPath?.path)?textPath.exe:game.executable,options={trace,playOnly:disabled(),cancelled,args:textPath?.path==='web'?textPath.args:[],follow:textPath?null:followStart};let result=await lib.locale.launch(localeExe,options);
   if(result.needLocaleEmulator){trace('locale-emulator-install',{});await lib.locale.ensure();result=await lib.locale.launch(localeExe,options);if(result.needLocaleEmulator)throw Error('LOCALE_EMULATOR_REQUIRED');}
   state={pid:result.gamePid,started:result.started,locale:'japanese'};
   if(textPath?.path==='web')joinEnginePath(processGone(state.pid));
  }else if(elevation||windowsLaunch){
   stage='windows-launch';
   await require('./game-process.cjs').shellOpen(root,game.executable);
   stage='window-wait';
   try{state=await ready({japaneseOnly:!steamAppid&&!privateLaunchPolicy});}
   catch(error){if(error.message!=='GAME_JAPANESE_ONLY')throw error;state=await japaneseStart(game.executable,error.refused);}
  }else{
   stage='process-start';markLaunch(id,'process-start');
   const steamApp=!!steamAppid;
   /* 2026-11-13 (user: STEINS;GATE from MeguLit first pops Steam's launcher): an app with several Steam launch options
      (game + Launcher.exe config tool) makes steam://rungameid show a chooser, and Steam then ran Launcher.exe. When the
      install folder holds such a companion launcher, the recorded program is started directly with SteamAppId set, so
      steam_api accepts it without a restart through Steam (Steam itself still has to be running). Generic, any engine. */
   /* Live test 2026-11-13: STEINS;GATE's Game.exe refuses a bare start (「ランチャーから起動してください」); its launcher runs
      "Game.exe mages_sgate". So the companion launcher is read for the command line it gives the game; only when one is
      found is the game started directly with those arguments, otherwise the Steam path is kept as before. */
   const companionArgs=steamApp&&!/^(launcher|config)/i.test(path.basename(game.executable))?require('./steam-companion.cjs').launchArgs(game.executable):null;
   const companion=!!companionArgs;
   /* Text architecture ③ (core/text-paths-launch.cjs, owner switch preferences.ownTextOutput): a web or Unity engine path may start
      the game with Chromium debugging switches or from MeguLit's shadow folder (Steam app id in the environment, never a restart
      through Steam). Anything failing here leaves the launch exactly as before. */
   if(!privateLaunchPolicy&&!rgssPath)await prepareEnginePath();
   if(componentGame?.snapshot&&textPath?.path==='unity')textPath.session.onStartupFailure=()=>componentGame.finish('plugin-start');
   /* ①/③ with 文字显示 = compositor: a Steam game is started directly (SteamAppId; shadow + steam_appid.txt when the folder
      has none, core/text-paths-launch.cjs steamDirect) so MeguLitLaunch can load the glyph dots and the dot font before
      its first glyph. Anything failing keeps the steam:// launch. */
   /* 2026-11-15 (user: 石头门启动失败, Steam then asked to confirm 'mages_sgate'): a companion start with SteamAppId alone can still
      make steam_api call SteamAPI_RestartAppIfNecessary (exit 53), and Steam restarts it as steam://run/<id>//<args>, which always
      asks the user to confirm the arguments. The shadow folder with steam_appid.txt stops the restart, so companion starts use it too. */
   /* 2026-11-21 (群友: BALDR SKY Steam 版打不开) a part of the work in a subfolder (Dive1\BaldrSky.exe, same name as the install
      root's BaldrSky.exe): Steam's only launch option starts the root program, never the part, so steam:// started the other
      game and the launch waited for a window that never came. A part is started directly from the install root (its folder
      has neither steam_api.dll nor the shared archives), through the shadow with steam_appid.txt like a companion start. */
   if(textPath){runtime?.trackTextPath?.(textPath);if(disabled()){await textPath.session.stop();textPath=null;}}
   const part=steamApp&&!textPath?require('../core/steam-owned.cjs').partOf(game.executable):null;if(part)trace('steam-part',{folder:part.folder});
   if(privateSteamPolicy){ownerPreparation=(async()=>{const token=await Owner.resolve(root,{exe:game.executable,engine:ownerEngine,signal:ownerAbort.signal});if(ownerAbort.signal.aborted){if(token)Owner.revoke(token);throw Error('OWNER_STEAM_CANCELLED');}return require('../core/owner-steam-direct.cjs').prepare({root,exe:game.executable,engine:ownerEngine,appid:steamAppid,token,signal:ownerAbort.signal,trace});})();ownerSteam=await ownerPreparation;runtime?.forgetTextPath?.(ownerPending);runtime?.trackTextPath?.(ownerSteam);}
   let steamDirect=null;if(steamApp&&!textPath&&(companion||part||!disabled()&&require('../core/glyph-dots.cjs').wanted(root))){if(!ownerSteam){try{steamDirect=require('../core/text-paths-launch.cjs').steamDirect({exe:game.executable,appid:steamAppid,base:part?part.root:null,trace});}catch(error){steamDirect=null;trace('steam-direct-failed',{error:String(error?.message||error).slice(0,160)});}}}
   if(ownerSteam)steamDirect=ownerSteam;
   const steam=steamApp&&!companion&&!textPath&&!steamDirect;
   const launchExe=steamDirect?steamDirect.exe:game.executable;
   if(componentGame)require('./adapt-components.cjs').bindAlias(textPath?.exe||steamDirect?.exe,componentGame);
   const {startProcess}=require('./game-readiness.cjs');
   const directEnv=steamDirect?{...process.env,...steamDirect.env}:companion?{...process.env,SteamAppId:String(steamAppid),SteamGameId:String(steamAppid),SteamOverlayGameId:String(steamAppid)}:null;
   /* Text architecture ①: with 文字显示 = compositor a direct start goes through MeguLitLaunch<bit>.exe, so the glyph dots are in place before the game's first glyph (core/glyph-dots.cjs); Steam keeps the late attach */
   const early=disabled()||steam||textPath?null:require('../core/glyph-dots.cjs').earlyStart(root,launchExe,companion?companionArgs:emulatorPlan?.args||[],require('../core/locale-emulator.cjs').x86(game.executable),directEnv||process.env);
   if(early)trace('glyph-dots-early',{launcher:path.basename(early.file),font:early.env.MEGULIT_GLYPH_FONT||''});
   /* ③ dot font at the source (native/fontdot): with the early launcher, MeguLitFontDot<bit>.dll is loaded right after
      MeguLitFont while the game is still suspended (core/text-paths-launch.cjs fontDot: compositor mode, binaries, crash canary) */
   const fontDot=early&&!textPath?require('../core/text-paths-launch.cjs').fontDot(root,game.executable,early,trace):null;
   const spawnedAt=Date.now();
   /* as administrator the desktop's Explorer hands the address to Steam (core/explorer.cjs): no process of ours to watch */
   let throughDesktop=false;
   if(steam){const explorer=require('../core/explorer.cjs');throughDesktop=await explorer.elevated();if(throughDesktop)await explorer.steam(explorer.steamGame(steamAppid));}
   const child=throughDesktop?{exit:null}:textPath?await startProcess(textPath.exe,[...(companionArgs||[]),...textPath.args],textPath.cwd,'GAME_LAUNCH_FAILED',undefined,{...process.env,...textPath.env}):await startProcess(early?early.file:steam?'explorer.exe':launchExe,early?early.args:steam?['steam://rungameid/'+steamAppid]:companion?companionArgs:emulatorPlan?.args||[],steamDirect?steamDirect.cwd:path.dirname(game.executable),'GAME_LAUNCH_FAILED',undefined,early?early.env:directEnv);

   textPath?.session.formStarted?.(child);
   if(componentGame?.snapshot&&textPath?.path==='unity')unityChild=child;
   trace('launch-process-started',{pid:child.pid,steam,steamDirect:companion||!!steamDirect||undefined});markLaunch(id,'started');
   stage='window-wait';markLaunch(id,'window-wait');
   /* Steam may start another program in the install folder than the one on record (Summer Pockets: the library has
      SummerPocketsRB.exe, Steam runs SiglusEngine_Steam.exe; user 2026-11-09: the game was up and MeguLit said the launch
      failed). For Steam launches a game process from any program in that folder counts. */
   /* 2026-11-21 (BALDR SKY Steam) the whole install tree, not only the record's folder: the root program and the parts in its
      subfolders, also for direct starts, since steam_api's restart (exit 53) runs Steam's own launch option
      (core/steam-owned.cjs installPrograms; it replaces the same-folder list, which it contains). */
   const siblings=steamApp&&!textPath?(()=>{try{return require('../core/steam-owned.cjs').installPrograms(game.executable);}catch{return [];}})():[];
   /* a direct start whose program ends with code 0 and no window after starting another one in its folder: that one is the game
      (core/game-handoff.cjs). The reader waits for it from here on; the library entry stays the program on record. */
   const followed=steamApp||textPath?null:followStart({pid:child.pid,exit:()=>child.exit,since:spawnedAt});
   const anyProcess=async()=>{if(ownerSteam)return gameProcesses(root,ownerSteam.exe);const own=await gameProcesses(root,game.executable);if(!own.length&&textPath&&textPath.exe!==game.executable){const shadow=await gameProcesses(root,textPath.exe).catch(()=>[]);if(shadow.length){if(textPath.observeProcess){const p=shadow.find(p=>p.pid===child.pid);if(p)textPath.observeProcess(p);}return shadow;}}if(!own.length&&steamDirect?.shadow){const shadow=await gameProcesses(root,steamDirect.exe).catch(()=>[]);if(shadow.length)return shadow;}if(followed)return followed(own);if(own.length||!siblings.length)return own;for(const exe of siblings){const found=await gameProcesses(root,exe).catch(()=>[]);if(found.length){trace('steam-runs-other-program',{exe:path.basename(exe)});return found;}}return own;};
   /* E303: Steam may prepare a first start (cloud sync, install scripts) for longer than 15 s; wait up to 45 s for its window. */
   const startedAt=Date.now();
   const checkHelperHandoff=!!early&&!steamApp&&require('./locale-launch.cjs').josouOriginal(game.executable);
   try{state=await waitForVisibleGame(anyProcess,{helper:steam||!!early,own:steam||early?0:child.pid,indirect:steam,checkHelperHandoff,japaneseOnly:!steamApp&&!textPath&&!emulatorPlan,helperError:'GAME_LAUNCH_FAILED',exit:()=>child.exit,trace,alive:rows=>rows.length>0||!!early&&!child.exit,...(steam?{attempts:180,timeout:45000}:textPath?{attempts:720,timeout:180000}:require('./emulator-games.cjs').emulatorOf(game.executable)?{attempts:240,timeout:60000}:{})});}/* an emulator opens its window after loading its game list or the game *//* ③ shadow start: BepInEx (IL2CPP) builds its interop assemblies on the first start, minutes before the game window */
   catch(error){
    if(error.message==='LAUNCH_CANCELLED')throw error;
    if(error.message==='GAME_JAPANESE_ONLY')state=await japaneseStart(game.executable,error.refused,{follow:followStart});else{
    if(textPath?.session.form&&child.exit){textPath.session.exited(child.exit.code??-1);await textPath.session.stop();}
    if(ownerSteam)throw Object.assign(Error('RESTART_FROM_OWNER_TEST_ENTRY'),{detail:error.code||error.message});
    /* E333 (user 2026-11-10, 女装山脈 with 以日文系统环境启动 off): many Japanese x86 games quit at once, without a window,
       under a Chinese system locale. A quit within 3 s is retried once in the Japanese environment (this launch only). */
    /* 2026-11-15 (石头门): exit 53 is steam_api handing the start to Steam (SteamAPI_RestartAppIfNecessary), not a failed
       start. No Japanese-environment retry (it would quit the same way and queue a second Steam start); wait for the
       game Steam starts instead, and when Steam is waiting for the user (confirm launch arguments), say so. */
    const restart=require('./steam-restart.cjs');
    if(error.message==='GAME_PROCESS_EXITED'&&steamApp&&restart.restarted(child.exit)){
     trace('steam-restart',{code:child.exit.code});stage='steam-restart-wait';
     try{state=await waitForVisibleGame(anyProcess,{helper:true,indirect:true,exit:()=>null,trace,attempts:480,timeout:120000});}
     catch(waitError){if(waitError.message==='LAUNCH_CANCELLED')throw waitError;let waiting='';try{waiting=restart.pendingPrompt(await require('../core/library.cjs').findSteam(),steamAppid,startedAt);}catch{}
      trace('steam-restart-timeout',{waiting});if(waiting==='ShowGameArgs')throw Object.assign(Error('STEAM_CONFIRM_ARGS'),{detail:waiting});if(waiting)throw Object.assign(Error('STEAM_WAITING_USER'),{detail:waiting});throw waitError;}
    }else if(steam&&error.message==='GAME_WINDOW_NOT_READY'&&(await require('../core/steam-owned.cjs').launchersRunning(game.executable,exe=>gameProcesses(root,exe))).length){
     /* E-SteamOwned (CHAOS;CHILD live 2026-11-20): Steam starts the folder's own launcher first and the game only after the user clicks Start in it. While that launcher runs this is no failure: wait for the game (10 min), end when the launcher closes without it. */
     const owned=require('../core/steam-owned.cjs');let gone=false;const poll=setInterval(()=>{owned.launchersRunning(game.executable,exe=>gameProcesses(root,exe)).then(l=>{if(!l.length)gone=true;}).catch(()=>{});},2000);
     trace('steam-launcher-wait',{});stage='steam-launcher-wait';markLaunch(id,'window-wait');
     try{state=await waitForVisibleGame(anyProcess,{helper:false,indirect:true,exit:()=>gone?{code:0,signal:null}:null,trace,attempts:2400,timeout:600000});}
     catch(waitError){if(waitError.message==='LAUNCH_CANCELLED')throw waitError;throw Object.assign(Error('STEAM_LAUNCHER_START'),{detail:waitError.message});}finally{clearInterval(poll);}    }else{
    const LE=require('../core/locale-emulator.cjs'),fallbackExe=['rgss','web'].includes(textPath?.path)?textPath.exe:game.executable;
    if(error.message!=='GAME_PROCESS_EXITED'||followed?.followed()||steam||elevation||windowsLaunch||((error.exitedAt??error.absenceStartedAt??Date.now())-startedAt>6000/* its own 3 s and the hold at the start (native/fontprobe/StartHold.h) */&&error.detail!=='HELPER_FINISHED_WITHOUT_GAME')||!LE.x86(fallbackExe)||LE.steamApi(fallbackExe))throw error;
    const lib=runtime?.library?.()||new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));
    trace('locale-fallback',error.detail?{reason:error.detail}:{});stage='locale-start';const result=await lib.locale.launch(fallbackExe,{trace,playOnly:disabled(),cancelled,args:textPath?.path==='web'?textPath.args:[],follow:textPath?null:followStart});if(result.needLocaleEmulator)throw error;
    state={pid:result.gamePid,started:result.started,locale:'japanese'};
    }}
   }
   if(ownerSteam)await ownerSteam.confirm(state?.pid);
   /* ③ dot font: the game must live 20 s with it, or the crash canary turns it off for this game */
   if(fontDot)fontDot.watch(state?.pid);
   /* ③ the engine path joins the hook reader once the game is up; its exit code goes to the crash canary */
   if(textPath&&textPath.path!=='rgss')joinEnginePath(state?.locale==='japanese'?processGone(state.pid):()=>child.exit?child.exit.code??-1:null);
  }
  if(textPath?.path==='rgss'){runtime?.trackTextPath?.(textPath);const tp=require('../core/text-paths-launch.cjs');const join=(n=0)=>{if(textPath.session.stopped)return;if(!currentLaunch()||disabled()){textPath.session.stop();return;}const hook=runtime?.reader?.gal?.hooks;if(hook){tp.attach(textPath,hook);return;}if(n<20)setTimeout(()=>join(n+1),1500).unref?.();};textPath.session.watch(state?.pid);join();}
  if(ownerPublisher&&(!Number.isSafeInteger(state?.pid)||state.pid<1||state.unverified))throw Error('OWNER_PUBLISHER_CHILD_UNCONFIRMED');
  await require('./background-games.cjs').unmute(root,state?.pid);trace('new-window-ready',state);markLaunch(id,'ready');if(!disabled())try{require('../core/japanese-auto.cjs').launchResult(root,id,true);}catch{}
  if(ownerSteam?.session.stopped||ownerAbort?.signal.aborted)throw Error('RESTART_FROM_OWNER_TEST_ENTRY');
  if(ownerPublisher&&!Owner.publisherLaunch(ownerPublisherGrant,{exe:game.executable,engine:ownerEngine}))throw Error('OWNER_PUBLISHER_IDENTITY_UNVERIFIED');
  /* a settings window may start the game after this */
  if(endStartHold)setTimeout(endStartHold,30000).unref?.();
  if(featureWatch){const watch=featureWatch;featureWatch=null;setTimeout(()=>watch.stop(),30000).unref?.();}
  db.prepare('UPDATE games SET last_launched_at=? WHERE id=?').run(Math.floor(Date.now()/1000),id);
  /* #2601: the game started without its Unity plugin (UNITY_SHADOW_UNSAFE, web/launch-feedback.js) */
  bindReady(state);return {action:'launched',connected:false,...(launchNotice?{notice:launchNotice}:{}),...(Number.isSafeInteger(state?.pid)&&state.pid>0?{pid:state.pid}:{})/* its window goes in front (desktop/src/game_front.rs) */};
  }catch(error){if(unityChild?.exit&&unityChild.exit.code!==0&&!textPath.session.pluginResponded&&error.message==='GAME_PROCESS_EXITED')textPath.session.onStartupFailure?.();if(componentGame)require('./adapt-components.cjs').end(componentGame);if(ownerPending){await ownerPending.stop();runtime?.forgetTextPath?.(ownerPending);}if(ownerSteam){await ownerSteam.session.stop();runtime?.forgetTextPath?.(ownerSteam.session);}if(textPath?.path==='rgss')textPath.session.stop();if(launcherRun)try{await require('./launcher-cleanup.cjs').endHidden({...launcherRun,gameExe:game.executable,list:exe=>require('./game-process.cjs').gameProcesses(root,exe),trace});}catch{}
   // A slow window can bind later through the existing exact-image watcher.
   // Only cancel our own request, and only if that game is no longer pending.
   if(!playOnly&&preparedGeneration===runtime?.bindGeneration){
    if(error.pendingProcess)trace('awaiting-game-window',{pid:error.pendingProcess.pid,started:error.pendingProcess.started});
    else try{runtime?.reader?.gal?.send({type:'enterGame',cancel:true});}catch{}
   }
   /* a game that quit after asking Windows for a feature: DirectPlay is placed now, so try once more; anything else is
      offered as an install (no restart) */
   endStartHold?.();
   if(featureWatch){featureWatch.stop();const asked=featureWatch.found;featureWatch=null;
    if(asked.length&&['GAME_PROCESS_EXITED','GAME_WINDOW_NOT_READY','GAME_LAUNCH_FAILED'].includes(error.message)){
     const feature=asked[0];trace('windows-feature-needed',{feature,retried});
     if(/^directplay$/i.test(feature)&&!retried){const dp=require('../core/directplay.cjs').prepare(path.dirname(game.executable),{root,exe:game.executable,all:true});if(!dp.missing.length)return await launch(db,id,runtime,windowsLaunch,{retried:true,launchToken:launchLease?.token,playOnly});}
     neededFeature.set(id,feature);error=Object.assign(Error(/^directplay$/i.test(feature)?'DIRECTPLAY_REQUIRED':'WINDOWS_FEATURE_REQUIRED'),{detail:feature});}}
   if(error.message==='LAUNCH_CANCELLED'){trace('launch-cancelled',{phase:stage});launchProgress.delete(id);throw error;}
   /* E299: a boxed release whose protection plug-in wants the original DVD quits on start; say so (disc-check.cjs). */
   if(['GAME_PROCESS_EXITED','GAME_WINDOW_NOT_READY'].includes(error.message)&&game.executable&&require('./disc-check.cjs').discProtected(path.dirname(game.executable)))error=Object.assign(Error('GAME_DISC_REQUIRED'),{detail:error.message});
   /* E-DRM: say which program needs which licence check and what was or can be used instead (launch_hint has the words) */
   if(drmPlan&&['GAME_PROCESS_EXITED','GAME_WINDOW_NOT_READY','GAME_LAUNCH_FAILED'].includes(error.message)){const code=require('../core/drm-wrap.cjs').failure(drmPlan);if(code)error=Object.assign(Error(code),{detail:error.message});}
   trace('launch-failed',{phase:stage,error:error.message,detail:error.detail||error.code});markLaunch(id,'failed',{state:'failed',error:error.message});
   /* Yui: the launch failure, the step it stopped at and the time since the launch began (services/yui.cjs) */
   try{const Yui=require('./yui.cjs');let engine='';try{engine=String(JSON.parse(game.library||'{}').engine||'');}catch{}Yui.record(root,{type:Yui.launchFault(error.message),previous:'launch-'+String(stage).replace(/^launch-/,''),ms:Date.now()-launchBegan,reasonCode:error.message,stage,rawError:error.detail||error.code||'',game:{title:game.title,engine}});}catch{}if(!disabled())try{require('../core/japanese-auto.cjs').launchResult(root,id,false);}catch{}throw error;}finally{launchLease?.release();}
}
function deleteWord(db,id) {
  const word=db.prepare('SELECT * FROM vocabulary WHERE id=?').get(id);
  if(!word)throw Error('WORD_NOT_FOUND');
  const examples=db.prepare('SELECT * FROM examples WHERE word_id=?').all(id);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT INTO word_trash(word_id,deleted_at,snapshot) VALUES (?,?,?)').run(id,Math.floor(Date.now()/1000),JSON.stringify({word,examples}));
    db.prepare('DELETE FROM examples WHERE word_id=?').run(id);
    db.prepare('DELETE FROM vocabulary WHERE id=?').run(id);
    db.exec('DELETE FROM word_trash WHERE id NOT IN (SELECT id FROM word_trash ORDER BY deleted_at DESC,id DESC LIMIT 30)');
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  return {deleted:id};
}
// E280: after a Japanese import (or its undo) the game starts from the Japanese program (or the translated one again).
function importedExecutable(db,id,file,language){
  if(language==='ja'){require('./game-language.cjs').originalExecutable(db,id,root,'select',file);}
  const row=db.prepare('SELECT original FROM games WHERE id=?').get(id),original=JSON.parse(row?.original||'{}'),lib=original.library||{};
  /* #376 a Steam folder (steam_api beside the program) keeps its start mode; undo puts back the mode the restore replaced */
  const LE=require('../core/locale-emulator.cjs');
  if(language==='ja'){
    if(!lib.localeUserSet){const next=LE.x86(file)&&!LE.steamApi(file)?'japanese':lib.localeMode||'off';original.library={...lib,localeMode:next,...(next!==(lib.localeMode||'')&&lib.localeBeforeJapanese===undefined?{localeBeforeJapanese:lib.localeMode||''}:{})};}
  }else{original.library={...lib,exe:file,contentLanguage:'zh',originalExecutableVerified:false};if(lib.localeBeforeJapanese!==undefined){original.library.localeMode=lib.localeBeforeJapanese;delete original.library.localeBeforeJapanese;}db.prepare('UPDATE games SET executable=? WHERE id=?').run(file,id);}
  db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(original),id);
}
function scriptSettings(){return new(require('./settings.cjs').Settings)(root);}
function scriptActivity({hasPairs,embedded=false,perGame=false,japaneseOnly=false}){
 const prefs=scriptSettings().read('translation');
 const enabled=prefs.scriptTranslation!==false,english=prefs.learnerLanguage==='en';
 return {hasPairs,enabled,english,embedded,...(perGame?{perGame:true}:{}),...(japaneseOnly&&!hasPairs?{japaneseOnly:true}:{}),active:hasPairs&&(enabled||perGame)&&!english};
}
function enableRestoredTranslation(pairing,runtime){
 try{
  if(pairing.hasPairs&&!scriptActivity(pairing).enabled)scriptSettings().setScriptTranslation(true);
  return scriptActivity(pairing).active;
 }finally{runtime?.reader?.refreshTextSource?.();}
}
async function pairRestoredTranslation(id,runtime){
 const worker=require('./text-source-worker.cjs');
 try{
  if(!(await worker.run(root,'localPairs',[id])).hasPairs)await worker.run(root,'autoPatch',[id,{force:true,drives:false}],{cachedOnly:true});
  return enableRestoredTranslation(await worker.run(root,'localPairs',[id]),runtime);
 }catch{return false;}
}
function restoreWord(db,id) {
  const entry=db.prepare('SELECT * FROM word_trash WHERE id=?').get(id);
  if(!entry)throw Error('WORD_NOT_FOUND');
  const snapshot=JSON.parse(entry.snapshot);
  // Native Final snapshots use canonical fields; legacy trash remains preserved
  // until its fuller word/tag/review snapshot adapter is migrated.
  if(!snapshot.word?.original)throw Error('LEGACY_TRASH_ADAPTER_PENDING');
  const w=snapshot.word;let wordId=w.id;
  db.exec('BEGIN IMMEDIATE');
  try {
    /* Saved again since: the word in the list stays and gets back its level and its other examples. */
    const now=db.prepare('SELECT spelling,reading FROM vocabulary WHERE id=?').get(w.id),again=now?.spelling===w.spelling&&now.reading===w.reading;
    /* SQLite gives the id of a deleted last row to the next one saved, so the id can belong to something else: then it gets a new one. */
    if(!again)wordId=Number(db.prepare('INSERT INTO vocabulary VALUES (?,?,?,?,?,?,?,?)').run(now?null:w.id,w.spelling,w.reading,w.definitions,w.status,w.created_at,w.image,w.original).lastInsertRowid);
    else db.prepare('UPDATE vocabulary SET status=max(status,?),image=COALESCE(image,?) WHERE id=?').run(w.status,w.image,wordId);
    const add=db.prepare('INSERT INTO examples VALUES ((SELECT ?1 WHERE NOT EXISTS(SELECT 1 FROM examples WHERE id=?1)),?,?,?,?,?,?,?,?)');
    /* the same line of the same game or book; a synced example keeps the title of a game this PC does not have */
    const key=e=>{let o={};try{o=JSON.parse(e.original)||{};}catch{}return JSON.stringify([e.text,e.game_id||'',e.game_id?'':o.game||'',o.bookId||'']);};
    const have=new Map(db.prepare('SELECT * FROM examples WHERE word_id=?').all(wordId).map(e=>[key(e),e])),fill=db.prepare('UPDATE examples SET translation=?,original=? WHERE id=?');
    for(const e of snapshot.examples || []){
      const same=have.get(key(e));
      if(!same)add.run(e.id,wordId,e.game_id,e.text,e.translation,e.highlight_start,e.highlight_end,e.created_at,e.original);
      else if(!same.translation&&e.translation)fill.run(e.translation,e.original,same.id);
    }
    db.prepare('DELETE FROM word_trash WHERE id=?').run(id);db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  return {restored:wordId};
}
/* The JMdict entry for a word met in reading: its dictionary form first, then the normalized form. */
// E457 lookup_exact entries as dictionary-page rows: first spelling, all readings, one definition per line.
function localEntries(result,query){return (result?.entries||[]).slice(0,20).map(e=>({spelling:e.spellings?.[0]||e.readings?.[0]||query,reading:(e.readings||[]).join(' · '),definition:(Array.isArray(e.definition_groups)&&e.definition_groups.length?e.definition_groups.map(g=>g.text):(e.definitions||[])).map(String).join('\n')})).filter(e=>e.definition);}
async function lookupEntry(learning,base,key,language='zh'){for(const text of [...new Set([base,key].filter(Boolean))]){const result=await learning.request('lookup_exact',{text,start:0,end:[...text].length},language);const entry=result?.entries?.find(e=>require('./learning-insights.cjs').entryMatches(e,base,key));if(entry)return entry;}return null;}
function findAnki(runtime){
 return runtime?runtime.ankiProcess().find():require('../core/anki-process.cjs').find('',process.env,undefined,root);
}
async function dispatch(request,runtime=null) {
  if(request.action==='site_updates'){
    /* Return the freshest result this time, even when a faster mirror or the disk cache lags behind. */
    const rows=request.localOnly?localSiteUpdates():await (siteUpdatesPending??=readSiteUpdates().finally(()=>{siteUpdatesPending=null;}));
    return compareSiteUpdates(rows,[request.cachedHead,request.cachedRelease].filter(Boolean))<0?[]:rows;
  }
  if(String(request.action).startsWith('disc_'))return await require('./disc-install.cjs').handle(root,request,runtime,values=>dispatch({action:'save_game',...values},runtime));
  if(request.action==='remote_game_library'||request.action==='remote_game_open_directory'){
    if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');
    runtime.remoteGames??=new(require('./remote-games/index.cjs').RemoteGames)(root,{onAdded:id=>{
      runtime.emit('library-updated',{id});runtime.metadata().enqueue([id]);
      require('./torch-receive.cjs').enqueue(root,[id],{force:true,priority:'user'});
    }});
    if(request.action==='remote_game_open_directory'){
      if(request.path!=null||request.directory!=null)throw Error('HOSTED_PATH');
      return runtime.remoteGames.downloads.openDirectory(request.id);
    }
    return runtime.remoteGames.handle(request);
  }
  if(request.action==='backup_export')return require('./backup.cjs').exportBackup(root,request.path);
  if(request.action==='backup_preview')return require('./backup.cjs').previewBackup(root,request.path);
  if(request.action==='backup_discard')return require('./backup.cjs').discardBackup(root,request.id);
  if(request.action==='backup_apply'){
    if(runtime?.reader){
      await runtime.reader.stop();
      runtime.reader=null;
    }
    await runtime?.bangumiSync?.stop();if(runtime)runtime.bangumiSync=null;
    const imports=require('./novel/import-folders.cjs');
    await imports.stop(runtime);
    try{
      const restored=require('./backup.cjs').applyBackup(root,request.id);
      if(runtime){
        runtime.libraryManager=null;
        runtime.libraryOnlyState=undefined;
        runtime.defaultLearning=undefined;
        runtime.launchMode=null;
        runtime.remoteGames=null;
      }
      require('./novel/hosted/index.cjs').invalidate(runtime,root);
      return restored;
    }finally{imports.resume(root,runtime);runtime?.bangumi?.().start();}
  }
  if(request.action==='history_translate'){if(!runtime)throw Error('RUNTIME_REQUIRED');return runtime.history().ensure(Number(request.id),request.kind==='example');}
  /* E378 account + cloud sync (services/account.cjs); opens the store itself */
  if(String(request.action).startsWith('account_'))return await require('./account.cjs').handle(root,request);
  /* the user's Bangumi collection (services/bangumi-sync); opens the store itself, its long work runs in the background */
  if(String(request.action).startsWith('bangumi_')){if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return await runtime.bangumi().handle(request);}
  // Both reader hosts only use home.preferences. A normal home still loads the library below.
  if(request.action==='preferences'||(request.action==='home'&&request.preferencesOnly===true)){
    store.initializeForSettings(root);
    const preferences=store.publicPreferences(root);
    return request.action==='home'?{preferences}:preferences;
  }
  if(request.action==='ui_state'){
    store.initializeForSettings(root);
    return readUiState(path.join(root,'data','ui-state.json'),path.join(root,'migration','baseline-20261103','config','ui-state.json'));
  }
  // The runtime owns reader state. Opening a store here held one extra SQLite
  // connection per in-flight message, even for region updates and status polls.
  switch(request.action) {
    case 'reader_status':case 'reader_message':case 'reader_invoke':case 'reader_health':case 'reader_alive':case 'reader_bootstrap':
      if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');
      return runtime.call(request);
  }
  const db=store.openStore(root);try{require('./library.cjs').readPicked(db);}catch{}
  /* E456 (2026-11-11): every action is awaited before the database closes; a handler that returned its promise unawaited (learning_level_set) ran on a closed database ("database is not open") */
  try {return await (async()=>{
    if(String(request.action).startsWith('series_'))return require('./series.cjs').handle(db,root,request);
    /* 2026-12-15 作品库的合集（统一库阶段 3，services/library-collections.cjs） */
    if(String(request.action).startsWith('library_collection'))return require('./library-collections.cjs').handle(db,root,request);
    /* 2026-11-13 card wall (services/card-wall.cjs) */
    if(String(request.action).startsWith('cards_'))return require('./card-wall.cjs').handle(db,root,request);
    if(['story_list','story_graph','story_image'].includes(request.action))return await require('./story-progress.cjs').handle(db,root,request);
    /* E563 probe → desensitized upload → adapter packs (services/adapter-actions.cjs) */
    if(String(request.action).startsWith('adapter_'))return await require('./adapter-actions.cjs').handle(db,root,request,runtime);
    /* jp_ / anki_ / seed_ actions live in their own files: a change to one group does not touch this switch */
    if(String(request.action).startsWith('jp_'))return await require('./japanese-actions.cjs').handle(db,root,request,runtime,{require,fs,path,spawn,importedExecutable,scriptActivity,enableRestoredTranslation,pairRestoredTranslation});
    if(String(request.action).startsWith('anki_'))return await require('./anki-actions.cjs').handle(db,root,request,runtime,{require,path,store,findAnki});
    if(String(request.action).startsWith('seed_'))return await require('./seed-actions.cjs').handle(db,root,request,runtime,{require});
    switch(request.action) {
      case 'set_word_status':{const id=Number(request.id),status=Number(request.status);if(!Number.isSafeInteger(id)||!Number.isInteger(status)||status<0||status>4)throw Error('INVALID_WORD_STATUS');const from=db.prepare('SELECT status FROM vocabulary WHERE id=?').get(id)?.status;if(!db.prepare('UPDATE vocabulary SET status=? WHERE id=?').run(status,id).changes)throw Error('WORD_NOT_FOUND');runtime?.emit('reader-event',{type:'word-status-changed'});
        /* 2026-12-12 a word moving up a step is experience (services/xp.cjs, each step once) */
        let xp=null;if(status>(from??0)){try{xp=require('./xp.cjs').award(db,root,'wordStatus',{id,from,to:status});}catch(error){console.warn('xp word status',error.message);}}return {id,status,xp};}
      case 'library_scan':case 'library_find_steam':if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return runtime.call(request);
      case 'reader_detach':case 'reader_attach':case 'reader_standby':case 'model_status':case 'study_model':case 'game_memory_get':case 'game_memory_edit':case 'model_advice':case 'local_models':case 'model_download':case 'model_cancel':case 'model_remove':case 'study_dict_status':case 'study_dict_download':case 'study_dict_cancel':case 'study_dict_remove':case 'pack_status':case 'pack_download':case 'pack_cancel':case 'local_start':case 'local_stop':case 'runtime_download':case 'runtime_cancel':case 'speakers':case 'speakers_cached':case 'speech_status':case 'speech_preview':case 'sentence_voice':case 'sentence_voice_has':case 'kana_speak':case 'tokenize':case 'translate_preview':
        if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return await runtime.call(request);
      /* one scope for the home request: refreshInBackground's check and the model judge each game's work once (core/request-cache.cjs) */
      case 'home': return require('../core/request-cache.cjs').within(()=>{try{require('./import-source.cjs').backfill(db);}catch{}try{require('./game-metadata.cjs').refreshInBackground(db,root,()=>runtime?.emit('library-updated',{}));}catch{}return {...store.home(db,root),launchDefaults:require('./launch-options.cjs').defaults(root)};});
      /* 看视频（services/video/）：库里的视频、三种来源、播放和字幕 */
      case 'video_shelf':case 'video_open_local':case 'video_servers':case 'video_browse':case 'video_resume':case 'video_picture':case 'video_poster':case 'video_cancel':case 'video_add':case 'video_keep':case 'video_detail':case 'video_open_link':case 'video_component':case 'video_join':case 'video_apart':case 'video_lookup':case 'video_match':case 'video_form':case 'video_rename':case 'video_play':case 'video_switch':case 'video_cues':case 'video_stop':case 'video_problem':case 'video_subtitle':case 'video_progress':case 'video_offset':case 'video_layout':case 'video_still':case 'video_cover':case 'video_clip':case 'video_remove':
        if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');{const video=runtime.videoHost??=require('./video/index.cjs');if(request.action==='video_play')video.wake?.(db,request.id,()=>runtime.learning());const done=await video.dispatch(request,{db,root});/* 看完一集：Bangumi 那边的进度跟着走 */if(request.action==='video_progress'&&done?.finished)runtime.bangumi?.().poke();return done;}
      case 'novel_edition_candidates':case 'novel_edition_pair':case 'novel_language_link':
      case 'novel_presets':
      case 'novel_hosted_library':case 'novel_import_folders':case 'novel_picture_page':
      case 'novel_reveal_file':case 'novel_download_settings':case 'novel_shelf':case 'novel_scan':case 'novel_import':case 'novel_detail':case 'novel_chapter':case 'novel_find':case 'novel_online_search':case 'novel_online_bangumi_retry':case 'novel_online_save':case 'novel_online_clear':case 'novel_community_score':case 'novel_online_reviews':case 'novel_category_save':case 'novel_image':case 'novel_remove':case 'novel_progress':case 'novel_progress_excerpt':case 'novel_progress_save':case 'novel_bookmarks':case 'novel_bookmark_add':case 'novel_bookmark_remove':case 'novel_event':case 'novel_history_status':case 'novel_history_cover':case 'novel_excerpts':case 'novel_excerpt_add':case 'novel_excerpt_remove':case 'novel_excerpt_translate':case 'novel_annotate':case 'novel_lookup':case 'novel_save_word':case 'novel_pdf':case 'novel_pdf_battery':case 'novel_pdf_cover_save':case 'novel_comic_ocr':case 'novel_comic_pair':case 'novel_website_sources':case 'novel_source_config':case 'novel_source_cover':case 'novel_source_detail':case 'novel_bilingual':case 'novel_web_config':case 'novel_web_test':case 'novel_web_search':case 'novel_web_work':case 'novel_web_pair':case 'novel_web_shelf':case 'novel_text_find':case 'novel_wish_add':case 'novel_wish_find':case 'novel_web_chapter':case 'novel_web_image':case 'novel_web_zh_pages':case 'novel_web_open':case 'novel_web_verify_rules':case 'novel_page_open':case 'novel_page_read':case 'novel_page_verify':case 'novel_translation_status':case 'novel_translate':case 'novel_book_memory':case 'novel_book_memory_edit':case 'novel_book_memory_generate':case 'novel_source_download_start':case 'novel_source_download_status':case 'novel_search_sources':case 'novel_search_all':case 'novel_downloads':case 'novel_source_import':case 'novel_source_test':case 'novel_discover':case 'novel_search':case 'novel_web_cancel':case 'novel_web_import':case 'novel_web_import_remove':case 'novel_web_check':return await require('./novel/index.cjs').dispatch(request,{db,root,runtime});
      case 'game_shots':case 'game_shot':{const game=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(String(request.id));if(!game)throw Error('GAME_NOT_FOUND');const shots=require('./scene-shots.cjs');
        return request.action==='game_shots'?{items:shots.list(root,game.executable)}:shots.read(root,game.executable,String(request.file||''));}
      case 'game_cgs':case 'game_cg':{const game=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(String(request.id));if(!game)throw Error('GAME_NOT_FOUND');const cg=require('./game-cg.cjs');
        /* the R18 filter (native pref safe_cg) and the cold-run setting (scriptColdRun) for CGs only the game can open */
        const native=store.readJSON(path.join(root,'data','config','native-preferences.json'))||{},opts={root,safe:native.safe_cg===true,cold:require('../core/preferences.cjs').cleanPreferences(store.readJSON(path.join(root,'data','config','preferences.json'))||{}).scriptColdRun!==false};
        return request.action==='game_cgs'?cg.list(game.executable,opts):cg.image(root,game.executable,String(request.name||''),opts);}
      case 'game_enrich':if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return runtime.metadata().ensure(String(request.id),request.locale,request.refresh===true);
      case 'game_reviews_summary':if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return runtime.reviews().summary(String(request.id));
      case 'review_full':if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return runtime.reviews().full(String(request.platform),String(request.url||''));
      case 'game_reviews':if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return runtime.reviews().page(String(request.id),String(request.platform),request.page,request.size,String(request.lang||'all'));
      case 'reviews_translate':if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');return runtime.reviews().translate(request.texts,String(request.target),String(request.source||'auto'));
      case 'open_source':{const url=new URL(String(request.url));if(url.protocol!=='https:'||!['vndb.org','store.steampowered.com','steamcommunity.com','bgm.tv','next.bgm.tv','2dfan.com','erogamescape.dyndns.org','erogamescape.org','github.com','plicy.net','megulit.com','visual-arts.jp','platform.deepseek.com','cloud.siliconflow.cn','bailian.console.aliyun.com','aistudio.google.com','apps.ankiweb.net','zh.moegirl.org.cn','ndlsearch.ndl.go.jp','openlibrary.org','data1.library.sh.cn','book.douban.com','bookmeter.com','anilist.co','myanimelist.net','ncode.syosetu.com','novelcom.syosetu.com','manga.bilibili.com','weread.qq.com','qm.qq.com','ankiweb.net','platform.kimi.com','bigmodel.cn','ark.volcengine.com','platform.openai.com','platform.claude.com','console.x.ai','console.mistral.ai','openrouter.ai','www.deepl.com','portal.azure.com','fanyi-api.baidu.com','ai.youdao.com','console.cloud.tencent.com','ram.console.aliyun.com','platform.caiyunapp.com','niutrans.com','console.cloud.google.com','console.yandex.cloud','ollama.com','lmstudio.ai','huggingface.co'].includes(url.hostname)||url.username||url.password)throw Error('INVALID_SOURCE_URL');await require('../core/explorer.cjs').browse(url,spawn);return {opened:true};}
      case 'game_locale_mode':{
        const id=String(request.id),row=db.prepare('SELECT original FROM games WHERE id=? AND removed_at IS NULL').get(id);
        if(!row)throw Error('GAME_NOT_FOUND');
        if(typeof request.japanese!=='boolean')throw Error('INVALID_LOCALE_MODE');
        const original=JSON.parse(row.original||'{}')||{};
        original.library={...original.library,localeMode:request.japanese?'japanese':'off',localeUserSet:true};
        delete original.library.localeBeforeJapanese;
        db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(original),id);
        return {japanese:request.japanese};}
      // Script sources for zero-latency bilingual: a Chinese patch for the Japanese game, or the Japanese original
      // for a patched game. Both are lined up with the installed script; the running reader picks the change up.
      // E280: opening the dialog also looks for a Chinese patch already on this computer (never downloads anything).
      // Read-only: how much of the work is read, {total, read, ratio, source} (services/read-progress.cjs); ids for several at once.
      case 'read_progress':{const rp=require('./read-progress.cjs'),done=p=>{/* 2026-12-12 a game read through is experience, once, judged on MeguLit's own reading record and never on the game's save (services/xp.cjs gameReadEnough) */if(p?.id&&p.total){try{require('./xp.cjs').gameDoneCheck(db,root,p);}catch(error){console.warn('xp game done',error.message);}}return p;};
        if(Array.isArray(request.ids))return {items:request.ids.map(i=>{try{return done(rp.progress(root,db,i));}catch(e){return {id:String(i),total:null,read:null,ratio:null,source:null,error:String(e.message||e)};}})};return done(rp.progress(root,db,request.id));}
      case 'text_source_activity':{
        const id=String(request.id),worker=require('./text-source-worker.cjs'),prefs=scriptSettings().read('translation');
        const discover=request.discover===true&&prefs.scriptTranslation!==false&&prefs.learnerLanguage!=='en';
        const pairing=await (discover?worker.findLocalPairs(root,id):worker.run(root,'localPairs',[id]));
        if(discover&&pairing.hasPairs)runtime?.reader?.refreshTextSource?.({force:false});
        return scriptActivity({...pairing,japaneseOnly:require('./original-text.cjs').japaneseOnly(root,id)});}
      case 'text_source_toggle':{
        if(typeof request.enabled!=='boolean')throw Error('INVALID_TEXT_SOURCE');
        const id=String(request.id),worker=require('./text-source-worker.cjs'),settings=scriptSettings();
        let pairing=await worker.run(root,'localPairs',[id]);
        settings.setScriptTranslation(request.enabled);
        await runtime?.settingsSaved?.({scope:'translation',values:{scriptTranslation:request.enabled}});
        if(request.enabled&&!pairing.hasPairs&&settings.read('translation').learnerLanguage!=='en'){
          pairing=await worker.findLocalPairs(root,id,{force:true}).catch(()=>pairing);
          if(pairing.hasPairs)runtime?.reader?.refreshTextSource?.({force:false});
        }
        return scriptActivity({...pairing,japaneseOnly:require('./original-text.cjs').japaneseOnly(root,id)});}
      case 'text_source_status':{const ot=require('./original-text.cjs'),id=String(request.id);
        if(request.passive!==true)ot.autoPatchLater(root,id,()=>runtime?.reader?.refreshTextSource?.(),{force:!!request.search});
        else if(request.search){
          await require('./text-source-worker.cjs').run(root,'autoPatch',[id,{force:true,drives:false}],{cachedOnly:true});
          runtime?.reader?.refreshTextSource?.();
        }
        /* E297 Hxv4 KiriKiri games: the cold run reads the scripts through the game; 重新查找 retries a failed one */
        const cold=require('./kirikiri-cold.cjs'),row=db.prepare('SELECT id,executable FROM games WHERE id=? AND removed_at IS NULL').get(id),coldOn=require('../core/preferences.cjs').cleanPreferences(require('./store.cjs').readJSON?.(path.join(root,'data','config','preferences.json'))||{}).scriptColdRun!==false;
        if(row&&request.passive!==true)cold.consider(root,row,{enabled:coldOn,force:!!request.search});
        /* 2026-11-14 reading and lining up scripts runs in a worker thread so the service keeps answering (text-source-worker.cjs) */
        return {...await require('./text-source-worker.cjs').run(root,'status',[id],{cachedOnly:request.passive===true}),cold:row?cold.status(root,row.executable):null};}
      case 'text_source_import':{const id=String(request.id),dir=String(request.dir||'');
        const off=require('./text-source-worker.cjs');
        if(request.kind==='patch')await off.run(root,'importPatch',[id,dir],{cachedOnly:true});
        else if(request.kind==='original'){
          await off.run(root,'importOriginal',[id,dir,{activate:true}],{cachedOnly:true});
          try{enableRestoredTranslation(await off.run(root,'localPairs',[id]),runtime);}catch{}
        }else throw Error('INVALID_TEXT_SOURCE');
        runtime?.reader?.refreshTextSource?.();return off.run(root,'status',[id],{cachedOnly:true});}
      case 'text_source_clear':{
        const result=await require('./text-source-worker.cjs').run(root,'clear',[String(request.id),request.kind],{cachedOnly:true});
        runtime?.reader?.refreshTextSource?.();return result;}
      /* 2026-11-12 Chinese-build guide on the game page: checks, then the one-click fixes the existing code can do */
      case 'first_player':require('./torch-receive.cjs').enqueue(root,[String(request.id)],{priority:'user',cooldown:true});return await require('./first-player.cjs').state(db,root,String(request.id),{wait:request.poll===true?0:2500});
      case 'first_player_layout':return require('./presentation.cjs').confirm(db,root,request);
      case 'first_player_credit':return await require('./first-player.cjs').setCredit(db,root,String(request.id),typeof request.name==='string'?request.name:null);
      case 'first_player_share':return {on:require('./first-player.cjs').enableSharing(root)};
      case 'cn_version_guide':{const g=require('./cn-version-guide.cjs').guide(db,root,String(request.id));return g;}
      case 'cn_guide_fix':{const id=String(request.id),cg=require('./cn-version-guide.cjs'),row=db.prepare('SELECT executable,original FROM games WHERE id=? AND removed_at IS NULL').get(id);if(!row?.executable)throw Error('GAME_NOT_FOUND');const dir=require('./patch-swap.cjs').gameDirectory(root,id,row.executable,JSON.parse(row.original||'{}').library?.dir);
        if(request.kind==='swap'){const result=require('./game-language.cjs').select(db,id,'ja',undefined,root);
          return {...result,patch:result.changed?await pairRestoredTranslation(id,runtime):false};}
        if(request.kind==='reveal'){const file=require('node:path').resolve(String(request.path||''));if(!cg.revealable(dir,file))throw Error('CN_GUIDE_PATH');await require('../core/explorer.cjs').reveal(file,spawn);return {ok:true};}
        throw Error('CN_GUIDE_FIX');}
      case 'game_original_executable':{const id=String(request.id),result=require('./game-language.cjs').originalExecutable(db,id,root,request.mode,request.executable);
        if(request.mode)require('./torch-receive.cjs').enqueue(root,[id],{force:true,priority:'user'});
        const row=db.prepare('SELECT original FROM games WHERE id=?').get(id);
        return {...result,patch:result.changed?await pairRestoredTranslation(id,runtime):false,localeJapanese:JSON.parse(row?.original||'{}').library?.localeMode==='japanese'};}
      // E237 Japanese restore (Tools page): list library games that ship Japanese data, then apply or undo per game.
      case 'game_cover':return require('./game-cover.cjs').setCover(db,root,String(request.id),request.path);
      /* E362 adaptation overview + one-click diagnostic package (built locally; shown to the user before any upload) */
      case 'adaptation_overview':return require('./adaptation-overview.cjs').overview(db,root);
      case 'diagnostics_build':return require('./diagnostics.cjs').build(root,db,String(request.id),{version:String(request.version||'').slice(0,40)});
      /* 2026-11-12 About > Uninstall MeguLit: the uninstaller window runs on its own (it closes MeguLit itself) */
      case 'uninstall_open':{const script=path.join(root,'setup','uninstall.ps1');if(!fs.existsSync(script))throw Error('UNINSTALLER_MISSING');const ps=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');const child=spawn(ps,['-NoProfile','-ExecutionPolicy','Bypass','-STA','-WindowStyle','Hidden','-File',script,'-Root',root],{windowsHide:true,detached:true,stdio:'ignore'});child.on('error',()=>{});child.unref();return {opened:true};}
      case 'diagnostics_reveal':{const file=require('./diagnostics.cjs').ownPackage(root,request.path);await require('../core/explorer.cjs').reveal(file,spawn);return {ok:true};}
      case 'diagnostics_build_all':return require('./diagnostics.cjs').buildAll(root,db,{version:String(request.version||'').slice(0,40),images:require('./feedback.cjs').images(request.images)}); /* E394 whole-app package from About */
      /* Tools page cache cleaner (services/tools-cache.cjs): a game, an update or the Anki install in flight keeps its caches */
      /* 2026-12-14 引擎百科 (services/engine-wiki.cjs): the list, or the card of one game's engine label; links open only when the data holds them */
      case 'engine_wiki':{const wiki=require('./engine-wiki.cjs');return typeof request.engine==='string'?wiki.forEngine(request.engine):wiki.list();}
      case 'engine_wiki_open':return require('./engine-wiki.cjs').open(request.url);
      case 'tools_cache_scan':case 'tools_cache_clear':{const tc=require('./tools-cache.cjs'),busy=tc.busyState({gamePid:runtime?.reader?.gamePid});
        return request.action==='tools_cache_scan'?tc.scan(root,{busy}):tc.clear(root,{ids:request.ids,confirmed:request.confirmed===true,busy});}
      case 'logs_export_desktop':return require('./log-export.cjs').exportToDesktop(root,db,{problem:String(request.problem||''),version:String(request.version||'').slice(0,40)}); /* 提取日志: whole-app package on the desktop for the QQ group */
      case 'logs_export_reveal':{
        const file=require('./log-export.cjs').ownExport(request.path);
        try {
          await require('../core/explorer.cjs').reveal(file,spawn);
        } catch {throw Error('LOG_EXPORT_REVEAL_FAILED');}
        return {ok:true};
      }
      case 'library_developers':return require('./nsfw.cjs').developers(db,root);
      case 'game_developer':return await require('./nsfw.cjs').developerOf(db,root,String(request.id||''));
      case 'nsfw_state':return await require('./nsfw.cjs').state(db,root,{wait:request.wait===true});
      case 'yui_consent':return require('./yui.cjs').status(root); /* 2026-12-12 {enabled, choice: default|on|off, latest fault} */
      case 'feedback_context':return require('./feedback.cjs').context(root,db,{current:runtime?.reader?.gameId||null});
      case 'yui_consent_set':return require('./yui.cjs').setEnabled(root,request.enabled);
      /* the feedback window's preview: the very strings it then sends, scrubbed the same way as the upload below */
      case 'feedback_scrub':{const {scrubUser}=require('./diagnostics.cjs');return {texts:(Array.isArray(request.texts)?request.texts:[]).slice(0,8).map(t=>scrubUser(String(t??'').slice(0,2000)))};}
      case 'feedback_send':return require('./feedback.cjs').send(root,{kind:String(request.kind||''),text:String(request.text||''),contact:String(request.contact||''),lang:String(request.lang||'zh'),version:String(request.version||'')}); /* E394 in-app feedback through the relay */
      case 'diagnostics_upload':{const file=require('./diagnostics.cjs').ownPackage(root,request.path),m=request.meta||{};/* the note is the one the window showed, already scrubbed part by part (feedback_scrub), and is sent as it is: scrubbing the
         joined note again here could differ from the preview; the relay scrubs it once more with the same line-bound rules. The
         game title goes into the issue title too, so it is scrubbed here. The contact goes in its own field, kept out of the issue. */
      return require('./diagnostics-upload.cjs').upload(file,{version:m.version,game:{...(m.game||{}),title:require('./diagnostics.cjs').scrubUser(String(m.game?.title||''))},note:String(m.note||''),contact:String(m.contact||'').slice(0,120)},{root});}
      /* 2026-11-15 学习 › 词典 「加入 Anki」: the in-game card path (reader v4 'anki') with a dictionary entry and no game context */
      case 'dictionary_anki':{if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');const word=String(request.word||'').trim().slice(0,40);if(!word)throw Error('WORD_NOT_FOUND');
        const reader=runtime.reader??=new(require('./reader.cjs').Reader)(runtime);
        return await reader.v4('anki',{dictionary:true,studyLanguage:request.studyLanguage,...(request.studyLanguage&&{entryId:request.entryId}),text:word,start:0,end:[...word].length,sentence:String(request.sentence||'').slice(0,1000),translation:String(request.translation||'').slice(0,1000),...require('./learning-books.cjs').source(db,request.bookId),source:require('./learning-books.cjs').cardSource(db,root,request.bookId)||{kind:'other'}});}
      case 'study_words':return require('./game-detail.cjs').studyWords(db,root,{language:request.studyLanguage});
      /* the languages of the learning pages' switch (web/learning-language.js), most words first */
      case 'learning_languages':return require('./learning-language.cjs').languages(db);
      /* 2026-12-11 游戏详情 → 引擎开关: the switches this game's engine layer reads, stored as this exe's user layer (services/engine-options.cjs) */
      case 'game_engine_options':case 'game_engine_options_save':{const game=store.game(db,root,request.id);if(!game)throw Error('GAME_NOT_FOUND');
        const options=require('./engine-options.cjs'),target=require('./emulator-games.cjs').forOptions(db,game);
        return request.action==='game_engine_options'?options.read(root,target):options.save(root,target,request.values);}
      case 'book_records':return require('./game-detail.cjs').bookRecords(db,String(request.id));
      case 'game_detail':await require('./background-games.cjs').foreground();return require('./game-detail.cjs').detail(db,root,String(request.id),request.locale);
      case 'home_lines':return require('./home-lines.cjs').list(db,root,String(request.id),{query:request.query,limit:request.limit});
      case 'home_lines_save':return {chosen:require('./home-lines.cjs').save(root,String(request.id),request.lines)};
      case 'game_synopsis':return await require('./game-detail.cjs').refreshSynopsis(db,root,String(request.id),request.locale,runtime?.metadata().synopses);
      case 'unknown_words':return require('./unknown-words.cjs').unknownWords(root);
      /* Settings → 重置所有设置 (services/settings-reset.cjs): back up, reset, then push the defaults to an open reader */
      case 'settings_reset':case 'settings_reset_undo':{const r=require('./settings-reset.cjs'),result=request.action==='settings_reset'?r.reset(root):r.undo(root,String(request.id||''));for(const scope of ['text','panels'])try{await runtime?.settingsSaved({scope});}catch{}return result;}
      /* 维护者 11-30：游戏以管理员权限运行时的两条路，都由 Windows 每次确认（services/elevation.cjs） */
      case 'elevation_status':{const E=require('./elevation.cjs');return {elevated:await E.elevated(),silent:await E.silent(),available:!!E.exePath()};}
      case 'elevation_silent':{const E=require('./elevation.cjs');return request.on===true?E.enableSilent():E.disableSilent();}
      /* the System32 folders the switch above changed in 1.4.27–1.4.48 (services/system32-repair.cjs); repair only after the reader confirmed */
      case 'system32_status':return require('./system32-repair.cjs').status();
      case 'system32_repair':{if(request.confirmed!==true)throw Error('CONFIRM_REQUIRED');return require('./system32-repair.cjs').repair(root);}
      case 'elevation_relaunch':return require('./elevation.cjs').relaunchForGame(root,runtime?.readerStatusRaw().hookPermission?.gameId,undefined,runtime?.launchChoice);
      case 'elevation_resume':{
        /* 维护者 12-01：默认以管理员身份运行，第一次提权打开时登记计划任务，之后不再弹确认 */
        require('./elevation.cjs').ensureDefault(root).catch(()=>{});
        const pending=await require('./elevation.cjs').takePendingAttach(root);
        if(!pending)return null;
        const game=db.prepare('SELECT title FROM games WHERE id=? AND removed_at IS NULL').get(pending.gameId);
        if(!game)return null;
        if(runtime&&pending.mode==='learn'){
          const choice=require('./launch-options.cjs').resolve(db,root,pending.gameId,pending);
          if(choice.mode==='learn'){
            await runtime.setLaunchMode('learn');
            runtime.launchChoice={id:pending.gameId,...choice};
            await require('./launch-options.cjs').refreshStudy(db,root,runtime,pending.gameId);
          }
        }
        return {gameId:pending.gameId,at:pending.at,title:game.title};
      }
      /* 2026-12-12 the per-game picker: the library games behind each game's own settings, and the game being played (its own settings open first) */
      case 'settings_get':{const sync=runtime?.reader?.gal?.styleSync,snap=sync?.snapshot?.()||{};return new(require('./settings.cjs').Settings)(root).get(String(request.profile||''),{games:db.prepare('SELECT id,title,executable FROM games WHERE removed_at IS NULL').all(),playing:snap.gameStyleIdentity?String(sync.profileKey||''):''});}
      case 'settings_profile':{const action=String(request.action||''),game=action==='create'?db.prepare('SELECT id,title,executable FROM games WHERE id=? AND removed_at IS NULL').get(String(request.gameId||'')):null;const result=await new(require('./settings.cjs').Settings)(root).profileAction({action,profile:String(request.profile||''),keys:Array.isArray(request.keys)?request.keys.map(String):[],game});if(action!=='create')await runtime?.settingsSaved({scope:'text',values:{},profile:result.profile});return result;}
      /* 2026-12-08 the sample under the 游戏档案 token slider (core/game-memory.cjs preview): asked for after the settings page is up,
         so its first build (a few hundred ms on a busy start) never holds the page */
      case 'game_memory_preview':return require('../core/game-memory.cjs').preview(request.lang==='en'?'en':'zh');
      case 'settings_save':{/* 1.4.32 the online switches are a sharing choice: it lands after a default still being applied (leaderboard.cjs sharingChoice) */if(request.scope==='online')await require('./leaderboard.cjs').sharingChoice(root);const libraryOnlyBefore=request.scope==='library'?runtime?.libraryOnly?.():undefined;const leaving=request.scope==='online'&&request.values?.leaderboardEnabled===false&&require('./leaderboard.cjs').config(root).enabled;const settings=new(require('./settings.cjs').Settings)(root),hideBefore=request.scope==='embedding'&&!request.profile?settings.read('embedding').hookHide:undefined,/* issue 800: the page sends every field; the running work drops its sizes only when the global ones changed */sizesBefore=request.scope==='text'&&!request.profile?settings.read('text'):undefined;const result=settings.save({scope:request.scope,values:request.values,appendFolders:request.appendFolders===true,profile:String(request.profile||'')});await runtime?.settingsSaved({...request,sizesBefore,hideBefore,libraryOnlyBefore});if(leaving)await require('./leaderboard.cjs').leave(root).catch(()=>{});return leaving?new(require('./settings.cjs').Settings)(root).get(String(request.profile||'')):result;}
      /* E415 每日 page: Galgame news and hot words from the relay (services/daily.cjs) */
      /* 2026-11-28 排行榜 · 作品榜: Galgame / light novel / otome rankings from the relay (services/charts.cjs) */
      case 'charts_view':return await require('./charts.cjs').view(root,db,{board:String(request.board||''),source:String(request.source||'')});
      /* 首页（web/home-discover.js）的内容：VNDB 和 Bangumi 的公开数据（services/home-feed.cjs） */
      case 'home_feed':return await require('./home-feed.cjs').feed(root,{db,genres:Array.isArray(request.genres)?request.genres.map(String).slice(0,4):[],onlyManga:request.manga===true,retry:request.retry===true});
      case 'home_image':return await require('./home-feed.cjs').image(root,String(request.url||''));
      case 'home_subject':return await require('./home-feed.cjs').subject(root,String(request.id||''));
      case 'home_synopsis':return await require('./home-feed.cjs').synopsis(root,String(request.vndb||''),{title:String(request.title||''),latin:String(request.latin||''),locale:String(request.locale||'zh'),synopses:runtime?.metadata?.().synopses});
      case 'charts_open':{const url=String(request.url||'');if(!require('./charts.cjs').canOpen(url))throw Error('URL_NOT_ALLOWED');await require('../core/explorer.cjs').browse(url,spawn);return {opened:true};}
      case 'front_releases':return await require('./community-front.cjs').releases(root,db,{kind:String(request.kind||''),force:request.force===true});
      case 'daily_image':return await require('./daily.cjs').image(root,String(request.ref||''));
      case 'daily_view':return await require('./daily.cjs').view(root,db,{runtime,force:request.force===true,cached:request.cached===true,lazy:request.lazy===true});
      case 'daily_article':return await require('./daily.cjs').article(root,String(request.link||''),{runtime});
      case 'daily_translate':return await require('./daily.cjs').translate(root,runtime,request.texts,String(request.target||'zh'),{withEngine:true,followSoftware:request.reader==='novel',source:request.reader==='novel'||request.source==='en'?request.source:undefined,mode:request.reader==='novel'?request.mode:undefined});
      case 'daily_anki':return await require('./daily.cjs').anki(root,runtime,request);
      case 'daily_open':{const url=String(request.url||'');if(!require('./daily.cjs').canOpen(url))throw Error('URL_NOT_ALLOWED');await require('../core/explorer.cjs').browse(url,spawn);return {opened:true};}
      /* E377 opt-in leaderboard (services/leaderboard.cjs) */
      case 'profile_name_save':return await require('./leaderboard.cjs').saveProfileName(root,db,{name:request.name,joinBoard:request.joinBoard===true});
      case 'profile_chip':return require('./leaderboard.cjs').chip(root);
      case 'profile_local':return require('./leaderboard.cjs').profileLocal(root,db);
      /* 2026-11-21 传火碑 (services/torch-monument.cjs, web/torch-monument.js) */
      case 'torch_page':return await require('./torch-monument.cjs').page(root,{month:String(request.month||''),cursor:String(request.cursor??''),before:String(request.before??''),limit:Number(request.limit)||300});
      case 'torch_months':return await require('./torch-monument.cjs').months(root);
      case 'torch_find':return await require('./torch-monument.cjs').find(root,String(request.name||''));
      case 'torch_me':return await require('./torch-monument.cjs').me(root);
      case 'leaderboard_view':return await require('./leaderboard.cjs').view(root,db,{period:String(request.period||''),metric:String(request.metric||''),game:typeof request.game==='string'?request.game:'',submit:request.submit===true,tab:String(request.tab||''),week:String(request.week||''),category:String(request.category||'')});
      /* E379 avatars (moderated on the relay) and reports */
      case 'leaderboard_avatar_set':return await require('./leaderboard.cjs').setAvatar(root,String(request.data||''));
      case 'leaderboard_avatar_remove':return await require('./leaderboard.cjs').removeAvatar(root);
      case 'leaderboard_avatar_status':return await require('./leaderboard.cjs').avatarStatus(root);
      case 'leaderboard_avatar_appeal':return await require('./leaderboard.cjs').appealAvatar(root,{version:String(request.version||'').slice(0,20)});
      case 'leaderboard_report':return await require('./leaderboard.cjs').report(root,String(request.avatar||''));
      /* 1.4.32 profile banners, covers for the games on a profile card, and sharing on by default */
      case 'leaderboard_banner_set':return await require('./leaderboard.cjs').setBanner(root,String(request.data||''));
      case 'leaderboard_banner_remove':return await require('./leaderboard.cjs').removeBanner(root);
      case 'leaderboard_banner_status':return await require('./leaderboard.cjs').bannerStatus(root);
      case 'profile_covers':{const lb=require('./leaderboard.cjs'),titles=[...new Set((Array.isArray(request.titles)?request.titles:[]).map(t=>String(t||'').trim().slice(0,120)).filter(Boolean))].slice(0,8),covers={};
       await Promise.all(titles.map(async t=>{const img=await lb.featureCover(root,db,t).catch(()=>null);if(img)covers[t]=img;}));return {covers};}
      case 'sharing_defaults':return await require('./leaderboard.cjs').sharingDefaults(root,db,{locale:['zh','ja','en'].includes(request.locale)?request.locale:'zh'});
      case 'sharing_notice_seen':return require('./leaderboard.cjs').sharingNoticeSeen(root);
      case 'leaderboard_join':{const lb=require('./leaderboard.cjs');await lb.sharingChoice(root);lb.join(root,{name:request.name,shareGames:request.shareGames===true,consent:request.consent===true,requireAccount:true});return await lb.view(root,db,{period:String(request.period||''),metric:String(request.metric||''),submit:true});}
      /* E394 Settings → 个人主页 reads the switch, nickname and sharing without fetching the board */
      /* 2026-11-12 转职: the reader's element (data/config/reader-class.json, services/reader-class.cjs) */
      case 'reader_class_get':return require('./reader-class.cjs').read(root);
      /* the level as this PC counts it, with whether 转职 is due and how much experience waits for it */
      case 'reader_level':{const rc=require('./reader-class.cjs'),cls=rc.read(root),all=require('./leaderboard.cjs').collectStats(db,new Date(),root).stats?.all||{};return {element:cls.element,...rc.readerLevel(all,cls.element)};}
      case 'reader_class_set':return require('./reader-class.cjs').write(root,String(request.element||''));
      case 'leaderboard_profile':{const c=require('./leaderboard.cjs').config(root);return {configured:c.configured,joined:c.joined,enabled:c.enabled,name:c.name,shareGames:c.shareGames,account:c.account};}
      /* E397 profiles, follows, 同好, reports */
      case 'leaderboard_profile_get':return await require('./leaderboard.cjs').profileGet(root);
      case 'leaderboard_profile_save':return await require('./leaderboard.cjs').profileSave(root,{bio:typeof request.bio==='string'?request.bio:'',favorites:Array.isArray(request.favorites)?request.favorites:[],public:request.public===true});
      case 'leaderboard_card':return await require('./leaderboard.cjs').profileCard(root,String(request.pid||''));
      case 'leaderboard_follow':return await require('./leaderboard.cjs').followSet(root,String(request.pid||''),request.on===true);
      case 'leaderboard_report_profile':return await require('./leaderboard.cjs').reportProfile(root,String(request.pid||''),{kind:String(request.kind||''),reason:typeof request.reason==='string'?request.reason:''});
      case 'leaderboard_profile_appeal':return await require('./leaderboard.cjs').appealProfile(root,{reason:typeof request.reason==='string'?request.reason:''});
      /* #117 交流 board (services/forum.cjs) */
      case 'forum_status':return require('./forum.cjs').status(root);
      case 'forum_list':return await require('./forum.cjs').list(root,{game:String(request.game||''),engine:String(request.engine||''),tag:String(request.tag||''),mine:request.mine===true,page:Number(request.page)||0,work:String(request.work||''),sort:String(request.sort||''),follow:request.follow===true,saved:request.saved===true,q:String(request.q||'')}).then(r=>r.fresh?{...r,works:require('./talk-works.cjs').match(db,root,r.posts)}:r);
      case 'forum_get':return await require('./forum.cjs').get(root,String(request.id||'')).then(r=>r.state==='ok'&&(r.post.work||r.post.game)?{...r,works:require('./talk-works.cjs').match(db,root,[r.post])}:r);
      /* the new 交流 (web/talk-view.js); forum_works, forum_quotes and forum_word_save stay on this PC */
      case 'forum_talk':return await require('./forum.cjs').talk(root);
      case 'forum_works':return require('./talk-works.cjs').recent(db,root,{limit:Number(request.limit)||4,query:String(request.query||'')});
      case 'forum_work':return require('./talk-works.cjs').one(db,root,{key:String(request.key||''),id:String(request.work||''),title:String(request.title||'')});
      case 'forum_quotes':return await require('./talk-works.cjs').quotes(db,runtime,request.texts,lookupEntry,request.language==='en'?'en':'zh');
      case 'forum_word_save':return await require('./talk-works.cjs').saveWord(db,runtime,lookupEntry,request);
      case 'forum_edit':return await require('./forum.cjs').edit(root,String(request.id||''),String(request.reply||''),request);
      case 'forum_mark':return await require('./forum.cjs').mark(root,request);
      case 'forum_work_follow':return await require('./forum.cjs').followWork(root,String(request.work||''),request.on===true);
      case 'forum_notices':return await require('./forum.cjs').notices(root,{count:request.count===true});
      case 'forum_notices_read':return await require('./forum.cjs').noticesRead(root,request.ids);
      case 'forum_hides':return await require('./forum.cjs').hides(root);
      case 'forum_hide':return await require('./forum.cjs').hide(root,request);
      case 'forum_report':return await require('./forum.cjs').report(root,request);
      case 'forum_post':return await require('./forum.cjs').create(root,{title:String(request.title||''),body:String(request.body||''),tag:String(request.tag||''),game:String(request.game||''),engine:String(request.engine||''),images:Array.isArray(request.images)?request.images:[],work:request.work,progress:request.progress,spoiler:request.spoiler===true,adult:request.adult===true,quotes:request.quotes});
      case 'forum_image':return await require('./forum.cjs').uploadImage(root,String(request.data||''));
      case 'forum_reply':return await require('./forum.cjs').reply(root,String(request.id||''),String(request.body||''),{},Array.isArray(request.images)?request.images:[],request);
      case 'forum_delete':return await require('./forum.cjs').remove(root,String(request.id||''),String(request.reply||''));
      case 'leaderboard_library':return require('./leaderboard.cjs').libraryTitles(db);
      case 'leaderboard_leave':return await require('./leaderboard.cjs').leave(root);
      case 'save_key':return new(require('./settings.cjs').Settings)(root).saveKey({provider:request.provider,baseUrl:request.baseUrl,apiKey:request.apiKey});
      case 'windows_feature_install':{const feature=neededFeature.get(String(request.id||''))||'DirectPlay';const r=await require('../core/windows-features.cjs').install(feature);neededFeature.delete(String(request.id||''));return r;}
      case 'preserve_ui':{
        const values=cleanUiState(request.values);if(request.megulitKeys!==2)delete values[uiKeysModule().MARK];writeUiState(path.join(root,'data','ui-state.json'),values);return {keys:Object.keys(values).length};
      }
      /* 2026-11-27 新手引导 again (教程 in the top bar): the reader shows it now if a game is on, else ui-state.json keeps the wish for the next launch */
      case 'onboarding_replay':{
        /* the key and its shape belong to web/onboarding-steps.js (KEY, replay); web/ is inside the exe, so it is not required from here */
        const from=/^[a-zA-Z]{1,24}$/.test(String(request.step||''))?String(request.step):'';
        /* no step: an earlier step is dropped (undefined is left out of the JSON) */
        updateOnboarding(path.join(root,'data','ui-state.json'),{replay:true,from:from||undefined});
        runtime?.emit('reader-event',{type:'onboarding',action:'replay',step:from});return {replay:true,from};
      }
      /* 2026-12-12 tutorial progress (services/tutorial-progress.cjs): read it, or apply one change and say whether a topic was learned for the first time */
      case 'tutorial_state':return require('./tutorial-progress.cjs').read(root);
      case 'tutorial_save':return require('./tutorial-progress.cjs').save(root,request.change);
      /* 教程 opened in the main window: the red dot on the 教程 buttons is done with */
      case 'onboarding_seen':updateOnboarding(path.join(root,'data','ui-state.json'),{seen:true});return {seen:true};
      case 'save_preferences':{const preferences=savePreferences(request);runtime?.emit('reader-event',{type:'appearance',preferences});if(request.values?.language)runtime?.emit('reader-event',{type:'language',language:preferences.language});return preferences;}
      /* 2026-11-27 Settings → 热键 (web/hotkeys-panel.js), also called by the Alt+T 热键 page */
      case 'hotkeys_get':return require('../core/hotkeys.cjs').state(path.join(root,'data','config'));
      case 'hotkeys_save':{const keys=require('../core/hotkeys.cjs'),folder=path.join(root,'data','config');keys.save(folder,request.changes);keys.publish(folder,runtime);return keys.state(folder);}
      /* the log key chosen in the log page before 2026-11-27 (the reader's own storage) is taken over once */
      case 'hotkeys_adopt_log':{const keys=require('../core/hotkeys.cjs'),folder=path.join(root,'data','config');if(keys.adoptLog(folder,request.value))keys.publish(folder,runtime);return keys.state(folder);}
      case 'hotkeys_pause':runtime?.reader?.gal?.send?.({type:'hotkeysPause',paused:request.paused===true});return {paused:request.paused===true};
      case 'asset_get':return require('./assets.cjs').get(root,String(request.slot||'home'));
      case 'asset_preview':return require('./assets.cjs').preview(request.path);
      case 'asset_set':return require('./assets.cjs').set(root,String(request.slot||'home'),request.path);
      case 'asset_clear':return require('./assets.cjs').clear(root,String(request.slot||'home'));
      case 'background':{
        return require('./assets.cjs').get(root,'home');
      }
      case 'save_game':{
        const title=String(request.title||'').trim().slice(0,240);let executable=String(request.executable||'').trim();
        if(!title)throw Error('INVALID_TITLE');
        /* a launch script or shortcut (.bat/.cmd/.lnk): the record keeps the game program it starts, and the script starts it
           (services/launch-script.cjs); a script that cannot be read that far keeps itself until its first start finds the game */
        const scriptPlan=require('./launch-script.cjs').plan(executable),launchScript=scriptPlan?executable:'';if(scriptPlan)executable=scriptPlan.exe||executable;
        if(!path.isAbsolute(executable)||!(launchScript||executable.toLowerCase().endsWith('.exe'))||!fs.existsSync(executable)||!fs.statSync(executable).isFile())throw Error('INVALID_EXECUTABLE');
        const withScript=library=>{const next={...library};if(launchScript){next.launchScript=launchScript;next.executableChosen=true;}else delete next.launchScript;return next;};
        if(request.id){
          const existing=db.prepare('SELECT id,title,executable,original FROM games WHERE id=?').get(String(request.id));if(!existing)throw Error('GAME_NOT_FOUND');
          const original=JSON.parse(existing.original);if(original.library)original.library.exe=executable;
          /* a name the user changed is theirs: seed and VNDB matches no longer replace it (core/library-title.cjs) */
          if(title!==existing.title)original.titleSource='user';
          // vndb: a VNDB entry chosen by the user ("" goes back to automatic matching); left out, it stays as it is.
          const vndb=request.vndb===undefined?undefined:require('./game-enrichment.cjs').vndbIdFrom(request.vndb),vndbChanged=vndb!==undefined&&vndb!==(original.vndbManual||'');
          if(vndbChanged){if(vndb)original.vndbManual=vndb;else delete original.vndbManual;
            const lib=original.library;
            if(lib?.appid&&vndb!==lib.vndbId&&['folder','manual'].includes(lib.source)&&!require('../core/library.cjs').steamAppidFor(executable)){
              lib.appid=null;lib.vndbSteamAppid=null;
            }}
          /* executableChosen: the user picked this program; a folder scan that still finds the old folder keeps it (services/library.cjs) */
          original.library=withScript({...require('./library.cjs').choose(original.library,existing.executable,executable),exe:executable,executableSignature:require('./library.cjs').signature(executable)});
          db.prepare('UPDATE games SET title=?,executable=?,original=? WHERE id=?').run(title,executable,JSON.stringify(original),existing.id);
          require('./series.cjs').autoGroup(db,root);runtime?.metadata().enqueue([existing.id],vndbChanged);require('./torch-receive.cjs').enqueue(root,[existing.id],{force:true,priority:'user'});return {id:existing.id,vndbChanged};
        }
        /* a test / verification copy (tools/game-copies.cjs) never enters the user's own library (services/test-copies.cjs) */
        if(require('./test-copies.cjs').refused(executable))throw Error('TEST_COPY_NOT_ADDED');
        const library=require('./library.cjs'),match=library.matchGame(db,{title,exe:executable},{manual:true});
        const id=match?.id||'game-'+crypto.randomUUID(),original=match?JSON.parse(match.original):{};
        /* E599 (live 2026-11-15: The Shell re-added by hand turned 'manual', MeguLit then started TheShell.exe directly and the game
           stopped at Steam's CODE 00013): the same program of a Steam entry stays a Steam game, so it keeps starting through Steam */
        const sameSteam=match&&!match.removed_at&&original.library?.source==='steam'&&!original.library?.steamRejected&&/^\d+$/.test(String(original.library?.appid||''))&&String(match.executable||'').toLowerCase()===executable.toLowerCase();
        const source=sameSteam?'steam':'manual';
        original.library=withScript({...(sameSteam?original.library:library.choose(original.library,match?.executable,executable)),source,steamRejected:false,dir:path.dirname(executable),exe:executable,executableSignature:library.signature(executable)});
        /* titleAuto: the add dialog filled the name itself (the work's name it looked up, or the folder name); false: the user typed
           it. A folder or program name is replaced by the work's name once the seed or VNDB match is known (core/library-title.cjs) */
        {const T=require('../core/library-title.cjs');original.titleSource=T.isFallback(title,executable)?'folder':request.titleAuto===true?'work':request.titleAuto===false?'user':'scan';}
        if(match)db.prepare("UPDATE games SET title=?,executable=?,source=?,removed_at=NULL,original=? WHERE id=?").run(title,executable,source,JSON.stringify(original),id);
        else db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)').run(id,title,executable,'manual',JSON.stringify(original));
        require('./series.cjs').autoGroup(db,root);runtime?.metadata().enqueue([id]);require('./torch-receive.cjs').enqueue(root,[id],{force:true,priority:'user'});return {id};
      }
      /* the add dialog's name for a picked program: the seed's work name, else VNDB's, else the folder name (core/library-title.cjs) */
      case 'game_title_lookup':{const file=String(request.executable||'').trim();return await require('./game-enrichment.cjs').lookupTitle(root,require('./launch-script.cjs').gameExecutable(file)||file);}
      case 'hidden_games':return db.prepare('SELECT id,title FROM games WHERE hidden_at IS NOT NULL AND removed_at IS NULL ORDER BY title').all();
      case 'library_set_status':{const saved=require('./library-item-actions.cjs').setStatus(db,request);runtime?.bangumi?.().poke();return saved;}
      case 'library_open_directory':return await require('./library-item-actions.cjs').openDirectory(db,root,request);
      case 'set_game_hidden':{
        const result=db.prepare('UPDATE games SET hidden_at=? WHERE id=? AND removed_at IS NULL').run(request.hidden===true?Math.floor(Date.now()/1000):null,String(request.id));
        if(!result.changes)throw Error('GAME_NOT_FOUND');
        return {hidden:request.hidden===true};
      }
      case 'remove_game':{
        const game=db.prepare('SELECT id,title,legacy_id FROM games WHERE id=? AND removed_at IS NULL').get(String(request.id));
        if(!game)throw Error('GAME_NOT_FOUND');
        if(request.permanent===true){
          if(runtime?.reader?.gameId===game.id)throw Error('GAME_RECORDING_ACTIVE');
          db.exec('BEGIN IMMEDIATE');
          try{
            db.prepare('DELETE FROM reading_events WHERE game_id=? OR session_id IN (SELECT id FROM reading_sessions WHERE game_id=?)').run(game.id,game.id);
            for(const table of ['reading_sessions','lookup_events','saved_sentences','examples'])db.prepare('DELETE FROM '+table+' WHERE game_id=?').run(game.id);
            if(game.legacy_id!=null)db.prepare(`DELETE FROM preserved_records WHERE
              (collection='media' AND json_extract(payload,'$.id')=?) OR
              (collection IN ('sessions','sentence_read_events','lookup_events','sentences','word_sentences') AND json_extract(payload,'$.media_id')=?)`).run(game.legacy_id,game.legacy_id);
            require('./library-dedupe.cjs').refreshEditionTitles(db,game.id);
            db.prepare('DELETE FROM games WHERE id=?').run(game.id);
            db.exec('COMMIT');
            require('./sentence-scenes.cjs').removeGame(root,game.id);
          }catch(error){db.exec('ROLLBACK');throw error;}
        }else db.prepare('UPDATE games SET removed_at=? WHERE id=?').run(Math.floor(Date.now()/1000),game.id);
        return {removed:game.id};
      }
      case 'dictionary':{
        const query=String(request.query||'').trim().slice(0,100);
        if(!query)return [];
        if(request.studyLanguage!=null&&require('../core/study-languages.cjs').base(require('./launch-options.cjs').normalizeLanguage(request.studyLanguage))!=='ja')
          return require('./study-learning.cjs').dictionary(root,runtime,query,request.studyLanguage,request.language);
        const online=request.source==='moji'||request.source==='jisho'||request.source==='weblio';/* 2026-11-13 English UI: Jisho (services/jisho-dictionary.cjs) */
        /* #1110 Weblio 国語辞典 / 日中中日辞典 public pages (services/weblio-dictionary.cjs) */
        let entries=request.source==='weblio'?await require('./weblio-dictionary.cjs').lookupWeblio(query,fetch,{root,language:request.language==='en'?'en':'zh'}):request.source==='jisho'?await require('./jisho-dictionary.cjs').lookupJisho(query,fetch,{root}):request.source==='moji'?await require('./moji-dictionary.cjs').lookupMoji(query,fetch,{root}):db.prepare('SELECT DISTINCT e.spelling,e.reading,e.definition FROM dictionary_entries e JOIN dictionary_forms f ON e.id=f.entry_id WHERE f.form=? ORDER BY e.frequency LIMIT 20').all(query);
        /* E457 (user, 2026-11-12: 本地查词 found nothing for 爆裂 or 夢): the dictionary_entries table is only filled by a
           developer tool, so it is empty on every install. The local search now asks the same JMdict the lookup card uses. */
        if(!entries.length&&!online&&runtime){try{const r=await runtime.learning().request('lookup_exact',{text:query,start:0,end:[...query].length},request.language==='en'?'en':'zh');entries=localEntries(r,query);}catch{}}
        /* #1099 the player's own dictionaries are asked with the built-in one; each row carries its dictionary's name */
        if(!online){try{entries=[...entries,...require('./user-dictionaries.cjs').rows(root,[query])];}catch{}}
        if(entries.length&&typeof request.operationId==='string'&&request.operationId.length<100){
          const book=require('./learning-books.cjs').source(db,request.bookId);
          require('./unknown-words.cjs').recordLookupInStore(db,root,{...book,surface:query,operationId:request.operationId,
            sentence:book.bookId?request.sentence:''});
        }
        return entries;
      }
      case 'dictionary_related':{/* 2026-11-13 related words for the dictionary field (services/dict-related.cjs) */const vocab=db.prepare('SELECT spelling,reading,status,definitions FROM visible_vocabulary ORDER BY created_at DESC LIMIT 2000').all();return require('./dict-related.cjs').related({query:String(request.query||'').slice(0,40),reading:String(request.reading||'').slice(0,40),definition:String(request.definition||'').slice(0,400)},{vocab});}
      case 'user_dict_list':return require('./user-dictionaries.cjs').list(root);
      case 'user_dict_import':return await require('./user-dictionaries.cjs').importDictionary(root,String(request.path||''),{name:request.name,studyLanguage:request.studyLanguage});
      case 'user_dict_toggle':return require('./user-dictionaries.cjs').setEnabled(root,String(request.id||''),request.enabled!==false);
      case 'user_dict_move':return require('./user-dictionaries.cjs').move(root,String(request.id||''),Number(request.delta)||0);
      case 'user_dict_rename':return require('./user-dictionaries.cjs').rename(root,String(request.id||''),request.name);
      case 'user_dict_remove':return require('./user-dictionaries.cjs').remove(root,String(request.id||''));
      case 'moji_status':return require('./moji-dictionary.cjs').status({root});
      case 'moji_login_start':return await require('./moji-dictionary.cjs').loginStart({root});
      case 'moji_login_poll':return await require('./moji-dictionary.cjs').loginPoll(String(request.qrcodeId||''),{root});
      case 'moji_logout':return require('./moji-dictionary.cjs').logout({root});
      case 'moji_audio':return await require('./moji-dictionary.cjs').cachedAudio(String(request.id||''),{root});
      case 'moji_word':return await require('./moji-dictionary.cjs').cachedDetail(String(request.id||''),{root});
      case 'moji_prefetch':return require('./moji-dictionary.cjs').prefetch(request.ids,{root});
      case 'moji_comments':return await require('./moji-dictionary.cjs').wordComments(String(request.id||''),request.page,{root});
      case 'record_review':{
        const id=Number(request.id);if(!db.prepare('SELECT id FROM vocabulary WHERE id=?').get(id))throw Error('WORD_NOT_FOUND');
        db.prepare('INSERT INTO review_events(word_id,reviewed_at) VALUES (?,?)').run(id,Math.floor(Date.now()/1000));return {recorded:true};
      }
      case 'history':return require('./history-view.cjs').sessions(db, root, request.includeBooks === true);
      case 'dialogue':return require('./history-view.cjs').dialogue(db, root, request.includeBooks === true);
      case 'update_check':return await require('./update.cjs').check(String(request.current||''),fetch,root);
      case 'update_required_status':return require('./relay-gate.cjs').requiredStatus();
      case 'relay_quota_status':return require('./relay-gate.cjs').quotaStatus();
      case 'update_apply':return await require('./update.cjs').apply(root,String(request.current||''));
      case 'update_start':{const u=require('./update.cjs');u.start(root,String(request.current||''),fetch,{forceLatest:request.forceLatest===true});return u.status();}
      case 'update_take_failure':return require('./update.cjs').takeFailure(root);
      case 'update_status':return require('./update.cjs').status();
      case 'test_build':return {label:String(process.env.MEGULIT_TEST_BUILD||'').trim()};
      case 'update_install':return await require('./update.cjs').install(root);
      /* 2026-11-15 adaptation contribution consent (services/adapter-contrib.cjs): the update card's 同意并下一步 / 不参与, the beta note */
      case 'contrib_consent':return require('./adapter-contrib.cjs').consentState(root);
      case 'contrib_consent_set':return require('./adapter-contrib.cjs').setConsent(root,request.on===true,{source:String(request.source||'card')});
      case 'contrib_notice_seen':return require('./adapter-contrib.cjs').noticeSeen(root);
      case 'contrib_status':return require('./adapter-contrib.cjs').status(root);
      case 'update_hot_failed':return require('./update.cjs').hotFail(root,String(request.reason||''));
      case 'kana_progress':return require('./kana.cjs').read(root);
      case 'kana_progress_save':return require('./kana.cjs').save(root,request.data);
      case 'learning_goal':return require('./learning-goal.cjs').get(root);
      case 'learning_goal_set':return require('./learning-goal.cjs').set(root,request.goal||{});
      case 'learning_level':return require('./learning-level.cjs').get(root);
      case 'learning_level_set':return require('./learning-level.cjs').set(db,root,{level:String(request.level||''),kana:request.kana});
      case 'kana_game_words':return require('./kana.cjs').gameWords(db,request.words);
      case 'vocabulary':{require('./learning-language.cjs').install(db);/* 2026-11-12 each saved word carries its JLPT level (N5–N1) when the open JLPT list has it */const rows=db.prepare('SELECT v.id,v.spelling,v.reading,v.definitions,v.status,v.created_at,learning_word(v.original) AS language,e.text AS example_text,e.game_id AS example_game_id,g.title AS example_title FROM visible_vocabulary v LEFT JOIN visible_examples e ON e.id=(SELECT id FROM visible_examples WHERE word_id=v.id ORDER BY id DESC LIMIT 1) LEFT JOIN games g ON g.id=e.game_id ORDER BY v.created_at DESC,v.id DESC LIMIT 1000').all();let jlpt=null;try{jlpt=require('./learning-insights.cjs').loadJlpt();}catch{}return jlpt?rows.map(r=>({...r,jlpt:r.language==='ja'&&(jlpt.byForm.get(r.spelling)||jlpt.byForm.get(r.reading)||null)?.level||null})):rows;}
      case 'sentences':return require('./saved-sentences.cjs').list(db,{source:request.source,language:request.studyLanguage});
      case 'sentence_save':{const r=require('./saved-sentences.cjs').save(db,{gameId:request.gameId,text:request.text,translation:request.translation,source:request.source});/* a new sentence of the game being read: its clean picture when one matches (async) */if(r.created&&r.game_id&&runtime?.reader?.gameId===r.game_id)require('./sentence-scenes.cjs').attach(runtime.reader,r.id);/* 2026-11-15 its game voice (async) */if(r.id)require('./saved-line-voice.cjs').attach({root,reader:runtime?.reader?.gameId===r.game_id?runtime.reader:null},r.id,r.text);runtime?.emit?.('reader-event',{type:'sentence-saved'});return r;}
      case 'sentence_delete':{const r=require('./saved-sentences.cjs').remove(db,{id:request.id,gameId:request.gameId,text:request.text},{root});runtime?.emit?.('reader-event',{type:'sentence-saved'});return r;}
      case 'sentence_state':return require('./saved-sentences.cjs').state(db,{gameId:request.gameId,text:request.text});
      /* 2026-11-13 the clean game picture kept with a collected sentence (sentence-scenes.cjs); file names are checked strictly */
      case 'game_progress':return require('./game-progress.cjs').tracks(db,root,String(request.id||''),request.locale);
      case 'game_progress_icons':return require('./game-progress.cjs').icons(db,root,String(request.id||''),String(request.source||''),request.keys);
      case 'sentence_scene':return require('./sentence-scenes.cjs').read(root,String(request.id||''),request.file);
      case 'word_trash':return db.prepare('SELECT id,word_id,deleted_at,snapshot FROM visible_word_trash ORDER BY deleted_at DESC,id DESC LIMIT 30').all().map(row=>{const s=JSON.parse(row.snapshot);return {id:row.id,deleted_at:row.deleted_at,spelling:s.word?.spelling || s.spelling || '',reading:s.word?.reading || s.reading || ''};});
      case 'delete_word':return deleteWord(db,Number(request.id));
      case 'restore_word':return restoreWord(db,Number(request.id));
      case 'learning_activity':return require('./learning-activity.cjs').activity(db,request);
      /* Learning from reading: tokenizes the recorded lines not counted yet (needs the reading runtime), then reports
         word frequency, the weekly review list and JLPT coverage. Without the runtime it reports what is counted. */
      case 'reading_insights':{
        const insights=require('./learning-insights.cjs'),gameId=typeof request.gameId==='string'&&request.gameId?request.gameId:null;
        const learning=runtime&&typeof runtime.learning==='function'?runtime.learning():null,ready=!!learning?.installed?.();
        if(ready&&request.count!==false)await insights.refresh(db,text=>learning.tokenize(text),{deadline:Date.now()+8000});
        const result=insights.report(db,{gameId});
        if(ready)await insights.describe(db,[...result.frequent,...result.weekly],(base,key)=>lookupEntry(learning,base,key),{deadline:Date.now()+5000});
        return {...result,counting:ready,gameId};
      }
      /* 学习 → 语法: N5 points with examples from the lines you read and the zero-latency script you reached. */
      case 'grammar_report':{
        const grammar=require('./grammar.cjs'),learning=runtime&&typeof runtime.learning==='function'?runtime.learning():null,ready=!!learning?.installed?.();
        const result=await grammar.report(db,{root,scriptPairs:require('./original-text.cjs').scriptPairs,tokenize:ready&&request.count!==false?text=>learning.tokenize(text):null,deadline:Date.now()+8000});
        return {...result,counting:ready};
      }
      /* 学习 → 语法 › 怎么接: lines from the games you played that use each connection row (services/grammar-forms.cjs) */
      case 'grammar_form_lines':{
        const learning=runtime&&typeof runtime.learning==='function'?runtime.learning():null,ready=!!learning?.installed?.();
        return require('./grammar-forms.cjs').formLines(db,{root,scriptPairs:require('./original-text.cjs').scriptPairs,tokenize:ready?text=>learning.tokenize(text):null,
          point:request.point||{},rows:Array.isArray(request.rows)?request.rows:[],deadline:Date.now()+8000});
      }
      /* 学习 → 语法: grammar cards from the learner's own Anki decks (read here, never shipped), with lines read that contain them */
      case 'grammar_bluebook':{const B=require('./bluebook.cjs'),r=await B.readAll(root,{anki:new(require('../core/anki.cjs').Anki)(),config:runtime?.config?.()||store.readJSON(path.join(root,'data','config','v4-preferences.json'))});return r.available?{...r,examples:await B.examplesForAsync(r.points,await require('./grammar.cjs').candidatesCached(db,{root,scriptPairs:require('./original-text.cjs').scriptPairs}))}:r;}
      case 'grammar_bluebook_import':{const B=require('./bluebook.cjs'),since=Number(request.since)||0,f=B.newDeck(since);if(!f)return {found:false};
        const prev=Number(request.size)||-1;if(f.size!==prev||Date.now()-f.mtime<1500)return {found:true,ready:false,size:f.size,file:path.basename(f.file)};
        const config=runtime?.config?.()||store.readJSON(path.join(root,'data','config','v4-preferences.json'));
        const r=await B.importDeck(f.file,{anki:new(require('../core/anki.cjs').Anki)(),config,open:file=>require('../core/explorer.cjs').open(file,spawn)});
        return {found:true,ready:true,file:path.basename(f.file),...r};}
      /* 学习 → 奖励: magic points, titles and the collected lines */
      case 'learning_rewards':return require('./learning-rewards.cjs').state(db,root);
      case 'learning_reward':return require('./learning-rewards.cjs').add(db,{kind:String(request.kind||''),ref:String(request.ref||''),streak:Number(request.streak)||0,line:request.line&&typeof request.line==='object'?request.line:null,question:String(request.question||'')},root);
      /* 2026-12-12 经验: one service (services/xp.cjs); the rules in services/xp-rules.cjs */
      case 'xp_state':return require('./xp.cjs').state(db,root,{section:String(request.section||'')});
      case 'xp_growth':return require('./xp.cjs').growth(db,root);
      case 'xp_works':return require('./xp.cjs').workXp(db,root,Array.isArray(request.works)?request.works.map(String).slice(0,200):[]);
      case 'xp_sessions':return require('./xp.cjs').sessionXp(db,root,Array.isArray(request.ids)?request.ids:[]);
      case 'learning_album':return require('./learning-rewards.cjs').album(db);
      /* a work's page (web/detail-head.js): the Steam hero on this PC, and the user's own 收藏 */
      case 'detail_banner':return require('./detail-banner.cjs').banner(db,root,request);
      /* 人气 of the works the online results name (web/result-rank.js) */
      case 'work_popularity':return require('./work-store.cjs').popularity(request.titles);
      /* the official stores' results beside them (web/official-stores.js) */
      case 'store_list':return require('./official-stores.cjs').shared.list(root);
      case 'store_search':return require('./official-stores.cjs').shared.search(root,request);
      case 'store_cover':return require('./official-stores.cjs').shared.cover(String(request.url||''));
      case 'store_open':return require('./official-stores.cjs').shared.open(String(request.url||''),spawn);
      case 'library_favorite':return require('./library-marks.cjs').favorite(db,request);
      case 'library_favorite_set':return require('./library-marks.cjs').setFavorite(db,request);
      case 'library_marks':return require('./library-marks.cjs').marks(db,request);
      case 'library_review_set':return require('./library-marks.cjs').setReview(db,request);
      case 'library_note_add':return require('./library-marks.cjs').addNote(db,request);
      case 'library_note_delete':return require('./library-marks.cjs').deleteNote(db,request);
      case 'detail_activity':return require('./detail-activity.cjs').activity(db,root,request);
      case 'grammar_learned':return require('./grammar.cjs').setLearned(db,String(request.point||''),request.learned!==false);
      case 'grammar_answer':return require('./grammar.cjs').recordAnswer(db,String(request.point||''),request.correct===true);
      /* furigana for example sentences on every study page (core/example-ruby.cjs): game ruby → dictionary, names bare */
      case 'example_ruby':return await require('./example-ruby.cjs').exampleRuby(db,runtime?.learning?.()||null,request.items);
      case 'grammar_anki':{
        const grammar=require('./grammar.cjs'),insights=require('./learning-insights.cjs'),e=request.example||{},text=String(e.text||'').slice(0,1000);if(!text)throw Error('INVALID_READER_TEXT');
        const start=Number(e.start)||0,end=Number(e.end)||0,picked=insights.pickTranslation({human:insights.isHuman(e.translationSource)?{text:e.translation,source:e.translationSource}:null,machine:insights.isHuman(e.translationSource)?'':String(e.translation||'')});
        const extra={translation:picked.translation.slice(0,1000),translationSource:picked.translationSource,gameTitle:String(e.title||'').slice(0,200)};
        try{const learning=runtime?.learning?.();if(learning?.installed?.())extra.sentenceHtml=require('../core/example-ruby.cjs').exampleCardHtml(text,learning.readings.resolve(await learning.tokenize(text)),{pairs:Array.isArray(e.ruby)&&e.ruby.length?e.ruby:require('./example-ruby.cjs').gameRubyOf(db,text),start,end});}catch{}
        if(!extra.sentenceHtml){const chars=[...text],h=v=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));extra.sentenceHtml=h(chars.slice(0,start).join(''))+'<b class="tm-hl">'+h(chars.slice(start,end).join(''))+'</b>'+h(chars.slice(end).join(''));}
        const config=runtime?.config?.()||store.readJSON(path.join(root,'data','config','v4-preferences.json'));
        return await require('./card-queue.cjs').of(root).save(grammar.ankiWord(String(request.point||''),String(request.title||''),String(request.gist||''),{text},request.level),config,null,extra,{client:new(require('../core/anki.cjs').Anki)()});
      }
      /* 2026-11-14 读过的词 › JLPT 覆盖: one level's words (optionally one game's), and meanings for the rows on screen */
      case 'jlpt_words':return require('./learning-insights.cjs').jlptWords(db,{level:String(request.level||''),gameId:typeof request.gameId==='string'&&request.gameId?request.gameId:null});
      case 'jlpt_describe':{const learning=runtime&&typeof runtime.learning==='function'?runtime.learning():null;
        return require('./learning-insights.cjs').jlptDescribe(db,request.items,learning?.installed?.()?(base,key)=>lookupEntry(learning,base,key):null);}
      case 'reading_save_word':{
        if(!runtime)throw Error('PERSISTENT_RUNTIME_REQUIRED');const insights=require('./learning-insights.cjs'),key=String(request.key||'').slice(0,40),base=String(request.base||key).slice(0,40);if(!key)throw Error('WORD_NOT_FOUND');
        const entry=await lookupEntry(runtime.learning(),base,key);const was=entry?.id?db.prepare('SELECT status FROM vocabulary WHERE id=?').get(entry.id)?.status:undefined;const saved=insights.saveWord(db,entry,insights.exampleLine(db,key,typeof request.gameId==='string'?request.gameId:null),{status:Number.isInteger(request.status)?request.status:null});
        if(Number.isInteger(request.status)&&request.status>(was??0)){try{require('./xp.cjs').award(db,root,'wordStatus',{id:entry.id,from:was??0,to:request.status});}catch(error){console.warn('xp word status',error.message);}}
        runtime.emit?.('reader-event',{type:'word-status-changed'});return saved;
      }
      case 'statistics':return require('./statistics.cjs').statistics(db,request);
      case 'focus_game':{const game=db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(String(request.id));if(!game)throw Error('GAME_NOT_FOUND');return {status:await require('./game-process.cjs').gameProcess(root,game.executable,{focus:true})};}
      case 'owner_test_status':return require('../core/owner-tests.cjs').status(root);
      /* 「启动中，点击取消」: the running start stops waiting (services/game-readiness.cjs); a game that already opened is left alone */
      case 'launch_cancel':if(runtime?.launchBusy)runtime.launchCancelled=true;return {cancelled:runtime?.launchBusy===true};
      case 'launch_running':return require('./launch-options.cjs').running(runtime);
      case 'launch_progress':return launchProgress.get(String(request.id))||{p:0,state:'idle',next:.08};
      case 'learning_mode':return await require('./launch-options.cjs').setDefault(root,runtime,request.enabled,db);
      case 'language_source':return require('./language-source.cjs').handle(root,db,runtime,request);
      case 'launch_options':return request.includeScripts===true?
        await require('./launch-options.cjs').details(db,root,runtime,String(request.id)):
        require('./launch-options.cjs').get(db,root,String(request.id));
      case 'launch_options_save':return require('./launch-options.cjs').save(db,root,String(request.id),request,runtime);
      /* the game's disc image (services/launch-disc.cjs): look at a picked file, keep it ('' forgets it), install the mounting tool */
      case 'launch_disc_check':return {image:require('./launch-disc.cjs').check(String(request.image||''))};
      case 'launch_disc_save':{const id=String(request.id);if(!db.prepare('SELECT 1 FROM games WHERE id=? AND removed_at IS NULL').get(id))throw Error('GAME_NOT_FOUND');return {disc:require('./launch-disc.cjs').save(root,id,String(request.image||''))};}
      case 'launch_disc_support':return {support:require('./launch-disc.cjs').support(db.prepare('SELECT executable FROM games WHERE id=? AND removed_at IS NULL').get(String(request.id))?.executable)};
      case 'launch_disc_install':return await require('./launch-disc.cjs').install(root);
      /* 2026-12-22 how the dialogue is shown (replace the game text or the cover frame): asked once per work, services/launch-display.cjs */
      case 'launch_display':return await require('./launch-display.cjs').state(db,root,String(request.id));
      case 'launch_display_save':return await require('./launch-display.cjs').save(db,root,String(request.id),request.display,runtime);
      case 'launch_prepare':{
        if(runtime?.launchBusy)throw Error('LAUNCH_BUSY');
        const choice=require('./launch-options.cjs').resolve(db,root,String(request.id),request);
        if(choice.mode==='learn')await runtime?.setLaunchMode('learn');
        return choice;
      }
      case 'launch':return await require('./launch-options.cjs').run(db,root,runtime,String(request.id),request,launch);
      /* E-DRM: the words for a DRM launch failure (which program, which licence check, what to choose instead) */
      case 'launch_hint':{const row=db.prepare('SELECT executable,original FROM games WHERE id=?').get(String(request.id));if(!row?.executable)return {text:''};
       /* 2026-12-19 the program's own files that are gone, named (core/launcher-imports.cjs) */
       {const lack=require('../core/launcher-imports.cjs').missing(row.executable);if(lack.length){const exe=path.basename(row.executable),files=lack.map(x=>x.file).join(', '),moved=lack.some(x=>x.backup),locale=String(request.locale||'zh');
        const words={zh:moved?exe+' 启动时要加载 '+files+'，但它已被「换成日文」移进备份文件夹，所以游戏一启动就退出。到「工具 › 换成日文」点「还原」放回它，就能照常启动（这个版本没法只靠移走补丁换成日文，可以从日文原版导入）':exe+' 启动时要加载 '+files+'，但游戏文件夹里没有这个文件，所以游戏一启动就退出。请从游戏或补丁的原始压缩包里把它放回游戏文件夹',
         en:moved?exe+' loads '+files+' when it starts, but Switch to Japanese moved it into a backup folder, so the game quits at once. Choose Undo in Tools › Switch to Japanese to put it back (this release cannot switch to Japanese by moving the patch aside; import the Japanese release instead)':exe+' loads '+files+' when it starts, but the file is not in the game folder, so the game quits at once. Put it back from the game or patch archive',
         ja:moved?exe+' は起動時に '+files+' を読み込みますが、「日本語版へ」でバックアップに移されたため、すぐ終了します。「ツール › 日本語版へ」の「元に戻す」で戻すと起動できます（この版はパッチを外すだけでは日本語にできません。日本語版から取り込んでください）':exe+' は起動時に '+files+' を読み込みますが、ゲームフォルダーにないため、すぐ終了します。ゲームかパッチの元のアーカイブから戻してください'};
        return {text:words[locale]||words.zh};}}let lib={};try{lib=JSON.parse(row.original||'{}').library||{};}catch{}
       const drm=require('../core/drm-wrap.cjs');let plan=null;try{plan=drm.plan(row.executable,{allowTranslated:true,chosen:lib.executableChosen===true&&!lib.drm,source:require('../core/steam-owned.cjs').launchAppid(row.executable,lib)?'steam':lib.source});}catch{}return {text:drm.hint(plan,String(request.locale||'zh'))};}
      case 'migration_status':return store.readJSON(path.join(root,'migration','migration-report.json'));
      default:throw Error('UNKNOWN_ACTION');
    }
  })();}finally{db.close();}
}
if(require.main===module) {
  let input='';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data',chunk=>{input+=chunk;if(input.length>MAX_INPUT){process.stderr.write('Request too large');process.exit(1);}});
  process.stdin.on('end',async()=>{
    try {const data=await dispatch(JSON.parse(input));process.stdout.write(JSON.stringify({ok:true,data}));}
    catch(error) {
      fs.mkdirSync(path.join(root,'logs'),{recursive:true});
      // Only controlled error codes are returned; never log request data.
      const code=/^[A-Z_]+$/.test(error.message)?error.message:'SERVICE_FAILED';
      fs.appendFileSync(path.join(root,'logs','service.log'),new Date().toISOString()+' '+code+'\n');
      process.stdout.write(JSON.stringify({ok:false,error:code}));
    }
  });
}
module.exports={dispatch,deleteWord,restoreWord,launch,cleanUiState,localEntries};
