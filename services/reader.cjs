// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const components=require('./adapt-components.cjs');
const study=require('./study-dialogue.cjs');
const learningTools=require('./study-learning.cjs');
const fs=require('node:fs'),path=require('node:path');
const logSink=require('../core/log-sink.cjs');
const {readJSON,openStore}=require('./store.cjs');
const {cleanPreferences}=require('../core/preferences.cjs');
const {Settings}=require('./settings.cjs');
/* A line with no kana that uses Chinese-only words or simplified forms is another language slot, not the Japanese. */
const notJapanese=t=>!/[぀-ヿ]/.test(t)&&/[吗吧呢嘛们这哪说还给让从对时过为个么吃]/.test(t);
const {dialogueQuotes,joinWraps,wordless,normalizeTranslation,untranslatedJapanese,englishAnswer}=require('../core/translation-format.cjs');
const {withholdsLines}=require('../core/gal-native.cjs');
const {artJunk,artNoTranslation,artList}=require('../core/art-filter.cjs');
const LINE_WAIT=4000;
const atomic=(file,value)=>{const tmp=file+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,2));fs.renameSync(tmp,file);};
/* what a key press asks of the reader page (native/GalWindowBridge.cs HotkeyAction): it waits for the page in standby */
const WAKE=new Set(['hotkey','bindHotkey','backlogHotkey','followHotkey']);
/* the game's script is read for the first time (services/script-model.cjs waitNotice) */
const SCRIPT_WAIT={zh:'正在读这部游戏的剧本，台词和译文马上就来，下次就不用等了',ja:'シナリオを読んでいます。台詞と訳文はもうすぐ出ます。次からは待たずに出ます',en:'Reading this game\'s script, your lines are coming. No wait next time'};
const machineTranslation=source=>['machine','api','local','mt'].includes(source);
function cancelStaleLocal(reader){
 reader.translation?.cancelStaleLocal?.();
 reader.retryQueue?.cancelStale?.();
}
// A WebView reload can restart request ids while the game and its bridges live on.
function invalidateReplies(reader){
 reader.visualGeneration=(reader.visualGeneration||0)+1;
 reader.latest=(Number(reader.latest)||0)+1;reader.lookup=(Number(reader.lookup)||0)+1;
 reader.pageScope='';reader.pagePriorities?.clear();reader.retryQueue?.clear();
 cancelStaleLocal(reader);
}
function currentSnapshot(g){
 const s={...g?.state,type:'restore'},h=g?.hooks;
 if(!h||!s.hookSource)return s;
 // The same rule as a live line: a page that loads late gets what it would have been sent.
 if(!withholdsLines(g)&&s.hookActive&&s.receivedText&&!s.hookRecovering&&!s.hookSourcePreview&&
    !h.skipKey&&!h.skipBurst?.held&&s.hookSourceOrigin!=='history'&&
    h.target&&h.target.pid===s.gameProcessId&&h.target.started===String(s.gameStarted)&&
    h.state.hookSequence===s.hookSequence&&h.state.hookSource===s.hookSource&&
    !g.stopped&&g.process?.exitCode===null&&!g.process.signalCode)return s;
 return {...s,hookSource:null,hookChoices:null,hookSpeaker:'',receivedText:false};
}
const {PageState}=require('./page-state.cjs');
class Reader{
 constructor(runtime){this.runtime=runtime;this.root=runtime.root;this.folder=runtime.folder;this.latest=0;this.pageScope='';this.lookup=0;this.gameId=null;this.stats=new(require('./reading-statistics.cjs').ReadingStatistics)(this.root);}
 active(){return !this.closed&&!(this.runtime.libraryOnly?this.runtime.libraryOnly():this.root?require('../core/library-mode.cjs').libraryOnly(this.root):false);}
 // The dialogue can stay hidden in the WebView while Windows still paints its independent controls.
 /* 2026-12-08 (Siglus live, #2085: the backlog page came up empty) while an engine says its backlog page is up (core/engine-log.cjs) the reading
    layer stays on screen: only the sentence window goes (body class megulit-dialog-text-hidden), the rows MeguLit draws in place on the page
    (kind b) and the names and options stay. No backlog signal: as before */
 /* 2026-12-25: a page the game cleared for its next line (S10 on the cloud, 1.7 s) keeps the window up, so the line is seen the moment it is
    drawn. LINE_WAIT is how long the page keeps the room of its sentences too (interaction.js STOOD_MS); no line by then: put away as before. */
 syncDialogSurface(){
  const visible=this.namedPageVisible===true||this.immersion?.visible!==false||this.gal?.hooks?.state?.hookGaveUp===true||this.gal?.hooks?.engineLog?.open===true;
  const left=visible?0:this.immersion?.waitsForLine?.(LINE_WAIT)||0;clearTimeout(this.lineWaitTimer);
  if(left>0){this.lineWaitTimer=setTimeout(()=>{if(!this.closed)Reader.prototype.syncDialogSurface.call(this);},left);this.lineWaitTimer.unref?.();}
  this.gal?.send({type:'dialogVisibility',visible,...(left>0&&{waiting:true})});}
 emit(event,data){if(!this.active())return;if(event==='reader-event')(this.pageState??=new PageState()).note(data);this.runtime.emit(event,data);}
 prefs(){return cleanPreferences(readJSON(path.join(this.folder,'preferences.json')));}
 clearGameVisuals(){
  study.cancel(this);this.studyModel=null;this.studyScript=null;this.studyLoading=null;
  invalidateReplies(this);
  this.strictMtCache?.clear();this.embedCache?.clear();this.embedOrigins?.clear();this.gal?.hooks?.trackPairs?.clear();this.sentenceMarks=null;
  this.lastLine='';
  this.scriptPrefetch?.cancelLocal?.();
  if(this.namedPageVisible){this.namedPageVisible=false;this.syncDialogSurface();}
  this.engineOptions?.clear();this.artTurns?.clear();this.artTurns=new Map();this.drawUi?.items?.clear();this.drawUi?.groups?.clear();this.drawUi=null;this.gameUiPreview=null;
  /* 2027-01-02 (a game closed at its options, another one started): the options go here without a word of their own, and the reader, still there for
     them alone, drew no line of the next game */
  this.choicesFound=this.choicesPlaced=false;this.immersion?.choices?.(false);
  this.emit('reader-event',{type:'artText',clear:true});this.emit('reader-event',{hookSource:null,hookChoices:null,receivedText:false});
 }
 uiLanguage(){try{return require('./store.cjs').publicPreferences(this.root)?.language||'zh';}catch{return 'zh';}}
 /* visibilityAfterLine: a line is on its way to the page (event). Both messages wait for it: the second is what shows the sentence again */
 tellVisibility(message){for(const told of [{type:'dialogVisibility',visible:message.dialogVisible,choiceOnly:message.choiceOnly===true},message])if(this.visibilityAfterLine)this.visibilityAfterLine.push(told);else this.emit('reader-event',told);}
 event(message){if(!this.active())return;
  if(this.overlayLater){if(message.type==='overlayWanted'){this.wake();return;}if(WAKE.has(message.type)){this.wake(message);return;}
   if(typeof message.hotkey==='boolean'&&!this.standbyReady){this.standbyReady=true;this.runtime.readerStandbyReady?.();}}
  /* A session that already showed a real line used its adapt component successfully; a hook lost later is not a connect failure */
  if(message.hookGaveUp===true&&message.hookReselectState==='connectionFailed'&&!this.componentRead&&this.gamePid===this.gal?.hooks?.pid)this.componentGame?.finish('hook-connect');
  const hooks = this.gal?.hooks;
  if(message.gameProfile&&hooks?.profileInput?.exe&&hooks.profileInput.exe===this.gameExe){
   const id=require('./library-profile.cjs').remember(this.root,this.gameExe,message.gameProfile,hooks.profileInput.engine);
   if(id)this.emit('library-updated',{id});
  }
  if (message.gameProfile && hooks?.semanticBinding?.exe && hooks.profileInput?.exe &&
      this.scriptExecutable(hooks.profileInput.exe)===hooks.semanticBinding.exe) {
    require('./script-model.cjs').bind(hooks,this.root,hooks.semanticBinding.exe,message.gameProfile,false,true,study.choice(this));
    study.bind(this,hooks.semanticBinding.exe,message.gameProfile);
  }
  // A new bridge may reuse both the text and the WebView request id.
  // Invalidate outstanding translations and hit content before dispatch.
  if(message.type==='hook'&&message.hookSource===null&&message.hookActive===false&&
     (message.hookRecovering||message.hookGaveUp||message.replacementState==='disabled'&&this.lastLine)){
   Reader.prototype.clearGameVisuals.call(this);
   this.immersion?.resetLine?.();
   this.gal?.send?.({type:'markerSource',text:''});
  }
  const visualBirth=String(message.gameStarted||this.gal?.state?.gameStarted||'');
  if(message.type==='gameClosed'||message.bound===false){if(this.visualIdentity||this.artTurns?.size||this.drawUi||message.type==='gameClosed')Reader.prototype.clearGameVisuals.call(this);this.visualIdentity='';}
  else if(message.gameProcessId){const identity=String(message.gameProcessId)+'|'+visualBirth;if(identity!==this.visualIdentity){Reader.prototype.clearGameVisuals.call(this);this.visualIdentity=identity;}}
  /* Alt+M binds the window in front (services/bind-hotkey.cjs); it no longer opens or closes the home window */
  if(typeof message.hookGaveUp==='boolean')this.syncDialogSurface();
  if(message.type==='hotkeyTaken'){const keys=require('../core/hotkeys.cjs');if(keys.setTaken(message.taken))keys.publishPages(this.gal.folder,{emit:(e,d)=>this.emit(e,d)});return;}
  if(message.type==='bindHotkey'){require('./bind-hotkey.cjs').request(this,message,e=>this.emit('reader-event',e),this.uiLanguage());return;}
  if(this.hotkeyBind&&(message.type==='bound'||message.type==='error'))require('./bind-hotkey.cjs').follow(this,message,e=>this.emit('reader-event',e),this.uiLanguage());
  if(message.type==='ready'||Array.isArray(message.windows))require('./bind-hotkey.cjs').startupScan(this,message,e=>this.emit('reader-event',e),this.uiLanguage(),()=>{const db=openStore(this.root);try{return db.prepare("SELECT id,title,executable FROM games WHERE removed_at IS NULL AND executable<>''").all();}finally{db.close();}});
  /* the hook's own inferences (left the dialogue screen) obey the same freeze as the screen probes */if(this.gal?.hooks&&!this.gal.hooks.contextFrozen)this.gal.hooks.contextFrozen=()=>this.immersion?.frozen?.()===true;
  if(hooks){
   const target=hooks.target;
   if(message.type==='bound'&&message.gameProcessId){
    this.firstLayout=false;
    this.logVisibility({type:'gameBound',pid:message.gameProcessId,started:visualBirth});
   }
   if(target&&!this.firstLayout&&message.layout?.clientWidth>0&&message.layout.clientHeight>0){
    this.firstLayout=true;
    this.logVisibility({type:'firstLayout',pid:target.pid,started:target.started});
   }
   const changedOwner=message.type==='bound'&&message.gameProcessId&&
    (hooks.readerSurface?.pid!==message.gameProcessId||hooks.readerSurface?.started!==visualBirth);
   if(message.bound===false||message.type==='gameClosed'||changedOwner){
    this.gameCovers=false;/* said again for the next game */
    hooks.readerSurface=null;
    hooks.textPath?.setSurface?.(null);
   }else if(message.type==='layerRaise'&&typeof message.ready==='boolean'&&target&&
            message.pid===target.pid&&message.started===target.started){
    hooks.readerSurface=message.ready&&message.above?{pid:target.pid,started:target.started}:null;
    /* between: down only because no line is on show, the bridge's own word (native/GalWindowBridge.cs LoweredBetweenLines) */
    hooks.textPath?.setSurface?.(hooks.readerSurface,message.between===true);
   }
  }
  if(message.type==='firstGameFrame'||message.type==='layerState'||message.type==='layerRaise'){this.logVisibility(message);return;}
  /* 2026-12-23: a game in exclusive full screen draws over the frame, so what is said there may not be seen: the main window says it too */
  /* 2026-12-26 (穢翼のユースティア（秽翼的尤斯蒂娅）, Alt+Enter: not one character on screen): the reader cannot be seen over such a game, so the
     game keeps its own text as while the page is not up, for every engine; out of full screen it is hidden again */
  if(message.type==='coverExclusive'){this.logVisibility(message);const covers=message.on===true,frame=require('../web/reader/modules/floating-box.js').on(this.gal?.preferences);
   if(this.gameCovers!==covers){this.gameCovers=covers;hooks?.reapplyConfig?.();}
   const run=this.gamePid+'|'+(this.gameBirth||'');
   if(covers&&(frame||this.gal?.state?.coverEnabled!==false)&&this.exclusiveTold!==run){this.exclusiveTold=run;this.emit('cover-exclusive',{frame,run});}}
  if(message.type==='sentenceHideObservation'){const row=this.sentenceMarks?.rows.get(message.episode);if(row)row.original=message.original;return;}
  if(message.type==='readerContext'){this.immersion?.context(message.active);this.logVisibility({type:'readerContext',active:message.active});return;}
  if(message.type==='readerPointer'){const relay=require('./reader-pointer-relay.cjs');this.emit('reader-pointer-input',relay.relayPoint(message,this.pageRatio));relay.relayLog(this.root,message,this.pageRatio);return;}
  /* engine-draw (docs/engine-draw-protocol.md): UI items drawn by the engine get the art-text treatment (copy + translation beside, clicks reach the game); a dialogue line asks for its in-game replacement */
  if(message.type==='hookDrawUi'){const t=this.drawUi||(this.drawUi=new (require('../core/engine-draw.cjs').UiTracker)()),generation=this.visualGeneration||0;for(const m of t.feed(message,gone=>{if(this.closed||generation!==(this.visualGeneration||0)||this.drawUi!==t)return;for(const g of gone)this.artText(g);}))this.artText(m);return;}
  if(message.type==='artText'){this.artText(message);return;}
  /* A Chinese-patched game read in Japanese: the patch's line is the translation, cached before the page asks. */
  if(message.type==='hookPatchTranslation'){if(this.zeroLatencyEnabled?.(this.targetLanguage?.())&&(message.machine||message.filled||message.japanese===message.chinese))return;if(typeof message.japanese==='string'&&typeof message.chinese==='string'&&message.chinese.length<=4000){
   if(!message.machine&&!message.filled&&message.chinese.trim())this.logVisibility({type:'patchLine'});this.embedCached(message.japanese,message.chinese.trim(),{language:'',source:message.filled?'filled':message.machine?'machine':this.gal?.hooks?.originalText?.kind==='original'?'official':'patch'});/* 2026-11-21 (owner, 千恋＊万花 中文版, r26 21:40:06 / 21:40:10: the patch translation stored, the reader never asked for it): a stored patch line is offered to the line on screen at once; the reader fills it when that line shows no translation of its own */try{if(message.chinese.trim())this.emit('reader-event',{type:'call',method:'deliverBackfill',args:[message.japanese,message.chinese.trim(),message.filled?'filled':message.machine===true?'machine':this.gal?.hooks?.originalText?.kind==='original'?'official':'patch',{target:'zh'}]});}catch{}/* learning: remember which lines carry a human translation (group patch / official Chinese) */if(!message.machine&&!message.filled){const source=this.gal?.hooks?.originalText?.kind==='original'?'official':'group';this.humanLine(message.japanese,{text:message.chinese.trim(),source});if(this.gameId)this.stats.translation(this.gameId,message.japanese,message.chinese.trim(),source);}}return;}
  /* Space, Enter, Ctrl and the wheel, told ahead of the poll like the mouse button below (native/ReaderPointerGate.cs WatchKeys) */
  if(message.type==='gamePress'){this.emit('reader-event',{type:'gamePress'});return;}
  if(message.type==='hostFrame'){
   if(message.dismissLookup===true)this.emit('reader-event',{type:'call',method:'closeLocalSelection',args:[]});
   /* 2026-12-25 (page turns in the cloud runs): readerInput is polled by the bridge's loop, and where that is busy it told a press 40 to 370 ms late, after
      the page the press cleared: the reader took that page for a closed box and stood empty until the next text came. The mouse hook knows the press at once */
   else if(message.pointer==='down'&&message.button===0&&message.isolated===false)this.emit('reader-event',{type:'gamePress'});
   try{logSink.append(path.join(this.root,'logs','reader-host.log'),JSON.stringify({at:new Date().toISOString(),...message})+'\n');}catch{}
   return;
  }
  const config=this.runtime.config();
  const reportedBirth=String(message.gameStarted||this.gal?.state?.gameStarted||'');
  if(message.gameProcessId&&(message.gameProcessId!==this.gamePid||reportedBirth&&reportedBirth!==this.gameBirth)){this.gamePid=message.gameProcessId;this.gameBirth=reportedBirth;require('./background-games.cjs').foreground().then(()=>require('./background-games.cjs').unmute(this.root,message.gameProcessId)).catch(()=>{});/* card wall: the save-CG worker yields to the open game */try{require('./card-wall.cjs').noteGame(this.root,this.gamePid);}catch{}this.gameId=null;this.runtime.localLearning?.useNames(null);this.runtime.localLearning?.useGameReadings?.(null);this.pendingLines=[];this.translation?.clearContext();this.setWorkPrompt('');this.stats.reset();const pid=this.gamePid,birth=this.gameBirth;
   require('../core/game-fonts.cjs').exePath(pid).then(exe=>{if(!this.active()||this.gamePid!==pid||this.gameBirth!==birth||this.gal?.state?.gameStarted&&String(this.gal.state.gameStarted)!==birth)return;exe=require('./launch-path.cjs').canonical(exe||String(message.gameExecutable||''),{root:this.root,pid,birth});exe=require('../core/owner-tests.cjs').sourceFor(this.root,exe,{pid,birth})||exe;this.gameExe=exe;try{require('./card-wall.cjs').noteGame(this.root,pid,exe);}catch{}this.componentGame=require('./adapt-components.cjs').forGame(exe);this.componentRead=false;try{if(require('./text-effects.cjs').has(this.root,exe)&&this.gal&&!this.gal.textEffectsHold&&!this.seedKeepsHide(exe,'remembered')){this.logVisibility({type:'readModeHint',reason:'text-effects',remembered:true});this.gal.textEffects(true);}}catch{}this.adoptTextSource(exe,pid);this.translation?.clearContext();this.bindLibraryGame(exe,pid);this.followEmulator(exe,pid,birth);}).catch(()=>{});this.confirmGameFont('bind').catch(()=>{});
  }
  if(typeof message.hotkey==='boolean')this.bridgeUp=true;/* it ran: one that ends is not one that could not start */
  if(message.type==='error'&&message.bound===false&&message.error&&!this.gal?.stopped){
   this.windowFault={gal:this.gal,ready:this.runtime.readerReady,error:message.error};
   this.runtime.readerReady=false;this.runtime.readerError=message.error;
   this.emit('reader-health',{ready:false,error:message.error});
   /* #2835 only the window bridge hides and shows the reading layer. Without it the layer stayed over the game and took every click */
   if(message.error==='READER_NATIVE_EXITED'){this.emit('reader-hide',{});if(this.bridgeUp)this.runtime.bridgeEnded?.({pid:this.overlayPid,standby:this.overlayLater===true});
    /* 2026-12-31 (吉原彼岸花（吉原彼岸花）, live: the bridge ended, 重新连接, the game was bound again and the reading layer stayed away until Alt+M):
       every start is in the normal interface. The same run of the game goes back to the one it was in (kept by the runtime: the next start has a new Reader) */
    this.runtime.backTo=this.gal?.preferences?.interfaceMode==='translation'&&this.gamePid?{pid:this.gamePid,birth:this.gameBirth}:null;}
  }else if(message.type==='bound'&&message.gameProcessId&&message.processName&&this.windowFault){
   // A named window confirms the bridge in both modes. In normal mode bound stays false.
   const fault=this.windowFault;this.windowFault=null;
   if(fault.gal===this.gal&&this.runtime.readerError===fault.error){
    this.runtime.readerReady=fault.ready&&!this.runtime.pageStuck;this.runtime.readerError='';this.gal?.hooks?.reapplyConfig?.();
    this.emit('reader-health',this.runtime.readerStatus?.()||{ready:fault.ready,error:''});
   }
  }
  if(message.type==='bound'&&message.gameProcessId&&this.runtime.backTo){
   const back=this.runtime.backTo;this.runtime.backTo=null;
   if(back.pid===message.gameProcessId&&back.birth===String(message.gameStarted||'')&&message.interfaceMode==='normal')this.gal?.send({type:'toggleMode'});
  }
  if(message.type==='hookTextEffects'){/* 2026-11-21 core counted the lines the game's text effect broke (hook-native textEffectsJudge): read mode for this exe, remembered, as galTextEffects */const g=this.gal;if(this.gameExe&&g&&!g.textEffectsHold&&!this.seedKeepsHide(this.gameExe,'core',message)){require('./text-effects.cjs').set(this.root,this.gameExe,{paired:Number(message.paired)||0,orphan:Number(message.orphan)||0,by:'core'});this.logVisibility({type:'readModeHint',reason:'text-effects',by:'core',paired:Number(message.paired)||0,orphan:Number(message.orphan)||0});g.textEffects(true);}return;}
  if(message.type==='gameClosed'){
   if(this.componentRead)this.componentGame?.finish('ok');
   components.end(this.componentGame);
   this.componentGame=null;this.componentRead=false;
   if(this.gal?.hooks?.setScriptModel)require('./script-model.cjs').bind(this.gal.hooks,this.root,'');try{require('../core/owner-tests.cjs').revokeFor(this.root,this.gameExe);}catch{}/* Cardinal: the session's last lines replayed in a hidden reader and scored, in the background (services/cardinal.cjs) */try{require('./cardinal.cjs').kick(this,'session-end');}catch{}try{require('./self-check-live.cjs').stop();}catch{}try{this.gal?.setGameProfile?.(components.profileFor({}));}catch{}try{this.gal?.textEffects?.(false);}catch{}try{require('./card-wall.cjs').noteGame(this.root,null);}catch{}try{require('./runtime-harvest.cjs').onGameClosed(this.root);}catch{}
   /* Yui: the game ran a minute or more and not one line came through (services/yui.cjs game-no-text) */
   {const bound=this.yuiBound;this.yuiBound=null;if(bound&&!bound.text&&Date.now()-bound.at>=60000)try{require('./yui.cjs').record(this.root,{type:'game-no-text',previous:'game-running',ms:Date.now()-bound.at,reasonCode:'NO_TEXT',stage:'game-running',game:{title:bound.title,engine:bound.engine}});}catch{}}
   /* E598 a game switched to Japanese automatically that never showed text is put back (core/japanese-auto.cjs) */
   if(this.gameId)try{require('../core/japanese-auto.cjs').gameClosed(this.root,this.gameId,{options:require('./japanese-restore-options.cjs').forExecutable(this.gameExe)});}catch(error){try{logSink.append(path.join(this.root,'logs','japanese-auto.log'),new Date().toISOString()+' '+String(error?.message||error).slice(0,160)+'\n');}catch{}}
   this.jpAutoSeen=null;this.gameId=null;this.runtime.localLearning?.useNames(null);this.sendWorkTitle('');this.runtime.localLearning?.useGameReadings?.(null);this.gamePid=null;this.gameBirth=null;this.pendingLines=null;this.setWorkPrompt('');this.stats.reset();}
  this.runtime.services().gameEvent(message,config).catch(()=>{});
  if(message.type==='dialogEvidence'&&config.dialogDetection==='visual')this.immersion.evidence(message.visible,'visual');
  // The embedded replacement was seen working in this game: remember it as verified (shown as "embedding verified").
  /* E359 (user 2026-11-10: 女装山脈 showed 内嵌已适配 though it could only be read): what this PC actually saw is kept on the
     game. A run whose streams carry text but none can be embedded marks it "readonly" (a later verified embed wins).
     2026-11-19: the verdict carries the build that saw it (hookReadonlyBuild); one from another build is redone (services/hook-verdict.cjs). */
  if(message.hookEmbedUnsupported===true&&this.gameExe&&this.readonlyExe!==this.gameExe){this.readonlyExe=this.gameExe;try{const db=openStore(this.root);try{const game=require('./library.cjs').activeGameForProgram(db,this.gameExe);if(game){const original=JSON.parse(game.original||'{}');const verdict=require('./hook-verdict.cjs'),build=verdict.appVersion(this.root);if(verdict.mayMarkReadonly(original.library,build)){original.library={...original.library,hook:'readonly',hookReadonlyAt:Date.now(),hookReadonlyBuild:build};db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(original),game.id);this.emit('library-updated',{id:game.id});}}}finally{db.close();}}catch{}}
  const trial=require('./torch-local-trial.cjs');
  if(Array.isArray(message.hookThreads))trial.feedback(this,{type:'streamChanged'});
  if(message.type==='hookCheck')trial.feedback(this,message);
  if(message.gameStyleReveal===true||message.gameStylePreview===true||message.type==='hookGameUi'&&message.kind!=='dialogue'||message.type==='dialogScene'&&message.visible===false||message.type==='cover'||message.bound===false||message.hookRecovering||message.hookSourceOrigin==='history'||message.hookSourceOrigin==='ocr')trial.invalidate(this);
  if(message.type==='hookCheck'&&message.hookCheckState==='verified'&&this.gameExe&&this.verifiedExe!==this.gameExe){this.verifiedExe=this.gameExe;try{this.runtime.library().verify(this.gameExe);const db=openStore(this.root);try{const game=require('./library.cjs').activeGameForProgram(db,this.gameExe);if(game){const original=JSON.parse(game.original||'{}');if(original.library?.hook!=='verified'){original.library={...original.library,hook:'verified',hookVerifiedAt:Date.now(),hookVerifiedStream:String(this.gal?.hooks?.state?.hookThreads?.find?.(t=>t.selected)?.name||'')};db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(original),game.id);this.emit('library-updated',{id:game.id});}}}finally{db.close();}}catch{}this.shareAdaptation();}
  if(message.type==='gameStyleStatus'&&message.gameStyleState==='saved')this.shareAdaptation();
  /* 2026-11-19 (user: 校准的时候也要自动去换): a calibration confirms the game font again (a hand-picked font stays) */
  if((message.type==='dialogCalibration'&&message.success===true)||(message.type==='gameStyleStatus'&&['measured','saved'].includes(message.gameStyleState)))this.confirmGameFont('calibration').catch(()=>{});
  if(message.type==='hookGameUi'){
   const kind=message.kind;
   if(['choice','settings'].includes(kind)){
    this.immersion.scene(false,'game-ui '+kind);
    this.gal?.send({type:'gameUi',items:require('../core/game-ui.cjs').uiItems(message.items,kind,this.gal?.preferences)});
   }else if(['dialogue','transition','clear'].includes(kind)){
    this.gal?.send({type:'gameUi',items:[]});this.immersion.scene(kind==='dialogue');
   }
  }
  /* E322: every whole-layer hide or show is logged with its cause (user: the layer faded out by itself in several games). */if(message.type==='dialogScene'||message.type==='dialogSceneKept')this.logVisibility({type:message.type,visible:message.visible,reason:message.reason});
  if(message.type==='dialogScene'){
   /* E578: the game hid or showed its text window (box band only): followed with immersion off too */
   if(message.box===true)this.immersion.window(message.visible,'window '+(message.reason||''),message.page===true);
   else this.immersion.scene(message.visible,'scene '+(message.reason||''),this.gal?.recoverHiddenScene===true||this.immersion.enginePlaced?.(this.immersion.currentText)===true);
  }
  if(message.type==='dialogAuto')this.immersion.autoBox(message.visible);
  /* 2026-12-18 cover mode: the line's text under the frame gone from the game's picture or back (native CoverTextWatch), logged like
     the scene's with what the check and its confirmation cost */
  if(message.type==='dialogCover'){this.logVisibility({type:'dialogCover',visible:message.visible,reason:message.reason,ms:message.ms,detectMs:message.detectMs});this.immersion.cover(message.visible,'cover '+(message.reason||''));}
  if(message.type==='readerInput'){if(message.complete===true){this.immersion.input?.();this.gal?.hooks?.advance?.();}this.immersion.skip(message.skipHeld);if(typeof message.skipHeld==='boolean')this.gal?.hooks?.skipHeld?.(message.skipHeld);}
  if(message.type==='hookPageLine'){this.immersion.lineDrawn();return;}
  if(message.type==='hookDialog')this.immersion.engine(message.visible,message.engine,message.settled===true);
  /* 2026-11-12 (user: "自动校准的同时直接替换成游戏原生字体"): the engine names the face it draws the text with (KiriKiri
     MessageLayer.font.face). Our Japanese text takes it: the game's own font file when the folder scan found that family,
     else the installed face by name. A font the user picked by hand is kept. */
  /* 2026-11-13 card wall: an engine hook reports a picture on the game's screen (card-wall.cjs 'seen') */
  if(message.type==='imageShown'&&typeof message.name==='string'&&this.gameExe)try{require('./card-wall.cjs').noteSeen(this.root,this.gameExe,message.name);}catch{}
  if(message.type==='hookFont')this.engineFont(message);Reader.prototype.fontRead.call(this,message);
  if(message.type==='hookFontFile')this.engineFontFile(message);
  if(message.type==='fontGiven')this.fontGiven(message);
  if(message.gameProfile||message.type==='lookKept')this.fontGiven();
  if(message.type==='markerPresence')this.immersion.marker(message.present===true);
  if(message.hookSequence!==undefined){require('./self-check-live.cjs').seedBoundary(this,message);require('./line-voice.cjs').next(this,message.hookSequence);}
  if(message.type==='waitMarkerDrawn'){this.immersion.markerDrawn();this.gal?.send({type:'markerHookDrawn'});}
  /* 2026-11-16 why the bridge hid or moved the reading layer (menu / cover / dialogue / foreground), once per change: a report of MeguLit's text vanishing is matched against it */if(message.type==='coverDebug'&&typeof message.text==='string'&&message.text!==this.lastCoverDebug){/* every change is kept: the 250 ms limit dropped the hide that followed a z-order move right after the menu closed */this.lastCoverDebug=message.text;this.lastCoverDebugAt=Date.now();this.logVisibility({type:'coverDebug',text:message.text.slice(0,240)});}
  /* Issue 127: Alt+H and its hotkey registration reach the log, so a report shows whether the cover was really switched */if(message.type==='ready')this.logVisibility({type:'readerHotkeys',menu:message.hotkey,cover:message.coverHotkey,mode:message.modeHotkey});if(message.type==='cover'&&typeof message.coverEnabled==='boolean')this.logVisibility({type:'cover',enabled:message.coverEnabled,/* which display Alt+H brings back or puts away: it never changes it (#2947) */floatingBox:require('../web/reader/modules/floating-box.js').on(this.gal?.preferences)});
  if(message.type==='ready'){this.sendDialogConfig(config);this.gal?.setGameAudio(config.ankiGameMedia!==false);}
  /* 2027-01-01: a game is bound in the normal interface, its window named and bound=false; bound=true comes after that and names nothing. Read as a
     game let go, no run was ever told from the one before */
  if(message.type==='gameClosed'||message.bound===false&&!message.gameHwnd)this.immersion.bind('');else if(message.gameHwnd)this.immersion.bind(message.gameHwnd+'|'+message.gameProcessId+'|'+message.gameStarted);
  /* 2026-11-13 (ATRI: the choice overlay was drawn in a reader window hidden as "scene changed"): while choices are on screen the reader stays shown */{const has=k=>Object.prototype.hasOwnProperty.call(message,k);if(has('hookChoices'))this.choicesFound=!!message.hookChoices;/* 2026-12-08 and while an engine has options placed on its canvas (core/hook-native.cjs glyphExtra) */if(has('hookPlacedChoices'))this.choicesPlaced=message.hookPlacedChoices===true;if(has('hookChoices')||has('hookPlacedChoices'))this.immersion.choices(Reader.prototype.choicesUp.call(this));}
  if(typeof message.hookSource==='string'&&message.hookSource.trim()&&message.hookActive===true&&message.processAttached===true&&!message.hookRecovering&&!message.recovering&&!['history','ocr'].includes(message.hookSourceOrigin)&&!['history','ocr'].includes(message.origin))try{this.componentRead=true;require('./seed-usage.cjs').note(this);}catch{}
  if(typeof message.hookSource==='string'&&message.hookSource&&!message.hookRecovering&&message.hookSourceOrigin!=='history')try{const target=this.cardinalTarget(),cardinalPair=require('../core/cardinal/tape.cjs').liveSource(message.hookSource,{target,sequence:message.hookSequence});if(!this.zeroLatencyEnabled(target))this.embedCached(message.hookSource);message={...message,cardinalPair};
   if(cardinalPair&&this.gameId){
    const live=require('./self-check-live.cjs').current(),s=live?.reader===this&&live.exe===this.gameExe&&live.pid===this.gamePid&&live.birth===this.gameBirth?live:null;
    const seed=require('./cardinal.cjs').sourceOf(s,this.gal?.profile);
    const markEpisode=(this.sentenceMarks??=new(require('./sentence-marks.cjs').Session)()).observe(this.gameId,cardinalPair.episode,{...message,scriptCursor:this.gal?.hooks?.originalText?.position?.()},seed.seedRev);
    message={...message,cardinalPair:{...cardinalPair,markEpisode}};
    if(this.gal)this.gal.sentenceDiagnosticEpisode=markEpisode;
   }}catch{}
  if(message.cardinalPair&&!message.hookSourcePreview)require('./torch-local-trial.cjs').source(this,message,message.cardinalPair);
  /* 2026-12-26 (CatSystem2, cloud run): a new line brings the closed text window back. The page is told so after it has the line: told before, it showed the
     line of before the window closed for a frame or two */
  const shown=this.visibilityAfterLine=[];try{
  if(typeof message.hookSource==='string'){/* #468 a reader line read by OCR marks the game for the probe upload (adapter-probe.cjs markRuntime), once per game and session */if(message.hookSourceOrigin==='ocr'&&this.gameId&&message.hookSource.trim()){const seen=this.ocrMarked||(this.ocrMarked=new Set());if(!seen.has(this.gameId)){seen.add(this.gameId);try{require('./adapter-probe.cjs').markRuntime(this.root,this.gameId,'ocr-fallback','reader lines came from OCR');}catch{}}}this.gal?.send({type:'markerSource',text:message.hookSource});if(!message.hookRecovering&&message.hookSourceOrigin!=='history'){
   if(message.hookSource&&message.hookSource!==this.immersion.currentText){if(this.gal?.sceneLineRead)this.gal.sceneLineRead(message.hookSource,this.immersion.currentText);else this.gal?.send({type:'dialogSceneLine'});}
   this.immersion.source(message.hookSource,message.hookSourceEngine,message.hookSourceOrigin);
   /* E287: translate the next few lines the script leaves untranslated, so they are ready before the game reaches them. */
   if(!study.choice(this)&&!study.awaitingGame(this)&&message.hookSource.trim()&&!message.hookSourcePreview)require('./script-prefetch.cjs').ahead(this).catch(()=>{});
   /* 2027-01-02: and split the next one into words, so that its readings are there before the game draws it, however long the splitter takes */
   if(!message.hookSourcePreview&&(message.hookSourceOrigin||'live')==='live'){const next=this.gal?.hooks?.scriptSync?.nextBody?.(message.hookSource);if(next)this.readAhead(next);}
   if(typeof message.hookSource==='string'&&message.hookSource.trim()){require('./scene-shots.cjs').maybe(this);require('./sentence-scenes.cjs').remember(this);}
  }if(!message.hookRecovering&&message.hookSourceOrigin!=='history'&&message.hookSource){this.lastLine=message.hookSource;this.textPid=this.gamePid;/* this program speaks: it is the game (core/game-handoff.cjs) */
   /* E598 text from the game after an automatic switch: it works */
   if(this.yuiBound)this.yuiBound.text=true;
   if(this.gameId&&this.jpAutoSeen!==this.gameId){this.jpAutoSeen=this.gameId;try{require('../core/japanese-auto.cjs').textSeen(this.root,this.gameId);}catch{}}}const line={gameId:this.gameId,text:message.hookSource,sequence:message.hookSequence,active:message.hookActive,recovering:message.hookRecovering,origin:message.hookSourceOrigin,studyLanguage:learningTools.forReader(this)||''};if(this.pendingLines){if(this.pendingLines.length<40)this.pendingLines.push(line);}else{this.stats.line(line);this.xpCheck();}}
  study.present(this,message,study.choice(this));
  }finally{this.visibilityAfterLine=null;for(const told of shown)this.emit('reader-event',told);}
  if(typeof message.hotkey==='boolean')this.emit('reader-health',this.runtime.readerStatus?.()||{});
 }
 /* E475 + font probe (user 2026-11-13: 自动读内存来导入游戏字体): the font the game draws with is the reader's Japanese font
    unless the user picked another one after the font-follow migration (japaneseFontSource 'user'); 恢复为游戏原字体 sets it
    back to 'game'. An engine's own report (KiriKiri) outranks the probe's draw counts for the same game. */
 engineFont(message){try{const g=this.gal;if(!g||!message)return;const ef=require('../core/engine-font.cjs');if(message.probe&&ef.uiFace(message.face))return;if(ef.engineDefault?.(message)){this.gal?.hooks?.trace?.('engine font ignored: '+message.face+' '+message.size+'px is the engine default (no font set on that layer)');return;}const rank=ef.rank(message);
  if(this.engineFontSeen&&this.engineFontSeen.pid===this.gamePid&&this.engineFontSeen.rank>rank)return;
  /* 2027-01-02 (ほたるゆき: the kept face, then the title menu's for 20 s, then the kept one again): the probe names the face with the most
     characters so far, a menu's while little of the story was drawn, and says another one once that has a third more. So a kept face stays until so much
     of the story was read that it would have been named again (fontRead) */
  this.engineFontLater=null;const held=this.engineFontSeen;
  if(message.probe&&!message.remembered&&held?.message?.remembered&&held.pid===this.gamePid&&message.face!==held.message.face&&!this.fontOutread(message)){this.engineFontLater={pid:this.gamePid,message};return;}
  this.engineFontSeen={pid:this.gamePid,rank,message};if(!message.scanned)this.fonts?.note?.(message.probe?'probe':'engine',{face:String(message.face||''),engine:String(message.engine||''),size:message.size||0});
  if((message.own||message.probe&&!message.remembered)&&g.hooks)require('../core/engine-learned.cjs').keepFont(g.hooks,message);
  if(g.preferences?.japaneseFontSource==='user')return;this.applyEngineFont(message);}catch{}}
 /* the sentences before this one only: it is handed over whole while its first letters are drawn, and the probe counted 82 letters where 100 were read */
 fontOutread(message){const r=this.fontReadSoFar;return !!r&&r.pid===this.gamePid&&r.before>=(Number(message.chars)||0)*2;}
 fontRead(message){if(typeof message.hookSource!=='string'||!message.hookSource.trim()||message.hookSourceOrigin==='history')return;
  let r=this.fontReadSoFar;if(!r||r.pid!==this.gamePid)r=this.fontReadSoFar={pid:this.gamePid,sequence:message.hookSequence,before:0,now:0};
  if(r.sequence!==message.hookSequence){r.before+=r.now;r.now=0;r.sequence=message.hookSequence;}r.now=Math.max(r.now,message.hookSource.length);
  const later=this.engineFontLater;if(later&&later.pid===this.gamePid&&this.fontOutread(later.message))this.engineFont(later.message);}
 /* the face the probe named in an earlier start of this exe, until something says one in this start (here and services/self-check-live.cjs applyLayer) */
 recallFont(){try{const h=this.gal?.hooks;if(!h||!this.gamePid||this.engineFontSeen?.pid===this.gamePid)return;const m=require('../core/engine-learned.cjs').font(h);if(m)this.engineFont(m);}catch{}}
 /* E503 Unity / MAGES / Ren'Py draw without Windows, so the probe never names their dialogue font: the game's files are read
    once (core/engine-font-scan.cjs, worker thread, cached per folder), the font it ships is imported like a probe font file
    and reported as a scanned hookFont (outranks the probe, not a live engine report). */
 async engineFontScan(pid,{force=false}={}){try{const root=this.fonts?.current?.root;if(!root||this.gamePid!==pid)return;const scanner=require('../core/engine-font-scan.cjs');if(!scanner.engineOf(root)){this.fonts.note('archive',{engine:'',found:0,reason:'no engine archive'});return;}
  const r=await scanner.inWorker(root,path.join(this.root,'cache','engine-font-scan'),force);if(!r||this.gamePid!==pid){this.fonts?.note?.('archive',{engine:scanner.engineOf(root),found:0,reason:'scan failed'});return;}
  this.fonts.note('archive',{engine:r.engine,found:(r.files||[]).length,face:r.face||r.family||'',reason:r.reason||'',source:r.prerendered?.source||'',prerendered:r.prerendered?{family:r.prerendered.family,source:r.prerendered.source}:null,match:r.match?{family:r.match.family,score:r.match.score,recognized:!!r.match.recognized,game:!!r.match.source}:null,notes:r.notes||[]});
  for(const file of r.files||[])try{const label=r.labels?.[file];this.fonts.addFile(file,label?'archive':'file',label||'');}catch{}
  this.gal?.hooks?.trace?.('engine font scan '+r.engine+': '+JSON.stringify(r.face||r.family||'')+' ('+r.reason+')');try{fs.appendFileSync(path.join(this.root,'logs','engine-font-scan.log'),JSON.stringify({at:new Date().toISOString(),root,engine:r.engine,face:r.face,family:r.family,reason:r.reason,files:r.files})+'\n');}catch{}
  if(r.face||r.family)this.engineFont({type:'hookFont',engine:r.engine,face:r.face||'',family:r.family,scanned:true,listed:r.listed===true,bold:typeof r.bold==='boolean'?r.bold:undefined,size:r.size});}catch{}}
 /* a face this PC does not have: the bridge says which one Windows gives the game for it. Only for games nobody calibrated */
 fontGiven(message){const g=this.gal,seen=this.engineFontSeen,all=this.fontsGiven??=new Map();if(message)all.set(String(message.face||''),String(message.real||''));
  const face=String(seen?.message?.face||'');if(face&&seen.pid===this.gamePid&&all.get(face)&&g?.preferences?.japaneseFontSource!=='user')try{this.applyEngineFont(seen.message);}catch{}
  /* nobody named a font in this start (the probe missed it, or the engine draws without Windows), but the game's letters on its picture are a
     serif face's (2026-12-25, S60: a whole session in a gothic one). Only that way round: a gothic one is what the reader has anyway */
  if(!(seen&&seen.pid===this.gamePid)&&g?.preferences&&g.preferences.japaneseFontSource!=='user')try{const {familyClass}=require('../core/engine-font.cjs'),font=g.preferences.japaneseFont||'';if(!/^(notoSerifJP|originalMincho|yuMincho|game:.*)$/.test(font)&&familyClass(font)!=='mincho'&&require('../core/glyph-look.cjs').face(g.hooks||{})==='mincho')this.applyEngineFont({family:'mincho',drawn:true});}catch{}}
 applyEngineFont(message){const g=this.gal,face=String(message.face||''),given=(this.fontsGiven??=new Map()).get(face);if(face&&given===undefined){this.fontsGiven.set(face,'');g.send?.({type:'fontGiven',face});}
  const choice=require('../core/engine-font.cjs').pick({face:message.face,prerendered:message.prerendered,family:message.family,fonts:this.fonts?.current?.fonts,given:require('../core/engine-font.cjs').substitute(g.hooks?.profile)?given:'',drawn:given||message.drawn?require('../core/glyph-look.cjs').face(g.hooks,require('../core/engine-font.cjs').familyClass(message.face)):''});if(!choice)return null;
  const values={japaneseFont:choice.key,japaneseFontSource:'game'};if(typeof message.bold==='boolean'&&(message.probe||message.scanned||!message.prerendered&&require('../core/profiles/index.cjs').get(g.hooks?.profile,'draw.engineWeight',false)===true))values.japaneseBold=message.bold;
  if(Object.keys(values).some(k=>g.preferences?.[k]!==values[k]))g.save({...g.preferences,...values});this.emit('reader-event',{type:'enginePreferences',values});
  this.gal.hooks?.trace?.('engine font '+JSON.stringify(choice.face)+(message.size?' '+message.size+'px':'')+(message.engine?' via '+message.engine:'')+(message.prerendered?' pfont='+message.prerendered:'')+' -> '+choice.key+' ('+choice.reason+')');return values;}
 engineFontFile(message){try{if(!this.fonts||!message?.path)return;const go=()=>{const added=this.fonts.addFile(String(message.path),message.kind==='mem'?'mem':'file');if(added?.length){this.fonts.note('registered',{found:(this.fonts.current?.fonts||[]).filter(f=>f.loaded==='mem'||f.loaded==='file').length});this.gal?.hooks?.trace?.('game font loaded from '+(message.kind==='mem'?'memory':'file')+': '+added.map(f=>f.family).join(', '));const seen=this.engineFontSeen;if(seen&&seen.pid===this.gamePid&&this.gal?.preferences?.japaneseFontSource!=='user')this.applyEngineFont(seen.message);}};
  if(this.fonts.current?.status==='ready'&&!this.fonts.running)go();else if(this.gamePid)this.fonts.detect(this.gamePid).then(go,()=>{});}catch{}}
 /* 2026-11-19 (user: "给我自动装上 校准的时候也要自动去换 手动点查找的时候也要自动去找"): one pass over every source of the
    game's font, run when a game is bound, after a calibration and on 重新查找游戏字体: (a) font files in the game folder,
    (b) fonts in its archives, and a pre-rendered dialogue font turned into an outline font (core/engine-font-scan.cjs),
    (c) fonts the game registered itself (font probe: AddFontMemResource / AddFontResource, saved under cache/font-probe),
    (d) the face the engine or the probe reports; then the result is applied unless the user picked a font by hand
    (japaneseFontSource 'user'; 恢复为游戏原字体 makes it 'game' again). Everything stays in this PC's cache. */
 async confirmGameFont(reason,{force=false}={}){const pid=this.gamePid;if(!pid||!this.fonts)return null;
  if(!force&&this.fontConfirmAt&&Date.now()-this.fontConfirmAt<15000)return null;this.fontConfirmAt=Date.now();
  try{await this.fonts.detect(pid,force);}catch{}if(this.gamePid!==pid)return null;
  this.probeFonts();await this.engineFontScan(pid,{force});if(this.gamePid!==pid)return null;
  const g=this.gal;if(!g||g.preferences?.japaneseFontSource==='user'){this.gal?.hooks?.trace?.('game font confirmed ('+reason+'): kept the font picked by hand');return null;}
  /* nothing named and nothing found: the current font stays (no default face is forced on the game) */
  if(this.engineFontSeen?.pid!==pid&&!(this.fonts.current?.fonts||[]).some(f=>f.lang==='ja')){this.gal?.hooks?.trace?.('game font confirmed ('+reason+'): no source gave a font');return null;}
  const values=this.followGameFont();if(values)this.emit('reader-event',{type:'enginePreferences',values});
  this.gal?.hooks?.trace?.('game font confirmed ('+reason+'): '+JSON.stringify(values?.japaneseFont||''));return values;}
 /* Furigana and the speech button read the game's character names as VNDB lists them (昂晴 こうせい, not のぼるはる). */
 bindNames(game){
  // Names are an extra: no learning module, or any failure here, never stops binding the game.
  let learning;try{learning=this.runtime.learning?.();}catch{}if(typeof learning?.useNames!=='function')return;
  // A game without a VNDB id is found on VNDB by its titles (name-reading.cjs vnForTitles).
  const {vndbId,titles}=require('../core/name-reading.cjs').gameVndb(game);
  const gameId=game?.id||null;learning.useNames(null);this.bindReadings(learning,game);this.warmReading(learning);if(this.gal?.hooks)this.gal.hooks.lineComing=text=>this.readAhead(text);if(!vndbId&&!titles.some(Boolean))return;
  require('../core/name-reading.cjs').gameNames(vndbId,{titles,folder:path.join(this.root,'cache','vndb-names'),lookup:s=>learning.readings.lookup(s)})
   .then(names=>{if(this.gameId===gameId)learning.useNames(names);}).catch(()=>{});
 }
 /* The first line of a game waited for the word splitter to start (its own process and dictionary) and for the stored script's
    readings, while the game's text was already hidden. Both start when the game is bound; nothing is installed for it. */
 /* 2027-01-01 (Fate/stay night REMASTERED): a sentence read for the first time had its readings 0.2 to 0.9 s after its characters. The page asked for
    them once it had the sentence; now they are made when the text is known and sent to the page, which has them when it draws the sentence.
    (gal.js lineTokens; what the page's sentence does not match, it asks for as before) */
 readAhead(text){
  const line=text.trim();let learning;try{learning=this.runtime.learning?.();}catch{}
  if(!line||[...line].length>600||this.gal?.preferences?.furigana===false||typeof learning?.request!=='function'||learningTools.forReader(this)!==null)return;
  try{if(!learning.installed?.())return;}catch{return;}
  /* 2027-01-02 (ほたるゆき（萤雪））: asked for as the page has it. A sentence that begins with the blank of its paragraph was sent without it, so the page,
     whose sentence has it, asked again and waited for that answer */
  const tell=tokens=>this.emit('reader-event',{type:'lineTokens',text,...tokens!==undefined&&{tokens}});
  tell();/* on its way: the page does not ask for it as well, nor for each part of it that is typed */
  Promise.resolve().then(()=>learning.request('tokenize_text',{text},this.prefs().learnerLanguage||'zh',{names:true})).then(tokens=>tell(Array.isArray(tokens)?tokens:null),()=>tell(null));
 }
 warmReading(learning){
  if(typeof learning?.tokenize!=='function'||learningTools.forReader(this)!==null)return;
  try{if(!learning.installed?.())return;}catch{return;}
  Promise.resolve().then(()=>learning.tokenize('一',{names:true})).catch(()=>{});
 }
 /* #1134 the game's own readings come before VNDB names and the dictionary for furigana, the speech button and lookup
    (core/game-reading.cjs): this line's ruby, the ruby of lines seen before (GameRuby), the ruby the whole stored script always
    gives a word. Read when a line is tokenized, so ruby learned while playing applies at once. */
 bindReadings(learning,game){
  if(typeof learning?.useGameReadings!=='function')return;const exe=this.gameExe;let script;
  const scriptMap=()=>{if(script===undefined){script=null;try{script=require('../core/game-reading.cjs').scriptReadings(components.originalTextFor(exe).scriptRuby(this.root,exe,game?.id));}catch{}}return script;};
  learning.useGameReadings(exe?text=>{const own=this.gal?.hooks?.sourceRuby,line=own?.get(text)||own?.get(String(text).replace(/\s+/g,''))||[];
   return {line,learned:this.gal?.gameRuby?.dict(this.gal?.styleSync?.profileKey)||{},script:scriptMap()};}:null);
 }
 /* fonts the font probe saved for this game (cache/font-probe/<FNV-1a of the lower-case game folder>/mem-*.ttf) */
 probeFonts(){try{const root=this.fonts?.current?.root;if(!root)return;let h=2166136261;for(let i=0;i<root.length;i++)h=Math.imul((h^root.toLowerCase().charCodeAt(i))>>>0,16777619)>>>0;
  const dir=path.join(this.root,'cache','font-probe',h.toString(16).padStart(8,'0'));
  for(const n of fs.existsSync(dir)?fs.readdirSync(dir):[])if(/\.(ttf|otf|ttc|otc)$/i.test(n))try{this.fonts.addFile(path.join(dir,n),/^mem-/i.test(n)?'mem':'file');}catch{}
  this.fonts.note('registered',{found:(this.fonts.current?.fonts||[]).filter(f=>f.loaded==='mem'||f.loaded==='file').length});}catch{}}
 followGameFont(){const g=this.gal;if(!g)return null;g.save({...g.preferences,japaneseFontSource:'game'});const seen=this.engineFontSeen;let values=null;if(seen&&seen.pid===this.gamePid)values=this.applyEngineFont(seen.message);
  else{const f=this.fonts?.current?.fonts?.find(f=>f.lang==='ja');values={japaneseFont:f?'game:'+f.id:require('../core/game-style.js').defaults.japaneseFont,japaneseFontSource:'game'};g.save({...g.preferences,...values});}return values;}

 logVisibility(entry){const at=new Date().toISOString();try{logSink.append(path.join(this.root,'logs','reader-host.log'),JSON.stringify({at,...entry})+'\n');}catch{}/* 2026-11-21 the live self-check reads the reader's entries too */try{require('./self-check-live.cjs').feedReader({at,...entry});}catch{}}
 selectGame(processName,enter=true,executable=''){if(!this.active())return;
  if(!this.gal)return;
  if(this.gal.preferences.gameProcess!==processName||this.expectedExecutable&&this.expectedExecutable!==executable)this.gal.send({type:'unbind'});
  this.expectedExecutable=executable;
  /* E545 zero-latency from the first line: the script provider is ready before the game process binds */
  try{const exe=executable?require('./launch-path.cjs').canonical(require('../core/game-handoff.cjs').recordOf(this.root,executable)||executable):'';if(exe){this.textExe=exe;this.refreshTextSource({exe,pid:0});}}catch{}
  this.gal.send({type:'expectExecutable',path:executable});
  this.gal.save({...this.gal.preferences,gameProcess:processName,gameExecutable:this.gal.preferences.gameProcess===processName?this.gal.preferences.gameExecutable||'':'',bindEnabled:true});
  if(enter)this.gal.send({type:'enterGame'});
 }
 /* 2026-12-18 (owner: 阅读层窗口第一次需要时才建，开机就建常驻约 150MB) standby: the window bridge without the reader window (overlay
    handle 0, native/GalWindowBridge.cs OverlayLater), so the hotkeys and the auto-bind of the remembered game work from the start.
    The first thing that needs the reader (a hotkey, a game to bind) asks the host for its window ('reader-wanted'); the page's
    attach hands the window to the bridge and then the waiting messages go on as if the window had been there. */
 standby({pid}){if(!this.active())return {libraryOnly:true,started:false};
  if(!Number.isSafeInteger(pid)||pid<1)throw Error('INVALID_READER_WINDOW');
  if(!this.gal)this.start(pid,'0');
  return {started:true,standby:this.overlayLater===true};}
 /* a message the reader page answers, while there is no page yet: kept (a few) and the window asked for */
 wake(message){/* pressed again while nothing came yet: still one wish. Each key toggles, and two presses opened the menu and closed it */
  if(message&&!this.wakeQueue.some(m=>m.type===message.type))this.wakeQueue.push(message);
  if(this.wakeAsked)return;this.wakeAsked=true;this.runtime.readerWakeAt=Date.now();this.logVisibility({type:'readerWanted',reason:message?.type||'overlay'});this.emit('reader-wanted',{reason:message?.type||'overlay'});}
 attach({pid,hwnd}){if(!this.active())return {libraryOnly:true,attached:false};
  if(!Number.isSafeInteger(pid)||pid<1||!/^\d{1,19}$/.test(String(hwnd))||String(hwnd)==='0')throw Error('INVALID_READER_WINDOW');
  if(this.gal){invalidateReplies(this);
   /* a page that was loaded again knows nothing. It listens already and holds these until its modules are in */
   for(const message of this.pageState?.all()||[])this.runtime.emit('reader-event',message);
   if(this.overlayLater&&pid===this.overlayPid){this.overlayLater=false;this.wakeAsked=false;this.gal.layout.overlayHwnd=String(hwnd);this.gal.send({type:'overlay',hwnd:String(hwnd)});
    /* in order, after the bridge has the window: the page listens before it attaches, and holds them until its modules are in */
    for(const message of this.wakeQueue.splice(0))this.event(message);}
   return {attached:true};}
  this.start(pid,String(hwnd));return {attached:true};}
 start(pid,hwnd){
  this.overlayPid=pid;this.overlayLater=hwnd==='0';this.wakeQueue=[];this.wakeAsked=false;
  const layout={...require('../core/layout.cjs'),overlayHwnd:hwnd};
  this.immersion=new(require('../core/immersion.cjs').Immersion)(message=>{if(message.dialogVisible===false){require('./scene-shots.cjs').maybe(this,{hidden:true});require('./sentence-scenes.cjs').remember(this,{hidden:true});}else if(message.dialogVisible===true){this.sceneDialogHidden=false;require('./sentence-scenes.cjs').remember(this);}/* 2026-11-19 choices are not looked for while the dialogue box is gone for a known reason (settings page typing its preview) */if(this.gal?.hooks&&typeof message.dialogVisible==='boolean')this.gal.hooks.dialogGoneAt=message.dialogVisible?0:/^(?:window|scene|engine)$/.test(String(message.reason||''))?(this.gal.hooks.dialogGoneAt||Date.now()):0;this.logVisibility({type:'dialogVisibility',visible:message.dialogVisible,reason:message.reason});this.tellVisibility(message);clearTimeout(this.hideTimer);if(message.dialogVisible===false)this.hideTimer=setTimeout(()=>this.syncDialogSurface(),140);else this.syncDialogSurface();});this.immersion.onDecision=d=>this.logVisibility({type:'visibilityDecision',...d});/* the hook bridge keeps the game's text hidden while the layer is away only because the game's text window is (core/immersion.cjs awayByDialog) */this.syncDialogAway=()=>{const away=this.immersion.awayByDialog(),changed=away!==this.dialogAway;/* said again every two seconds while it lasts: a bridge that was started in between knows it too */if(!changed&&!(away&&Date.now()-(this.dialogAwayAt||0)>=2000))return;this.dialogAway=away;this.dialogAwayAt=Date.now();if(changed)this.logVisibility({type:'dialogAway',away});this.gal?.hooks?.send?.({type:'dialogAway',away});};this.immersion.configure(this.runtime.config());/* E422: a page game is known before its first line */this.immersion.flowGame=()=>this.gal?.hooks?.flowPage===true;this.immersion.boxKnown=()=>this.gal?.hooks?.textBoxKnown===true;this.immersion.undrawn=()=>require('../core/engine-body.cjs').undrawn(this.gal?.hooks);this.immersion.enginePage=()=>this.gal?.placement?.enginePage?.()??null;this.immersion.putSince=text=>this.gal?.putSince?.(text)===true;this.immersion.enginePlaced=text=>this.gal?.placement?.engineSeen===true?this.gal.placement.placedText?.(text)===true:null;this.immersion.gameTextHidden=()=>this.gal?.hooks?.enabled===true&&this.gal.hooks.preferences?.hookHide!==false;this.immersion.engineDrew=()=>!!this.gal?.hooks&&(require('../core/engine-body.cjs').standing(this.gal.hooks)||require('../core/engine-lines.cjs').placed(this.gal.hooks));this.immersion.awayWithoutLine=()=>require('../core/profiles/index.cjs').get(this.gal?.hooks?.profile,'hide.awayWithoutLine',false)===true;this.tick=setInterval(()=>{this.immersion.tick();this.syncDialogAway();},100);this.tick.unref();
  this.fonts=new(require('../core/game-fonts.cjs').GameFonts)(layout,()=>{this.emit('reader-event',{type:'fonts',fonts:this.fonts.payload()});});
  this.gal=new(require('../core/gal-native.cjs').GalNative)(layout,pid,message=>this.event(message),this.runtime.spawnReaderNative);if(this.gal.gameRuby)this.gal.gameRuby.names=()=>this.runtime.localLearning?.names;if(this.gal.hooks)this.gal.hooks.readerPageReady=()=>this.runtime.readerReady===true&&!this.gameCovers;this.gameCovers=false;this.gal.voiceSettled=text=>{const gv=require('./game-voice.cjs'),settled=gv.settled(this.root,this,text);try{const cue=gv.lookup(this.root,text,this);logSink.append(path.join(this.root,'logs','reader-host.log'),JSON.stringify({at:new Date().toISOString(),type:'lineVoice',settled,ref:cue===null?null:cue?.ref})+'\n');}catch{}return settled;};this.gal.voicesDirect=()=>require('./game-voice.cjs').gameDirect(this.root,this.textExe||this.gameExe);this.gal.onLineVoice=(text,wav)=>{/* E455 a kept clip loses its music first when separation is on and ready */const gv=require('./game-voice.cjs'),game=gv.readerScope(this.root,this);const keep=v=>{try{if(game)gv.remember(this.root,text,v,{game});}catch{}};if(this.runtime.config().ankiVoiceIsolate===false)return keep(wav);require('./vocal-sep.cjs').isolate(this.root,wav,{line:true,commitFree:()=>this.gal?.commitFree?.()}).then(clean=>keep(clean||wav),()=>keep(wav));};
  try{this.gal.onLine=require('./voice-harvest.cjs').recorder(this.root,()=>this.textExe||this.gameExe);}catch{}/* the game's own CV, recorded as it plays (MeguLitDump voice harvest) */
  if(!this.gal.process){this.stop();throw Error('READER_NATIVE_MISSING');}
  const launched=this.gal.process;
  launched.once('error',()=>{if(this.gal?.process!==launched||!this.active())return;this.runtime.call({action:'reader_health',phase:'native-launch',error:'READER_NATIVE_START_FAILED'}).catch(()=>{});});
  if(this.runtime.pendingGame)this.selectGame(this.runtime.pendingGame,this.runtime.pendingGameEnter,this.runtime.pendingExecutable);
  else if(this.textExe||this.gameExe)this.refreshTextSource();/* E545 a reader started again while the game runs: the new hooks get the provider */
 }
 setWorkPrompt(key){
  if(key!==this.workKey)try{require('./game-memory-job.cjs').cancel(this);}catch{}
  this.workKey=key;
  this.workPrompt=key?readJSON(path.join(this.folder,'game-translation-prompts.json'))[key]||'':'';
  this.emit('reader-event',{type:'workTranslationPrompt',key,prompt:this.workPrompt});
 }
 /* 2026-11-29 the bound game's profile as translators see it (core/game-memory.cjs view), read again only when the file changed
    (a build, an edit); null when there is none. Translation requests take their excerpt from it (core/providers.cjs). */
 gameMemoryView(){
  const key=this.workKey;if(!key||!this.root)return null;
  try{const memory=require('../core/game-memory.cjs'),st=fs.statSync(memory.file(this.root,key)),stamp=key+'|'+st.size+'|'+st.mtimeMs;
   if(this.gameMemoryCache?.stamp!==stamp)this.gameMemoryCache={stamp,value:memory.view(memory.load(this.root,key))};return this.gameMemoryCache.value;}catch{return null;}
 }
 /* 2026-11-29 the per-game prompt written from the game profile (core/game-prompt.cjs), after a build (services/game-memory-job.cjs):
    written when the user has none (or still has the last one written, unedited), otherwise offered in Alt+T as lines to append.
    Only for an engine that reads the prompt (a language model): owner 「启用api的话自动根据游戏写好提示词」. */
 applyGamePrompt(key){
  if(!key||key!==this.workKey||!this.root)return null;
  const prefs=this.prefs?.()||{};let provider;try{provider=require('../core/providers.cjs').resolveOptions(prefs).provider;}catch{return null;}
  if(!require('../core/providers.cjs').sendsMemory(provider))return null;
  const memory=require('../core/game-memory.cjs'),prompts=require('../core/game-prompt.cjs');
  let view;try{view=memory.view(memory.load(this.root,key));}catch{return null;}
  const title=String(view.title?.ja||this.runtime?.pendingGame?.title||'');
  const text=prompts.draft(view,{lang:prefs.learnerLanguage==='en'?'en':'zh',title});
  const auto=prompts.readAuto(this.folder),entry=auto[key]||{},current=readJSON(path.join(this.folder,'game-translation-prompts.json'))[key]||'';
  const next=prompts.decide(current,entry,text);
  if(next.action==='write'){this.saveWorkPrompt(key,next.text);auto[key]={text:next.text.trim(),at:Date.now()};prompts.writeAuto(this.folder,auto);}
  else if(next.action==='suggest'){auto[key]={...entry,suggestion:next.lines,at:Date.now()};prompts.writeAuto(this.folder,auto);this.emit('reader-event',{type:'workPromptSuggestion',key,lines:next.lines});}
  return next;
 }
 /* the Alt+T card's answer. 追加: the page put the lines in the prompt box itself (the user saves the form as usual, and
    typing not yet saved is kept); the offer is done. 不用了: those lines are not offered again. lines: what the card showed. */
 answerPromptSuggestion(key,accept,lines){
  if(!key||key!==this.workKey)return;
  const prompts=require('../core/game-prompt.cjs'),auto=prompts.readAuto(this.folder),entry=auto[key];if(!entry)return;
  const shown=(Array.isArray(lines)?lines:entry.suggestion||[]).filter(x=>typeof x==='string').map(x=>x.trim().slice(0,2000)).filter(Boolean).slice(0,200);
  const {suggestion,...rest}=entry;
  auto[key]=accept?rest:{...rest,ignored:[...new Set([...(Array.isArray(rest.ignored)?rest.ignored:[]),...shown])].slice(-500)};
  prompts.writeAuto(this.folder,auto);
 }
 /* writes the prompt and tells the page (setWorkPrompt emits workTranslationPrompt) */
 saveWorkPrompt(key,prompt){
  if(!key||key!==this.workKey||typeof prompt!=='string')return;
  const file=path.join(this.folder,'game-translation-prompts.json'),values=readJSON(file),clean=prompt.trim();
  if(clean)values[key]=clean;else delete values[key];
  atomic(file,values);this.setWorkPrompt(key);this.translation?.clearContext();
 }
 /* 2026-12-08 the tokens each answered line really cost, kept on this computer for the estimate of the settings page (core/usage-meter.cjs) */
 translator(){if(!this.translation){this.translation=require('../core/providers.cjs').createTranslationService(undefined,'',{onUsage:(key,row)=>require('../core/usage-meter.cjs').open(this.folder).record(key,row)});}return this.translation;}
 loadKeys(){const {SecretStore}=require('../core/secrets.cjs');if(fs.existsSync(path.join(this.folder,'secrets.dpapi')))for(const[base,key]of new SecretStore(this.folder,undefined,path.join(this.root,'native','KeyVault.exe')).entries())this.translator().setKey(base,key);}
 /* v1.1.4 (user: show the real progress from 0% to 100%): while the llama.cpp runtime downloads, the overlay line of
    the waiting sentence is updated every half second, then shows the model starting, then the translation. */
 async localReady(options,id,current){
  const llm=this.runtime.local(),push=message=>{if(Number.isSafeInteger(id))this.emit('reader-event',{type:'call',method:'deliver',args:[id,'',true,message]});};
  try{return await llm.ensure(options);}catch(error){
   /* E406's in-place switch to Microsoft (no local model downloaded) is gone: the error goes to services/translation-chain.cjs, which goes on to the next source */
   if(!/^LOCAL_RUNTIME_DOWNLOADING/.test(error.message))throw error;}
  while(llm.job?.state==='downloading'&&current()){const j=llm.job;push('LOCAL_RUNTIME_DOWNLOADING:'+(j.total?Math.min(100,Math.floor(j.received/j.total*100)):0));await new Promise(r=>setTimeout(r,500));}
  if(!current())throw Error('SUPERSEDED');
  if(llm.job?.state!=='done')throw Error('LOCAL_RUNTIME_DOWNLOAD_FAILED');
  push('LOCAL_RUNTIME_DOWNLOADING:100');push('LOCAL_STARTING');
  return llm.ensure(options);
 }
 // The imported script source (Chinese patch or Japanese original) for the running game, if one lines up.
 /* Learning: the human translation zero-latency holds for a Japanese line, then the overlay's machine translation. */
 humanLine(text,value){this.humanLines??=new Map();const key=String(text||'').replace(/\s+/g,'');if(!key)return undefined;if(value===undefined){if(this.humanLines.has(key))return this.humanLines.get(key);
   try{const hooks=this.gal?.hooks,provider=hooks?.originalText;if(provider&&hooks.scriptAllowed?.()!==false){const found=require('./learning-insights.cjs').humanFromResolve(provider.kind,hooks.resolveSource(text));if(found)return found;}}catch{}return null;}
  this.humanLines.set(key,value);if(this.humanLines.size>800)this.humanLines.delete(this.humanLines.keys().next().value);return value;}
 sentenceTranslation(text,machine){const insights=require('./learning-insights.cjs'),human=this.humanLine(text);return insights.pickTranslation({human,machine:human&&insights.usable(machine)&&machine.trim()===human.text?'':machine});}
 /* E545 (user: 零延迟翻译 only worked after switching it off and on again): the provider is built for the program being
    launched (selectGame) before its first line, adopted by the game process when it binds, checked again while the game
    runs (a stale patch rebuilt in the background, the start-up script prewarm, a cold run) and on every settings save;
    an unchanged key keeps the provider and its reading position, a changed one rebuilds it. force rebuilds anyway. */
 refreshTextSource({force=true,exe=this.textExe||this.gameExe||'',pid=this.gamePid||0}={}){try{const hooks=this.gal?.hooks;if(!hooks)return;if(hooks.setScriptModel){
   const profileExe=hooks.profileInput?.exe;
   const profile=exe && (profileExe && this.scriptExecutable(profileExe)===exe ? hooks.profile : require('./adapt-components.cjs').profileFor({exe}));
   hooks.onScriptWait=()=>this.emit('reader-event',{type:'bindHotkeyResult',ok:false,kind:'scriptWait',message:SCRIPT_WAIT[this.uiLanguage()]||SCRIPT_WAIT.zh});
   require('./script-model.cjs').bind(hooks,this.root,exe,profile,force,false,study.choice(this));
   study.bind(this,exe,profile);
  }/* E330 the 零延迟翻译 switch in the translation settings */
  hooks.scriptAllowed=()=>{const prefs=this.prefs(),archive=hooks.originalText?.archiveImport===true;return (archive?hooks.originalText.isCurrent():prefs.scriptTranslation!==false)&&(prefs.learnerLanguage!=='en'||!!study.choice(this));};
  const allowed=hooks.scriptAllowed();
  let game;try{const db=require('./store.cjs').openStore(this.root);try{game=require('./library.cjs').activeGameForProgram(db,exe);}finally{db.close();}}catch{}
  const ot=require('./adapt-components.cjs').originalTextFor(exe),key=exe?String(exe).toLowerCase()+'|'+ot.providerKey(this.root,exe,game?.id):'';
  const sourceChanged=hooks.textSourceKey!==key;
  if(hooks.textSourceAllowed!==allowed||sourceChanged){
   this.strictMtCache?.clear();this.embedCache?.clear();this.embedOrigins?.clear();this.humanLines?.clear();hooks.textSourceAllowed=allowed;
  }
  if(!exe){hooks.originalText=null;hooks.textSourceKey='';return;}
  if(!force&&hooks.originalText&&hooks.textSourceKey===key)return;
  const previous=hooks.originalText;
  hooks.originalText=ot.provider(this.root,exe,{id:game?.id});
  hooks.originalText?.preparePages?.((engine,dir)=>require('./text-source-worker.cjs').run(this.root,'pages',[engine,dir],{snapshot:this.componentGame?.snapshot||null}));
  if(hooks.profile?.source?.artemisIetPages&&hooks.process&&(previous?.artemisIndex!==hooks.originalText?.artemisIndex||previous?.artemisOriginalIndex!==hooks.originalText?.artemisOriginalIndex))hooks.send({type:'profile',...hooks.bridgeProfile()});
  hooks.textSourceKey=key;hooks.textSourcePid=pid;
  if(sourceChanged&&exe===this.gameExe){
   const session=require('./self-check-live.cjs').current();
   if(session?.reader===this&&session.exe===exe&&session.script!==ot.contributionScript(this.root,exe,game?.id))this.applyGameProfile(exe,game);
  }
  /* 2026-11-14 the launch notice asks the shared check first: an install known to have Japanese never gets "the script is Chinese" */
  try{const db=require('./store.cjs').openStore(this.root);try{const archive=hooks.originalText?.archiveImport===true;
   hooks.japaneseInstall=game?.id&&!archive?require('./japanese-presence.cjs').verdict(this.root,db,game.id).japanese:null;const lib=JSON.parse(game?.original||'{}').library||{};hooks.setSourceLanguage?.(archive?'':lib.contentLanguage==='zh'?'zh!':lib.contentLanguage==='ja'||hooks.japaneseInstall===true?'ja':hooks.japaneseInstall===false?'zh':'');}finally{db.close();}}catch{hooks.japaneseInstall=null;}}catch{}}
 /* E545 the game process binds: a provider built at launch for this same program is kept (no reading-position reset) */
 /* 2026-11-21 layered game profile (core/profiles): which game diff and engine diff this run uses, from the program path, the
    library row (title, detected engine) and the folder (Steam app id, fingerprint files); handed to gal-native setGameProfile */
 applyGameProfile(exe,game){try{const P=components;let o={};try{o=JSON.parse(game?.original||'{}')||{};}catch{}
  /* the input the launch takes too (services/self-check-live.cjs gameInput) */const input=require('./self-check-live.cjs').gameInput(exe,o,game?.title||this.gal?.state?.gameTitle||'');let profile=P.profileFor(input);/* 2026-11-21 self-check gate + first-play calibration (services/self-check-live.cjs): this PC's stored auto layer goes on top */try{const live=require('./self-check-live.cjs');require('../core/hook-native.cjs').HookNative.traceTap=live.feedTrace;const s=live.start(this,exe,profile,input,{quiet:900});if(s)profile=P.profileFor(live.inputOf(s));}catch{}/* for this game run (core/hook-native.cjs runOf) */this.gal?.setGameProfile?.(profile,input,require('../core/hook-native.cjs').HookNative.runOf(this.gamePid,this.gameBirth));this.recallFont?.();const pid=this.gamePid,birth=String(this.gal?.state?.gameStarted||'');require('../core/owner-tests.cjs').resolve(this.root,{exe,engine:profile.engine}).then(token=>{const h=this.gal?.hooks;if(!token||!h||!require('../core/owner-tests.cjs').identity(token,exe))return;if(this.gamePid!==pid||String(this.gal?.state?.gameStarted||'')!==birth||this.gameExe!==exe){require('../core/owner-tests.cjs').revoke(token);return;}h.setOwnerTestGrant?.(token);const live=require('./self-check-live.cjs').current(),p=live?.reader===this?P.profileFor(require('./self-check-live.cjs').inputOf(live)):profile;this.gal?.setGameProfile?.(p,input);}).catch(()=>{});}catch(error){this.gal?.hooks?.trace?.('profile error '+(error?.message||error));}}
 /* 2026-11-21 (owner, 1.4.22 test v2, ファタモルガーナの館: 「为啥不替换文本了啊」, 02:45:51Z the reader's text-effect count sent it to
    read mode) a game whose built-in seed is verified / owner-ok in hide mode is never switched to read mode by a text-effect
    judgement (the reader's pairing count, core's effect judge, an older remembered verdict): it is only logged */
 seedKeepsHide(exe,by,m={}){try{let p=this.gal?.profile;if(!p||!p.seedStatus)p=components.profileFor({exe});
  if(!['verified','owner-ok'].includes(p.seedStatus)||p.hide?.textEffectsRead===true)return false;
  this.logVisibility({type:'layoutDiagnostic',kind:'textEffects',what:'keptHide',by,seed:p.gameKey,status:p.seedStatus,paired:Number(m.paired)||0,orphan:Number(m.orphan)||0});this.gal?.hooks?.trace?.('text effects: read mode not taken ('+by+'), seed '+p.gameKey+' '+p.seedStatus+' stays hidden');return true;}catch{return false;}}
 scriptExecutable(exe){
  const selected=this.expectedExecutable;
  if(!selected||!exe||!this.root)return exe;
  const shadows=require('../core/text-paths-unity.cjs').shadowRoots(this.root).map(base=>path.resolve(base)).find(base=>path.relative(base,path.dirname(path.dirname(exe)))==='');
  if(!shadows)return exe;
  try{
   const key=require('../core/text-paths-unity.cjs').shadowKey(selected,'il2cpp');
   const expectedCopy=path.join(shadows,key,path.basename(selected));
   if(path.relative(expectedCopy,exe)==='')return selected;
  }catch{}
  return exe;
 }
 adoptTextSource(exe,pid){exe=this.scriptExecutable(exe);const hooks=this.gal?.hooks,same=!!(hooks?.originalText&&hooks.textSourcePid===0&&String(this.textExe||'').toLowerCase()===String(exe||'').toLowerCase());this.textExe=exe;
  if(same){hooks.textSourcePid=pid;this.refreshTextSource({force:false,exe,pid});}else this.refreshTextSource({exe,pid});this.watchTextSource(exe);}
 watchTextSource(exe){for(const t of this.textSourceTimers||[])clearTimeout(t);this.textSourceTimers=[3000,15000,60000,180000].map(ms=>{const t=setTimeout(()=>{if(this.textExe===exe&&this.gal)this.refreshTextSource({force:false});},ms);t.unref?.();return t;});}
 // E280: a Japanese game started without a patch set up: look for one on this computer in the background.
 findTextSource(gameId){/* E450 the game's own voices for its lines */try{const db=require('./store.cjs').openStore(this.root);try{const row=db.prepare('SELECT executable FROM games WHERE id=?').get(String(gameId));require('./game-voice.cjs').scanLater(this.root,row?.executable,8000,{playing:true,cold:this.prefs?.()?.scriptColdRun!==false});}finally{db.close();}}catch{}const hooks=this.gal?.hooks,ready=hooks?.originalText;/* E545 a provider without its patch (none yet, or one left stale by a reader update) still looks for one */if(!gameId||ready&&(ready.kind!=='patch'||ready.patch))return;require('./original-text.cjs').autoPatchLater(this.root,gameId,()=>this.refreshTextSource({force:false}));}
 /* E370 shared adaptation: a game with nothing saved on this PC starts from a matching shared record (local store, then
    the relay when one is configured); the reader says 已套用共享适配设置 once. Settings the user saved are never replaced. */
 sharedImport(game){const exe=this.gameExe;if(!exe)return;setTimeout(()=>{try{if(this.gameExe!==exe)return;const shared=require('./shared-adaptation.cjs');if(!shared.enabled(this.root))return;let original={};try{original=JSON.parse(game?.original||'{}')||{};}catch{}const lib=original.library||{};
  const run=()=>{const before=lib.localeMode,result=shared.importFor(this.root,{executable:exe,engine:lib.engine||'',library:game?lib:null,styleSync:this.gal?.styleSync});
   if(game&&lib.localeMode!==before){const db=openStore(this.root);try{const row=db.prepare('SELECT original FROM games WHERE id=?').get(game.id);if(row){const o=JSON.parse(row.original||'{}');if(!o.library?.localeMode){o.library={...o.library,localeMode:lib.localeMode};db.prepare('UPDATE games SET original=? WHERE id=?').run(JSON.stringify(o),game.id);}}}finally{db.close();}}
   if(result.fingerprint&&shared.takeNotice(this.root,result.fingerprint))this.gal?.hooks?.notify?.({sharedAdaptation:Date.now()});return result;};
  const result=run();if(result.fingerprint&&!shared.find(this.root,result.fingerprint))require('./shared-adaptation-sync.cjs').pull([result.fingerprint],{root:this.root}).then(r=>{if(r.state==='ok'&&r.records.length&&this.gameExe===exe)run();}).catch(()=>{});}catch{}},0);}
 /* E370: after a verified embed or a calibration save, this game's record is written (and pushed when a relay is set). */
 shareAdaptation(){const exe=this.gameExe;if(!exe)return;clearTimeout(this.shareTimer);this.shareTimer=setTimeout(()=>{try{if(this.gameExe!==exe)return;const shared=require('./shared-adaptation.cjs');if(!shared.enabled(this.root))return;const db=openStore(this.root);let game;try{game=require('./library.cjs').activeGameForProgram(db,exe);}finally{db.close();}let lib={};try{lib=JSON.parse(game?.original||'{}').library||{};}catch{}
  const hooks=this.gal?.hooks;shared.exportFor(this.root,{executable:exe,engine:lib.engine||'',library:lib,hooks,styleSync:this.gal?.styleSync,hookProfile:hooks?.state?.hookProfile||this.gal?.preferences?.hookProfile||'',appVersion:shared.appVersion(this.root)});}catch{}},1500);this.shareTimer.unref?.();}
 // E285: the overlay's display choice picks the translation language (日文＋英文 / 仅英文 translate into English).
 cardinalTarget(){return this.targetLanguage();}
 targetLanguage(options){if(!options)try{options=this.langOptions(this.prefs());}catch{options=this.langOptions({});}return options.learnerLanguage==='en'?'en':'zh';}
 requestOptions(request={}){return this.langOptions(require('../core/providers.cjs').resolveOptions({...this.prefs(),...(request.options&&typeof request.options==='object'?request.options:{}),speaker:request.speaker,translationPrompt:this.workPrompt||'',gameMemory:this.gameMemoryView()}));}
 displayLanguage(){const d=this.gal?.preferences?.display;return d==='bilingual-en'||d==='english'?'en':'';}
 langOptions(o){const lang=this.displayLanguage();return lang?{...o,learnerLanguage:lang}:o;}
 /* 2026-11-21 (owner, 千恋＊万花 中文版: 「電車を降りて、駅前でタクシーを捕まえたものの…」 paired with the patch (exact #9) and shown without Chinese): the
    patch translation was stored under the line as the hook gave it and looked up with the line as the reader had it; any difference (ruby or
    effect markup, blanks, the brackets around it) missed. Both sides use one normal key now (Reader.normKey); an exact miss tries the longest
    cached line that contains the asked one or is contained in it (a sentence cut from a page, a page around a sentence), at least 60 % of it, or a page that ends with the asked line (the newest sentence of a page the patch was paired on).
    Every lookup is noted (key fingerprint, hit / near / miss and why) in the hook trace and in this.embedLog. */
 static normKey(text){let t=String(text||'');
  t=t.replace(/[｜|]([^《\[｜|]+)[《\[][^》\]]*[》\]]/g,'$1').replace(/《[^》]*》/g,'').replace(/\[[^\]]*\]/g,'').replace(/<[^>]*>/g,'').replace(/\\[a-zA-Z]+(\[[^\]]*\])?/g,'');
  t=t.replace(/[\s\u3000\u200b\u001f]+/g,'');
  for(let k=0;k<3;k++)t=t.replace(/^[「『“"（(【]+/,'').replace(/[」』”"）)】]+$/,'');
  return t;}
 static keyPrint(key){let h=0;for(const c of String(key))h=(h*31+c.codePointAt(0))>>>0;return h.toString(16)+'/'+[...String(key)].length;}
 embedNote(kind,key,why=''){const n={at:Date.now(),kind,key:Reader.keyPrint(key),why};(this.embedLog||(this.embedLog=[])).push(n);if(this.embedLog.length>60)this.embedLog.shift();try{this.gal?.hooks?.trace?.('translation '+kind+' key='+n.key+(why?' '+why:''));}catch{}}
 embedNear(key){
  if(require('../core/saya-page-ocr.cjs').legacyExe(this.gal?.hooks?.target?.name))return null;
  const p=key.startsWith('en|')?'en|':'',q=key.slice(p.length),ql=[...q].length;if(ql<4)return null;let best=null;
  for(const [k,v] of this.embedCache){if(!v||machineTranslation(this.embedOrigins?.get(k)?.source)||!k.startsWith(p)||(p===''&&k.startsWith('en|')))continue;const c=k.slice(p.length),cl=[...c].length;if(c===q)continue;
   const inside=c.includes(q),around=q.includes(c);if(!inside&&!around)continue;
   if(Math.min(cl,ql)/Math.max(cl,ql)<.6&&!(inside&&c.endsWith(q)))continue;
   if(!best||cl>best.len)best={value:v,cacheKey:k,len:cl,why:(inside?'asked line inside cached ':'cached line inside asked ')+Reader.keyPrint(k)};}
  if(best)return best;
  /* 2026-11-21 (ファタモルガーナの館: the game draws 「あなた死者」 (ruby あなた on 死者), the hook gave 「あなた」に…, the patch was paired on one, the reader asked with the other):
     the same line with a word more or less: character-pair (bigram) overlap of at least 0.8 and lengths within 30 %, the closest wins */
  const grams=t=>{const a=[...t],m=new Map();for(let i=0;i+1<a.length;i++){const g=a[i]+a[i+1];m.set(g,(m.get(g)||0)+1);}return m;},qg=grams(q),qn=Math.max(1,ql-1);let close=null;
  for(const [k,v] of this.embedCache){if(!v||machineTranslation(this.embedOrigins?.get(k)?.source)||!k.startsWith(p)||(p===''&&k.startsWith('en|')))continue;const c=k.slice(p.length),cl=[...c].length;if(cl<4||Math.min(cl,ql)/Math.max(cl,ql)<.7)continue;
   const cg=grams(c);let both=0;for(const [g,n] of qg)both+=Math.min(n,cg.get(g)||0);const dice=2*both/(qn+Math.max(1,cl-1));if(dice>=.8&&(!close||dice>close.dice))close={value:v,cacheKey:k,dice,why:'similar '+dice.toFixed(2)+' '+Reader.keyPrint(k)};}
  return close;}
 embedKey(text,language=this.targetLanguage()){return (language==='en'?'en|':'')+Reader.normKey(text);}
 embedCached(text,value,{language=this.targetLanguage(),source,provider,returned,verified=false}={}){this.embedCache??=new Map();const embedded=language!=='en'&&this.gal?.hooks?.originalText?.embedded===true,scope=embedded?this.gal.hooks.originalText.cacheKey(text):'';if(embedded&&!scope)return undefined;const key=embedded?'embedded|'+scope:this.embedKey(text,language);if(!key)return undefined;if(value===undefined){const hit=this.embedCache.get(key);const origin=this.embedOrigins?.get(key),index=this.gal?.hooks?.originalText;
  const allowed=!verified||origin?.verified&&origin.index===index&&origin.position===index?.position?.();
  if(hit&&allowed){if(returned)Object.assign(returned,{cached:true,...(origin&&{source:origin.source,provider:origin.provider})});this.embedNote('hit',key);try{require('../core/cardinal/tape.cjs').liveTranslation(text,hit,{target:language==='en'?'en':'zh'});}catch{}return hit;}const near=embedded||verified?null:this.embedNear(key);if(near){if(returned){const o=this.embedOrigins?.get(near.cacheKey);Object.assign(returned,{cached:true,...(o&&{source:o.source,provider:o.provider})});}this.embedNote('near',key,near.why);try{require('../core/cardinal/tape.cjs').liveTranslation(text,near.value,{target:language==='en'?'en':'zh'});}catch{}return near.value;}this.embedNote('miss',key,'no cached line equal to or around it ('+this.embedCache.size+' cached)');return undefined;}if(value){this.embedNote('store',key);try{require('../core/cardinal/tape.cjs').liveTranslation(text,value,{target:language==='en'?'en':'zh'});}catch{}}this.embedOrigins??=new Map();this.embedOrigins.delete(key);if(source){const origin={source,provider};
   if(['script','patch','official','group'].includes(source)){origin.verified=true;origin.index=this.gal?.hooks?.originalText;origin.position=origin.index?.position?.();}
   this.embedOrigins.set(key,origin);
  }this.embedCache.delete(key);this.embedCache.set(key,value);if(this.embedCache.size>800){const oldest=this.embedCache.keys().next().value;this.embedCache.delete(oldest);this.embedOrigins.delete(oldest);}return value;}
 /* 2026-11-12 art text (PageLocator art mode): the page gets the place and the translation; the game keeps drawing the line */
 choicesUp(){return this.choicesFound===true||this.choicesPlaced===true||this.engineOptions?.size>0;}
 /* 2026-12-26 (ファタモルガーナの館（海市蜃楼之馆）: the game puts its text window away for its options, and the reader was hidden with it: no translation
    on them) options an engine reports as items of its picture are options on the screen like the others */
 engineOption(message){
  if(message?.id==null)return;
  const up=this.engineOptions||(this.engineOptions=new Set()),was=up.size>0;
  /* an item taken away is named by its id alone (core/engine-draw.cjs UiTracker). 2027-01-02 (陰キャラブコメ, a Ren'Py game nobody calibrated): asked
     for its role, the options never left, and every line after a choice stayed away with the put-away text window */
  if(message.visible!==true)up.delete(message.id);else if(message.source==='engine'&&message.role==='choice')up.add(message.id);
  if(was!==up.size>0)this.immersion?.choices(Reader.prototype.choicesUp.call(this),true);
 }
 async artText(message){
  Reader.prototype.engineOption.call(this,message);
  if(typeof message?.menuOpen==='boolean'){this.emit('reader-event',message);return;}
  /* 2026-12-06 (#1872) a video with a subtitle track is playing (core/movie-track.cjs): its lines come from the track; what the art scan reads on that picture is not drawn over it as well (a hide of an earlier item still goes through) */
  if(message?.source==='ocr'&&message.visible===true&&this.gal?.hooks?.movies?.active){this.artTurns?.delete(message.id);return;}
  const imagePage=message.source==='image';
  message=require('../core/art-filter.cjs').presetArt(message,this.gal?.profile?.draw)||message;
  if(imagePage){
   const visible=message.visible===true&&message.source==='preset';
   if(visible!==!!this.namedPageVisible){
    this.namedPageVisible=visible;
    if(this.immersion)this.syncDialogSurface();
   }
  }
  /* a name, or a UI item the game drew as MeguLit's text (engine-draw emb): a look-up copy only, no translation beside it */
  const hooks=this.gal?.hooks,engineName=message.source==='engine'&&(message.role==='name'||message.embedded===true);
  if(message.visible===true&&!engineName&&require('../core/text-sanity.cjs').garbledSource(message.text,{controls:false})){
   this.artTurns?.delete(message.id); // Discard any pending translation for the same slot.
   hooks?.trace?.('art text unreadable '+message.id);
   this.emit('reader-event',{...message,translation:'',visible:false});return;
  }
  const cacheLanguage=this.targetLanguage();
  const lookupMenu=(text,id)=>cacheLanguage==='zh'&&hooks?.officialTranslation?.(text,'ui',id);
  const engineMenu=message.source==='engine'&&['menu','system'].includes(message.role);
  const menuText=message.entryText||message.text;
  const turns=this.artTurns||(this.artTurns=new Map()),turn=Symbol();turns.set(message.id,turn);
  /* 2026-12-06 (#1931 review) a picture line still waiting for its translation when a video with a subtitle track starts is stale too:
     after every wait the slot must still be this turn's, and a read of the picture is not shown while the track runs */
  const ocrShown=message.source==='ocr'&&message.visible===true,stale=()=>turns.get(message.id)!==turn||ocrShown&&!!this.gal?.hooks?.movies?.active;
  if(turns.size>300)turns.delete(turns.keys().next().value);
  if(message.visible===true&&cacheLanguage==='zh'&&(engineMenu||message.source==='ocr'&&!message.foreign)&&hooks?.semanticPending&&hooks.semanticBinding?.work){
   if(engineMenu)this.emit('reader-event',{...message,translation:''});
   await hooks.semanticBinding.work;
   if(stale()||this.gal?.hooks!==hooks||this.targetLanguage()!==cacheLanguage)return;
  }
  const official=message.visible===true&&(engineMenu||message.source==='ocr'||message.controlLabel)&&lookupMenu(menuText,message.localizationKey);
  const ocrRows=message.source==='ocr'&&message.visible===true&&!message.foreign&&message.rows;
  const rowPairs=Array.isArray(ocrRows)?ocrRows.map(r=>lookupMenu(r?.text,r?.localizationKey)):null;
  // Map labels can share a baseline. When the table identifies each row, preserve its own rectangle.
  const list=rowPairs&&(artList(ocrRows)||(rowPairs.length&&rowPairs.every(Boolean)?ocrRows.map(r=>r.text):null));
  const knownRows=list&&rowPairs.some(Boolean);
  if(message.visible===true&&!official&&!knownRows&&!engineMenu&&message.source!=='preset'&&message.role!=='name'&&hooks?.semanticTranslation?.(message.text,true)===false)
   message={...message,visible:false};
  if(engineName){
   if(message.visible!==true)turns.delete(message.id);
   this.emit('reader-event',{...message,translation:'',rowTranslations:[]});return;
  }
  let translation='';let text=String(message.text||'').slice(0,message.paragraph?4000:600);/* 2026-11-13 OCR rows (source ocr) carry recognition slips (「のた」 for 「のだ」): the script line they stand for replaces them */let shown='';/* 2026-11-13 a foreign group (the game draws the line in another language): its Japanese table line becomes the text, the drawn line is kept as shown; no table line, no item */if(message.foreign===true&&message.visible===true){const ja=this.gal?.hooks?.foreignArt?.(text,message.id)||'';this.gal?.hooks?.trace?.('art foreign '+message.id+' '+JSON.stringify(text.slice(0,40))+' -> '+JSON.stringify(ja.slice(0,40)));if(ja){shown=text;text=ja.slice(0,600);}else{/* not in the table: the Japanese OCR's own reading, when it is Japanese (a kanji card) */const alt=String(message.alt||'');if(!/[\u3040-\u30ff]/.test(alt)&&!/^[\u4e00-\u9fff]{2,8}$/.test(alt))return;text=alt.slice(0,600);}}else if(!official&&!list&&message.source==='ocr'&&message.visible===true&&text.trim()){const snapped=this.gal?.hooks?.ocrSnap?.(text);if(snapped)text=snapped.slice(0,600);}/* E540 (WHITE ALBUM2 title logo read as 「ミき=ミミミ」, the translator answered with an apology): an OCR read that is not a line is no item */if(message.visible===true&&message.source==='ocr'&&!official&&!knownRows&&!shown&&artJunk(text,message.rows,message.sh))return;
  if(list&&message.visible===true){const rowTranslations=await this.artRows(list,rowPairs);if(stale())return;this.emit('reader-event',{...message,text:list.join('\n'),translation:rowTranslations.some(Boolean)?rowTranslations.join('\n'):'',rowTranslations});return;}
  if(official){
   translation=require('../core/menu-paragraphs.cjs').translationPart(official,message);
  }else if(message.visible===true&&text.trim()){try{/* the game's own drawn Chinese line is the translation of a foreign group */translation=(cacheLanguage==='zh'&&(message.presetZh||(message.controlLabel&&message.zh)))|| (shown&&cacheLanguage!=='en'&&/[\u4e00-\u9fff]/.test(shown)&&!/[\u3040-\u30ff]/.test(shown)?shown:'')||this.localTranslation(text,cacheLanguage,{},engineMenu?'ui':'line');
   /* E540 (WHITE ALBUM2 opening: every card read, almost none shown): a card lasts 3-4 s and the translator can take as long,
      so the hide came first and the show was dropped. The line goes out at once (its readable copy), the translation follows. */
   if(!translation&&!stale())this.emit('reader-event',{...message,text,translation:'',...(shown&&{shown})});
   if(!translation){const until=this.zeroLatencyEnabled(cacheLanguage)?Infinity:Date.now()+4000;try{const result=await this.chainTranslate(text,this.baseOptions(cacheLanguage),{current:()=>!stale()&&Date.now()<until});translation=result.text;this.embedCached(text,translation,{language:cacheLanguage,source:result.source,provider:result.provider});}catch{}}}catch{}}
  /* E540: a translator's apology, or the drawn line given back unchanged (a Chinese-patched title menu read as a kanji card), is no translation */
  if(translation&&!official&&!(cacheLanguage==='zh'&&(message.source==='preset'||message.controlLabel&&translation===message.zh))&&artNoTranslation(text,translation))translation='';
  if(stale()){if(turns.get(message.id)===turn)turns.delete(message.id);return;}if(message.visible!==true)turns.delete(message.id);this.emit('reader-event',{...message,text,translation,...(official&&{translationSource:'official'}),...(shown&&{shown})});}
 /* E578: one translation per menu row (cached per row, so an item seen again costs nothing); an empty string where none came in time */
 async artRows(list,officialRows=[]){const cacheLanguage=this.targetLanguage();let options;const until=this.zeroLatencyEnabled(cacheLanguage)?Infinity:Date.now()+4000;
  return Promise.all(list.map(async (row,i)=>{try{if(officialRows[i])return officialRows[i];
   let t=this.zeroLatencyEnabled(cacheLanguage)?(this.localChoice(row,cacheLanguage)?.text||this.embedCached(row,undefined,{language:cacheLanguage,verified:true})):this.embedCached(row,undefined,{language:cacheLanguage})||'';if(!t){options??=this.baseOptions(cacheLanguage);const result=await this.chainTranslate(row,options,{current:()=>Date.now()<until});t=result.text;this.embedCached(row,t,{language:cacheLanguage,source:result.source,provider:result.provider});}return t&&!artNoTranslation(row,t)?t:'';}catch{return '';}}));}
 zeroLatencyEnabled(language){
  if(language==='en')return false;
  try{return this.prefs().scriptTranslation!==false;}catch{return false;}
 }
 localTranslation(text,language,returned={},role='line'){
  const strict=this.zeroLatencyEnabled?.(language);
  /* QQ #1116: a stored translation (script track, patch, an earlier machine answer) in another script (Hangul) is no translation of this line */
  const sane=(value,source)=>value&&!require('../core/text-sanity.cjs').foreignScript(value,text)&&!(language!=='en'&&englishAnswer(value,text))&&
   !(machineTranslation(source)&&untranslatedJapanese(value,text,language))?value:'';
  let script=language==='en'?'':this.gal?.hooks?.scriptTranslation?.(text,returned,role);
  if(script&&!sane(script,returned.source)){script='';delete returned.source;}
  if(script&&(!strict||returned.source==='official'||script.trim()!==text.trim()&&[undefined,'script','patch','group'].includes(returned.source))){returned.source??="script";this.embedCached(text,script,{language,source:returned.source});return script;}
  // The text-only dialogue cache can contain a different sense of this menu label.
  if(role==='ui'&&strict&&this.gal?.hooks?.officialTranslation)return '';
  if(strict){
   const parts=this.gal?.hooks?.piecedTranslation?.(text);
   if(sane(parts?.text)&&!parts.machine&&!parts.filled){returned.source='patch';return parts.text;}
   if(!script&&this.gal?.hooks?.scriptAllowed?.()!==false)return sane(this.embedCached(text,undefined,{language,returned,verified:true}))||'';
   return '';
  }
  const cached=this.embedCached(text,undefined,{language,returned});
  if(sane(cached,returned.source))return cached;
  delete returned.source;delete returned.provider;delete returned.cached;return '';
 }
 recordTranslation(role,result,index){
  if(!this.gameId||!index||result.target!=='zh')return;
  this.logVisibility({type:'translationReturned',game:this.gameId,...index,role,source:result.source||'unknown',provider:result.provider||''});
 }
 localChoice(text,target,item={text}){
   const selected=study.choice(this);
   if(selected)return require('./study-choices.cjs').local(this,selected,item,target);
   const hooks=this.gal?.hooks;
   if(hooks?.scriptAllowed?.()===false)return null;
   if(target!=='zh'){
    const row=hooks?.scriptSync?.languageRow?.(text,'choice',item.id,item);
    const value=row?.langs?.[target];
    return !row?.filled&&!row?.machine&&typeof value==='string'&&value.trim()&&value!==text?{text:value,source:row.official?'official':'script'}:null;
   }
   const official=hooks?.officialTranslation?.(text,'choice');
   if(official)return {text:official,source:'official'};
   const provider=hooks?.originalText;
   if(!provider)return null;
   let hit;
   if(provider.resolveChoice)hit=provider.resolveChoice(text);
   else{
    const position=provider.save?.();
    try{hit=provider.resolve(text);}finally{if(position!==undefined)provider.load?.(position);}
   }
   if(hit?.status!=='exact'||this.zeroLatencyEnabled(target)&&(hit.machine||hit.filled||['machine','filled'].includes(hit.source)))return null;
   const translation=hit.translation??(provider.kind==='original'?hit.captured:'');
   return typeof translation==='string'&&translation.trim()&&
    !require('./original-text.cjs').japaneseLine(translation)&&translation!==text?
    {text:dialogueQuotes(translation,text),source:hit.machine?'machine':hit.filled?'filled':provider.kind==='original'?'official':'patch'}:null;
  }
 async choiceTranslations(request){
  const texts=request.items;
  if(!Array.isArray(texts)||texts.length>12||texts.some(t=>typeof t!=='string'||!t.trim()||t.length>4000))throw Error('INVALID_READER_TEXT');
  const selected=study.choice(this);
  if(selected)return study.choices(this,selected,texts,request);
  if(request.studyMenu!=null)return {target:'',rows:[]};
  const options=this.requestOptions(request),target=this.targetLanguage(options),hooks=this.gal?.hooks;
  const token=this.choiceRequest={texts:new Set(texts)},generation=this.visualGeneration,index=hooks?.originalText?.translationIndex;
  /* the options of one question can come one by one (a page that draws them slowly): an option the next list still has is worth its answer */
  const current=(asked=texts)=>(this.choiceRequest===token||asked.some(text=>this.choiceRequest?.texts?.has(text)))&&this.gal?.hooks===hooks&&this.visualGeneration===generation&&this.active()&&target===this.targetLanguage();
  if(target==='zh'&&hooks?.semanticPending&&hooks.semanticBinding?.work){
   await hooks.semanticBinding.work;
   if(!current())return {target,rows:[]};
  }
  const rows=texts.map(text=>{try{return this.localChoice(text,target);}catch{return null;}});
  if(rows.some(Boolean)&&rows.includes(null)&&current()){
   this.emit('reader-event',{type:'call',method:'deliverChoiceTranslations',args:[request.request,{target,rows:rows.slice()}]});
  }
  await Promise.all(texts.map(async (text,index)=>{
   if(rows[index])return;
   try{const r=await this.chainTranslate(text,options,{current:()=>current([text])});rows[index]={text:r.text,source:r.source,provider:r.provider};}
   catch{rows[index]={text:'',source:'unavailable'};}
  }));
  if(!current()||hooks?.originalText?.translationIndex!==index)return {target,rows:[]};
  for(const row of rows)this.recordTranslation('choice',{...row,target},index);
  return {target,rows};
 }
 async translate(request,returned={}){const options=this.requestOptions(request),cacheLanguage=this.targetLanguage(options);const text=String(request.text||'');if(!text.trim()||text.length>4000)throw Error('INVALID_READER_TEXT');const pageKey=request.pageKey;if(!pageKey){this.latest=request.id;/* 2026-12-26 lines asked for before this one and still on the screen (inject.js stillStanding): not passed yet */this.standing=new Set(Array.isArray(request.standing)?request.standing.slice(0,12):[]);}const generation=this.visualGeneration,stillBound=()=>this.active()&&this.visualGeneration===generation;const current=()=>stillBound()&&(pageKey?this.pageScope===pageKey:this.latest===request.id),needed=()=>current()||!pageKey&&stillBound()&&this.standing?.has(text)===true;const gameId=this.gameId;
  // A cache hit never reaches the provider, but the previous generation still has to stop.
  cancelStaleLocal(this);
  const local=this.localTranslation(text,cacheLanguage,returned);if(local)return local;
  try{const r=await this.chainTranslate(text,options,{id:request.id,current:needed,foreground:()=>request.id===(pageKey?this.pagePriorities?.get(pageKey)?.id:this.latest)});if(!stillBound())return '';Object.assign(returned,{source:r.source,provider:r.provider,...(r.cached&&{cached:true})});if(gameId)this.stats.translation(gameId,text,r.text);this.embedCached(text,r.text,{language:cacheLanguage,source:r.source,provider:r.provider});/* 2026-11-21 (owner, 千恋＊万花 r34: lines the patch did not pair got their fallback translation 1 to 8 s later, after the reader had moved on, and it was dropped): a late answer still fills the line wherever it is shown (on screen, the page's earlier lines, the log) */if(!current()&&r?.text)try{this.compositorText(text,r.text,cacheLanguage);this.emit('reader-event',{type:'call',method:'deliverBackfill',args:[text,r.text,'late',{target:cacheLanguage,source:r.source,provider:r.provider}]});}catch{}return r.text;}
  catch(error){
   const local=require('../core/providers.cjs').localEngine(options.provider,options.baseUrl);
   if(local?needed():stillBound())this.translationRetries().add(text,{gameId,options,...(local&&{current:needed})});
   throw error;
  }}
 /* One translation per line: a later, better answer replaces the compositor's copy too, so the overlay row and the compositor never show two different translations of one sentence (#1128) */
 compositorText(text,translation,language){try{if(this.active()&&language===this.targetLanguage()&&translation)this.gal?.compositor?.text?.(String(text||''),translation);}catch{}}
 /* One line through the fallback chain (services/translation-chain.cjs). options: the reader's resolved options. */
 async chainTranslate(text,options,{id=null,current:previous=()=>true,foreground,quiet=false,detached=quiet}={}){if(!this.active())throw Error('READER_DISABLED');if(wordless(text))return {text,source:'script',provider:''};let localGuard;const current=()=>this.active()&&previous()&&(!localGuard||localGuard());const requestLanguage=this.targetLanguage(options),cacheLanguage=requestLanguage;const chain=require('./translation-chain.cjs');this.loadKeys();
  let localInstalled=false;try{localInstalled=!!this.runtime.local().status().installed&&this.runtime.models().status().models.some(m=>m.installed);}catch{}
  const strict=this.zeroLatencyEnabled(requestLanguage);
  const profiles=strict&&this.folder?readJSON(path.join(this.folder,'translation-profiles.json')):{};
  const list=chain.candidates(options,{hasKey:base=>this.translator().hasKey(base,''),localInstalled,apiFirst:strict,profiles});
  // A manually selected phrase has no live dialogue deadline. Try its chosen engine first.
  if(quiet){
    const selected=list.findIndex(candidate=>candidate.provider===options.provider);
    if(selected>0)list.unshift(...list.splice(selected,1));
  }
  // Keep the owner's configured APIs and models ahead of the reviewed fallback.
  // Only use it for the exact Japanese line in the original 2003 Saya script.
  const hooks=this.gal?.hooks;
  let reviewed;
  if(strict&&hooks?.originalText?.sayaPageLine&&hooks.scriptAllowed?.()!==false){
   reviewed=require('./original-engines/fill.cjs').lookup(text)?.zh;
   if(reviewed&&hooks.originalText.sayaPageLine(text,true)===text){
    const mt=list.findIndex(o=>chain.isMt(o.provider));
    list.splice(mt<0?list.length:mt,0,{provider:'filled'});
   }
  }
  let cachedProvider;
  const generation=this.visualGeneration,game=this.gameId;
  return chain.translate(text,list,async o=>{
   if(o.provider==='filled')return reviewed;
   const opts={...o,translationPrompt:this.workPrompt||'',gameMemory:this.gameMemoryView(),learnerLanguage:requestLanguage,...(detached?{detached:true,historical:!quiet}:{})};
   // Reuse an exact MT answer only after all higher-ranked providers have been tried.
   const key=!quiet&&strict&&chain.isMt(o.provider)?JSON.stringify([game,requestLanguage,o.provider,text]):null;
   if(key&&this.strictMtCache?.has(key)){cachedProvider=o.provider;return this.strictMtCache.get(key);}
   // Visible guards have a serial but no request id. An old guard must not
   // restart local inference after a page turn. Other page rows remain valid.
   if(id===null&&foreground&&require('../core/providers.cjs').localEngine(opts.provider,opts.baseUrl)){
    localGuard=foreground;
    if(!current())return '';
   }
   if(chain.isLocal(opts.provider))await this.localReady(opts,id,current);
   /* source.joinWraps: the box's own wraps are joined for the translator in a game whose profile asks for it */const value=normalizeTranslation(await this.translator().translate(require('../core/profiles/index.cjs').get(this.gal?.hooks?.profile,'source.joinWraps',false)===true?joinWraps(text,this.gal?.placement?.wraps?.(text)):text,opts,current,foreground));
   if(key&&value&&generation===this.visualGeneration&&game===this.gameId){
    this.strictMtCache??=new Map();this.strictMtCache.set(key,value);
    if(this.strictMtCache.size>800)this.strictMtCache.delete(this.strictMtCache.keys().next().value);
   }
   return value;
  },{isCurrent:current,budgetMs:strict||quiet?0:2500,trace:t=>{try{this.gal?.hooks?.trace?.(t);}catch{}},onLate:r=>{if(quiet||!this.active()||this.visualGeneration!==generation)return;this.embedCached(text,r.text,{language:cacheLanguage,source:r.source,provider:r.provider});this.compositorText(text,r.text,cacheLanguage);try{this.emit('reader-event',{type:'call',method:'deliverBackfill',args:[text,r.text,'better',{target:cacheLanguage,source:r.source,provider:r.provider}]});}catch{}}}).then(r=>{if(r.provider==='filled')return {...r,source:'filled',provider:''};if(cachedProvider===r.provider)r.cached=true;/* E415 (user: 提示用户是微软机翻): said once per reader session when machine translation stood in for the chosen engine */if(!quiet&&r.source==='mt'&&!chain.isMt(options.provider)&&!this.mtNoticed){this.mtNoticed=true;this.emit('reader-event',{type:'call',method:'mtNotice',args:[]});}return r;});}
 /* The reader's own options (preferences, display language, work prompt) */
 baseOptions(language,speaker){const options=this.requestOptions({speaker});return language?{...options,learnerLanguage:language}:options;}
 translationRetries(){return this.retryQueue??=new(require('./translation-chain.cjs').Retries)((text,c)=>{
  const options=c.options||this.requestOptions(),target=this.targetLanguage(options);
  if(c.gameId!==this.gameId)return null;
  if(this.zeroLatencyEnabled(target)){const origin={},hit=this.localTranslation(text,target,origin);if(hit)return {text:hit,...origin};}
  return this.chainTranslate(text,options,{current:()=>c.gameId===this.gameId&&(!c.current||c.current()),detached:true});
 },(text,r,c)=>this.fillTranslation(text,r,c));}
 /* A translation that came late: the cache, the dialogue log (reading_events, never as a group pairing) and the line on screen */
 fillTranslation(text,r,{gameId,options}={}){if(!this.active())return;this.embedCached(text,r.text,{language:this.targetLanguage(options),source:r.source,provider:r.provider});this.compositorText(text,r.text,this.targetLanguage(options));if(gameId)try{const source=r.source==='official'?'official':['patch','script','group'].includes(r.source)?'group':'machine';this.stats.translation(gameId,text,r.text,source);}catch{}this.emit('reader-event',{type:'call',method:'deliverBackfill',args:[text,r.text,r.source,{target:this.targetLanguage(options),source:r.source,provider:r.provider}]});}
 async invoke(command,args={},studyLanguage){if(!this.active())throw Error('READER_DISABLED');
  if(command.startsWith('plugin:sql|'))return require('./legacy-reader-sql.cjs').request(this.root,command,args,{sentenceTranslation:text=>this.sentenceTranslation(text,this.embedCached(text)||'')});
  if(command==='word_states'){const forms=Array.isArray(args.forms)?[...new Set(args.forms.filter(v=>typeof v==='string'&&v.length<=100))].slice(0,200):[];if(!forms.length)return [];const db=openStore(this.root);try{return require('./learning-language.cjs').install(db).prepare('SELECT id,spelling,reading,status FROM vocabulary WHERE learning_word(original)=? AND spelling IN ('+forms.map(()=>'?').join(',')+')').all(require('../core/study-languages.cjs').base(learningTools.forReader(this)||'ja'),...forms);}finally{db.close();}}
  if(['tokenize_text','lookup_exact','lookup_at_position','scan_sentence'].includes(command)){
   if(typeof args.text!=='string'||args.text.length>4000)throw Error('INVALID_READER_TEXT');
   // null selects Japanese. An Anki save must keep the language chosen before the asynchronous note write.
   const tag=studyLanguage===undefined?learningTools.forWord(this,args):studyLanguage;
   if(tag!==null)return learningTools.service(this.runtime).request(command,args,tag,this.prefs().learnerLanguage||'zh',command==='tokenize_text'?undefined:this.uiLanguage());
   return this.runtime.learning().request(command,args,this.prefs().learnerLanguage||'zh',{names:!args.dictionary});
  }
  if(command==='get_settings')return {...require('./settings.cjs').nativeDefaults,...readJSON(path.join(this.folder,'native-preferences.json'))};
  if(command==='save_settings'){const safe={};for(const[k,v]of Object.entries(args.settings||{}))if(!/key|password|secret|token/i.test(k))safe[k]=v;atomic(path.join(this.folder,'native-preferences.json'),{...readJSON(path.join(this.folder,'native-preferences.json')),...safe});return safe;}
  throw Error('UNKNOWN_READER_COMMAND');
 }
 async message(r){if(!this.active())return {replies:[]};
  const replies=[],reply=(method,...args)=>replies.push({method,args}),g=this.gal;
  if(!r||typeof r!=='object')throw Error('INVALID_REQUEST');
  switch(r.type){
   case 'requestAdaptation':{
    if(!this.gameId)break;
    const db=openStore(this.root);
    try{
     const game=db.prepare('SELECT title FROM games WHERE id=? AND removed_at IS NULL').get(this.gameId);
     if(game)this.emit('adaptation-request',{gameId:this.gameId,title:game.title});
    }finally{db.close();}
    break;}
   case 'lookupViewed':{const surface=typeof r.surface==='string'?r.surface.trim():'';if(!surface||surface.length>100||typeof r.operationId!=='string'||!/^[a-z0-9-]{8,100}$/i.test(r.operationId))throw Error('INVALID_LOOKUP');require('./torch-local-trial.cjs').feedback(this,r);const now=Date.now();if(this.lastLookup?.surface!==surface||now-this.lastLookup.time>2000){this.lastLookup={surface,time:now};const line=typeof this.lastLine==='string'&&this.lastLine.replace(/\s+/g,'').includes(surface)?this.lastLine.replace(/\s+/g,''):'';const t=line?this.sentenceTranslation(line,this.embedCached(line)||''):{};require('./unknown-words.cjs').recordLookup(this.root,{surface,gameId:this.gameId,studyLanguage:learningTools.forReader(this)||'',operationId:r.operationId,sentence:line,translation:t.translation||'',translationSource:t.translationSource||''});}break;}
   case 'loadPreferences':reply('restoreSettings',this.prefs());break;
   case 'xpReveal':this.xpReveal();break;
   case 'saveWorkPrompt':
    try { this.saveWorkPrompt(r.key, r.prompt); } catch { reply('workPromptSaveFailed'); }
    break;
   case 'workPromptSuggestionAnswer':this.answerPromptSuggestion(String(r.key||''),r.accept===true,r.lines);break;
   case 'loadGalPreferences':reply('restoreGalSettings',{...(g?.preferences||require('../core/game-style.js').clean()),translationPrompt:this.workPrompt||''});reply('workTranslationPrompt',this.workKey||'',this.workPrompt||'');reply('galStatus',{...study.restore(this,currentSnapshot(g)),type:'restore'});reply('learningStatus',this.runtime.learning().status());
    /* a pending offer from the game profile (core/game-prompt.cjs), after the prompt itself */
    {const offer=this.workKey&&require('../core/game-prompt.cjs').readAuto(this.folder)[this.workKey]?.suggestion;if(offer?.length)reply('workPromptSuggestion',{key:this.workKey,lines:offer});}break;
   case 'learningRequest':try{const tag=learningTools.forReader(this);
    const result=tag!==null?learningTools.service(this.runtime).request(r.command,r.args,tag,r.language||this.prefs().learnerLanguage||'zh',r.command==='tokenize_text'?undefined:this.uiLanguage()):r.engine==='unidic'&&r.result?(r.command==='tokenize_text'?this.runtime.learning().readings.resolve(this.runtime.learning().withNames(r.result)):this.runtime.learning().adaptResult(r.result,r.language)):await this.runtime.learning().request(r.command,r.args,r.language||this.prefs().learnerLanguage||'zh',{names:true});reply('learningDeliver',r.id,result,'');}catch(e){reply('learningDeliver',r.id,null,e.message);}break;
   case 'galReadings':reply('deliverReadings',r.id,learningTools.forReader(this)!==null?[]:this.runtime.learning().readings.resolve(r.tokens||[]));break;
   /* Alt+T 外观 → 危险区: the same reset and undo as Settings → 数据与备份 (services/settings-reset.cjs) */
   case 'settingsReset':case 'settingsResetUndo':{try{const lib=require('./settings-reset.cjs'),result=r.type==='settingsReset'?lib.reset(this.root):lib.undo(this.root,String(r.id||''));for(const scope of ['text','panels'])try{await this.runtime.settingsSaved?.({scope});}catch{}reply('restoreSettings',this.prefs());reply(r.type==='settingsReset'?'settingsResetDone':'settingsResetUndone',result.id);this.runtime.emit?.('reader-event',{type:'settings-reset'});}catch(e){reply('settingsResetFailed',String(e.message||e));}break;}
   case 'sentenceSave':case 'sentenceDelete':case 'sentenceState':{/* 收藏这一句: the reader sends the line it shows; the game is the one this reader is attached to */const text=String(r.text||''),lib=require('./saved-sentences.cjs'),db=openStore(this.root);try{const args={gameId:this.gameId,text,translation:String(r.translation||''),source:'manual',studyLanguage:learningTools.forReader(this)||''};const result=r.type==='sentenceSave'?lib.save(db,args):r.type==='sentenceDelete'?lib.remove(db,args,{root:this.root}):lib.state(db,args);/* 2026-11-13 the clean game picture of this moment, when one matches (sentence-scenes.cjs; async, never blocks the save) */if(r.type==='sentenceSave'&&result.id){require('./sentence-scenes.cjs').attach(this,result.id);/* 2026-11-15 its game voice (saved-line-voice.cjs; async) */require('./saved-line-voice.cjs').attach({root:this.root,reader:this,studyLine:r.studyLine},result.id,text);}reply('sentenceState',text,!!result.saved,'',!!result.created);if(r.type!=='sentenceState')this.runtime.emit?.('reader-event',{type:'sentence-saved'});}catch(e){reply('sentenceState',text,false,e.message);}finally{db.close();}break;}
   case 'sentenceDisplayObservation':this.sentenceMarks?.displayed(this.gameId,r);break;
   case 'cardinalPairPolicy':{const result=require('../core/cardinal/tape.cjs').pairPolicy(r,this.cardinalTarget());if(result)reply('cardinalPairScope',result);break;}
   case 'cardinalPair':{const accepted=require('../core/cardinal/tape.cjs').pairObserved(r,this.cardinalTarget());if(accepted)require('./torch-local-trial.cjs').feedback(this,r);this.logVisibility({type:'layoutDiagnostic',kind:'cardinalPair',episode:String(r.episode||'').slice(0,80),scope:String(r.scope||'').slice(0,80),target:String(r.target||'').slice(0,35),observed:r.observed===true,paired:r.paired===true,accepted});break;}
   case 'choiceTranslations':{const result=await this.choiceTranslations(r);reply('deliverChoiceTranslations',r.request,result);break;}
   case 'pageTranslationScope':this.pageScope=String(r.key||'').slice(0,100);cancelStaleLocal(this);break;
   // Priority updates may arrive before the page scope or after a later row is visible.
   case 'pageTranslationCurrent':{const key=String(r.key||'').slice(0,100),revision=r.revision;
    if(!key||!Number.isSafeInteger(revision)||revision<=(this.pagePriorities?.get(key)?.revision||0))break;
    this.pagePriorities??=new Map();this.pagePriorities.delete(key);
    this.pagePriorities.set(key,{revision,id:Number.isSafeInteger(r.currentId)?r.currentId:null});
    if(this.pagePriorities.size>8)this.pagePriorities.delete(this.pagePriorities.keys().next().value);
    break;}
   case 'galSource':if(study.choice(this)){if(this.studyLine?.text===r.text)g?.send({type:'source',text:this.studyLine.original});break;}if(typeof r.text==='string'&&r.text.length<=4000){this.translator().observeSource(r.text);g?.send({type:'source',text:r.text});}break;
   case 'layoutDiagnostic':/* E407: where the line was drawn against the game's text (ruby rows, offsets, hide state) */{const v={};for(const [k,x]of Object.entries(r))if(k!=='type'&&Object.keys(v).length<40&&(typeof x==='number'&&Number.isFinite(x)||typeof x==='boolean'||typeof x==='string'&&x.length<=200))v[k]=x;this.logVisibility({type:'layoutDiagnostic',...v});}break;
   case 'perfDiagnostic':try{const file=path.join(this.root,'logs','reader-perf.log');logSink.append(file,JSON.stringify({at:new Date().toISOString(),...r})+'\n',{rotate:1<<20,rotateSuffix:'.1'});}catch{}break;
   case 'pointerDiagnostic':try{const file=path.join(this.root,'logs','reader-pointer.log');if(fs.existsSync(file)&&fs.statSync(file).size>1<<20)fs.renameSync(file,file+'.1');fs.appendFileSync(file,JSON.stringify({at:new Date().toISOString(),...r})+'\n');}catch{}break;
   case 'galConfigure':case 'galPreview':if(!g||r.gameStyleKey&&r.gameStyleKey!==g.styleSync.profileKey)break;{/* 2026-12-03 (owner, test pack combined-1203d, 魔法少女ノ魔女裁判: no line was hidden until a manual calibration; hook-events: `render mode switched in place embed -> read`, `replacement disabled; reason=reader-profile` 1.4 s after the hide was switched on at the title screen, no line of the controller in between): the route (hookProfile) belongs to HookControl. The page's settings carry its copy of the route; saved from a page that had not yet heard of the switch to embed, the copy put 'read' back behind the controller. GalNative.preview and GalNative.bind keep the route already; a save from the page keeps it too */const settings={...r.settings,gameProcess:g.preferences.gameProcess,gameExecutable:g.preferences.gameExecutable,bindEnabled:g.preferences.bindEnabled,hookProfile:g.preferences.hookProfile};settings.maskModeSource=settings.maskMode==='local'?(g.preferences.maskMode==='local'?g.preferences.maskModeSource:'user'):'';/* a Japanese font changed in the settings = the user's own choice from now on */if(settings.japaneseFont==='@game'){settings.japaneseFont=g.preferences.japaneseFont;settings.japaneseFontSource='game';}else settings.japaneseFontSource=settings.japaneseFont!==undefined&&settings.japaneseFont!==g.preferences.japaneseFont?'user':(settings.japaneseFontSource||g.preferences.japaneseFontSource);r.type==='galConfigure'?g.save(settings):g.preview(settings);if(r.type==='galConfigure'&&r.settings?.japaneseFont==='@game'){const values=this.followGameFont();if(values)this.emit('reader-event',{type:'enginePreferences',values});}}break;
   case 'galPreviewEnd':g?.endPreview?.();if(g)reply('restoreGalSettings',{...g.preferences,translationPrompt:this.workPrompt||''},{appearanceOnly:true});break;
   case 'galWindows':g?.send({type:'windows'});break;
   case 'galBind':if(!/^\d{1,19}$/.test(r.hwnd||''))throw Error('INVALID_GAME_WINDOW');require('./bind-hotkey.cjs').bindWindow(this,{hwnd:r.hwnd,title:r.title,processName:r.processName},r.settings,e=>this.emit('reader-event',e));break;
   case 'galPickWindow':g?.send({type:'pickWindow',active:r.active===true});break;
   case 'galUnbind':Reader.prototype.clearGameVisuals.call(this);this.visualIdentity='';this.translator().clearContext();g?.save({...g.preferences,bindEnabled:false});this.stats.reset();break;
   case 'galMenu':/* opening and closing the menu both freeze every inferred hide/show (core/immersion.cjs), whatever the bridge reports */if(r.open===true)this.immersion?.context(false);this.immersion?.menu?.(r.open===true);g?.send({type:'menu',open:r.open===true});break;
   /* 2026-12-11 the page has the caret in one of its fields (or no longer): while the game keeps the keyboard, the bridge types the keys into the page */
   case 'galTyping':g?.send({type:'typing',active:r.active===true});break;
   case 'galLookup':g?.send({type:'lookup',open:r.open===true});break;
   case 'galWheelDecision':if(Number.isSafeInteger(r.id))g?.send({type:'wheelDecision',id:r.id,panel:r.panel===true,panelUp:r.panelUp===true});break;
   case 'galWheelHold':g?.hooks?.wheelHold?.(r.mode===1||r.mode===2?r.mode:0);break;
   case 'galFloatDrag':if([r.x,r.y].every(Number.isFinite))g?.send({type:'floatDrag',x:r.x,y:r.y});break;
   case 'galHitRegions':{
    const validRect=x=>x&&[x.x,x.y,x.width,x.height].every(Number.isFinite);
    if(!Array.isArray(r.regions)||r.regions.length>256||!r.regions.every(validRect))break;
    /* a report of the same page that a later one overtook on the way (web/reader/bootstrap.js numbers them) */
    if(typeof r.page==='string'&&Number.isSafeInteger(r.order)){const last=this.regionReport;if(last?.page===r.page&&r.order<last.order)break;this.regionReport={page:r.page,order:r.order};}
    /* the page's own CSS-to-physical ratio, which a relayed press is turned back with (reader-pointer-relay.cjs) */
    const ratio=require('./reader-pointer-relay.cjs').validRatio(Number(r.dpr));if(ratio)this.pageRatio=ratio;
    const grip=r.lookupGrip,lookupGrip=validRect(grip?.area)&&Array.isArray(grip.controls)&&grip.controls.length<=64&&grip.controls.every(validRect)?grip:null;
    const keepPhysicalWheelOutsideLookup=g?.hooks?.profile?.input?.keepPhysicalWheelOutsideLookup===true;
    /* seq: the page waits for this region to be on the window before it paints a surface that grew (regionShown) */
    g?.send({type:'hitRegions',regions:r.regions,menuOpen:r.menuOpen===true,lookupDrag:Number.isSafeInteger(r.lookupDrag)?r.lookupDrag:0,lookupGrip,...(Number.isSafeInteger(r.seq)&&r.seq>0?{seq:r.seq}:{}),...(keepPhysicalWheelOutsideLookup?{keepPhysicalWheelOutsideLookup}: {})});break;
   }
   case 'galGlass':if(Array.isArray(r.rects)&&r.rects.length<=16&&r.rects.every(x=>[x.x,x.y,x.width,x.height].every(Number.isFinite)))g?.send({type:'glass',rects:r.rects,radius:Number(r.radius)||18});break;
   /* 2026-12-18 cover mode: the box the empty-box picture is read for (client px, GameTextMask.Cover) */
   case 'galCoverPlate':if([r.x,r.y,r.width,r.height].every(Number.isFinite))g?.send({type:'coverPlate',on:r.on===true,plate:r.plate===true,locate:r.locate===true,inplace:r.inplace===true,x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height),cw:Math.round(Number(r.cw)||0),ch:Math.round(Number(r.ch)||0)});break;
   case 'galToggleCover':g?.send({type:'toggleCover'});break;
   case 'galToggleMode':g?.send({type:'toggleMode'});break;
   case 'galShutdown':this.stop();break;
   case 'hookPrefs':if(r.settings?.hookHide===true&&this.gameExe){require('./text-effects.cjs').clear(this.root,this.gameExe);/* 重新校准: a stepped-down game records its first window again */try{const live=require('./self-check-live.cjs'),cur=live.current();if(cur&&live.choose(cur)?.mode==='read')live.recalibrate(this);}catch{}}g?.setHookPrefs(r.settings);break;
   case 'galTextEffects':/* text-place.js: this game's text effect leaves most lines unpaired; read mode for this exe, remembered */if(this.gameExe&&g&&!g.textEffectsHold&&!this.seedKeepsHide(this.gameExe,'reader',r)){require('./text-effects.cjs').set(this.root,this.gameExe,{paired:Number(r.paired)||0,orphan:Number(r.orphan)||0});this.logVisibility({type:'readModeHint',reason:'text-effects',paired:Number(r.paired)||0,orphan:Number(r.orphan)||0});g.textEffects(true);}break;case 'compositorRuby':g?.compositor?.ruby?.(String(r.text||''),Array.isArray(r.ruby)?r.ruby:[]);break;
   case 'hookStart':g?.userStart(r.profile,r.force===true,r.id);break;
   case 'hookReselect':
    if(r.onlyIfBad===true)g?.reselectStream?.(true);
    else if(g)g.hooks.reprobeText();
    else reply('galStatus',{hookReselectState:'unbound'});
    break;
   /* 2026-11-21 (owner: 「再加个兜底的检测有没有译文，没有的话就再查赶紧补上」): the reader's translation guard asks for a line still without a
      translation by its text. A visible line also supplies its serial for queue priority. The answer can still fill an earlier row. */
   case 'translateGuard':{if(study.choice(this)||study.awaitingGame(this))break;const text=String(r.text||''),detached=r.detached===true;/* RRFZ #1176: the log's background fills (backlog.js askMissing) are old lines: translated with the recent lines as context, never written into it */if(!text.trim()||text.length>4000)break;const tr=x=>{try{g?.hooks?.trace?.('translation guard '+x+' '+JSON.stringify(text.slice(0,24)));}catch{}};
    const generation=this.visualGeneration,current=()=>this.active()&&this.visualGeneration===generation;
    const serial=Number.isSafeInteger(r.visibleSerial)?r.visibleSerial:null;
    // The guard can be the first request to reach the host for the visible line.
    if(serial!==null&&serial>this.latest){this.latest=serial;cancelStaleLocal(this);}
    const foreground=serial===null?undefined:()=>this.latest===serial;
    (async()=>{const cacheLanguage=this.targetLanguage();const returned={};let t=this.localTranslation(text,cacheLanguage,returned);
     if(t){tr('fill cache');}else{tr('retry chain');try{const result=await this.chainTranslate(text,this.baseOptions(cacheLanguage,r.speaker),{current,foreground,detached});if(!current())return;t=result.text;Object.assign(returned,{source:result.source,provider:result.provider});if(t)this.embedCached(text,t,{language:cacheLanguage,...returned});}catch(e){if(current())tr('still-missing '+String(e?.message||e).slice(0,40));}}
     if(t&&current())this.emit('reader-event',{type:'call',method:'deliverBackfill',args:[text,t,'guard',{target:cacheLanguage,...returned}]});})();break;}
   case 'engineGiveWay':g?.hooks?.giveWay?.(r.ms);break; /* 2026-11-21: a hidden line the reader cannot draw goes back to the game */
   case 'hookSelect':g?.hooks.select(r.id,true);break;
   case 'hookCheck':g?.controller.check();break;
   case 'readerReading':this.immersion?.reading?.();break;
   case 'hookRescan':g?.hooks.rescan();break;
   case 'hookReplacementConfirm':g?.hooks.confirmReplacement();break;
   case 'gameStyleProfileRequest':g?.styleSync.replay();reply('galWorkTitle',this.workTitle||'');break;
   case 'gameStyleCaptureReady':g?.styleSync.captureReady(r.id);break;
   case 'gameStyleSync':{
    const sync=g?.styleSync;
    if(!g?.state?.bound)reply('gameStyleStatus',{gameStyleState:'notBound'});
    else if(r.key&&r.key!==sync.profileKey){
     sync.replay();
     reply('gameStyleStatus',{gameStyleState:'targetChanged'});
    }else g.controller.beginStyleSync(true,r.part,r.owner);
    break;
   }
   case 'gameStyleCancel':if(!r.key||r.key===g?.styleSync.profileKey)g?.controller.finishStyleSync(false,true);break;
   case 'gameStyleConfirm':
    if(!r.key||r.key!==g?.styleSync?.profileKey||!r.prefs||typeof r.prefs!=='object'){
     reply('gameStyleStatus',{gameStyleState:'saveFailed',gameStyleKey:r.key,gameStyleSaveId:r.saveId});break;
    }
    g.styleSync.saveProfile(r.prefs,['text','position','capsule'].includes(r.part)?r.part:'all',r.key,r.map,r.saveId);
    break;
   case 'gameStyleUpdate':g?.styleSync.updateProfile(r.prefs||{});break;
   case 'speakerColorsSave':if(r.key&&r.key===g?.styleSync.profileKey)g.styleSync.saveSpeakers(r.table,r.key);break; /* 2026-11-28 per-speaker colours (分角色) */
   case 'textPosMapSave':if(r.key)g?.styleSync.savePositionMap(r.map,r.key);break;
   case 'gameStyleImportList':g?.styleSync.status('importList',{gameStyleImportList:g.styleSync.savedWorks()});break;
   case 'gameStyleImportPreview':if(r.key===g?.styleSync.profileKey){const part=r.part==='position'?'position':'text',found=g.styleSync.importFrom(String(r.source||''),part);g.styleSync.status('importPreview',{gameStyleImportPart:part,gameStyleImportSource:String(r.source||''),gameStyleImportPrefs:found?.prefs||null,gameStyleImportMap:found?.map||null});}break;
   case 'gameUiScan':{
    if(this.gameUiScan){reply('gameUiScanResult',null,'GAME_UI_SCAN_BUSY');break;}
    const pid=g?.state.gameProcessId,hwnd=g?.state.gameHwnd;
    this.gameUiScan=true;
    try{
     const items=await require('../core/game-ui.cjs').scanGameUi(g?.layout||{},g?.state,this.overlayPid);
     if(pid!==g?.state.gameProcessId||hwnd!==g?.state.gameHwnd)throw Error('GAME_UI_TARGET_CHANGED');
     this.gameUiPreview={pid,hwnd,items};reply('gameUiScanResult',items,'');
    }catch(error){reply('gameUiScanResult',null,error.message);}finally{this.gameUiScan=false;}
    break;
   }
   case 'gameUiPreview':{
    const current=this.gameUiPreview;if(current&&current.pid===g?.state.gameProcessId&&current.hwnd===g?.state.gameHwnd)g.send({type:'gameUi',items:current.items,preview:true});
    break;
   }
   case 'gameFontFollow':{const values=this.followGameFont();if(values)this.emit('reader-event',{type:'enginePreferences',values});reply('restoreGalSettings',{...g?.preferences});break;}
   case 'gameFontsLoad':reply('gameFonts',this.fonts?.payload());break;
   case 'gameFontData':{const id=String(r.id||'');reply('gameFontData',id,await this.fonts?.data(id)||'');break;}
   case 'gameFontsRescan':if(this.gamePid)await this.confirmGameFont('rescan',{force:true});break;
   case 'gameFontsApply':if(this.fonts?.current?.status==='ready'){const fonts=this.fonts.current.fonts,prefs={...g.preferences};for(const[lang,key]of [['ja','japaneseFont'],['zh','chineseFont']]){const f=fonts.find(f=>f.lang===lang);if(f)prefs[key]='game:'+f.id;}g.save(prefs);this.fonts.markApplied();reply('restoreGalSettings',prefs);}break;
   case 'configure':{
    const reenabled=r.settings?.scriptTranslation===true&&this.prefs().scriptTranslation===false;
    let success=true,error='';try{const {resolveOptions}=require('../core/providers.cjs'),options=resolveOptions(r);if(options.provider!=='google'&&!require('../core/engines.cjs').ENGINES[options.provider]?.keyless)this.loadKeys();require('../core/translation-settings.cjs').saveTranslationSettings(r,{resolveOptions,service:this.translator(),secrets:{set:(baseUrl,apiKey)=>new Settings(this.root).saveKey({provider:options.provider,baseUrl,apiKey})},
     persist:settings=>{
      const cleaned=cleanPreferences(settings);
      // Colour changes also send configure, but only a submitted dialog has a save ID.
      if(Number.isSafeInteger(r.configureId)&&r.configureId>0&&r.provider==='google'&&settings.provider==='google'){
       const config=new Settings(this.root);
       config.withTranslationRollback(config.translationSnapshot(),()=>config.persistPreferences(cleaned,true,true));
      }else atomic(path.join(this.folder,'preferences.json'),{...readJSON(path.join(this.folder,'preferences.json')),...cleaned});
     }});}catch(e){success=false;error=e.message;}
    reply('configured',success,error,r.configureId??null);
    if(success){
     this.refreshTextSource({force:false});
     const id=this.gameId;
     if(reenabled&&id&&this.prefs().learnerLanguage!=='en'){
      void require('./text-source-worker.cjs').findLocalPairs(this.root,id,{force:true}).then(pairing=>{
       if(pairing.hasPairs&&this.gameId===id)this.refreshTextSource({force:false});
      },()=>{});
     }
    }
    break;}
   case 'learningSettings':atomic(path.join(this.folder,'preferences.json'),{...readJSON(path.join(this.folder,'preferences.json')),...cleanPreferences(r.settings)});break;
   case 'nativeSettings':await this.invoke('save_settings',{settings:r.settings});break;
   case 'v4':try{reply('v4Deliver',r.id,await this.v4(r.action,r.args||{},r.macWindow),'');}catch(e){reply('v4Deliver',r.id,null,e.message);}break;
   case 'revealProgress':this.immersion?.reveal(r.text,r.typing);break;
   case 'lookupCancel':this.lookup++;this.lookupTranslation=(this.lookupTranslation||0)+1;/* the selection's translation is dropped with its card: queued attempts skip (Codex #1175) */break;
   case 'lookupExplain':{const serial=++this.lookup;try{const main=this.prefs(),models=require('../core/lookup-models.cjs'),context=['context','summary','explain','gloss'].includes(r.mode);this.loadKeys();const keyed=o=>this.translator().hasKey(o.baseUrl,o.provider),options=context?models.contextOptions(main,main,keyed):models.lookupOptions(main,main);if(!options)throw Error('LOOKUP_MODEL_REQUIRED');if(options.provider==='weblio'){const W=require('./weblio-dictionary.cjs'),selection=[...r.args.text].slice(r.args.start,r.args.end).join('').trim();let text;try{const rows=await W.lookupWeblio(selection,fetch,{root:this.root});text=rows.slice(0,4).map(e=>[[e.spelling,e.reading].filter(Boolean).join('  ')+'  · '+e.dictionary,e.definition].join('\n')).join('\n\n')||'Weblio 里没有找到「'+selection+'」';}catch(e){text=W.message(e);}if(this.lookup===serial)reply('lookupDeliver',r.id,{text,kind:'weblio',provider:'weblio'},'');break;}if(options.provider==='moji'){const selection=[...r.args.text].slice(r.args.start,r.args.end).join('').trim();const entries=await require('./moji-dictionary.cjs').lookupMoji(selection,fetch,{root:this.root});const text=entries.slice(0,4).map(e=>[[e.spelling,e.reading].filter(Boolean).join('  '),e.definition].filter(Boolean).join('\n')).join('\n\n')||'MOJi 辞書里没有找到「'+selection+'」';if(this.lookup===serial)reply('lookupDeliver',r.id,{text,kind:'moji',provider:'moji'},'');break;}this.loadKeys();const local=await this.invoke('lookup_exact',r.args);let result;try{const ask=o=>this.translator().lookup({selection:[...r.args.text].slice(r.args.start,r.args.end).join(''),sentence:r.args.text,entries:local.entries,morphology:local.morphology,mode:r.mode},o,()=>this.lookup===serial);try{result=await ask(options);}catch(first){/* #1117: the context source ran out of quota or hit a limit while the translation API the player bound is a different one: ask that one, the same API as the translations */const bound=context?models.boundModel(main,keyed):null;if(bound&&(bound.provider!==options.provider||bound.baseUrl!==options.baseUrl)&&/额度不足|请求过快/.test(String(first?.message)))result=await ask(bound);else throw first;}}catch(e){if(context&&/key|401|403|unauthori|密钥|未配置|missing/i.test(String(e.message)))throw Error('CONTEXT_KEY_REQUIRED');throw e;}if(this.lookup===serial)reply('lookupDeliver',r.id,result,'');}catch(e){reply('lookupDeliver',r.id,null,e.message);}break;}
   /* 2026-11-26 (QQ #1139: a phrase selected by dragging or a long press was looked up but never translated) the selection goes
      through the same translation chain as the lines (the user's engine, then the fallbacks), quietly: no line cache, no late
      backfill, no context entry */
   case 'lookupTranslate':{const serial=this.lookupTranslation=(this.lookupTranslation||0)+1;try{const selection=[...String(r.args?.text||'')].slice(Number(r.args?.start)||0,Number(r.args?.end)||0).join('').trim();if(!selection||[...selection].length>400)throw Error('选区为空或过长');const options=this.requestOptions();
    const selected=study.choice(this),line=this.studyLine,turn=this.studyTurn,launch=this.runtime.launchChoice;
    const current=()=>this.lookupTranslation===serial&&(!selected||(
     this.runtime.launchChoice===launch&&this.gameId===selected.id&&this.studyTurn===turn&&
     this.studyLine?.hookSequence===line?.hookSequence&&this.studyLine?.text===line?.text&&
     this.studyLine?.displayLanguage===line?.displayLanguage));
    const result=selected ? await study.translate(this,selection,line?.displayLanguage,selected.languages[1],current)||{} :
     await this.chainTranslate(selection,options,{current,quiet:true});
    if(this.lookupTranslation===serial){
     if(!current()){reply('lookupDeliver',r.id,null,'SENTENCE_EXPIRED');break;}
     const answer={text:String(result.text||''),kind:'translation',source:result.source||'',provider:result.provider||''};
     if(!selected&&answer.provider&&answer.provider!==options.provider){
      const failure=result.errors?.find(error=>error.startsWith(options.provider+': '));
      answer.fallback={from:options.provider,reason:/密钥无效|API Key .*不正确|\b40[13]\b/i.test(failure||'')?'auth':'unavailable'};
     }
     reply('lookupDeliver',r.id,answer,'');
    }}catch(e){reply('lookupDeliver',r.id,null,e.message);}break;}
   case 'lookupConfigure':try{const clean=require('../core/lookup-models.cjs').cleanLookup(r.settings);for(const[name,key]of Object.entries(r.keys||{}))if(key)new Settings(this.root).saveKey({provider:name==='deepseek'?'deepseek':'gpt',baseUrl:clean.lookupProfiles[name]?.baseUrl,apiKey:key});atomic(path.join(this.folder,'preferences.json'),{...readJSON(path.join(this.folder,'preferences.json')),...clean});reply('lookupConfigured','');}catch(e){reply('lookupConfigured',e.message);}break;
   case 'keyStatus':{const result={};for(const[name,options]of Object.entries(r.targets||{}).slice(0,20)){try{this.loadKeys();const resolved=require('../core/providers.cjs').resolveOptions(options);result[name]=resolved.provider==='google'||this.translator().hasKey(resolved.baseUrl,resolved.provider);}catch{result[name]=false;}}reply('keyStatus',result);break;}
   case 'dictStatus':reply('dictStatus',{databases:require('../core/dict-check.cjs').quickStatus(require('../core/layout.cjs').reading),installing:!!this.runtime.learning().installing});break;
   case 'dictCheck':{const check=require('../core/dict-check.cjs');const results=await check.fullCheck(require('../core/layout.cjs').reading,data=>this.emit('reader-event',{type:'call',method:'dictCheckProgress',args:[data]}));reply('dictCheckResult',results.map(r=>({...r,missingCount:r.missing.length,badCount:r.bad.length,missing:r.missing.slice(0,20),bad:r.bad.slice(0,20)})));break;}
   case 'dictRepair':this.runtime.learning().install(true,true,Array.isArray(r.only)?r.only.filter(x=>['sudachi','unidic'].includes(x)):null).catch(()=>{});break;
   case 'learningInstall':this.runtime.learning().install(true).catch(()=>{});break;
   case 'galMaskLoaded':case 'galMaskError':if(Number.isSafeInteger(r.id)&&r.id===g?.lastFrameId){const count=Number.isSafeInteger(r.count)&&r.count>=0&&r.count<=4000?r.count:0;g.notify({maskMessage:r.type==='galMaskLoaded'?(r.provisional?'遮罩预览已加载：':'遮罩图片已加载：')+count+' 块原文小区域':'阅读层无法解码遮罩图片，请查看状态诊断'});}break;
   default:if(Number.isSafeInteger(r.id)){if(study.choice(this)||study.awaitingGame(this))break;this.latest=r.id;if(r.disabled!==undefined){this.standing=null;cancelStaleLocal(this);break;}const generation=this.visualGeneration,stillBound=()=>this.active()&&this.visualGeneration===generation;/* ② the compositor draws the Japanese itself: furigana from the shared rule (game ruby in the line, then dictionary-settled readings) */if(g?.compositor&&g.preferences?.furigana!==false&&r.text)require('./example-ruby.cjs').exampleRuby(null,this.runtime.learning(),[{text:String(r.text)}]).then(x=>{const it=x?.items?.[0];if(stillBound()&&it?.spans?.length)g.compositor?.ruby?.(it.text,it.spans.map(sp=>[sp.start,sp.end,String(sp.reading||'')]));}).catch(()=>{});try{const target=this.targetLanguage(this.requestOptions(r)),returned={},p=g?.hooks?.originalText,translated=await this.translate(r,returned);
    if(!stillBound())break;
    if(this.gal===g&&p===g?.hooks?.originalText&&p?.matchedBody?.(r.text))this.recordTranslation('body',{...returned,target},p.translationIndex);/* ② the compositor draws this translation beside / instead of the line */if(this.active()&&target===this.targetLanguage())g?.compositor?.text(String(r.text||''),translated);reply('deliver',r.id,translated,false,'',{target,...returned});}catch(e){if(stillBound())reply('deliver',r.id,'',true,e.message);}}else throw Error('UNKNOWN_READER_ACTION');
  }
  return {replies:this.active()?replies:[]};
 }
 sendDialogConfig(config=this.runtime.config()){this.gal?.send?.({type:'dialogConfig',scene:config.immersion===true,auto:config.immersion===true,active:config.immersion&&config.dialogDetection==='visual',marker:config.immersion&&config.dialogDetection==='marker'});}
 async v4(action,args,macWindow){
  const config=this.runtime.config();
  if(action==='markSentence'){if(!this.sentenceMarks)throw Error('SENTENCE_EXPIRED');return this.sentenceMarks.mark(this.root,this.gameId,args);}
  if(action==='load')return config;
  if(action==='configure'){atomic(path.join(this.folder,'v4-preferences.json'),{...readJSON(path.join(this.folder,'v4-preferences.json')),...require('../core/v4-config.cjs').cleanV4(args)});const current=this.runtime.config();this.immersion?.configure(current);this.sendDialogConfig(current);this.gal?.setGameAudio(current.ankiGameMedia!==false);return current;}
  const mapped={localModels:'local_models',modelStatus:'model_status',modelDownload:'model_download',modelCancel:'model_cancel',runtimeDownload:'runtime_download',runtimeCancel:'runtime_cancel',speakers:'speakers',speakersCached:'speakers_cached',preview:'speech_preview'};
  if(mapped[action])return this.runtime.call({action:mapped[action],...args});
  if(action==='backgroundGet'){const image=require('./assets.cjs').get(this.root,args.slot==='game'?'panels':'home');if(image||args.slot==='game')return {image};
   /* The home page shows its built-in background when none is chosen; the in-game panels follow the home background, so
      they get the same picture instead of nothing (user, 2026-11-09: the three panels turned fully transparent). */
   let prefs={};try{prefs=JSON.parse(fs.readFileSync(path.join(this.root,'data','preferences.json'),'utf8'))||{};}catch{}
   if(prefs.homeBackground===''&&prefs.defaultBackground110)return {image:''};
   try{const file=path.join(this.root,'web','assets',prefs.theme==='light'?'default-background-light.webp':'default-background-dark.webp');return {image:'data:image/webp;base64,'+fs.readFileSync(file).toString('base64'),builtIn:true};}catch{return {image:''};}}
  if(action==='backgroundSet')return require('./assets.cjs').set(this.root,args.slot==='game'?'panels':'home',args.path);
  if(action==='backgroundPeek')return {image:require('./assets.cjs').preview(args.path)};
  if(action==='backgroundClear')return require('./assets.cjs').clear(this.root,args.slot==='game'?'panels':'home');
  const gameFrame=()=>process.platform==='darwin'?require('./macos/capture.cjs').gameFrame(this.root,macWindow):this.gal?.gameFrame();
  if(action==='gameFrame'){const image=await gameFrame();return {image:image?'data:image/jpeg;base64,'+image:''};}
  if(action==='ankiScreenshot'){
   if(config.ankiGameMedia===false)return {};
   const event=require('./line-voice.cjs').capture(this.root,this);
   const studyLine=study.choice(this)?this.studyLine:null;
   /* 2026-11-14: the card picture is the game window's own surface only, never MeguLit's text box or lookup card */
   const image=await gameFrame();
   if(!image&&!event.text)return {};
   const id=require('node:crypto').randomUUID();
   /* #115: a picture taken when the lookup card opens is used when + Anki is clicked later, so keep a few for 3 min */
   this.cardScreenshots??=new Map();for(const [k,v] of this.cardScreenshots)if(v.expires<=Date.now())this.cardScreenshots.delete(k);while(this.cardScreenshots.size>=4)this.cardScreenshots.delete(this.cardScreenshots.keys().next().value);
   this.cardScreenshots.set(id,{id,image,studyLine,expires:Date.now()+180000});
   this.cardScreenshots.get(id).event=event;
   if(process.platform==='darwin')this.cardScreenshots.get(id).macWindow=macWindow;
   return {id};
  }
  /* #1110 the lookup card's Weblio button (and Weblio as the chosen lookup source): rows from Weblio 国語辞典 / 日中中日辞典, errors as a readable message */
  if(action==='mojiFacts'&&learningTools.forReader(this)!==null)return null;
  if(action==='weblio'&&learningTools.forReader(this)!==null)return {rows:[]};
  if(action==='weblio'){const W=require('./weblio-dictionary.cjs');try{return {rows:await W.lookupWeblio(String(args.word||'').slice(0,60),fetch,{root:this.root})};}catch(e){return {rows:[],error:W.message(e)};}}
  /* #1099 the lookup card asks the player's own dictionaries for the word (dictionary form first, then the selection) */
  if(action==='userDict')return require('./user-dictionaries.cjs').lookup(this.root,(Array.isArray(args.words)?args.words:[args.word]).slice(0,4).map(w=>String(w||'').slice(0,60)),{studyLanguage:learningTools.forReader(this)??'ja'});
  if(action==='studyDict'&&['status','download','cancel','remove'].includes(args.op))return this.runtime.call({action:'study_dict_'+args.op,studyLanguage:args.studyLanguage});
  if(action==='mojiFacts')return await require('./moji-dictionary.cjs').cachedFacts(String(args.word||''),String(args.reading||''),{root:this.root}).catch(()=>null);
  if(action==='modelDelete')return this.runtime.models().remove(String(args.id));
  if(action==='runtimeDelete')return this.runtime.local().remove();
  if(action.startsWith('voicePack')){
   const pack=this.voicePack??=new(require('../core/voice-pack.cjs').VoicePack)();
   const refresh=async()=>{await this.runtime.services().stopSpeech();try{await this.runtime.services().ensureSpeech(config.aivisUrl,config.aivisGpu);this.runtime.services().rememberSpeakers(await this.runtime.speech().speakers(config));}catch{}};
   if(action==='voicePackStatus')return pack.status();if(action==='voicePackInstall')return args.uuid?pack.startOne(String(args.uuid),refresh):pack.start(refresh);if(action==='voicePackCancel')return pack.cancel(String(args.uuid||''));if(action==='voicePackRemove'){await this.runtime.services().stopSpeech();try{return pack.remove(String(args.uuid||''));}finally{await refresh();}}
  }
  if(action==='calibrate'){this.gal?.send({type:'dialogCalibrate',...args});return {pending:true};}
  if(action==='ankiStats'){
   const {pickEntry,linkedStudyStats}=require('./anki-sync.cjs'),linked=new Set((Array.isArray(args.linked)?args.linked:[]).map(Number));
   const anki=new(require('../core/anki.cjs').Anki)(),notes=(await anki.stats(config)).filter(note=>!note.studyKey);let resolved=0;
   for(const note of notes){if(linked.has(note.noteId)||!note.word||resolved>=300)continue;resolved++;try{const text=note.word,result=await this.runtime.learning().request('lookup_exact',{text,start:0,end:[...text].length},'zh'),entry=pickEntry(result.entries,text,note.reading,result);if(entry)note.entry={id:entry.id,spellings:entry.spellings||[],readings:entry.readings||[],definitions:entry.definitions||(entry.definition_groups||[]).map(g=>g.text),pos:entry.pos||[]};}catch{}}
   if(linked.size){
    const db=openStore(this.root);
    try{notes.push(...await linkedStudyStats(db,anki,config,linked));}finally{db.close();}
   }
   return notes;
  }
  if(action==='localeStatus')return this.runtime.library().locale.status(true);
  if(action==='localeInstall')return this.runtime.library().locale.install();
  if(action==='ankiStatus')return new(require('../core/anki.cjs').Anki)().status(config);
  if(action==='ankiFind')return {path:await this.findAnki()};
  /* 2026-11-28 owner (anki 软件老是显示出来): the in-game 启动 Anki goes through AnkiProcess like every other start: it
     never brings a running Anki forward, and an Anki it starts stays hidden or minimized without taking the foreground */
  if(action==='ankiLaunch'){
   const anki=new(require('../core/anki.cjs').Anki)(),runner=this.runtime.ankiProcess();
   const r=await runner.start({source:'reader'});return {...(r.started?{launched:true}:{running:true}),...await anki.status(config)};
  }
  if(action==='ankiVoice')return require('./card-voice.cjs').open(this,args,learningTools.cardLine(this,args,null));
  if(['word','speak','prefetch','anki'].includes(action)){
   const captured=action==='anki'&&typeof args.screenshotId==='string'&&this.cardScreenshots?.get(args.screenshotId);
   const sameWindow=process.platform!=='darwin'||(macWindow&&macWindow.id===captured?.macWindow?.id&&macWindow.owner===captured?.macWindow?.owner);
   const validShot=captured&&sameWindow&&captured.expires>Date.now()&&(!captured.studyLine||captured.event?.gameId===this.gameId);
   const line=action==='anki'?learningTools.cardLine(this,args,validShot?captured.studyLine:null):null;
   const studyLanguage=learningTools.forWord(this,args,line);
   let selection;
   if(studyLanguage!==null){
    if(!studyLanguage)throw Error('STUDY_LANGUAGE_UNKNOWN');
    selection=learningTools.service(this.runtime).selection(args,studyLanguage,this.prefs().learnerLanguage||'zh');
    if(action==='word')return selection.word;
    if(action!=='anki'){
     const speech=this.studySpeech??=new(require('./study-speech.cjs').StudySpeech)();
     const audio=await speech.synthesize(selection.word.surface,studyLanguage,config,this.uiLanguage());
     return action==='prefetch'?{ready:true}:audio;
    }
   }
   const matchedShot=validShot&&(!line||captured.studyLine?.hookSequence===line.hookSequence&&captured.studyLine.text===line.text&&captured.studyLine.original===line.original);
   const screenshot=matchedShot?captured.image:'';
   if(captured)this.cardScreenshots.delete(args.screenshotId);
   const voice=require('./line-voice.cjs');
   const snapshot=matchedShot?captured.event:args.screenshotId?{cue:null}:null;
   const event=action==='anki'&&!args.dictionary?voice.capture(this.root,this,args.text,line||args.studyLine,snapshot):null;
   const gameTitle=event?this.gameTitle(event.gameId):'';
   const byHand=event&&config.ankiGameMedia!==false?require('./card-voice.cjs').chosen(this,args,event):null;
   if(args.voiceCut&&!byHand)throw Error('VOICE_CUT_EXPIRED');
   const pending=byHand||(event&&config.ankiGameMedia!==false?voice.taken(event,this)||voice.resolve(this.root,event,this).catch(()=>({})):null);
   // The dictionary page's Anki button comes here too (args.dictionary): it is no game text, so no game names.
   const word=selection?selection.word:await this.runtime.learning().word(args,args.entryId,{names:!args.dictionary});
   const reading=!selection&&(!line||line.original===line.text)&&this.gal?.gameRuby?.dict(this.gal?.styleSync?.profileKey)?.[word.surface];if(reading){word.reading=reading;word.ambiguous=false;word.pitch=[];delete word.baseReading;}
   if(args.pitchChoice!==undefined){if(!word.pitch.includes(args.pitchChoice))throw Error('INVALID_PITCH');word.pitch=[args.pitchChoice];}
   /* 2026-11-15 学习 › 词典 「加入 Anki」 (args.dictionary): the same card, made from a dictionary entry outside the game. The card's
      sentence is the example the page passes (a MOJi example, or none), never the word itself; no game picture or game voice is taken,
      and no example line or saved sentence is written to the word book */
   if(args.dictionary){word.sentence=String(args.sentence||'').slice(0,1000);word.ambiguous=false;}
   if(action==='word')return word;let audio;
   if(['speak','prefetch'].includes(action)){await this.runtime.services().ensureSpeech(config.aivisUrl,config.aivisGpu,{background:action==='prefetch'});/* word.spoken: the whole number word the selection is part of (分 of 10分 says じゅっぷん, as the furigana shows) */const audio=await this.runtime.speech().synthesize(word.spoken?{...word,...word.spoken}:word,config,{prefetch:action==='prefetch'});return action==='prefetch'?{ready:true}:audio;}
   const card=selection||!word.baseReading?word:await this.runtime.learning().card(word);
   const picked=args.dictionary?{translation:String(args.translation||'').slice(0,1000),translationSource:args.translation?'dictionary':''}:
    line?{translation:line.assist?.text||'',translationSource:line.assist?.source||''}:this.sentenceTranslation(args.text,String(args.translation||'').slice(0,1000));
   args={...args,translation:picked.translation};args.translationSource=picked.translationSource;const extra={aiNote:args.aiNote&&typeof args.aiNote.text==='string'?{kind:args.aiNote.kind==='summary'?'summary':'explain',text:args.aiNote.text.slice(0,2000)}:null,translation:picked.translation.slice(0,1000),translationSource:picked.translationSource,gameTitle:args.dictionary?(args.bookTitle||''):gameTitle};
   if(selection){extra.studyLanguage=studyLanguage;extra.assistLanguage=line?.languages[1]||args.assistLanguage||'';extra.locale=this.uiLanguage();}
   if(!args.dictionary&&!selection)try{const insights=require('./learning-insights.cjs'),learning=this.runtime.learning(),resolved=learning.readings.resolve(await learning.tokenize(args.text));let pairs=[];try{pairs=this.gal?.hooks?.resolveSource?.(args.text)?.ruby||[];}catch{}/* one rule for every example line (core/example-ruby.cjs): game ruby → dictionary reading, names and guesses bare */extra.sentenceHtml=require('../core/example-ruby.cjs').exampleCardHtml(args.text,resolved,{pairs,gameRuby:this.gal?.gameRuby?.dict(this.gal?.styleSync?.profileKey)||{},start:args.start,end:args.end});void insights;}catch{}
   /* 出处（哪部影视、第几季第几集、几秒）和学习语言，给牌组分组用（services/library-reader.cjs） */
   if(args.dictionary&&args.source){extra.source=args.source;extra.language=args.language;}
   /* 看视频时做卡：播放页录下的这一句原声和截图（services/library-reader.cjs 填的，页面传来的不算） */
   if(args.dictionary&&args.captured&&config.ankiGameMedia!==false){if(args.captured.image)extra.screenshot=args.captured.image;if(args.captured.audio){extra.sentenceAudio={data:args.captured.audio,ext:'.wav'};extra.gameAudio=true;}}
   const take=await pending;
   if(take){
    extra.screenshot=screenshot;
    if(take.clip){
     extra.sentenceAudio={data:take.clip.data.toString('base64'),ext:require('./game-voice.cjs').kind(take.clip.data).ext};
     extra.gameAudio=true;
     /* a piece cut by hand is the user's choice: like a script's own clip, the review never replaces it */
     extra.byHand=take.clip.byHand===true;
     extra.scriptVoice=extra.byHand||take.clip.source==='scan'&&!take.voice?.estimated;
     extra.recorded=take.clip.source==='capture';
    }else if(take.voice?.kind==='none')extra.clearSentenceAudio=true;
    try{logSink.append(path.join(this.root,'logs','reader-host.log'),JSON.stringify({at:new Date().toISOString(),type:'ankiGameAudio',voiced:!!take.clip,origin:take.clip?.source||''})+'\n');}catch{}
   }
   if(config.ankiAudio&&selection){
    const speech=this.studySpeech??=new(require('./study-speech.cjs').StudySpeech)();
    const say=text=>speech.synthesize(text,studyLanguage,config,extra.locale).catch(()=>null);
    audio=await say(word.base||word.surface);
    if(!extra.sentenceAudio&&word.sentence)extra.sentenceAudio=await say(word.sentence);
   }else if(config.ankiAudio){
    const speechReady=await this.runtime.services().ensureSpeech(config.aivisUrl,config.aivisGpu).then(()=>true,()=>false);
    if(speechReady){
     try{audio=await this.runtime.speech().synthesize(card,config);}catch{}
     if(!extra.sentenceAudio&&(!args.dictionary||word.sentence))try{extra.sentenceAudio=await this.runtime.speech().synthesize({surface:args.dictionary?word.sentence:args.text,reading:'',pitch:[]},config);}catch{}
    }
   }
   const client=()=>new(require('../core/anki.cjs').Anki)(fetch,{mediaDir:require('../core/anki-media-cache.cjs').dirFor(this.root)});
   const anki=selection?(this.runtime.studyAnki??=client()):client();
   const cards=require('./card-queue.cjs').of(this.root),context={voice:{text:args.text,studyLanguage:selection?studyLanguage:'',locale:extra.locale||''}};
   const result=await cards.save(card,config,audio,extra,{client:anki,source:args.dictionary?args.source:this.cardSource(event?.gameId),before:()=>selection?null:this.prepareMiningModel(config),context}).catch(e=>{
    if(e.kept)e.message+=' · '+({ja:'カードは 学習 → 復習 に残しました',en:'The card is kept in Learning → Review'}[this.uiLanguage()]||'卡先留在 学习 → 复习 里了');
    throw e;
   });
   let entry=selection?.entry;
   if(!selection){
    const entries=(await this.invoke('lookup_exact',args,studyLanguage)).entries||[];
    entry=entries.find(e=>e.id===args.entryId)||entries[0];
   }
   let example=args.dictionary?{...args,text:''}:args;
   if(args.dictionary&&args.bookId){
    const text=word.sentence,match=text&&[word.surface,args.text,...(entry?.spellings||[])].filter(Boolean).find(form=>text.includes(form));
    const start=match?[...text.slice(0,text.indexOf(match))].length:0;
    example={...args,text,start,end:match?start+[...match].length:0};
   }
   const mined=await this.mine({entry,args:example,noteId:result.id,event,take});if(result.queued)cards.bind(result.queued,Number(entry?.id));if(mined)result.wordMined=true;if(mined?.sentenceSaved)result.sentenceSaved=true;
   if(config.ankiGameMedia!==false&&!args.dictionary&&!result.screenshotAttached)result.mediaWarning='SCREENSHOT_UNAVAILABLE';
   result.sentenceAudioSource=args.dictionary&&extra.gameAudio?'video':extra.gameAudio?'game':extra.sentenceAudio?'synthesized':'';
   if(!result.queued){const voiceIsolation=require('./card-voice.cjs').isolate({root:this.root,runtime:this.runtime,config,extra,...context.voice});if(voiceIsolation)result.voiceIsolation=voiceIsolation;}
   return result;
  }
  throw Error('UNKNOWN_LEARNING_ACTION');
 }
 async prepareMiningModel(config){
  if(!require('../core/anki.cjs').ownModel(config.ankiModel))return;
  const key=JSON.stringify([config.ankiUrl,config.ankiModel]);if(this.miningModelReady===key)return;
  const anki=new(require('../core/anki.cjs').Anki)();const models=await anki.call(config,'modelNames');
  if(models.includes(config.ankiModel))await require('./anki-model.cjs').removeManagedReading(this.root,config,anki);else await anki.prepareModel(config);
  this.miningModelReady=key;
 }
 /* where a card made in a game comes from (core/anki-deck.cjs) */
 cardSource(gameId){const workId=gameId||this.gameId;return {kind:'game',workId:workId||'',title:this.gameTitle(workId)};}
 gameTitle(gameId=this.gameId){if(!gameId)return '';const db=openStore(this.root);try{return db.prepare('SELECT title FROM games WHERE id=?').get(gameId)?.title||'';}catch{return '';}finally{db.close();}}
 findAnki(){return this.runtime.ankiProcess().find();}
 findAnkiLegacy(){const env=process.env;for(const file of [this.runtime.config().ankiPath,...[env.LOCALAPPDATA&&path.join(env.LOCALAPPDATA,'Programs'),env.ProgramFiles,env['ProgramFiles(x86)']].filter(Boolean).map(folder=>path.join(folder,'Anki','anki.exe'))])if(file&&fs.existsSync(file)&&fs.statSync(file).isFile())return file;return '';}
 async mine({entry,args,noteId,event,take}){
  if(!entry?.id)return;
  const db=openStore(this.root),sentences=require('./saved-sentences.cjs');
  const origin=require('./learning-books.cjs').source(db,args?.bookId);
  const gameId=origin.bookId?null:event?event.gameId:this.gameId;
  let kept=null;
  try{
   db.exec('BEGIN IMMEDIATE');
   if(entry.studyKey){
    const prior=db.prepare('SELECT original FROM vocabulary WHERE id=?').get(entry.id);
    if(prior&&JSON.parse(prior.original)?.entry?.studyKey!==entry.studyKey)throw Error('STUDY_WORD_CONFLICT');
    const links=require('./anki-sync.cjs');
    links.schema(db);
    const linked=noteId&&db.prepare('SELECT word_id FROM anki_links WHERE note_id=?').get(noteId);
    if(linked&&linked.word_id!==entry.id)throw Error('STUDY_WORD_CONFLICT');
   }
   db.prepare('INSERT OR IGNORE INTO vocabulary(id,spelling,reading,definitions,status,created_at,original) VALUES(?,?,?,?,0,?,?)')
    .run(entry.id,entry.spellings?.[0]||entry.readings?.[0]||'',entry.readings?.[0]||'',JSON.stringify(entry.definitions||[]),Math.floor(Date.now()/1000),JSON.stringify({entry,noteId}));
   const existing=args?.text&&sentences.findExample(db,entry.id,args.text,gameId,origin.bookId);
   if(existing&&take?.voice){
    db.prepare("UPDATE examples SET original=json_set(original,'$.voice',json(?)) WHERE id=? AND json_valid(original)")
     .run(JSON.stringify(take.voice),existing.id);
   }
   if(args?.text&&!existing){
    db.prepare('INSERT INTO examples(word_id,game_id,text,translation,highlight_start,highlight_end,created_at,original) VALUES(?,?,?,?,?,?,?,?)')
     .run(entry.id,gameId,args.text,args.translation||'',args.start||0,args.end||0,Math.floor(Date.now()/1000),
      JSON.stringify({...origin,...(take?.voice&&{voice:take.voice}),translationSource:args.translationSource||(args.translation?'machine':''),readAt:Math.floor(Date.now()/1000)}));
   }
   require('./anki-sync.cjs').link(db,Number(entry.id),Number(noteId));
   if(args?.text)try{kept=sentences.save(db,{...origin,gameId,studyLanguage:entry.studyLanguage,text:args.text,translation:args.translation||'',source:'auto'});}catch{}
   db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}finally{db.close();}
  if(kept?.id&&!origin.bookId){
   if(!event||require('./line-voice.cjs').active(this,event))require('./sentence-scenes.cjs').attach(this,kept.id);
   require('./saved-line-voice.cjs').attach({root:this.root,reader:this,event,take},kept.id,args.text);
  }
  if(kept?.created)this.runtime.emit?.('reader-event',{type:'sentence-saved'});
  return {sentenceSaved:!!kept?.created};
 }
 /* 2026-12-15 (owner: the Alt+T header showed 「CLANNAD HD 4月14日(月)」, the window title with the game's own date): the header names the
    bound work by its library title, the name the library cards show (core/library-title.cjs owns it); '' when the program has
    no library row, and the page keeps the window title (gal.js paintBoundWindow). Sent again when the page asks for its profile. */
 sendWorkTitle(title=this.workTitle){this.workTitle=String(title||'').trim().slice(0,240);this.gal?.styleSync?.setWorkName?.(this.workTitle);this.emit('reader-event',{type:'call',method:'galWorkTitle',args:[this.workTitle]});}
 /* the library row of the program now bound: its id, names, game profile, text source, work prompt (called again when an
    emulator switches games, services/emulator-games.cjs) */
 /* 2026-12-12 unified level (services/xp.cjs): checked at most once a minute while lines come in, off the line's own path; a rise shows the overlay's corner note (xp-note.js) unless reader|xp_level_note is off. The first check only takes the baseline. */
 xpCheck(now=Date.now()){if(!this.root||now-(this.xpAt||0)<60000)return;this.xpAt=now;setImmediate(()=>{try{const db=openStore(this.root);let s;try{s=require('./xp.cjs').state(db,this.root,{now});}finally{db.close();}const before=this.xpLevel;this.xpLevel=s.level;if(before==null||s.level<=before||!this.active())return;const prefs={...require('./settings.cjs').nativeDefaults,...readJSON(path.join(this.folder,'native-preferences.json'))};if(prefs.xp_level_note===false)return;this.emit('reader-event',{type:'call',method:'xpMoment',args:[{level:s.level,classUp:!!s.locked&&before<s.level}]});}catch{}});}
 xpReveal(){if(!this.root)return;const now=Date.now();if(now-(this.xpRevealAt||0)<1500)return;this.xpRevealAt=now;try{const db=openStore(this.root);try{require('./xp.cjs').award(db,this.root,'reveal',{gameId:this.gameId},now);}finally{db.close();}}catch{}this.xpAt=0;this.xpCheck(now);}
 /* the library title of the program a 'bound' message names, resolved the way the bound handler above resolves it (exe of the
    process → launch path → owner test source → activeGameForProgram); '' for a game not in the library. Alt+M names the game by it
    (services/bind-hotkey.cjs follow): the window title of a non-Unicode game can be mojibake. */
 async libraryTitle(message){
  const pid=message?.gameProcessId,birth=String(message?.gameStarted||'');let exe='';
  try{if(pid)exe=await require('../core/game-fonts.cjs').exePath(pid)||'';}catch{}
  try{exe=require('./launch-path.cjs').canonical(exe||String(message?.gameExecutable||''),{root:this.root,pid,birth});exe=require('../core/owner-tests.cjs').sourceFor(this.root,exe,{pid,birth})||exe;}catch{}
  if(!exe)return '';const db=openStore(this.root);try{return String(require('./library.cjs').activeGameForProgram(db,exe)?.title||'');}catch{return '';}finally{db.close();}
 }
 bindLibraryGame(exe,pid){const db=openStore(this.root);try{const game=require('./library.cjs').activeGameForProgram(db,exe);this.gameId=game?.id||null;this.bindNames(game);this.sendWorkTitle(game?.title||'');/* Yui: a library game bound now; it counts as "no text" when it closes a minute or more later without one line */try{if(game?.id&&this.yuiBound?.id!==game.id)this.yuiBound={id:game.id,at:Date.now(),text:false,title:String(game.title||''),engine:String(JSON.parse(game.library||'{}').engine||'')};}catch{}this.applyGameProfile(exe,game);
  if(study.choice(this))this.refreshTextSource({force:false,exe:this.scriptExecutable(exe),pid});
  if(this.studyDeferred){const first=this.studyDeferred;this.studyDeferred=null;if(this.gameId)study.present(this,first,study.choice(this));else this.emit('reader-event',first);}
  this.findTextSource(this.gameId);this.sharedImport(game);/* E596 opt-in runtime harvest (does nothing unless allowed and needed) */if(game?.id)try{require('./runtime-harvest.cjs').onGameBound(this.root,{gameId:game.id,executable:exe,pid},{emit:(e,d)=>this.emit(e,d)});}catch{}this.setWorkPrompt(game?.id|| (exe?'exe-'+require('node:crypto').createHash('sha256').update(exe.toLowerCase()).digest('hex'):''));/* 2026-11-29 the game profile, built in the background (services/game-memory-job.cjs) */try{require('./game-memory-job.cjs').schedule(this,{key:this.workKey,exe,game});}catch{}for(const line of this.pendingLines||[])this.stats.line({...line,gameId:this.gameId});this.pendingLines=null;this.emit('reader-event',{type:'activeGame',legacyId:game?.legacy_id??null});}finally{db.close();}}
 /* 2026-12-08 an emulator (yuzu and its forks) runs many games: its window title names the one loaded; that game is its own
    library row and the reading goes to it */
 followEmulator(exe,pid,birth){const E=require('./emulator-games.cjs');this.emulatorWatch?.();this.emulatorWatch=null;if(!E.emulatorOf(exe))return;
  const alive=()=>this.active()&&this.gamePid===pid&&this.gameBirth===birth;
  this.emulatorWatch=E.watch({exe,pid,alive,onGame:identity=>{let entry=null;if(identity){const db=openStore(this.root);try{entry=E.ensureEntry(db,exe,identity);}finally{db.close();}}
   if(entry?.added){this.runtime.metadata?.().enqueue([entry.row.id]);this.emit('reader-event',{type:'libraryChanged'});}
   /* another game: none of the last one's lines, translation context or work notes carry over (as on a process change) */
   this.stats.reset();this.translation?.clearContext();this.pendingLines=null;this.bindLibraryGame(exe,pid);
   try{logSink.append(path.join(this.root,'logs','game-launch.log'),JSON.stringify({at:new Date().toISOString(),gameId:this.gameId,stage:'emulator-game',emulator:E.emulatorOf(exe),titleId:identity?.titleId||'',file:!!identity?.file,added:!!entry?.added})+'\n');}catch{}}});}
 stop(){
  try{require('./game-memory-job.cjs').cancel(this);}catch{}
  try{require('../core/owner-tests.cjs').revokeFor(this.root);}catch{}
  if(this.stopping)return this.stopping;
  Reader.prototype.clearGameVisuals.call(this);this.visualIdentity='';
  this.closed=true;++this.latest;++this.lookup;this.pageScope='';this.gamePid=null;this.hotkeyBind=null;clearInterval(this.tick);clearTimeout(this.hideTimer);clearTimeout(this.lineWaitTimer);
  // Keep failed teardown resources out of the live reader, but reachable for another stop.
  const gal=this.gal||this.stoppingGal,child=gal?.process;this.stoppingGal=gal;this.gal=null;this.windowFault=null;
  const stops=[()=>this.translation?.clearContext?.(),()=>this.retryQueue?.clear(),()=>this.stats.reset(),()=>gal?.send?.({type:'unbind'}),()=>gal?.stop(),()=>require('../core/owned-exit.cjs').trackStop(this,child)];
  const result=Promise.allSettled(stops.map(async stop=>stop())).then(results=>{const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;this.stoppingGal=null;this.stopError=null;this.stopFailed=false;});
  this.stopping=result;result.then(()=>{if(this.stopping===result)this.stopping=null;},error=>{this.stopError=error;this.stopFailed=true;if(this.stopping===result)this.stopping=null;});return result;
 }
}
module.exports={Reader,notJapanese};
