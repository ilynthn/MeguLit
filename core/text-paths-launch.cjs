// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Text architecture ③ at launch (docs/text-architecture.md). services/bridge.cjs asks prepare() before it starts a
   game itself; when an engine path applies and is allowed, the start is adjusted:
     web   (NW.js / Electron shell next to the program): Chromium's remote debugging switches on a free loopback port;
     unity (Mono or IL2CPP, pack "unity-text" installed): the program in MeguLit's shadow folder, Steam's app id in the
           environment so Steam does not restart it from the real folder.
   KiriKiri and Ren'Py need nothing at launch: HookBridge loads their DLLs into the running game.
   A web engine whose profile says its page is the line (source.textPath: TyranoScript, RPG Maker MV/MZ nobody calibrated) takes
   the web path without the owner switch; the start changes only by Chromium's loopback debugging switches.
   The returned session connects after the start (connect(pid)), feeds ToMe_CHARS records to the hook reader and
   follows its replacement switch (hide) and source lines (want). Off unless the caller passes enabled (the owner's
   "MeguLit draws all text" switch), and per game off once the crash canary tripped. */
const path=require('node:path');
const {Canary}=require('./text-paths.cjs');
const W=require('./text-paths-web.cjs'),U=require('./text-paths-unity.cjs');

/* 2026-12-04 (player, v1.4.27, ひぐらしのなく頃に奉 綿流し編: the original stayed under the reader's line): the plugin pack was only
   ever staged into test builds (runtime/unity-text), so no released install had one and the hide never started. It ships with
   the program in setup/unity-text (pack.json lists its files); a pack a test build stages into runtime/unity-text comes first. */
function unityPack(root){const fs=require('node:fs');for(const dir of [path.join(root,'runtime','unity-text'),path.join(root,'setup','unity-text')]){try{if(fs.existsSync(path.join(dir,'MeguLitUnityText.dll')))return dir;}catch{}}return null;}

async function prepare({root,exe,profile={},original=null,gameId=null,title='',enabled=false,ownerTestGrant=null,shadowRoot=null,unityPlugin=null,trace=()=>{},elevation=require('../services/elevation.cjs')}){
 if(!exe||require('./library-mode.cjs').libraryOnly(root))return null;
 /* An opaque, locally validated test grant is independent of compositor/roles. The session rechecks both the
    authority and the exact executable/effective Lua members before creating any private launch files. */
 if(ownerTestGrant){const canary=new Canary(root,exe);canary.settle();if(canary.allowed('artemis')){
  const a=await require('./artemis-session.cjs').prepare({root,exe,ownerTestGrant,shadowRoot,steamAppId:require('./steam-owned.cjs').launchAppid(exe,profile)||null,canary,trace});if(a)return a;
 }}
 const O=require('./owner-tests.cjs'),Profiles=require('./profiles/index.cjs'),unity=U.unityGame(exe),pack=unityPack(root);
 const unityProfile=!!pack&&unity==='mono'?Profiles.profileFor({engine:'unity',exe,title,folder:path.dirname(exe)}):null;
 const legacyDialogue=!!unityProfile&&U.legacyDialogue(exe)&&Profiles.get(unityProfile,'hide.legacyUnityDialogue',false)===true;
 /* KEMCO's message component (core/profiles/engines/kemco.cjs): its uncalibrated layer turns draw.kemcoSprites on, and that alone
    opens the Unity path, so a game added to the library hides and draws from its first line without the owner switch. Asked of the
    profile the game will run with (launchProfile below), so a player's or a calibration's own setting for this key decides here too */
 const running=()=>require('../services/self-check-live.cjs').launchProfile(root,exe,{original:original||{library:profile},title,gameId});
 const kemcoComponent=!!unityProfile&&!!Profiles.unityComponent(exe)&&Profiles.get(await running(),'draw.kemcoSprites',false)===true;
 const privateSource=unity==='il2cpp'&&O.allowed(ownerTestGrant,{exe,engine:'unity',capability:'diagnostic-input'}),privateRgss=Profiles.engineId(profile.engine)==='rgss'&&O.allowed(ownerTestGrant,{exe,engine:'rgss',capability:'roles'});
 /* source.textPath (core/profiles/defaults.cjs): a web engine whose page is the line takes the web path without the owner switch.
    The profile is the one the game will run with (services/self-check-live.cjs launchProfile: the reader's input, the exe's hash and
    the diffs this PC holds for it), so a game calibrated by its exe starts as it did before this layer */
 const pageLine=!enabled&&!!W.chromiumShell(exe)&&Profiles.get(await running(),'source.textPath',false)===true;
 if(!enabled&&!privateSource&&!privateRgss&&!legacyDialogue&&!kemcoComponent&&!pageLine)return null;
 const canary=new Canary(root,exe);const off=canary.settle();if(Object.keys(off||{}).length)trace('text-paths-canary',{off:Object.keys(off)});
 const steam=require('./steam-owned.cjs').launchAppid(exe,profile)||null; /* E-SteamOwned */
 const steamEnv=steam?{SteamAppId:steam,SteamGameId:steam,SteamOverlayGameId:steam}:{};
 if(require('./profiles/index.cjs').engineId(profile.engine)==='rgss'&&canary.allowed('rgss')){
  const R=require('./text-paths-rgss.cjs');let session;
  try{const resolved=require('./owner-tests.cjs').apply(R.launchProfile({root,exe,profile,title}),ownerTestGrant,{exe,engine:'rgss',prepared:true});if(resolved.draw?.roles!==true)return null;
   const source=R.plan(exe,{ownerTestGrant});session=new R.RgssTextPath();session.drawConfig(resolved.draw);const port=await session.listen(),sh=R.makeShadow({source,shadowRoot:shadowRoot||path.join(root,'data','rgss-shadow'),port,token:session.token});
   if(ownerTestGrant&&!await require('./owner-tests.cjs').registerLaunch(ownerTestGrant,{exe:sh.exe,engine:'rgss',artifact:sh})){session.stop();trace('text-paths-rgss-skipped',{error:'RGSS_OWNER_ALIAS_REJECTED'});return null;}
   const privateGrant=source.generation?ownerTestGrant:null;
   if(privateGrant){const stop=session.stop.bind(session),unsub=O.onRevoke(privateGrant,()=>session.stop());session.stop=()=>{if(session.stopped)return;stop();unsub();O.revoke(privateGrant);};}
   trace('text-paths-rgss',{shadow:sh.shadow,reused:sh.reused,files:sh.files,bytes:sh.bytes,generation:source.generation||2});return {path:'rgss',exe:sh.exe,args:[],env:steamEnv,cwd:sh.shadow,session,ownerTestGrant:privateGrant,observeProcess:privateGrant?p=>O.allowed(privateGrant,{exe:sh.exe,engine:'rgss',capability:'roles'})&&O.bind(privateGrant,{pid:p.pid,birth:p.started}):null,connect:async()=>true};
  }catch(error){session?.stop();trace('text-paths-rgss-skipped',{error:error.message});return null;}
 }
 if(W.chromiumShell(exe)&&canary.allowed('web')){
  const L=require('./nw-link.cjs'),pkg=L.linkable(exe);
  if(pkg){const session=new W.WebTextPath({link:true,canary});
   try{const {port,token}=await session.listen();if(require('./library-mode.cjs').libraryOnly(root)){await session.stop();return null;}
    let sh;try{sh=L.makeShadow({exe,pkg,port,token,shadowRoot});}catch(error){
     trace('text-paths-web-own-shadow',{error:String(error?.code||error?.message||error).slice(0,80)});
     const guard=await elevation.elevated()?await elevation.installationLock(root):'open';if(guard==='unknown')throw Error('NW_SHADOW_UNSAFE');
     sh=L.makeShadow({exe,pkg,port,token,shadowRoot:L.ownRoot(root,guard==='locked'),copy:true});
    }
    trace('text-paths-web-linked',{shadow:sh.shadow,links:sh.links,copies:sh.copies,junctions:sh.junctions});
    return {path:'web',exe:sh.exe,args:[],env:steamEnv,cwd:sh.shadow,session,connect:()=>session.attachWhileRunning({onRound:(ok,round)=>{if(ok||round===1)trace('text-paths-web',{attached:ok,linked:true,...(round>1?{round}:{}),...session.discovery});}})};
   }catch(error){await session.stop().catch(()=>{});trace('text-paths-web-link-skipped',{error:String(error?.code||error?.message||error).slice(0,80)});return null;}}
  const port=await W.freePort();if(require('./library-mode.cjs').libraryOnly(root))return null;const session=new W.WebTextPath({port,canary});
  const args=W.launchArgs(port);trace('text-paths-web-prepared',{exe:path.basename(exe),args});
  return {path:'web',exe,args,env:steamEnv,cwd:path.dirname(exe),session,
   connect:()=>session.attachWhileRunning({onRound:(ok,round)=>{if(ok||round===1)trace('text-paths-web',{attached:ok,port,...(round>1?{round}:{}),...session.discovery});}})};
 }
 const kind=pack&&unity,il2cppReady=kind==='il2cpp'&&require('node:fs').existsSync(path.join(pack,'MeguLitUnityText.IL2CPP.dll'));
 /* BepInEx crashes Unity 5.2; there the hook DLL starts the plugin from the 07th TextController (legacy dialogue only) */
 const loader=kind==='mono'&&!U.monoLoaderCompatible(exe)?'hook':'doorstop';
 if(loader==='hook'&&!legacyDialogue){trace('text-paths-unity-skipped',{error:'UNITY_MONO_LOADER_INCOMPATIBLE'});return null;}
 if(kind==='il2cpp'&&!privateSource){trace('text-paths-unity-skipped',{error:'UNITY_IL2CPP_PRIVATE_GRANT_REQUIRED'});return null;}
 if(pack&&(kind==='mono'||il2cppReady)&&!U.modded(exe)&&canary.allowed('unity')){
  const seed=kind==='mono'&&Profiles.findGame({exe,title})?.game;
  let form=null;
  if(enabled&&seed?.ext?.utageForm){
   const exeSha256=require('./game-print.cjs').exeHash(exe);
   const effective=profile.layers&&profile.source?profile:Profiles.profileFor({exe:path.basename(exe),title,exeSha256,engine:profile.engine});
   if(effective.source.formLabels&&seed.match.exeSha256.includes(exeSha256))form=seed.ext.utageForm;
  }
  const session=new U.UnityTextPath({canary,form,sourceOnly:kind==='il2cpp'});session.legacyDialogue=legacyDialogue;const port=await session.listen();
  if(require('./library-mode.cjs').libraryOnly(root)){await session.stop();return null;}
  /* #2601: an elevated MeguLit starts the game elevated. In an installation only administrators can change, the loader and plugins then come
     from there too and are locked and checked before every start (services/elevation.cjs lockShadow); when that fails the game starts from
     its own folder without the plugin, the trace tells the launch (services/bridge.cjs) and the page says why. Where anyone can change
     MeguLit's own files, locking these would protect nothing: as before */
  const skip=async(error,extra={})=>{await session.stop();trace('text-paths-unity-skipped',{error,...extra});return null;};
  const guard=await elevation.elevated()?await elevation.installationLock(root):'open';
  if(guard==='unknown')return skip('UNITY_SHADOW_UNSAFE');
  const locked=guard==='locked';
  let sh;try{sh=U.makeShadow({exe,shadowRoot:shadowRoot||U.shadowRoot(root,locked),moveFrom:locked&&!shadowRoot?U.shadowRoot(root,false):null,pack,plugin:unityPlugin,port,form:!!form,sourceScope:session.il2cpp?.scope,steamAppId:steam,legacy:legacyDialogue,loader});}catch(e){return skip(e.message,e.cause?.code?{code:e.cause.code}:{});}
  if(locked){const done=await elevation.lockShadow(root,sh.shadow);if(!done.ok)return skip('UNITY_SHADOW_UNSAFE',{code:done.code});}
  if(ownerTestGrant&&!await require('./owner-tests.cjs').registerLaunch(ownerTestGrant,{exe:sh.exe,engine:'unity'})){await session.stop();trace('owner-test-shadow-refused');return null;}
  trace('text-paths-unity',{shadow:sh.shadow,links:sh.links,copies:sh.copies,junctions:sh.junctions});
  if(session.il2cpp){const unsub=O.onRevoke(ownerTestGrant,()=>{session.stop().catch(()=>{});});session.sourceCleanup=()=>{unsub();O.revoke(ownerTestGrant);};}
  return {path:'unity',kind,ownerTestGrant,exe:sh.exe,args:[],env:sh.textDir?{...steamEnv,MEGULIT_UNITY_TEXT_DIR:sh.textDir}:steamEnv,cwd:sh.shadow,session,
   observeProcess:kind==='il2cpp'?p=>{const bound=O.bind(ownerTestGrant,{pid:p.pid,birth:p.started});if(bound&&!session.armed){canary.arm('unity');session.armed=true;}return bound;}:null,connect:async()=>true};
 }
 return null;
}

/* Connect a prepared session to the hook reader (core/hook-native.cjs): records in, replacement switch and lines out. */
function attach(prepared,hook){if(!prepared?.session||!hook)return;const s=prepared.session;
 /* the engine the page names (TyranoScript, RPG Maker MV/MZ) is learned like the engine a hook names: the run's one entry for it */
 if(prepared.path==='web'){s.onEngine=name=>hook.learnEngine?.(name);if(s.engineName)hook.learnEngine?.(s.engineName);
  s.pageAtBottom=()=>require('./profiles/index.cjs').get(hook.profile,'placement.webPageBottom',false)===true;
  const size=hook.windowState?.layout?.clientWidth?hook.windowState.layout:hook.windowState;s.setClient?.(size?.clientWidth,size?.clientHeight);}
 if(prepared.path==='web'&&prepared.owner){
  s.owner=prepared.owner;
  /* source.textPath: the page keeps the game's text hidden while the reader only lowers its window between lines (WebTextPath.setSurface) */
  s.holdLowered=()=>require('./rpgm-source.cjs').holds(hook,s);
  s.setSurface?.(hook.readerSurface);
 }
 let rgssShown=null;
 if(prepared.path==='rgss'&&prepared.ownerTestGrant)s.onClear=m=>{if(!rgssShown||hook.textPath!==s||hook.state?.hookSourceOrigin!=='rgss'||hook.state.hookSequence!==rgssShown.sequence||m.line!==rgssShown.line||m.text!==rgssShown.text||m.pid!==rgssShown.pid||m.birth!==rgssShown.birth)return;rgssShown=null;hook.lastSource='';hook.lastSourceAt=0;hook.pageReset?.();hook.pageText?.reset?.();hook.notify?.({hookSource:'',hookSpeaker:'',hookSourceRuby:[],hookSourceOrigin:'leave',hookSequence:(hook.state.hookSequence||0)+1,receivedText:false,hookMessage:'RGSS 原文已清空'});};
 if(prepared.path==='rgss'){s.owner=()=>hook.wanted===false||hook.disposed||hook.stopPending||hook.stopError||prepared.ownerTestGrant&&(hook.wanted!==true||hook.ownerTestGrant!==prepared.ownerTestGrant||!require('./owner-tests.cjs').allowed(prepared.ownerTestGrant,{exe:prepared.exe,engine:'rgss',capability:'roles'}))?0:hook.gamePid?.()||hook.target?.pid||0;s.ownerBirth=()=>String(hook.target?.started||hook.windowState?.gameStarted||'');}
 if(prepared.path==='artemis'){
  const current=m=>hook.textPath===s&&hook.wanted!==false&&!hook.disposed&&!hook.stopPending&&!hook.stopError&&s.permission()&&s.owner&&m?.artemisOwner&&hook.target?.pid===s.owner.pid&&hook.target?.started===s.owner.started&&m.artemisOwner.pid===s.owner.pid&&m.artemisOwner.started===s.owner.started;
  let rubyOwner=null,speakerOwner=null,sourceOwner=null,pendingOwner=null;
  const clearRuby=()=>{if(rubyOwner)for(const key of rubyOwner.keys)if(hook.sourceRuby?.get(key)===rubyOwner.pairs)hook.sourceRuby.delete(key);rubyOwner=null;};
  s.onStop=()=>{clearRuby();if(hook.speaker===speakerOwner)hook.speaker=null;speakerOwner=null;
   // A revoked input session must withdraw its current Reader row, including synchronous revocation during notify.
   const owns=o=>o&&hook.state?.hookSourceOrigin==='artemis-lua-input'&&hook.state.hookSequence===o.sequence&&(o.text===undefined||hook.state.hookSource===o.text);
   const shown=owns(sourceOwner)||owns(pendingOwner);sourceOwner=null;if(!shown)return;
   hook.lastSource='';hook.lastSourceAt=0;hook.pageReset?.();hook.pageText?.reset?.();
   hook.notify?.({hookSource:null,hookSpeaker:'',hookSourceRuby:[],hookSourceOrigin:'leave',hookSequence:hook.state.hookSequence+1,receivedText:false});
  };
  s.onSource=m=>{if(!current(m))return false;const previous=rubyOwner;clearRuby();const before=hook.state?.hookSequence||0,chars=[...m.text];
   const pairs=m.artemisRuby.map(([at,n,reading])=>[chars.slice(at,at+n).join(''),reading,chars.slice(0,at).filter(c=>!/\s/u.test(c)).length]);
   if(pairs.length){const keys=[...new Set([m.text,m.text.replace(/\s+/g,'')])],map=hook.sourceRuby||(hook.sourceRuby=new Map());for(const key of keys)map.set(key,pairs);while(map.size>64)map.delete(map.keys().next().value);rubyOwner={keys,pairs};}
   const previousPending=pendingOwner,pending={sequence:before+1};pendingOwner=pending;
   try{hook.source(m,'Artemis Lua input');}finally{
    if(hook.state?.hookSequence===pending.sequence&&hook.state.hookSourceOrigin==='artemis-lua-input'&&typeof hook.state.hookSource==='string')sourceOwner={sequence:pending.sequence,text:hook.state.hookSource};
    pendingOwner=previousPending;
   }
   const accepted=current(m)&&Number.isSafeInteger(hook.state?.hookSequence)&&hook.state.hookSequence>before&&hook.state.hookSourceOrigin==='artemis-lua-input'&&hook.state.hookSource===m.text;
   if(!accepted){clearRuby();if(previous&&current(m)){const map=hook.sourceRuby;for(const key of previous.keys)if(!map.has(key))map.set(key,previous.pairs);rubyOwner=previous;}}return accepted;};
  /* Semantic input metadata is deliberately not CHARS/UI rectangles or a current-pixel visibility acknowledgement. */
  s.onSemantic=m=>{if(!current({artemisOwner:m.owner}))return;
   if(m.role==='name'){const name=require('./hook-native.cjs').speakerName(m.text);speakerOwner=name?{text:name,at:hook.now()}:null;hook.speaker=speakerOwner;if(name)hook.noteSpeaker?.(name);return;}
   hook.trace?.('artemis input role='+m.role+' variant='+(m.variant||'-')+' chars='+[...m.text].length);};
  s.onStatus=st=>hook.trace?.('text path artemis: '+st);hook.attachTextPath?.(s);return;
 }
 if(s.il2cpp){
  const O=require('./owner-tests.cjs'),{sameOwner}=require('./unity-kemco-source.cjs');
  s.canSource=owner=>prepared.path==='unity'&&hook.textPath===s&&hook.wanted===true&&hook.ownerTestGrant===prepared.ownerTestGrant&&!hook.disposed&&!hook.stopPending&&!hook.stopError&&sameOwner(hook.target,owner)&&O.allowed(prepared.ownerTestGrant,{exe:prepared.exe,engine:'unity',capability:'diagnostic-input'})&&O.matches(prepared.ownerTestGrant,{pid:owner.pid,birth:owner.started});
  s.onSource=m=>{if(!s.canSource(m.unityOwner))return false;hook.source(m,m.sourceName);return true;};
  s.onClear=m=>{
   const shown=hook.il2cppShown;if(hook.textPath!==s||!shown||!sameOwner(shown.authority.unityOwner,m.unityOwner)||hook.state?.hookSourceOrigin!=='unity-il2cpp'||hook.state.hookSequence!==shown.sequence||!m.all&&shown.authority.il2cppStream!==m.il2cppStream)return;
   hook.il2cppShown=null;hook.lastSource='';hook.lastSourceAt=0;hook.pageReset?.();hook.pageText?.reset?.();hook.clearChoices?.('unity source cleared');
   hook.notify?.({hookSource:'',hookSpeaker:'',hookSourceRuby:[],hookSourceOrigin:'leave',hookSequence:(hook.state.hookSequence||0)+1,receivedText:false,hookMessage:'Unity 原文已清空'});
  };
 }else{
 let kemcoShown=null;/* the line this session gave and the reader took: its page, text and place in the reader's sequence */
 s.onSource=m=>{if(prepared.path==='web'&&(m?.engine==='rpgm'||m?.engine==='web'))return require('./rpgm-source.cjs').deliver(hook,s,m);const {sameOwner}=require('./unity-kemco-source.cjs');
  if(prepared.path==='rgss'){
   const grantCurrent=()=>!prepared.ownerTestGrant||hook.wanted===true&&hook.ownerTestGrant===prepared.ownerTestGrant&&require('./owner-tests.cjs').allowed(prepared.ownerTestGrant,{exe:prepared.exe,engine:'rgss',capability:'roles'})&&require('./owner-tests.cjs').matches(prepared.ownerTestGrant,{pid:m.pid,birth:s.birth});
   const current=()=>grantCurrent()&&hook.textPath===s&&!hook.disposed&&!hook.stopPending&&!hook.stopError&&hook.wanted!==false&&!s.stopped&&s.roles&&s.generation===m.generation&&hook.gamePid?.()===m.pid&&s.body.get(m.line)?.text===m.text;
   if(!current()||typeof hook.emitSource!=='function')return false;
   if(hook.state?.hookSourceOrigin!=='rgss'&&hook.sameAsLast?.(m.text))return true;
   const before=hook.state?.hookSequence||0;hook.emitSource(m.text,'rgss','rgss',m.line);
   const accepted=current()&&Number.isSafeInteger(hook.state?.hookSequence)&&hook.state.hookSequence>before&&hook.state.hookSourceOrigin==='rgss'&&hook.state.hookSourceLine===m.line;
   if(accepted&&prepared.ownerTestGrant)rgssShown={line:m.line,text:m.text,pid:m.pid,birth:s.birth,sequence:hook.state.hookSequence};return accepted;
  }
  const current=()=>prepared.path==='unity'&&hook.textPath===s&&!hook.disposed&&!hook.stopPending&&!hook.stopError&&sameOwner(hook.target,m?.unityOwner);
  if(!current())return false;const before=hook.state?.hookSequence||0;
  /* the page comes back from under the game's menu or log with the line the reader still has: that is the same line, not a new one
     (sent again it was dropped as a repeat every 100 ms and never accepted) */
  if(kemcoShown&&kemcoShown.page===m.kemcoPage&&kemcoShown.text===m.text&&kemcoShown.sequence===before&&hook.state?.hookSourceOrigin==='unity-kemco'&&hook.state.hookSource===m.text)return true;
  hook.source(m,'KEMCO Message');
  const accepted=current()&&Number.isSafeInteger(hook.state?.hookSequence)&&hook.state.hookSequence>before&&hook.state.hookSourceOrigin==='unity-kemco'&&hook.state.hookSource===m.text;
  if(accepted)kemcoShown={page:m.kemcoPage,text:m.text,sequence:hook.state.hookSequence};return accepted;
 };
 }
 if(s.form){
  s.onForm=item=>{if(hook.textPath===s&&(!item.visible||hook.wanted!==false))hook.emit(item);};
  s.onFormState=visible=>{
   if(hook.textPath!==s)return;
   if(hook.enabled&&!hook.suspended&&!hook.disposed&&!hook.stopPending&&!s.stopping)hook.send(visible?{type:'disable',reason:'interface-form'}:{type:'enable'});
   if(!visible)return;
   hook.lastSource='';hook.speaker=null;hook.pageReset();hook.pageText?.reset();
   hook.clearChoices('Utage form');hook.notify({hookSource:'',hookSpeaker:'',hookSequence:(hook.state.hookSequence||0)+1,receivedText:false});
  };
 }
 if(prepared.path==='unity')s.onPosition=m=>{if(hook.textPath===s)hook.emit(m);};
 if(prepared.path==='web')s.onTyped=()=>require('./rpgm-source.cjs').typing(hook,s);
 s.onChars=line=>{if((prepared.path!=='rgss'&&prepared.path!=='web')||hook.textPath===s)hook.charRects(line);};s.onStatus=st=>hook.trace?.('text path '+prepared.path+': '+st);hook.attachTextPath?.(s);
 if(s.formActive){s.onFormState(true);for(const item of s.formItems.values())s.onForm(item);}
}

/* ③ dot font at the source (native/fontdot, docs/text-architecture.md): when ① starts the game through MeguLitLaunch
   (compositor mode), MeguLitFontDot<bit>.dll rides along in MEGULIT_LAUNCH_EXTRA and is loaded while the game is still
   suspended. Off with MEGULIT_FONTDOT_OFF=1, without the DLL, or once the crash canary saw the game die with it. The DLL
   itself serves dots only while the compositor's heartbeat says it is presenting (else the real fonts). */
function fontDot(root,exe,early,trace=()=>{}){
 /* 2026-11-21 (owner: 打点可以不要了，精度差、容易漏点) the dot font is retired: never loaded into a game. Kept as code only so an
    old install's canary record still reads; MEGULIT_FONTDOT_FORCE=1 (tests, research) is the one way in */
 if(require('./library-mode.cjs').libraryOnly(root))return null;
 if(process.env.MEGULIT_FONTDOT_FORCE!=='1')return null;
 if(!early||process.env.MEGULIT_FONTDOT_OFF==='1')return null;/* dot font = marks: only with the capture compositor (off by default since 2026-11-14) */if(process.env.MEGULIT_CAPTURE_COMPOSITOR!=='1')return null;
 const bit=/MeguLitLaunch32\.exe$/i.test(early.file)?'32':'64',dll=path.join(root,'native','MeguLitFontDot'+bit+'.dll');
 if(!require('node:fs').existsSync(dll))return null;
 const canary=new Canary(root,exe);canary.settle();
 if(!canary.allowed('fontdot')){trace('fontdot-off',{reason:canary.read().off?.fontdot?.reason||''});return null;}
 early.env={...early.env,MEGULIT_LAUNCH_EXTRA:[early.env?.MEGULIT_LAUNCH_EXTRA,dll].filter(Boolean).join(';')};
 canary.arm('fontdot');trace('fontdot',{dll:path.basename(dll)});
 return {dll,canary,
  /* the launcher exits at once, so the game's own process is watched: gone within 20 s = died with the dot font */
  watch(pid,{alive=p=>{try{process.kill(p,0);return true;}catch{return false;}},every=1000,until=21000}={}){
   const t0=Date.now();if(!Number.isInteger(Number(pid))){canary.exited('fontdot',0);return;}
   const w=setInterval(()=>{if(!alive(Number(pid))){clearInterval(w);trace('fontdot-gone',{after:Date.now()-t0});return;}
    if(Date.now()-t0>=until){clearInterval(w);canary.alive('fontdot');canary.exited('fontdot',0);}},every);w.unref?.();}};
}

/* A Steam game started directly (not through steam://), so the early launcher (glyph dots, dot font) can load before
   the game's first glyph. SteamAppId in the environment is enough for many games; some still call
   SteamAPI_RestartAppIfNecessary and Steam restarts them from the real folder without our DLLs (live: THE SHELL HD).
   steam_appid.txt next to the program stops that, but the game folder is never written, so the game is started from a
   shadow folder on the same volume (<volume>\MeguLit-Shadow\<exe>-<size>): folders as junctions, files as hard links
   only (no copies: a failed link drops the shadow and the launch stays as before). A game folder that already holds
   steam_appid.txt is started in place. Returns {exe,cwd,env,shadow} or null. */
/* base: the folder the game runs from and the shadow mirrors (default the program's own folder). 2026-11-21 BALDR SKY Steam:
   Dive1\BaldrSky.exe runs from the install root (steam_api.dll and the shared *.pac are there, Dive1\ holds only its own
   Visual.pac/Voice.pac), so base = install root and the program starts as <shadow>\Dive1\BaldrSky.exe from the shadow. */
function steamDirect({exe,appid,base=null,shadowRoot=null,trace=()=>{}}){
 const fs=require('node:fs');appid=String(appid||'');if(!/^\d+$/.test(appid)||!exe||!fs.existsSync(exe))return null;
 const env={SteamAppId:appid,SteamGameId:appid,SteamOverlayGameId:appid},dir=base?path.resolve(base):path.dirname(exe),rel=path.relative(dir,path.resolve(exe));
 if(!rel||rel.startsWith('..')||path.isAbsolute(rel))return null;
 if(fs.existsSync(path.join(dir,'steam_appid.txt'))){trace('steam-direct',{shadow:false,base:base?true:undefined});return {exe,cwd:dir,env,shadow:null};}
 const key=(base?path.basename(dir).replace(/[^A-Za-z0-9._-]/g,'_')+'-':'')+path.basename(exe).replace(/[^A-Za-z0-9._-]/g,'_')+'-'+fs.statSync(exe).size;
 const shadow=path.join(shadowRoot||path.join(path.parse(path.resolve(exe)).root,'MeguLit-Shadow'),key);
 let stats;try{stats=U.mirror(dir,shadow,{linkOnly:true,ours:new Set(['steam_appid.txt','megulit-shadow.json'])});}
 catch(e){trace('steam-direct-skipped',{error:String(e?.code||e?.message||e).slice(0,80)});
  /* links only, never a recursive delete (junctions inside) */
  try{for(const n of fs.readdirSync(shadow)){const p=path.join(shadow,n),t=fs.lstatSync(p);if(t.isSymbolicLink())fs.rmdirSync(p);else if(t.isFile())fs.unlinkSync(p);}fs.rmdirSync(shadow);}catch{}
  return null;}
 fs.writeFileSync(path.join(shadow,'steam_appid.txt'),appid);
 fs.writeFileSync(path.join(shadow,'megulit-shadow.json'),JSON.stringify({game:dir,exe:rel,steam:appid,at:Date.now(),...stats}));
 trace('steam-direct',{shadow,links:stats.links,junctions:stats.junctions,part:base?rel:undefined});
 return {exe:path.join(shadow,rel),cwd:shadow,env,shadow};
}

/* The reader that opened after learning mode was switched off takes a resting session over once it is bound to that game and knows the
   game's profile: the profile says whether the page is the line, and a line told before it would be refused. False: not yet. */
function resume(prepared,hook){
 const s=prepared?.session,owner=prepared?.owner,run=hook?.target;if(!s?.resting||s.stopped||!run||hook.disposed||hook.wanted!==true)return false;
 if(owner?.pid&&(Number(owner.pid)!==Number(run.pid)||owner.started&&run.started&&String(owner.started)!==String(run.started)))return false;
 if(s.engineName)hook.learnEngine?.(s.engineName);
 if(!hook.profileReady?.(!!s.engineName))return false;
 attach(prepared,hook);s.wake().catch(()=>{});return true;
}

module.exports={prepare,attach,resume,unityPack,fontDot,steamDirect};
