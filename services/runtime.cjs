// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const path=require('node:path');
const {readJSON}=require('./store.cjs');
// Text sizes changed on the home settings page also apply to the work that is running: its saved settings would hide them (issue 119).
const SIZE_KEYS=['japaneseSize','translationSize','englishSize'];
class Runtime {
 constructor(root,emit=()=>{}){require('./torch-receive.cjs').resume(root);require('./launch-disc.cjs').resume(root);this.root=root;this.folder=path.join(root,'data','config');/* 2026-11-29 the old default of 4 context lines becomes 40, once */try{require('../core/context-budget.cjs').migrate(this.folder);}catch{}this.emit=(event,data)=>{if(event==='reader-event'&&data?.type!=='libraryOnly'&&this.libraryOnly())return;emit(event,data);};this.stopped=false;
   require('./novel/import-folders.cjs').resume(root,this); }
 libraryOnly(){
  const locked=this.libraryOnlyState??=require('../core/library-mode.cjs').libraryOnly(this.root);
  if(locked)return true;
  if(this.launchMode)return this.launchMode==='play';
  return !(this.defaultLearning??=require('./launch-options.cjs').read(this.root).learningMode!==false);
 }
 async setLaunchMode(mode){
  this.launchMode=mode;
  this.launchChoice=null;
  const disabled=this.libraryOnly();
  if(disabled){
   this.ankiAutoRequested=false;
   this.emit('reader-event',{type:'libraryOnly',enabled:true});
   await this.stopReading();
  }else this.autoAnki().catch(()=>{});
  this.emit('reader-health',this.readerStatus());
 }
 backgroundLearning(){
  return !this.libraryOnly()&&(this.defaultLearning??=require('./launch-options.cjs').read(this.root).learningMode!==false);
 }
 async autoAnki(){
  if(this.stopped||this.libraryOnly()||this.ankiAutoRequested)return;
  // The startup timer, reader preparation and launch can all enter the same session.
  this.ankiAutoRequested=true;
  return this.ankiProcess().auto();
 }
 trackTextPath(prepared){if(!prepared?.session)return;this.textPaths??=new Set();this.textPaths.add(prepared.session);(this.preparedPaths??=new WeakMap()).set(prepared.session,prepared);}
 forgetTextPath(session){this.textPaths?.delete(session);}
 /* A page MeguLit reads rests while learning mode is off (core/text-paths-web.cjs rest) and is handed to the next reader; every other
    path, and all of them when MeguLit ends, stops. */
 resumeTextPaths(){
  if(this.resumeTimer)return;const resting=()=>[...(this.textPaths||[])].filter(s=>s.resting&&!s.stopped);
  if(!resting().length)return;
  this.resumeTimer=setInterval(()=>{const left=resting();
   if(this.stopped||!left.length){clearInterval(this.resumeTimer);this.resumeTimer=null;return;}
   if(this.libraryOnly()||this.readingStopPending)return;
   const hook=this.reader?.gal?.hooks;if(hook)for(const s of left)try{require('../core/text-paths-launch.cjs').resume(this.preparedPaths.get(s),hook);}catch{}
  },200);this.resumeTimer.unref?.();
 }
 stopReading(){
  clearTimeout(this.bridgeTimer);this.bridgeTimer=null;
  if(this.readingStopPending)return this.readingStopPending;
  if(this.macWine)require('./macos/wine-session.cjs').stop(this);
  this.macTextSession?.close();
  this.bindGeneration=(this.bindGeneration||0)+1;this.pendingGame='';this.pendingExecutable='';this.readerReady=false;this.readerPhase='not-started';clearTimeout(this.pageTimer);this.readerWatch?.stop();this.pageStuck=false;const reader=this.reader,paths=[...(this.textPaths||[])];
  let resolve,reject;const result=new Promise((yes,no)=>{resolve=yes;reject=no;});this.readingStopPending=result;result.catch(()=>{});
  const work=(async()=>{const results=await Promise.allSettled([()=>reader?.stop(),...paths.map(p=>()=>!this.stopped&&typeof p.rest==='function'?p.rest():p.stop())].map(async stop=>stop()));
   const failed=results.find(item=>item.status==='rejected');if(failed)throw failed.reason;
   for(const p of paths)if(!p.resting||p.stopped)this.textPaths.delete(p);if(this.reader===reader)this.reader=null;
  })();
  work.then(()=>{this.readingStopPending=null;this.readingStopFailed=false;this.readerError='';resolve();},error=>{this.readingStopPending=null;this.readingStopFailed=true;this.readerError='READER_STOP_INCOMPLETE';reject(error);});return result;
 }
 config(){return require('../core/v4-config.cjs').cleanV4(require('../core/json-file.cjs').readKept(path.join(this.folder,'v4-preferences.json')));}
 // Bind the window of a game MeguLit just launched; retried a few times while the reader/bridge finishes starting.
 bindLaunched(pid,started){if(this.libraryOnly())return;const generation=this.bindGeneration||0,current=()=>!this.stopped&&!this.libraryOnly()&&generation===(this.bindGeneration||0);if(!Number.isInteger(Number(pid))||Number(pid)<=0)return;/* the game MeguLit started itself (its script is injected early) */let marks=0;const mark=()=>{if(!current())return;const h=this.reader?.gal?.hooks;if(h)h.launchedPid=Number(pid);else if(++marks<40)setTimeout(mark,500).unref?.();};mark();let tries=0;const go=()=>{if(!current())return;const g=this.reader?.gal;if(g){g.send({type:'bindProcess',pid:String(pid),...(started?{started:String(started)}:{})});if(++tries<4)setTimeout(go,1500);}else if(++tries<20)setTimeout(go,500);};setTimeout(go,300);}
 prepareGame(executable,{enter=true}={}){if(this.libraryOnly())return;this.bindGeneration=(this.bindGeneration||0)+1;this.pendingGameEnter=enter;this.pendingGame=path.basename(executable,path.extname(executable));this.pendingExecutable=executable;this.reader?.selectGame(this.pendingGame,enter,executable);}
 // Point the hook at the Japanese original index for this executable, or clear it.
 learning(){return this.localLearning??=new(require('../core/learning-native.cjs').LocalLearning)(this.root,message=>this.emit('reader-event',message));}
 ankiProcess(){const Runner=process.platform==='darwin'?require('../core/macos/anki.cjs').MacAnkiProcess:require('../core/anki-process.cjs').AnkiProcess;return this.ankiRunner??=new Runner({root:this.root,config:()=>this.config(),onHandedOver:()=>this.emit('reader-event',{type:'ankiHandedOver'}),log:line=>{try{require('node:fs').appendFileSync(path.join(this.root,'logs','anki-process.log'),new Date().toISOString()+' '+line+'\n');}catch{}}});}
 services(){return this.serviceManager??=new(require('../core/services.cjs').Services)(this.root);}
 speech(){return this.speechEngine??=new(require('../core/speech.cjs').Speech)(path.join(this.root,'cache'),undefined,{onSpeakers:list=>this.services().rememberSpeakers(list)});}
 models(){return this.modelStore??=new(require('../core/model-store.cjs').ModelStore)(this.root);}
 packs(){return this.packStore??=require('../core/runtime-packs.cjs').RuntimePacks.shared(this.root);}
 local(){return this.localEngine??=new(require('../core/local-llm.cjs').LocalLlm)({root:this.root,models:this.models(),logs:path.join(this.root,'logs'),prefs:()=>require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json'))),gameRunning:()=>!!this.reader?.gamePid});}
 /* 2026-11-28 (owner: 1.4.26 游戏库刷新要等特别久) a library scan answers after its quick pass (nothing asked on the network,
    core/library.cjs scan network:false); this is the second pass: VNDB checks, VNDB names and covers for what the quick pass
    left, after the answer, one pass at a time (a pass already waiting covers later refreshes). When it changed the library the
    page reloads its list (library-updated), so the refresh button only turns during the quick pass. */
 libraryNetworkPass(options,needed){
  if(!needed||this.stopped||this.libraryNetworkWaiting)return this.libraryNetwork;this.libraryNetworkWaiting=true;
  const {signal}=this.libraryNetworkAbort??=new AbortController();
  const run=async()=>{this.libraryNetworkWaiting=false;if(this.stopped)return;
   const library=new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));
   const games=await require('./library-scan-thread.cjs').scanLibrary(library,()=>{},{incremental:options?.incremental===true,network:true,signal});
   if(this.stopped)return;
   const result=await this.reconcileLibrary(games,{signal,confirmedFolderMatches:library.confirmedFolderMatches});
   if(this.stopped)return;
   if(this.libraryManager)this.libraryManager.state=this.libraryManager.read();
   if(!result.added&&!result.updated)return;
   const db=require('./store.cjs').openStore(this.root);try{this.metadata().enqueue(db.prepare('SELECT id FROM games WHERE removed_at IS NULL').all().map(g=>g.id),false);}finally{db.close();}
   this.emit('library-updated',{scan:true,added:result.added,updated:result.updated});};
  return this.libraryNetwork=(this.libraryNetwork||Promise.resolve()).then(run).catch(error=>{if(!signal.aborted)console.warn('library network pass',error?.message||error);});
 }
 reconcileLibrary(games,options){
  // Foreground and network passes can discover games concurrently. Apply their results in order.
  const apply=async()=>{
   const result=await require('./library.cjs').reconcile(this.root,games,{...options,responsive:true});
   return {...result,games};
  };
  const job=(this.libraryReconciliation||Promise.resolve()).then(apply);
  this.libraryReconciliation=job.then(()=>{},()=>{});
  return job;
 }
 library(){return this.libraryManager??=new(require('../core/library.cjs').Library)(require('../core/layout.cjs'));}
 history(){return this.historyTranslations??=new(require('./history-view.cjs').HistoryTranslations)(this.root,async (text,game)=>{
  if(this.stopped)throw Error('RUNTIME_STOPPED');
  const {createTranslationService,resolveOptions}=require('../core/providers.cjs');
  const preferences=require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json')));
  const options=resolveOptions(preferences),strict=preferences.scriptTranslation!==false&&options.learnerLanguage!=='en';
  if(strict&&game?.executable){
   // History may belong to another game. Use its own matcher and reading position.
   const provider=require('./original-text.cjs').provider(this.root,game.executable,{id:game.id});
   if(provider){
    const hooks=Object.create(require('../core/hook-native.cjs').HookNative.prototype);
    hooks.originalText=provider;
    const origin={},hit=hooks.scriptTranslation(text,origin);
    if(hit&&hit!==text&&['patch','script','official'].includes(origin.source))return hit;
   }
  }
  const translator=createTranslationService();
  if(strict||options.provider!=='google'&&!require('../core/engines.cjs').ENGINES[options.provider]?.keyless){
   const {SecretStore}=require('../core/secrets.cjs');
   for(const [base,key] of new SecretStore(this.folder,undefined,path.join(this.root,'native','KeyVault.exe')).entries())translator.setKey(base,key);
  }
  const chain=require('./translation-chain.cjs');let localInstalled=false;
  try{localInstalled=!!this.local().status().installed&&this.models().status().models.some(m=>m.installed);}catch{}
  const profiles=strict?readJSON(path.join(this.folder,'translation-profiles.json')):{};
  const list=chain.candidates(options,{hasKey:base=>translator.hasKey(base,''),localInstalled,apiFirst:strict,profiles});
  return (await chain.translate(text,list,async o=>{if(chain.isLocal(o.provider))await this.local().ensure(o);return translator.translate(text,o);})).text;
 });}
 /* the user's own Bangumi collection and the library, both ways (services/bangumi-sync/index.cjs) */
 bangumi(){return this.bangumiSync??=new(require('./bangumi-sync/index.cjs').BangumiSync)(this.root,{runtime:this});}
 reviews({daily=false}={}){
  const preferences=()=>require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json')));
  if(daily){const p=preferences();if(!p.reviewEngine||p.reviewEngine==='machine'||(p.reviewEngine==='follow'&&(!p.provider||p.provider==='google')))return null;}
  return this.gameReviews??=new(require('./game-reviews.cjs').GameReviews)(this.root,fetch,{engine:()=>preferences().reviewEngine||'machine',translate:(text,lang,mode)=>this.reviewTranslate(text,lang,mode)});
 }
 // Community reviews through the user's translation engine, or a local model.
 async reviewTranslate(text,lang,mode,translator,signal){if(this.stopped)throw Error('RUNTIME_STOPPED');const {createTranslationService,resolveOptions}=require('../core/providers.cjs'),{ENGINES}=require('../core/engines.cjs'),preferences=require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json')));
  translator??=this.reviewTranslator??=createTranslationService();
  const learnerLanguage=lang==='en'?'en':'zh';
  const useConfigured=(mode!=='local'&&mode!=='model')||ENGINES[preferences.provider]?.group==='local';
  const input={...(useConfigured?preferences:{provider:mode==='model'&&learnerLanguage==='en'?'llamacpp':'sakura'}),learnerLanguage,contextEnabled:false};
  let options=resolveOptions(input);
  if(mode==='api'||(options.provider!=='google'&&!ENGINES[options.provider]?.keyless)){
   const {SecretStore}=require('../core/secrets.cjs');for(const[base,key]of new SecretStore(this.folder,undefined,path.join(this.root,'native','KeyVault.exe')).entries())translator.setKey(base,key);
  }
  if(mode==='api'){
   const chain=require('./translation-chain.cjs');
   const profiles=readJSON(path.join(this.folder,'translation-profiles.json'));
   options=chain.candidates(input,{hasKey:base=>translator.hasKey(base,''),apiFirst:true,profiles})
    .find(item=>chain.isApi(item.provider));
   if(!options)throw Error('NOVEL_TRANSLATION_API_NOT_CONFIGURED');
  }
  if(lang==='en'&&options.provider==='sakura')throw Error('UNSUPPORTED_TARGET_LANGUAGE');
  await require('../core/wait-for-shared.cjs')(this.local().ensure(options),signal);
  signal?.throwIfAborted();return translator.translate(text,options);}
 // Synopses: free machine translation first, then the user's own translation engine (Chinese or English).
 metadata(){
  if(this.gameEnrichment)return this.gameEnrichment;
  let translator;
  const translate=async(text,lang,_source,network)=>{
   const free=await require('../core/library.cjs').machine(text,lang,'auto',network);
   network.signal.throwIfAborted();
   if(free||lang==='ja')return free;
   translator??=require('../core/providers.cjs').createTranslationService(network.fetcher);
   return String(await this.reviewTranslate(text,lang,'follow',translator,network.signal).catch(()=>'')||'').trim();
  };
  return this.gameEnrichment=new(require('./game-enrichment.cjs').GameEnrichment)(this.root,this.emit,fetch,translate);
 }
 async settingsSaved(request){const before=request.libraryOnlyBefore??this.libraryOnlyState;if(request.scope==='library')this.libraryOnlyState=undefined;if(request.scope==='anki'&&Object.hasOwn(request.values||{},'ankiAutoplay'))new(require('../core/anki.cjs').Anki)().applyAutoplay(this.config()).catch(()=>{});/* Anki closed: the next word sync or card applies it */if(request.scope==='library'&&Object.hasOwn(request.values||{},'libraryOnly')&&((before!==this.libraryOnly()&&(before!==undefined||this.libraryOnly()))||(this.libraryOnly()&&this.readerError==='READER_STOP_INCOMPLETE'))){this.emit('reader-event',{type:'libraryOnly',enabled:this.libraryOnly()});await this.stopReading();this.emit('reader-health',this.readerStatus());}if(request.scope==='library'){const db=require('./store.cjs').openStore(this.root);try{require('./series.cjs').autoGroup(db,this.root);}finally{db.close();}}const reader=this.reader,g=reader?.gal;if(!g)return;const settings=new(require('./settings.cjs').Settings)(this.root);
  if(['background','panels'].includes(request.scope))this.emit('reader-event',{type:'panelAppearance',values:settings.ui()});
  if(['text','embedding','position'].includes(request.scope)&&(!request.profile||request.profile===g.styleSync.profileKey)){const active=g.styleSync.profileKey,entries=readJSON(path.join(this.folder,'game-style-profiles.json')).entries||{},before=request.sizesBefore,now=before?settings.read('text'):null,sizes=before?SIZE_KEYS.filter(k=>before[k]!==now[k]):[];if(request.scope==='text'&&!request.profile&&active&&entries[active]&&sizes.length)try{settings.releaseSizes(active,sizes);}catch{}const effective={...settings.read('text',active),gameProcess:g.preferences.gameProcess,gameExecutable:g.preferences.gameExecutable,bindEnabled:g.preferences.bindEnabled,hookProfile:g.preferences.hookProfile},hide=g.preferences.hookHide;/* 隐藏游戏原文 of the running game changes only when this save changed it: on its own page, or the global switch */const originals=require('../core/original-shown.cjs'),globalPrefs=settings.read('embedding'),switched=request.hideBefore!==undefined&&typeof request.values?.hookHide==='boolean'&&request.values.hookHide!==request.hideBefore;effective.hookHide=request.profile||switched&&!globalPrefs.hookAutoStart?!originals.shown(entries[active],globalPrefs):switched?request.values.hookHide:hide;g.preferences=require('../core/game-style.js').clean(effective);g.preview(g.preferences);if(g.preferences.hookHide!==hide){g.notify?.(g.hookPrefs?.()||{});g.controller?.apply?.(true);}this.emit('reader-event',{type:'call',method:'restoreGalSettings',args:[g.preferences]});}
  /* the profiles file was written outside the reader (reset, a game's style edited in Settings): its next save starts from the file */
  if(['text','embedding','position'].includes(request.scope))try{g.styleSync?.reloadProfiles?.();}catch{}
  /* E545 */if(request.scope==='translation')reader.refreshTextSource?.({force:false});const v4Config=this.config();reader.immersion?.configure(v4Config);reader.sendDialogConfig?.(v4Config);g.setGameAudio(v4Config.ankiGameMedia!==false);this.emit('reader-event',{type:'call',method:'restoreSettings',args:[reader.prefs()]});this.emit('reader-event',{type:'call',method:'restoreV4Config',args:[v4Config]});this.emit('reader-event',{type:'word-status-changed'});
 }
 /* Antivirus quarantine shows up as missing native files: name it instead of a generic timeout */readerMissing(){const fs=require('node:fs');return ['GalWindowBridge.exe','HookBridge.exe','HookInjector32.exe','HookInjector64.exe'].filter(n=>!fs.existsSync(path.join(this.root,'native',n)));}
 readerStatus(){if(this.libraryOnly())return {libraryOnly:true,ready:false,phase:this.reader?.stopping?'library-only-stopping':'library-only',error:this.readerError||'',game:false};const status=this.readerStatusRaw();if(status.ready||status.error&&!/READER_NATIVE_EXITED/.test(status.error)||status.phase!=='not-started'&&!status.error)return status;const missing=this.readerMissing();return missing.length?{...status,error:'READER_NATIVE_MISSING: '+missing.join(', ')}:status;}
 readerStatusRaw(){const native=this.reader?.gal,alive=native?.process?.exitCode===null,hotkey=native?.state?.hotkey;/* game: a game is attached right now (silent hot updates wait until it closes, update-notice.js) */const pid=this.reader?.gamePid;let game=false;if(pid){try{process.kill(pid,0);game=true;}catch(e){game=e?.code==='EPERM';}}
  const hookPermissionNotice=native?.hooks?.state?.hookPermissionNotice,gameId=this.reader?.gameId;
  const hookPermission=game&&gameId&&hookPermissionNotice?{gameId,notice:hookPermissionNotice}:null;
  /* standby (services/reader.cjs): the bridge runs, its keys are held, the reader page comes when something needs it */const standby=this.reader?.overlayLater===true&&alive;
  return {ready:(!!this.readerReady||standby)&&alive&&hotkey===true,hotkey,game,...(game&&gameId&&native?.hooks?.pid===pid&&native.hooks.state.processAttached?{attachedGameId:gameId}:{}),hookPermission,permissionInReader:!!hookPermission&&this.readerReady===true&&alive&&native?.state?.bound===true&&native.state.coverEnabled!==false,error:this.readerError||((this.readerReady||standby)&&alive&&hotkey===false?'READER_HOTKEY_IN_USE':''),phase:standby&&!this.readerReady&&(this.readerPhase||'not-started')==='not-started'?'standby':this.readerPhase||'not-started'};}
 async readerHealth(request){
  if(this.libraryOnly())return {saved:false,libraryOnly:true};
  const phase=String(request.phase||'').slice(0,100),error=String(request.error||'').slice(0,3000);
  /* the page does not wait between its notes, and requests overtake each other: an older one after a newer is history */
  if(Number.isFinite(request.page)&&Number.isSafeInteger(request.order)){
   const last=this.healthSeen;
   if(last&&(request.page<last.page||request.page===last.page&&request.order<last.order)){this.healthLog(phase,error);return {saved:true,late:true};}
   this.healthSeen={page:request.page,order:request.order};
  }
  if(this.pageStuck){this.pageStuck=false;this.readerWatch?.stop();}/* a new page */
  const was=this.readerReady;this.readerReady=phase==='ready'&&!error;this.readerPhase=phase;this.readerError=error;
  /* up: the original may be hidden; loading again or failed: it is given back (core/hook-native.cjs configure) */
  if(this.readerReady!==!!was)this.reader?.gal?.hooks?.reapplyConfig?.();
  this.watchPage(phase,error);
  if(this.readerReady)this.pageWatch().start();else this.readerWatch?.stop();
  if(error)await this.reader?.stop();
  this.emit('reader-health',this.readerStatus());
  const log=require('../core/log-sink.cjs'),file=this.healthLog(phase,error);
  // Keep the terminal diagnostic readable at acknowledgement, without
  // stalling every module on disk I/O or waiting for unrelated log files.
  if(error||this.readerReady){
   await log.settled(file);
   return {saved:log.pending(file).dropped===0};
  }
  return {saved:true};
 }
 /* The window bridge had come up and ended by itself: the same as 重新连接, without the button (the game goes back to its reading layer by
    backTo). At most twice in ten minutes, and never one that did not come up: what an antivirus program stops is not started over and over.
    Anything the player does in between (重新连接, the reader closed, learning mode off) takes its place. */
 bridgeEnded({pid,standby}){
  if(this.stopped||this.libraryOnly()||process.platform==='darwin')return;
  const now=Date.now();this.bridgeEnds=(this.bridgeEnds||[]).filter(at=>now-at<600000);
  if(this.bridgeEnds.length>=2){this.healthLog('bridge','ended a third time within ten minutes: 重新连接 is left to the player');return;}
  this.bridgeEnds.push(now);clearTimeout(this.bridgeTimer);
  this.bridgeTimer=setTimeout(async()=>{
   this.bridgeTimer=null;if(this.stopped||this.libraryOnly())return;
   this.healthLog('bridge','ended by itself: started again');
   try{await this.stopReading();if(this.stopped||this.libraryOnly())return;if(standby)await this.call({action:'reader_standby',pid});else this.emit('reader-reload',{phase:'bridge'});}
   catch(error){this.healthLog('bridge',String(error?.message||error));}
  },1500);this.bridgeTimer.unref?.();
 }
 /* A page that stands at one module (its script or an answer was lost on the way to the webview) never goes on by itself. After 25 s
    without a step the host loads it again; the bridge, the hooks and the game stay as they are (a page that loads again attaches
    again). At most twice until a page came up. The second, short look is for a service that was held itself: what the page said
    meanwhile is read first. */
 watchPage(phase,error=''){
  clearTimeout(this.pageTimer);this.pageTimer=null;
  if(phase==='ready'&&!error&&!this.pageReplaced)this.pageReloads=0;
  if(error||!phase.startsWith('loading:')||(this.pageReloads||0)>=2)return;
  const later=(ms,next)=>{this.pageTimer=setTimeout(next,ms);this.pageTimer.unref?.();};
  later(20000,()=>later(5000,()=>{
   if(this.stopped||this.libraryOnly())return;
   this.pageReloads=(this.pageReloads||0)+1;this.healthLog('reload','the page stood at '+phase);this.emit('reader-reload',{phase});
  }));
 }
 /* A page that was up can stand still as a whole (services/page-watch.cjs). The game gets its text back first; then the host ends the page's
    own process and loads it again, which a plain reload cannot do. Within the same two tries as above, given anew once a page has
    answered for a minute; after them the game keeps its text. */
 pageWatch(){return this.readerWatch??=new(require('./page-watch.cjs').PageWatch)({
  ask:n=>{if(!this.reader?.gamePid)return false;this.emit('reader-ask',{n});return true;},
  covered:on=>{this.pageStuck=on;this.healthLog(on?'stuck':'answers again',on?'the page has not answered for 5 s: the game shows its own text':'');
   if(on||!this.reader?.windowFault){this.readerReady=!on;this.readerPhase=on?'stuck':'ready';this.reader?.gal?.hooks?.reapplyConfig?.();this.emit('reader-health',this.readerStatus());}},
  replace:()=>{if(this.stopped||this.libraryOnly())return;
   if((this.pageReloads||0)>=2){this.healthLog('stuck','the page was replaced twice already: the game keeps its own text');return;}
   this.pageReloads=(this.pageReloads||0)+1;this.pageReplaced=true;this.healthLog('replace','the page\'s process is ended and the page loaded again');this.emit('reader-replace',{});},
  well:()=>{this.pageReplaced=false;this.pageReloads=0;}});}
 healthLog(phase,error=''){
  if(!this.readerHealthLog){
   const dir=path.join(this.root,'logs');require('node:fs').mkdirSync(dir,{recursive:true});
   this.readerHealthLog=path.join(dir,'reader-startup.log');
  }
  require('../core/log-sink.cjs').append(this.readerHealthLog,new Date().toISOString()+' '+phase+' '+error+'\n',{rotate:512*1024});
  return this.readerHealthLog;
 }
 /* the bridge started in standby holds its keys (services/reader.cjs): in-game features are ready without the reader page */
 readerStandbyReady(){this.healthLog('standby');this.emit('reader-health',this.readerStatus());}
 async call(request){
  if(this.stopped)throw Error('RUNTIME_STOPPED');
  /* 文库、漫画、日报里的点读宿主：和游戏阅读层同一套查词处理，没有游戏，「仅文库」时照常可用（services/library-reader.cjs） */
  if(request.scope==='library'&&['reader_message','reader_invoke'].includes(request.action)){const host=this.libraryReader??=new(require('./library-reader.cjs').LibraryReader)(this);return request.action==='reader_message'?host.message(request.message,request.context):host.reader.invoke(request.command,request.args);}
  if(this.libraryOnly()&&['reader_attach','reader_standby','reader_message','reader_invoke'].includes(request.action))return {libraryOnly:true,attached:false,replies:[]};
  // Do not read speech preferences from disk for every frame sent by the reader.
  switch(request.action){
   case 'reader_status':return this.readerStatus();
   case 'reader_health':return this.readerHealth(request);
   /* the host about its question to the page (desktop/src/reader_page.rs) */
   case 'reader_alive':if(request.stage==='failed')this.healthLog('host',String(request.error||'').slice(0,300));else this.readerWatch?.reply(request);return {saved:true};
   case 'reader_bootstrap':return {readerLayout:{...require('../core/profiles/defaults.cjs').layout,textLayers:require('../core/profiles/defaults.cjs').localTextLayers,capsule:require('../core/profiles/defaults.cjs').localCapsule},native:{...require('./settings.cjs').nativeDefaults,...readJSON(path.join(this.folder,'native-preferences.json'))},engines:Object.fromEntries(Object.entries(require('../core/engines.cjs').ENGINES).map(([name,engine])=>[name,{label:engine.label,hidden:!!engine.hidden,group:engine.group,kind:engine.kind,keyless:!!engine.keyless,editable:!!engine.editable,pair:!!engine.pair,baseUrl:engine.baseUrl,model:engine.model||'',models:require('../core/engines.cjs').modelsFor(name),hint:engine.hint||''}])),models:{gpt:require('../core/engines.cjs').modelsFor('gpt'),deepseek:require('../core/engines.cjs').modelsFor('deepseek')}};
   case 'reader_message':return (this.reader??=new(require('./reader.cjs').Reader)(this)).message(request.message);
   case 'reader_invoke':return (this.reader??=new(require('./reader.cjs').Reader)(this)).invoke(request.command,request.args);
  }
  const config=this.config();
  switch(request.action){
case 'library_scan':{this.libraryScans??=new(require('./library-scan.cjs').LibraryScans)(async(options,state)=>{
    if(this.stopped)throw Error('RUNTIME_STOPPED');
    const library=this.library(),{signal}=this.libraryNetworkAbort??=new AbortController();
    library.state=state;
    const games=await require('./library-scan-thread.cjs').scanLibrary(library,progress=>this.emit('library-progress',progress),{...options,network:false,signal});
    if(this.stopped)throw Error('RUNTIME_STOPPED');
    const result=await this.reconcileLibrary(games,{signal,restoreRemoved:!options.incremental,confirmedFolderMatches:library.confirmedFolderMatches});
    if(this.stopped)throw Error('RUNTIME_STOPPED');
    const db=require('./store.cjs').openStore(this.root);try{
     // An empty library needs no background jobs. Check the reconciled database:
     // it can also contain manually added games outside the scanned folders.
     const ids=db.prepare('SELECT id FROM games WHERE removed_at IS NULL').all().map(g=>g.id);
     if(ids.length){
      this.metadata().enqueue(ids,options?.incremental!==true);require('./torch-receive.cjs').enqueue(this.root,db.prepare("SELECT id FROM games WHERE removed_at IS NULL AND executable!=''").all().map(g=>g.id));
      if(this.backgroundLearning()){
       const {games:choices}=require('./launch-options.cjs').read(this.root);
       const candidates=db.prepare('SELECT id,executable FROM games WHERE removed_at IS NULL').all().filter(g=>choices[g.id]?.mode!=='play');
       /* E297 Hxv4 KiriKiri games found: read their scripts once in the background (setting 后台准备加密剧本) */
       try{
        const cold=require('./kirikiri-cold.cjs');this.coldWatch??=cold.onDone(()=>this.reader?.refreshTextSource?.());
        const enabled=require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json'))).scriptColdRun!==false;
        await cold.considerLibrary(this.root,candidates,{enabled,signal});
       }catch{}
       if(this.stopped)throw Error('RUNTIME_STOPPED');
       /* E590 localized builds with Japanese data in the folder switch to Japanese by themselves, one game at a time */
       try{require('./japanese-auto-run.cjs').considerLibrary(this.root,candidates,{disabled:()=>!this.backgroundLearning(),onDone:(id,r)=>this.emit('japanese-auto',{id,mode:r.mode})});}catch{}
       /* E450 the game's own voices for every game in the library, one at a time in the background */
       try{const coldOn=require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json'))).scriptColdRun!==false,gv=require('./game-voice.cjs');candidates.forEach((g,i)=>gv.scanLater(this.root,g.executable,30000+i*20000,{cold:coldOn}));}catch{}
      }
     }
    }finally{db.close();}
    this.libraryNetworkPass(options,library.lookups>0||!options.incremental);
    return {...result,unconfirmed:(library.unconfirmed||[]).slice(0,50)};});
    return this.libraryScans.run({startup:request.startup===true,readState:()=>this.library().read()});}
   case 'library_find_steam':return this.library().findSteam();
   case 'reader_detach':await this.stopReading();return {stopped:true};
   /* at start (web/library-mode.js): the window bridge alone; the reader window comes the first time it is needed */
   case 'reader_standby':{if(this.readingStopPending)await this.readingStopPending;if(this.reader?.stopping)await this.reader.stopping;if(this.readingStopFailed||this.reader?.stopFailed)await this.stopReading();if(this.libraryOnly())return {libraryOnly:true,started:false};if(!this.reader||this.reader.closed)this.reader=new(require('./reader.cjs').Reader)(this);
    this.resumeTextPaths();return this.reader.standby(request);}
   case 'reader_attach':{if(this.readingStopPending)await this.readingStopPending;if(this.reader?.stopping)await this.reader.stopping;if(this.readingStopFailed||this.reader?.stopFailed)await this.stopReading();if(this.libraryOnly())return {libraryOnly:true,attached:false};if(!this.reader||this.reader.closed)this.reader=new(require('./reader.cjs').Reader)(this);
    if(process.platform==='darwin')return require('./macos/wine-session.cjs').attach(this, request.macTarget, request.wineGame);
    this.resumeTextPaths();return this.reader.attach(request);}
   case 'study_model':return (this.studyModel??=new(require('./study-model.cjs').Deployment)(this)).request(request);
   case 'model_status':return {...this.models().status(),runtime:this.local().status()};
   /* 2026-11-29 what the 模型名 field offers for a model on this computer (core/local-models.cjs): MeguLit's own llama-server (Sakura,
      llama.cpp) needs no name and says which file it runs; Ollama, LM Studio or a server of the user's own list theirs */
   case 'local_models':{const provider=String(request.provider||''),baseUrl=String(request.baseUrl||''),llm=this.local(),target=llm.local({provider,baseUrl});
    if(target){const who=await llm.owner(target);
     if(who==='megulit')return {managed:true,running:true,loaded:llm.status().model,models:[],reachable:true};
     if(who==='none')return {managed:process.platform!=='darwin',running:false,loaded:'',models:[],reachable:false};}
    /* 2026-12-12 the picker's second step: whether the runtime is installed, and which of its models are made for Japanese to Chinese
       (the prompt format each takes, core/local-model-catalog.cjs) and fit this computer (from their file sizes, when it gives them) */
    const local=require('../core/local-models.cjs'),found=await local.list(globalThis.fetch,{provider,baseUrl}),catalog=require('../core/local-model-catalog.cjs');
    const templates=Object.fromEntries((found.models||[]).map(name=>[name,catalog.templateFor(name)]).filter(([,t])=>t));let fits={};
    if(found.sizes)try{const advisor=require('../core/hardware-advisor.cjs'),room=advisor.available(await advisor.detect({root:this.root}),{gameRunning:!!this.reader?.gamePid});
     fits=Object.fromEntries(Object.entries(found.sizes).map(([name,mb])=>[name,advisor.fitBySize(mb,room)]));}catch{}
    return {managed:false,installed:local.installedApp(provider),...found,templates,fits};}
   /* 2026-11-29 which local model this computer can run, and how (core/hardware-advisor.cjs): read on this computer only, for the
      settings page's model picker. The downloaded models' own GGUF headers and sizes replace the built-in guesses. */
   case 'model_advice':{const advisor=require('../core/hardware-advisor.cjs'),store=this.models(),installed=store.status().models.filter(m=>m.installed),shapes={},sizesMB={};
    for(const m of installed){const file=store.file(store.find(m.id)),shape=advisor.ggufShape(file);if(shape)shapes[m.id]=shape;try{sizesMB[m.id]=Math.round(require('node:fs').statSync(file).size/1048576);}catch{}}
    const profile=await advisor.detect({fresh:request.fresh===true,root:this.root});
    /* the memory MeguLit's own llama-server holds counts as free: it is let go when the server restarts with the chosen model */
    const server=this.local().status(),own=server.running&&server.modelId?advisor.serverHoldsMB({shape:shapes[server.modelId]||advisor.SHAPES[server.modelId],sizeMB:sizesMB[server.modelId],ctx:server.ctx||4096,ngl:server.ngl}):0;
    const {models,direction}=require('./study-model.cjs').choices(request);
    const advice=advisor.recommend(profile,{models,installed:installed.map(m=>m.id),purpose:request.purpose==='memory'?'memory':'translate',shapes,sizesMB,ownServerMB:own,gameRunning:!!this.reader?.gamePid});
    /* the adapter ids stay here: the page needs names and sizes only */
    const strip=g=>g&&(({luid,...rest})=>rest)(g);
    return {...advice,...(direction&&{direction}),gpu:strip(advice.gpu),profile:{...profile,gpus:profile.gpus.map(strip)},ownServerMB:own};}
   /* 2026-11-29 the game profile for the page that shows and edits it (services/game-memory-api.cjs) */
   case 'game_memory_get':return require('./game-memory-api.cjs').get(this.root,request);
   case 'game_memory_edit':return require('./game-memory-api.cjs').edit(this.root,request);
   case 'model_download':return this.models().download(String(request.id),String(request.source||'hf'));
   case 'pack_status':return this.packs().status();
   case 'pack_download':return this.packs().download(request.ids);
   case 'pack_cancel':return this.packs().cancel();
   /* English, Korean and Chinese dictionaries: the word card, the dictionary page, Settings and video all read this one state */
   case 'study_dict_status':case 'study_dict_download':case 'study_dict_cancel':case 'study_dict_remove':return require('../core/study-packs.cjs')[request.action.slice('study_dict_'.length)](this.packs(),request.studyLanguage);
   case 'pack_uninstall':return this.packs().uninstall(String(request.id||''));
   case 'model_cancel':return this.models().cancel(String(request.id));
   /* a downloaded model file, never the one the local server has loaded */
   case 'model_remove':{const id=String(request.id),server=this.local().server;if(server&&!server.exited&&server.modelId===id)throw Error('MODEL_IN_USE');return this.models().remove(id);}
   case 'local_start':{const options=require('../core/providers.cjs').resolveOptions(require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json'))));if(!this.local().local(options))throw Error('LOCAL_ENGINE_REQUIRED');await this.local().ensure(options,{manual:true});return this.local().status();}
   case 'local_stop':await this.local().stop();return this.local().status();
   case 'runtime_download':return this.local().download();
   case 'runtime_cancel':return this.local().cancel();
   case 'speakers':await this.services().ensureSpeech(config.aivisUrl,config.aivisGpu);{const list=await this.speech().speakers(config);this.services().rememberSpeakers(list);return list;}
   case 'speakers_cached':return this.services().cachedSpeakers();
   case 'speech_status':return this.services().status(config.aivisUrl);
   /* E450 a sentence read aloud anywhere in the app: the game's own voice (CV) when MeguLit knows it, else synthesis. */
   /* 2026-11-15 (user: a CV line of 沙耶の唄 played an AI voice) a saved line (id) plays the voice kept when it was saved, any
      text its voice from the line index (saved-line-voice.cjs); synthesis only when the game gave the line no voice */
   /* has: the 「原声」 label per item; why: the reason a game voice the line has cannot play (null otherwise, 2026-11-28) */
   case 'sentence_voice_has':{const states=require('./saved-line-voice.cjs').states(this.root,request.items,{reader:this.reader});return {has:states.map(s=>s==='ok'),why:states.map(s=>s&&s!=='ok'?s:null)};}
   /* 2026-11-28 (owner: 点原声还是不发音) a line whose game voice cannot play says why (gameVoice), and is read aloud instead;
      when that fails too the reason is the game voice's, so the button never just stays silent */
   case 'sentence_voice':{const text=String(request.text||'').trim();if(!text||text.length>400)throw Error('INVALID_PREVIEW_TEXT');try{const gv=require('./game-voice.cjs');if(request.id!=null||gv.current(this.reader,text)===undefined){const rescan=gv.refreshStale(this.root);/* a line whose clip the older index names already plays now; only an unknown one waits for the rescan */if(!require('./saved-line-voice.cjs').scripted(this.root,{id:request.id,text}))await Promise.race([rescan,new Promise(r=>setTimeout(r,8000).unref?.())]);}}catch{}const v=await require('./saved-line-voice.cjs').play(this.root,{id:request.id,text,reader:this.reader});if(v)return {data:v.data.toString('base64'),mime:v.mime,source:'game',origin:v.origin||'',estimated:!!v.estimated};const lost=require('./saved-line-voice.cjs').why(this.root,{id:request.id,text,reader:this.reader});if(lost)try{require('node:fs').appendFileSync(require('node:path').join(this.root,'logs','speech-engine.log'),'[MeguLit] game voice unavailable: '+lost+'\n');}catch{}try{if(text.length>200)throw Error('INVALID_PREVIEW_TEXT');const options=require('../core/v4-config.cjs').cleanV4(config),word={surface:text,reading:'',pitch:[]};/* 2026-11-14: a cached clip plays at once, without cold-starting AivisSpeech */const hit=this.speech().cachedClip(word,options,this.services().cachedSpeakers());if(hit)return {...hit,mime:'audio/wav',source:'synthesized',volume:config.aivisVolume,gameVoice:lost};const r=await require('../core/speech-deadline.cjs').speakWithin(()=>this.services().ensureSpeech(options.aivisUrl,options.aivisGpu),()=>this.speech().synthesize(word,options));return {...r,mime:'audio/wav',source:'synthesized',volume:config.aivisVolume,gameVoice:lost};}catch(error){if(lost)throw Error(lost);throw error;}}
   case 'speech_preview':{const text=String(request.text||'').trim();if(!text||text.length>200)throw Error('INVALID_PREVIEW_TEXT');const options=require('../core/v4-config.cjs').cleanV4({...config,...(Number.isSafeInteger(Number(request.speaker))?{aivisSpeaker:Number(request.speaker)}:{}),...(Number.isFinite(Number(request.speed))?{aivisSpeed:Number(request.speed)}:{})});return require('../core/speech-deadline.cjs').speakWithin(()=>this.services().ensureSpeech(options.aivisUrl,options.aivisGpu),()=>this.speech().synthesize({surface:text,reading:'',pitch:[]},options));}
   case 'kana_speak':{
    /* Kana module: speak a kana or a study word through the same dictionary reading and UniDic pitch path the reader uses. */
    const text=String(request.text||'').trim(),want=String(request.reading||'').trim();if(!text||[...text].length>24)throw Error('INVALID_KANA_TEXT');
    const options=require('../core/v4-config.cjs').cleanV4({...config,...(Number.isFinite(Number(request.speed))&&request.speed!==null?{aivisSpeed:Math.min(1.3,Math.max(0.7,Number(request.speed)))}:{})}),deadline=require('../core/speech-deadline.cjs');await deadline.withDeadline(this.services().ensureSpeech(options.aivisUrl,options.aivisGpu),deadline.SPEECH_START_MS,'语音引擎启动超时：模型下载或加载太久，请检查网络后重试（详情见 speech-engine.log）');
    /* 学习发音单独选风格：没指定时用当前话者的「おちつき」（没有就用「ノーマル」）；伤感、耳语类风格读单个假名会发黏 */
    try{const speakers=await this.speech().speakers(options),hasPick=request.speaker!==null&&request.speaker!==undefined&&request.speaker!=='',pick=hasPick?Number(request.speaker):NaN;if(Number.isSafeInteger(pick)&&speakers.some(s=>(s.styles||[]).some(t=>t.id===pick)))options.aivisSpeaker=pick;else{const active=require('../core/speech.cjs').resolveSpeaker(options,speakers).aivisSpeaker,owner=speakers.find(s=>(s.styles||[]).some(t=>t.id===active)),calm=owner?.styles?.find(t=>t.name==='おちつき')||owner?.styles?.find(t=>/ノーマル|normal/i.test(t.name));if(calm)options.aivisSpeaker=calm.id;}}catch{}
    const hira=v=>String(v||'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
    let word={surface:text,reading:want,pitch:[]};
    if([...text].length>1){try{const found=await this.learning().word({text,start:0,end:[...text].length});if(found?.reading&&(!want||hira(found.reading)===hira(want)))word={...found,surface:text};}catch{}}
    /* 试听选定的调校：抑扬 1.3、前后留白，多字词句尾加「。」让收尾自然 */
    const into=Number(request.intonation);word.tuning={intonation:Number.isFinite(into)&&request.intonation!==null?Math.min(2,Math.max(0.5,into)):1.3,pre:0.12,post:0.15};
    if([...text].length>1&&!/[。！？!?]$/.test(word.surface))word={...word,surface:word.surface+'。'};
    return deadline.withDeadline(this.speech().synthesize(word,options),deadline.SPEECH_SYNTH_MS,'语音合成超时：引擎没有响应，请稍后重试或在设置里重启语音');
   }
   case 'tokenize':{const text=String(request.text||'');if(!text||text.length>4000)throw Error('INVALID_READER_TEXT');return this.learning().tokenize(text);}
   case 'translate_preview':{
    const text=String(request.text||'').trim();if(!text||text.length>1000)throw Error('INVALID_PREVIEW_TEXT');
    const {createTranslationService,resolveOptions}=require('../core/providers.cjs');this.translator??=createTranslationService(undefined,'',{onUsage:(key,row)=>require('../core/usage-meter.cjs').open(this.folder).record(key,row)});
    const preferences=require('../core/preferences.cjs').cleanPreferences(readJSON(path.join(this.folder,'preferences.json')));
    const directed=request.targetLanguage!==undefined;
    if(directed&&!preferences.provider)throw Error('MODEL_PROVIDER');
    const pair=directed?require('./study-model.cjs').direction(request):null;
    const options=resolveOptions({...preferences,...(pair&&{sourceLanguage:pair.sourceLanguage,targetLanguage:pair.targets[0],detached:true,contextEnabled:false})});
    if(options.provider!=='google'&&!require('../core/engines.cjs').ENGINES[options.provider]?.keyless){const {SecretStore}=require('../core/secrets.cjs');for(const[base,key]of new SecretStore(this.folder,undefined,path.join(this.root,'native','KeyVault.exe')).entries())this.translator.setKey(base,key);}
    /* 2026-12-07 the 试译 of the translation page says what went wrong: the engine's Chinese messages become codes the page can name (the service passes codes only) */
    try{await this.local().ensure(options,{manual:true});return {text:await this.translator.translate(text,options)};}catch(error){throw Error(previewError(error));}
   }
   default:throw Error('UNKNOWN_RUNTIME_ACTION');
  }
 }
 async stop(){
  if(this.stopping)return this.stopping;
  this.stopped=true;
  this.libraryNetworkAbort?.abort();
  this.stopping=(async()=>{
   let first,failed=false;
   const settle=async tasks=>{const results=await Promise.allSettled(tasks.map(run=>Promise.resolve().then(run)));for(const r of results)if(r.status==='rejected'&&!failed){failed=true;first=r.reason;}};
   await settle([()=>this.bangumiSync?.stop(),()=>this.remoteGames?.downloads.stop(),()=>this.jpFetch?.stop(),()=>this.languageSource?.stop(),()=>this.studyModel?.stop()]);
   await settle([()=>this.remoteGames?.browser?.close(),/* only once a video was opened (bridge.cjs) */()=>this.videoHost?.stop(this.root)]);
   await settle([()=>require('./novel/import-folders.cjs').stop(this),()=>this.libraryScans?.pending?.catch(()=>{}),()=>this.libraryNetwork,()=>this.stopSeedLive?.(),()=>require('./torch-receive.cjs').stop(this.root),()=>require('./story-analysis.cjs').stop(),()=>this.stopReading(),()=>require('./card-queue.cjs').of(this.root).stop(),()=>this.ankiRunner?.stop(),()=>this.gameEnrichment?.stop(),()=>this.gameReviews?.stop()]);
   await settle([()=>this.studyLearning?.close(),()=>this.localLearning?.stop(),...Object.keys(this.modelStore?.jobs||{}).map(id=>()=>this.modelStore.cancel(id)),()=>this.localEngine?.cancel()]);
   await settle([()=>this.serviceManager?.stop(),()=>this.localEngine?.stop()]);
   if(failed)throw first;
  })();
  this.stopping.catch(()=>{});return this.stopping;
 }
}
/* the reason a translation failed, as a code (core/providers.cjs messages, Node network errors) */
function previewError(error){const m=String(error?.message||'')+' '+String(error?.cause?.code||error?.code||'');
 if(/^[A-Z_]+$/.test(String(error?.message||'')))return error.message;
 if(/API ?Key|API 密钥|密钥|Key 或|权限/i.test(m))return 'TRANSLATE_KEY';
 if(/额度|余额/.test(m))return 'TRANSLATE_QUOTA';
 if(/ETIMEDOUT|UND_ERR_.*TIMEOUT|timed? ?out|超时|AbortError/i.test(m))return 'TRANSLATE_TIMEOUT';
 if(/地址或模型名|模型名|模型没有返回/.test(m))return 'TRANSLATE_MODEL';
 if(/ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|fetch failed|HTTPS|地址/i.test(m))return 'TRANSLATE_UNREACHABLE';
 return 'TRANSLATE_FAILED';}
module.exports={Runtime};
