'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const cardinalTape=require('./cardinal/tape.cjs');

const { clean: cleanGal } = require('./game-style.js');
const { HookNative } = require('./hook-native.cjs');
const {HookControl}=require('./hook-control.cjs');
const {GameStyleSync}=require('./game-style-sync.cjs');const {GameRuby}=require('./game-ruby.cjs');
const windowFailed=state=>['READER_NATIVE_EXITED','OTHER'].includes(state?.error);
// The window is let go, being replaced or lost, so its lines may not be shown.
// bound=false alone is not that: the game's first line can precede the bind.
const withholdsLines=g=>!!(g.rebinding||g.unbinding||g.retiredWindow)&&!g.state.bound||windowFailed(g.state);
const retiredOwner=(owner,pid,started)=>owner&&Number(pid)===owner.pid&&(!started||String(started)===owner.started);
const MAX_WINDOW_POLLS=13,WINDOW_POLL_MS=1500,FIRST_WINDOW_POLL_MS=800;
const LINE_LOOKS=30;/* sceneLineRead: 3 s */
const PAGE_LOOK=17,PAGE_LOOKS=45;/* sceneLineRead: the engine has had its 1.6 s; the probe's three pictures take 1.7 s more */
class GalNative {
  /* #1267 the art scan's count from its status line (PageLocator 「art scan 3/0 本作品は…」): [groups, foreign], null when the scan
     went on or off (count unknown), undefined for any other status */
  static artScanCount(status){const t=String(status||''),c=/^art scan (\d+)\/(\d+)(?:\s|$)/.exec(t);return c?[+c[1],+c[2]]:/^art scan (on|off)$/.test(t)?null:undefined;}
  // layout: { native, config, hook, ... } from layout.cjs
  constructor(layout, overlayPid, onEvent, spawnNative = spawn) {
    this.layout = layout; this.folder = layout.config; this.onEvent = onEvent; this.state = { bound: false }; this.lastFrameId = 0;
    this.gameRuby=new GameRuby(layout.config);
    this.styleSync=new GameStyleSync(layout,m=>{if(m.gameStyleState==='profile'&&m.gameStyleKey&&m.gameStyleEffectivePrefs){this.previewPreferences=null;
      if(m.gameStyleSavedAt&&this.preferences.hookFast!==false&&!(this.controller?.styleCalibration&&this.controller.styleManual)){
        if(this.controller?.styleCalibration)this.controller.finishStyleSync(false,true);
        this.hooks.preflight=false;
      }
      this.save({...this.preferences,...require('./game-profile.js').followFont(m.gameStyleEffectivePrefs)});}this.onEvent(m);if(m.gameStyleState==='measured')this.controller?.finishStyleSync(true);else if(['unavailable','timeout','unmatched'].includes(m.gameStyleState))this.controller?.finishStyleSync(false);});this.styleSync.overlayPid=overlayPid;this.styleSync.trace=m=>this.hooks.trace(m);
    this.styleSync.onInlineBackground=text=>{
      const line=this.hooks?.state;
      if(!line?.hookSourceColors?.length||text&&text!==line.hookSource||line.hookSequence!==this.state.hookSequence)return;
      const colors=this.styleSync.inlineColors(line.hookSourceColors,line.hookSource);
      if(JSON.stringify(colors)===JSON.stringify(this.state.hookSourceColors))return;
      this.state.hookSourceColors=colors;
      this.onEvent({type:'hook',hookColorSequence:line.hookSequence,hookSourceColors:colors});
    };
    this.preferences = this.read();this.state.hookProfile=this.preferences.hookProfile;
    this.hooks=new HookNative(layout,message=>this.hookEvent(message));/* Text architecture ②: setting textRenderer=compositor draws the game's text in a captured frame (core/compositor-host.cjs) */this.compositor=new(require('./compositor-host.cjs').CompositorHost)({root:require('node:path').dirname(layout.native||''),onEvent:m=>{if(m?.type==='compositorState'&&m.state==='gameClosed'){this.rebindProcess(true);return;}if(m?.type==='compositorConv'){this.hooks.send?.({type:'glyphConv',ok:m.ok===true});this.hooks.trace?.('conv source '+(m.ok?'confirmed':'rejected')+' by the compositor');return;}this.onEvent(m);}});/* overlay placement (2026-11-14): the reader draws the text at the sources' character boxes */this.placement=new(require('./overlay-placement.cjs').OverlayPlacement)({hidden:l=>{if(this.hooks){this.hooks.onHiddenChoices??=items=>this.placement?.hiddenChoices?.(items);this.hooks.placedHidden?.(l.text,l);}},placed:()=>{this.hooks?.linePlaced?.();this.linePutBack();},typedWhole:text=>this.hooks?.typedWhole?.(text)||null,replaced:text=>this.hooks?.originalReplaced?.(text)===true,blanking:()=>this.hooks?.glyphBlanking?.()===true,kept:()=>this.hooks?.gameKeepsText===true,skipping:()=>this.hooks?.drawSkipping?.()===true,dim:()=>this.hooks?require('./glyph-look.cjs').earlier(this.hooks):0,picture:()=>this.rawFrame(undefined,true),root:require('node:path').dirname(layout.native||''),trace:t=>this.hooks?.trace?.(t),send:m=>{/* names and choices are drawn by the overlay too: glyph-dots extra lines (blank + boxes) while placement is on */if(m.type==='textPlaceMode'&&!m.on)this.locateHost?.stop();if(m.type==='textPlaceMode')try{this.hooks.setGlyphExtras?.(m.on?{names:true}:{names:false,choices:[]});}catch{}if(m.type==='placeChoiceBoxes'){if(m.items.length)this.hooks.choiceBoxes?.(m);else if(!this.hooks.state.hookChoices?.scriptGroup)this.hooks.notify?.({hookChoices:null});return;}this.onEvent(m);}});/* GetGlyphOutline engines: their text position learned from glyph-dots' locating marks (core/glyph-locate-host.cjs) */{const {GlyphLocateHost}=require('./glyph-locate-host.cjs');let exePid=0,exe='';this.locateHost=new GlyphLocateHost({root:require('node:path').dirname(layout.native||''),hooks:this.hooks,frame:()=>this.rawFrame(),trace:t=>this.hooks.trace?.(t),exe:()=>{const pid=Number(this.state.gameProcessId)||0;if(pid!==exePid){exePid=pid;exe='';if(pid)require('./game-fonts.cjs').exePath(pid).then(p=>{if(exePid===pid)exe=String(p||'');}).catch(()=>{});}return exe;}});this.placement.locator=(t,n)=>this.locateHost.layout(t,n);}this.hooks.captureBurst=active=>this.visualEvent({hookSourcePreview:active});this.hooks.ownTextFn=()=>!!this.placement?.wanted(this.preferences);this.hooks.compositedFn=()=>!!this.compositor?.wanted(this.preferences);this.hooks.choiceReaderAllowed=()=>this.state.bound&&this.preferences?.choiceOverlay!==false&&!this.compositor?.cc;
    this.hooks.menuVisibility=open=>{
      this.visualEvent({naninovelMenuOpen:open});
      this.send({type:'menuVisibility',open});
      this.onEvent({type:'artText',menuOpen:open});
    };
    const {menuFields}=require('./menu-paragraphs.cjs');
    this.hooks.showMenuGeometry=(slot,text,geometry)=>this.send({type:'menuGeometry',slot,text,...geometry,...menuFields(this.hooks,slot,text)});
    this.hooks.locateMenu=(slot,text,column)=>this.send({type:'menuLocate',slot,text,column,...menuFields(this.hooks,slot,text)});
    /* options that are pictures (core/engine-text-rows.cjs): their words are read off the places the engine said */
    this.hooks.readChoicePictures=(boxes,[cw,ch])=>{
      if(!this.state.bound||this.preferences?.choiceOverlay===false)return;
      this.visualEvent({choiceGroup:true});
      this.send({type:'visualPage',settled:true});
      this.send({type:'choicePictures',boxes,cw,ch});
    };
    /* options nobody named are looked for on the game's picture (core/choice-look.cjs) */
    this.hooks.lookChoices=(bottom,line,emptied,id)=>{
      if(!this.state.bound||this.preferences?.choiceOverlay===false)return;
      if(emptied){this.visualEvent({choiceGroup:true});this.send({type:'visualPage',settled:true});}
      this.send({type:'choiceLook',bottom:Math.round(bottom*1000)/1000,line,id});
    };
    this.hooks.pageTurnedTo=text=>this.placement?.turnedTo?.(text)===true;
    this.hooks.linePlacesTold=()=>this.placement?.left?.at.length>0;
    this.hooks.locateChoices=(options,scriptGroup)=>{
      const identity=JSON.stringify(options);
      if(identity!==this.captureChoices){
        this.captureChoices=identity;
        this.visualEvent({choiceGroup:true});
        this.send({type:'visualPage',settled:true});
      }
      if(scriptGroup){
      clearTimeout(this.choiceWait);
      // Keep the game's actionable glyphs intact while the reader obtains their coordinates.
      if(this.placement?.on&&this.hooks.choiceReaderAllowed())this.hooks.setGlyphExtras({names:true,choices:[]});
      this.locateChoicesOcr(options);return;
    }/* placement: the options are pushed to MeguLitFont as extra lines (blank + boxes); their boxes replace the OCR locate (OCR would find blank buttons). Engines that never report option boxes fall back to the locate after 600 ms */if(this.placement?.on&&typeof this.hooks.setGlyphExtras==='function'){try{this.hooks.setGlyphExtras({names:true,choices:options});}catch{}if(!options.length)return;clearTimeout(this.choiceWait);this.choiceWait=setTimeout(()=>{if(!this.placement?.choicesPlaced)this.locateChoicesOcr(options);},require('./engine-body.cjs').asked(this.hooks.profile)?50:600);this.choiceWait.unref?.();return;}this.locateChoicesOcr(options);};this.locateChoicesOcr=options=>{this.compositor?.choices(options);/* the compositor owns the game's text: no overlay menu */if(this.compositor?.cc)return;if(this.state.bound&&this.preferences?.choiceOverlay!==false)this.send({type:'choiceLocate',options,...(this.hooks.profile?.choice?.ocrLoose===true?{loose:true}:{}),...((require('./engine-body.cjs').asked(this.hooks.profile)||this.hooks.profile?.choice?.afterClear===true/* asked as soon as the page is cleared: they may still be fading in */)&&{quick:true})});else this.hooks.trace?.('choice locate skipped: '+(this.state.bound?'turned off':'reader not bound'));};this.hooks.locate=text=>{if(this.state.bound&&this.preferences?.pageLocate!==false)this.send({type:'pageLocate',text});};this.hooks.layoutRead=(text,hidden)=>{if(this.state.bound)this.send(text?{type:'layoutCalibrate',on:true,text,...(hidden&&{hidden:true})}:{type:'layoutCalibrate',on:false});};this.hooks.lookRead=request=>{if(this.state.bound)this.send({type:'glyphLook',...request});};this.hooks.lookAside=on=>this.onEvent({type:'textPlace',aside:on===true});this.hooks.lookKept=()=>this.onEvent({type:'lookKept'});this.hooks.earlierRow=()=>this.placement?.earlierRow?.()||null;this.hooks.artLocate=text=>{/* 2026-11-15 (user: 「ocr遮挡给我关了」) art text (OCR-located translations drawn over the picture) only when switched on */if(this.state.bound&&this.preferences?.artText===true)this.send({type:'pageLocate',text,art:true});};this.controller=new HookControl(this);this.hooks.onRemembered=()=>this.controller.remembered();this.hooks.onGpuKnown=()=>this.controller.gpuKnown();this.controller.plan=this.preferences.hookProfile;this.controller.running=this.preferences.hookProfile!=='off';this.hooks.preflight=!['read','off'].includes(this.preferences.hookProfile)&&(this.preferences.hookFast===false||this.preferences.autoGameStyle!==false);
    /* with the automatic start a stored 'off' is not this game's (core/original-shown.cjs): the work's own entry says so when its window is bound (startHide) */
    if(this.preferences.hookAutoStart)this.preferences={...this.preferences,hookHide:true};
    if(this.preferences.hookAutoStart){this.preferences={...this.preferences,hookProfile:this.preferences.hookProfile==='off'?'read':this.preferences.hookProfile};this.controller.plan=this.preferences.hookProfile;this.controller.running=true;}
    Object.assign(this.state,this.hookPrefs());
    // Start every launch in the normal (home) interface; Alt+M switches to the translation window.
    if(this.preferences.interfaceMode!=='normal'){this.preferences={...this.preferences,interfaceMode:'normal'};try{require('./json-file.cjs').keepUnreadable(path.join(this.folder,'gal-preferences.json'));fs.writeFileSync(path.join(this.folder,'gal-preferences.json'),JSON.stringify({...this.preferences,translationPrompt:undefined},null,2));}catch{}}
    let exe = path.join(layout.native, 'GalWindowBridge.exe');
    const pending=path.join(layout.native,'GalWindowBridge.updated.exe');
    if(fs.existsSync(pending)){try{fs.copyFileSync(pending,exe);fs.unlinkSync(pending);}catch{exe=pending;}}
    if (!fs.existsSync(exe)) { this.state.message = '窗口组件缺失，请完整解压新版启动包'; return; }
    this.windowRequest=0;
    /* the player's hotkeys (core/hotkeys.cjs) from the first moment, so a default key is never taken and given back */
    let hotkeyEnv='';try{hotkeyEnv=require('./hotkeys.cjs').nativeEnv(this.folder);}catch{}
    const env={...process.env,MEGULIT_HOTKEYS:hotkeyEnv};
    this.process = spawnNative(exe, [String(overlayPid),...(layout.overlayHwnd?[String(layout.overlayHwnd)]:[])], { cwd: layout.native, windowsHide: true, stdio: ['pipe','pipe','pipe'], env });
    const child=this.process;
    const lost=(code,signal)=>{
      if(this.stopped||this.process!==child)return;
      this.process=null;this.memoryTold(null);
      this.cancelRebind();
      this.hooks.trace?.('window bridge exit code='+code+' signal='+signal);
      this.notify({type:'error',bound:false,hotkey:undefined,error:'READER_NATIVE_EXITED'},true);
    };
    child.once('exit',lost);
    // An unhandled .NET exception is written to stderr; the exit code alone (0xE0434352) does not say which one it was.
    let lastWords='';child.stderr?.setEncoding('utf8').on('data',text=>{lastWords=(lastWords+text).slice(-2000);});child.stderr?.on('error',()=>{});
    child.once('close',()=>{if(lastWords.trim())this.hooks.trace?.('window bridge stderr: '+lastWords.replace(/\s+/g,' ').trim());});
    // Reader.attach reports spawn errors separately as a native launch failure.
    child.on('error',()=>this.notify({message:'窗口绑定组件无法启动，自动注音仍可使用'}));
    child.stdin.on('error', () => {});
    createInterface({ input: child.stdout }).on('line', line => {
      if(this.stopped||this.process!==child)return;
      let message;try{message=JSON.parse(line);}catch{return;}
      if(message?.type==='memory'){this.memoryTold(message.commitFreeMB);return;}/* about the computer, whatever the window */
      if(!message||!this.acceptWindowMessage(message))return;
      /* a program the one on record started (core/game-handoff.cjs): the game's settings are kept by the program on record */
      if(message.type==='bound'&&message.gameExecutable){const key=require('./game-handoff.cjs').recordHash(this.layout.root,message.gameExecutable);if(key)message.gameStyleKey=key;}
      /* Cardinal's tape: the session's bridge records, in memory, for the replay after the session (core/cardinal/tape.cjs) */
      cardinalTape.record('gwb',message);
      if(message.type==='dialogScene'&&message.visible===false)this.sceneTold=message.inputAt;
      if(this.staleScene(message)){if(this.openedScene(message))this.send({type:'dialogSceneLine'});/* the probe looks at the picture afresh, so a menu over it is still seen */return;}
      /* the picture changed after a click, text window and all (native/GameSceneProbe.cs): the next line, or the game's menu over this one.
         The engine knows; a line it has not taken off its page is covered */
      if(message.type==='scenePage'){const answer=this.scenePage(message);this.hooks.trace?.('scene page asked'+(message.over?' (a box)':'')+': '+(!answer?'nothing of the line':answer.type==='scenePage'?'over the line':'the next line'));if(answer)this.send(answer);return;}
      this.visualEvent(message);
      if(message.type==='sceneBack')return;
      if(message.type==='hookVisual'){this.controller.visual(message);return;}
      if(message.type==='readerPointer'||message.type==='firstGameFrame'||message.type==='hostFrame'||message.type==='gamePress'||message.type==='readerContext'||message.type==='layerState'||message.type==='layerRaise'){this.onEvent(message);return;}
      if(message.type==='clientShot'){const pending=this.mediaPending?.get('c'+message.id);if(pending){this.mediaPending.delete('c'+message.id);pending(message);}return;}
      if(message.type==='sceneShot'){const pending=this.mediaPending?.get('s'+message.id);if(pending){this.mediaPending.delete('s'+message.id);pending(message);}return;}
      if(message.type==='rawFrame'){const pending=this.mediaPending?.get('r'+message.id);if(pending){this.mediaPending.delete('r'+message.id);pending(message);}return;}if(message.type==='sceneFrame'||message.type==='sceneProbe'){const key=(message.type==='sceneFrame'?'f':'p')+message.id,pending=this.mediaPending?.get(key);if(pending){this.mediaPending.delete(key);pending(message);}return;}
      if(message.type==='mediaClip'){const pending=this.mediaPending?.get(String(message.id));if(pending){this.mediaPending.delete(String(message.id));pending(message);}return;}
      if (message.type === 'ready') { this.tellsMemory=message.memory===true;this.configureWindow(message); this.notify({ hotkey:message.hotkey, coverHotkey:message.coverHotkey, modeHotkey:message.modeHotkey, coverEnabled:message.coverEnabled, message:message.hotkey?'全局 Alt+T 已就绪，可选择并绑定游戏窗口':'全局 Alt+T 被占用，可在 ToMe 窗口内按 Alt+T' }); return; }
      if(['normal','translation'].includes(message.interfaceMode)){if(this.pending)this.pending.settings.interfaceMode=message.interfaceMode;this.save({...this.preferences,interfaceMode:message.interfaceMode},false);}
      if (message.type === 'bound' && message.processName) {this.artScanKey='';this.state={...this.state,...message}; /* 2026-11-19 the full program path is remembered with the name, so a game of another folder with the same program name (BGI.exe) is never auto-bound to this record; an old record learns its path at the first bind */const prev=this.pending?.settings||this.preferences;this.save({ ...prev, gameProcess: message.processName, gameExecutable: String(message.gameExecutable||(prev.gameProcess===message.processName?prev.gameExecutable||'':'')), bindEnabled: true }, false); this.pending=null; }
      if(message.type==='error')this.pending=null;
      /* 2026-12-06: the keys another program holds (RegisterHotKey failed), for the hotkeys panels (services/reader.cjs -> core/hotkeys.cjs) */if(message.type==='hotkeyTaken'){this.onEvent(message);return;}if(message.type==='hotkeyState'){/* E476: Alt+T taken back once another program let go */this.notify({hotkey:message.hotkey,coverHotkey:message.coverHotkey,modeHotkey:message.modeHotkey});this.onEvent(message);return;}
      if ((message.type === 'hotkey'||message.type==='bindHotkey')) { this.onEvent(message); return; }
      /* a bridge started before the reader window (services/reader.cjs standby): it asks for the window, then says it has it */
      if (message.type === 'overlayWanted' || message.type === 'overlay') { this.onEvent(message); return; }
      if (message.type === 'readerInput' && message.complete) this.hooks.movieInput?.();
      if (message.type === 'modeRequest' || message.type === 'backlogHotkey' || message.type === 'followHotkey' || message.type === 'typingEnded' || message.type === 'typingExclusive' || message.type === 'regionApplied' || message.type === 'regionShown' || message.type === 'readerInput') { this.onEvent(message); return; }
      if(message.type==='waitMarkerFrame'){this.onEvent(message);return;}
      if(message.type==='glassFrame'||message.type==='coverPlate'||message.type==='coverExclusive'){this.onEvent(message);return;}
      /* how the game paints its letters (core/glyph-look.cjs) */if(message.type==='glyphLook'){this.hooks.lookAnswer?.(message);return;}
      /* the font this PC has in place of the one the game asks for (core/engine-font.cjs) */if(message.type==='fontGiven'){this.onEvent(message);return;}
      /* calibrate, then hide: the rows of the line the game drew (core/layout-learn.cjs) */if(message.type==='layoutRows'){this.hooks.layoutRows?.(message);return;}
      if (message.type === 'maskFrame') { this.lastFrameId = message.id; this.onEvent(message); return; }
      // E306 OCR page locator (PageLocator.cs): sentence boxes go through the same page path as the native engines.
      if(message.type==='hookEngineLine'){this.hooks.pageLine?.(message);return;}
      if(message.type==='hookChoiceBoxes'&&message.pictures){require('./engine-text-rows.cjs').picturesRead(this.hooks,message);return;}
      if(message.type==='hookChoiceBoxes'){this.hooks.choiceBoxes?.(message);return;}
      if(message.type==='pageLocateStatus'){this.hooks.trace?.('ocr page '+message.status);const c=GalNative.artScanCount(message.status);if(c!==undefined)this.hooks.artScanCount?.(...(c||[null]));return;}
      if(message.type==='artScreen'){this.hooks.artScreen?.(message);return;}
      /* 2026-11-19 (素晴らしき日々: the opening quotes are pictures) what the art scan reads becomes a read-only line of the reader (hook-native ocrLine); drawing it over the picture stays with 文字图片翻译 (artText) */
      if(message.type==='artText'){this.pictureText(message);return;}
      if(message.type==='markerTarget'){this.hooks.markerTarget(message);this.onEvent({type:'markerDebug',markerDebug:message.active?`found at ${message.x},${message.y} ${message.width}x${message.height} in ${message.clientWidth}x${message.clientHeight}`:'not active'});return;}
      if (message.type === 'layout') { this.notify({ layout:message }); return; }
      /* 2026-11-27 the bridge writes its hints with Alt+H / Alt+M; the player may have chosen other keys (core/hotkeys.cjs) */
      if(typeof message.message==='string'&&/Alt\+[MTHL]/.test(message.message))try{message.message=require('./hotkeys.cjs').localize(this.folder,message.message);}catch{}
      this.notify(message);
    });
  }
  configureWindow(message){
    this.artScanKey='';
    this.onEvent(message);
    this.send({type:'configure',...this.preferences});
    try{this.send(require('./hotkeys.cjs').nativeCommand(this.folder));}catch{}
    this.send({type:'gameAudio',enabled:!!this.gameAudioWanted});
  }
  read() {
    try {
      const saved=require('./json-file.cjs').parse(fs.readFileSync(path.join(this.folder, 'gal-preferences.json'), 'utf8'));
      const prefs=cleanGal(saved);
      // Migrate the old session-only switch before this session can write the new schema.
      if(prefs.legacyTranslationBlur && !Object.hasOwn(saved,'translationBlurRadius')){
        const presets=require('./text-defaults.cjs');
        try{
          if(!Object.hasOwn(presets.read(this.folder),'translationBlur'))
            presets.write(this.folder,{translationBlur:true,legacyTranslationBlur:true});
        }catch{ /* Use the intact session even if its preset cannot be written. */ }
      }
      return prefs;
    } catch { return cleanGal(); }
  }
  hookPrefs(){return {hookAutoStart:this.preferences.hookAutoStart,hookHide:this.preferences.hookHide,hookFast:this.preferences.hookFast,ocrReadLines:this.preferences.ocrReadLines!==false};}
  // The UI's copy of these can be stale, so the backend value always wins unless own=true.
  /* 2026-11-21 text effects (ファタモルガーナの館): the game's text effect cannot be hidden line by line, so for this game the original stays
     and MeguLit shows the translation only. In memory only: the saved 隐藏游戏原文 is kept for every other game; the user's own
     switch of 隐藏游戏原文 ends it (切回隐藏) */
  /* 2026-11-21 layered game profile (core/profiles/index.cjs profileFor): the running game's frozen settings reach the hook
     kernel (hook-native this.profile, trace 'profile <gameKey> engine=.. layers=..'), the overlay placement and, through the
     hook state (gameProfile), the reader (bootstrap.js window.MeguLitProfile). services/reader.cjs calls this once the program
     and library row are known, and with profileFor({}) when the game closes. */
  setGameProfile(profile,input,run){if(!profile||typeof profile!=='object')return;this.profile=profile;if(this.placement)this.placement.profile=profile;if(this.styleSync)this.styleSync.gameProfile=profile;this.hooks?.setProfile?.(profile,input===undefined?null:input,run);if(profile.hide?.textEffectsRead===true&&!this.textEffectsHold)this.textEffects(true);}
  /* 2026-11-21 why: the self-check gate's reason (services/self-check-live.cjs), shown in Alt+T with 重新校准; '' = text effects */
  /* 2026-11-21 (owner): 读模式只由用户在设置 / Alt+T 里手动开关. No automatic path (the reader's or core's text-effects verdict,
     the self-check gate, a stored / shared / official calibration, a seed's mode=read or status=read, a cold-test verdict) changes
     the render mode any more: textEffects(true) only records the hint, logs it and asks Alt+T to show 「这部游戏可能有显示问题，可以
     手动切读模式」; textEffects(false) clears it. textEffectsHold stays null (no hookHide override). */
  textEffects(on,why=''){const was=this.readHint||null;if(on){if(was)return;this.readHint={why:String(why||''),at:Date.now()};try{this.hooks?.trace?.('read mode suggested, not switched'+(why?' ('+String(why).slice(0,80)+')':''));}catch{}}else{if(!was&&!this.textEffectsHold)return;this.readHint=null;if(this.textEffectsHold){const h=this.textEffectsHold.hookHide;this.textEffectsHold=null;this.preferences={...this.preferences,hookHide:h};this.controller.apply(true);}}this.notify({...this.hookPrefs(),textEffectsRead:false,readModeHint:!!on,readReason:on?String(why||''):''});}
  /* 2026-12-31 (#2893): 隐藏游戏原文 switched off by hand is kept for that work alone (GameStyleSync.originalShown). Every start of a game takes
     its own value before the hooks are configured, so the original neither goes and comes back nor stays in the next game.
     hidingRoute: the route to go back to when a game that hides follows one that does not */
  startHide(message){
    if(message.type!=='bound'||!message.gameStarted)return message;
    const key=String(message.gameStyleKey||'').toLowerCase(),run=String(message.gameProcessId||'')+'|'+message.gameStarted+'|'+key;
    if(run===this.hideRun)return message;
    this.hideRun=run;
    const shown=this.styleSync.originalShown(key);
    if(shown===!this.preferences.hookHide)return message;
    const hiding=p=>['embed','euphoria474'].includes(p),c=this.controller;let hookProfile=this.preferences.hookProfile;
    if(shown){if(hiding(hookProfile)){this.hidingRoute=hookProfile;hookProfile='read';}if(hiding(c.plan))c.plan='read';}
    else if(this.hidingRoute){hookProfile=this.hidingRoute;if(c.running)c.plan=hookProfile;this.hidingRoute='';}
    this.preferences={...this.preferences,hookHide:!shown,hookProfile};
    return {...message,...this.hookPrefs(),hookProfile};
  }
  setHookPrefs(v){if(typeof v?.hookHide==='boolean'){if(Number(this.state.gameProcessId)>0)this.styleSync.keepOriginal(!v.hookHide);if(v.hookHide)this.hidingRoute='';else if(['embed','euphoria474'].includes(this.controller.plan))this.hidingRoute=this.controller.plan;}if(this.textEffectsHold&&typeof v?.hookHide==='boolean'){this.textEffectsHold=null;this.notify({textEffectsRead:false});}const next={...this.preferences};for(const k of ['hookAutoStart','hookHide','hookFast','ocrReadLines'])if(typeof v?.[k]==='boolean')next[k]=v[k];if(next.hookAutoStart&&!this.preferences.hookAutoStart&&typeof v?.hookHide!=='boolean')next.hookHide=true;const hideChanged=next.hookHide!==this.preferences.hookHide,autoOn=next.hookAutoStart&&!this.preferences.hookAutoStart;/* the global switch, for those without the automatic start: set by hand with no game open; a stored off that did not count until now does not begin to */const globalHide=typeof v?.hookHide==='boolean'&&!(Number(this.state.gameProcessId)>0)?v.hookHide:this.preferences.hookAutoStart?true:undefined;this.save(next,true,true,globalHide);this.notify(this.hookPrefs());if(hideChanged||autoOn)this.controller.apply(true);}
  /* E337 (user 2026-11-10, 女装山脈: a stream decoded as garbage was picked, "文本流捕捉错了要加个手动刷新重新选取"): pick the
     stream whose sample reads as Japanese best, skipping the current one (and ones already skipped for this game run).
     onlyIfBad: called by 校准当前句; switches only when the current sample looks garbled. */
  static sampleScore(text){const s=String(text||'');if(!s.trim())return -1;const jp=(s.match(/[\u3040-\u30ff\u3400-\u9fff]/g)||[]).length,bad=(s.match(/[\uff61-\uff9f\u25a1\ufffd\ue000-\uf8ff]/g)||[]).length;return bad>=2&&bad>=jp*.15?-2:jp/Math.max(1,s.length)*Math.min(1,s.length/12)-bad*.2;}
  reselectStream(onlyIfBad=false){const threads=this.hooks?.state?.hookThreads||[],flow=this.hooks?.flowPage===true,score=t=>GalNative.sampleScore(t)+(flow&&!this.hooks.flowStory(t)?-5:0)+(require('./hook-native.cjs').HookNative.uiHelp(t)?-6:0)/* E350: a tooltip/menu-help stream is never picked, in any game *//* E349: on a flow page (WoH) a menu/hint stream is never the pick */,current=threads.find(t=>t.selected);
   if(flow&&onlyIfBad&&current&&!this.hooks.flowStory(current.sample)){this.hooks.flowStreamCheck(true);return {switched:true};}
   if(onlyIfBad&&(!current||score(current.sample)>-2))return {kept:true};
   const run=String(this.state?.gameProcessId||'')+'|'+String(this.state?.gameStarted||'');if(this.skippedRun!==run){this.skippedRun=run;this.skipped=new Set();}
   if(current)this.skipped.add(current.id);
   let next=threads.filter(t=>!this.skipped.has(t.id)&&t.sample&&score(t.sample)>-2).sort((a,b)=>score(b.sample)-score(a.sample))[0];
   if(!next&&!onlyIfBad){this.skipped=new Set(current?[current.id]:[]);next=threads.filter(t=>t.id!==current?.id&&t.sample&&!require('./hook-native.cjs').HookNative.uiHelp(t.sample)).sort((a,b)=>score(b.sample)-score(a.sample))[0];}
   if(!next){this.userStart('auto',false);return {restarted:true};}
   this.userStart('auto',false,next.id);return {selected:next.id,name:next.name};}
  userStart(profile,force,id){if(profile==='auto'){if(typeof id==='string'&&id.length<100)this.hooks.preferredThread=id;const c=this.controller;if(!this.preferences.hookHide){c.start('read');return;}if(['embed','euphoria474'].includes(c.plan))c.start('read');c.apply(true);return;}if(['embed','euphoria474'].includes(profile)||profile==='read'){const hide=profile!=='read';if(hide!==this.preferences.hookHide){this.preferences={...this.preferences,hookHide:hide};this.notify(this.hookPrefs());}}if(typeof id==='string'&&id.length<100)this.hooks.preferredThread=id;this.controller.start(profile,force);}
  save(value, configure = true, own = false, globalHide = undefined) { if(this.stopped)return;
    // The default (auto-bind off) is not an unbind. Only withdrawing an
    // existing binding or request invalidates its replies.
    if(configure&&!value?.bindEnabled&&(this.preferences?.bindEnabled||this.state?.bound||this.pending))this.disableBinding();
    // Library selection and re-enabling a disabled binding are fresh requests.
    // A settings refresh alone cannot revive a cancelled lookup.
    const enabledAgain=!this.preferences.bindEnabled||this.preferences.hookProfile==='off'&&value?.hookProfile!=='off';
    const resume=configure&&value?.bindEnabled&&(this.selecting||enabledAgain&&(this.unbinding||this.retiredWindow));
    if(configure)this.selecting=false;
    if(resume){
      this.unbinding=false;
      this.windowRequest++;
      if(this.retiredWindow)this.retiredWindow.resume=String(value.gameProcess).toLowerCase()===String(this.state.processName).toLowerCase();
      if(this.process&&windowFailed(this.state))this.state.error='';
    }
    if(!own&&this.preferences)value={...value,...this.hookPrefs()};/* 文字显示 (textRenderer) is app-wide: written by the settings page only, kept through the reader's own saves */if(value&&value.textRenderer===undefined){try{const cur=JSON.parse(fs.readFileSync(path.join(this.folder,'gal-preferences.json'),'utf8').replace(/^\uFEFF/,'')).textRenderer;if(cur)value={...value,textRenderer:cur};}catch{}}/* 名字牌也换成 MeguLit 的字 (hookHideNames) is app-wide and the settings page's only: a reader save keeps the stored value */if(value){let names=false;try{names=JSON.parse(fs.readFileSync(path.join(this.folder,'gal-preferences.json'),'utf8').replace(/^\uFEFF/,'')).hookHideNames===true;}catch{}value={...value,hookHideNames:names};}this.preferences = cleanGal(value);if(this.textEffectsHold)this.preferences={...this.preferences,hookHide:false};this.previewPreferences=null; const file=path.join(this.folder,'gal-preferences.json'),{translationPrompt,...global}=this.preferences;fs.writeFileSync(file+'.tmp',JSON.stringify(this.textEffectsHold?{...global,hookHide:this.textEffectsHold.hookHide}:this.fileHide(global,globalHide),null,2));require('./json-file.cjs').keepUnreadable(file);fs.renameSync(file+'.tmp',file); if(configure)this.send({type:'configure',...this.preferences,...(resume?{windowRequest:this.windowRequest}:{})});this.styleSync.configure(this.preferences,this.state);this.hooks.configure(this.preferences,this.state);this.compositor?.configure(this.preferences,this.state);this.placement?.configure(this.preferences,this.state); }
  /* the file holds the global switch, not the running work's own choice */
  fileHide(prefs,globalHide){
    const own=!prefs.hookHide&&this.styleSync.originalShown(),hookProfile=own&&this.hidingRoute||prefs.hookProfile;
    if(prefs.hookAutoStart)return {...prefs,hookHide:own||prefs.hookHide,hookProfile};
    return {...prefs,hookHide:globalHide??require('./original-shown.cjs').stored(this.folder).hookHide!==false,hookProfile};
  }
  /* what the picture says about the dialogue window, not taken: the engine says it itself (core/hook-native.cjs windowKnown; it knows its
     window, not a page the player opened over it, asked about or not: message.page), or an engine's own
     observer has a newer word (core/profiles/engines/nitroplus.cjs).
     2026-12-25 (a game's first line, cloud run): the scene faded in under a line that came after the click the picture is compared with. What
     changed since the click is that line's own scene, not a menu over it, so the picture is looked at afresh from here */
  openedScene(message){return message.type==='dialogScene'&&message.visible===false&&(this.hooks?.textBoxOpenedSince?.(message.inputAt)===true||(message.page===true?require('./engine-body.cjs').backSince(this.hooks,message.inputAt)===true||require('./engine-body.cjs').openedWith(this.hooks,message.inputAt)||require('./engine-log.cjs').closedBy(this.hooks,message.inputAt):this.lineSince(message.inputAt)));}
  /* the engine began the line after that click */
  lineSince(inputAt){const B=require('./engine-body.cjs');return B.standingSince(this.hooks,inputAt)===true||B.typingSince(this.hooks,inputAt)===true||this.hooks?.aliceSince?.(inputAt)===true;}
  /* a line was read (before: the one before it): the scene probe takes the picture as this line's own from here on.
     2026-12-26 (千恋＊万花（千恋万花）, live, one time in three): the settings page's sample text came before the probe had seen the page, so the page became the
     picture of the line and the way back was the change that took the line away. A text the engine has not put in its window, after one that it has, waits
     for the engine's word (it can come 1.6 s after the text). Without one it is a line drawn another way, unless the scene has gone by then.
     2026-12-31 (the same game, the first settings page of every session): the page took longer to load than the probe looks after a click, so nobody
     had said that the scene was gone. Where the game's script has the line before and no such text, the probe is asked to look again (dialogSceneLook) */
  sceneLineRead(text,before){
    clearTimeout(this.lineWait);const placed=t=>this.placement?.placedText?.(t)===true;
    if(!placed(before)||placed(text)){this.send({type:'dialogSceneLine'});return;}
    /* the line before it is in the script, which therefore is loaded, and this text is not */
    const of=t=>require('./page-line.cjs').scriptStatus(this.hooks,t),foreign=()=>of(before)==='exact'&&of(text)==='none';
    let looks=0,last=LINE_LOOKS;const look=()=>{
      if(this.stopped)return;
      const away=this.visualFlags?.dialogScene===true;
      if(placed(text)){this.send({type:'dialogSceneLine'});if(away)this.hooks?.emit?.({type:'dialogScene',visible:true,box:false,reason:'page typed'});return;}
      if(++looks===PAGE_LOOK&&!away&&foreign()){last=PAGE_LOOKS;this.send({type:'dialogSceneLook'});}
      if(looks<last){this.lineWait=setTimeout(look,100);this.lineWait.unref?.();}else if(!away)this.send({type:'dialogSceneLine'});
    };
    this.lineWait=setTimeout(look,100);this.lineWait.unref?.();
  }
  /* the engine's last line is still the one the changed scene came over, and the reader has it or gets it back with the scene (core/page-line.cjs) */
  sceneLineStands(){const line=this.sceneLine!=null&&this.placement?.standingLine?.();return !!line&&line.id===this.sceneLine&&(!!this.hooks?.pageTook||this.placement.placedText(this.hooks?.state?.hookSource));}
  /* 2027-01-01 (サクラノ詩（樱之诗）, the game started again and a save loaded from the title): the scene had changed on the way there, and the sentence the engine then laid
     out was one MeguLit had already had from the save page. The same text ended no hide, so the original was out, nothing was drawn, and the box stood empty until
     the next sentence. What counts is that the engine has laid it out on a new page since the scene went, not whether the text was there before */
  putSince(text){return !!this.placement?.putSince?.(text,this.sceneAwayAt)&&this.hooks?.pageCovers?.()!==true;}
  linePutBack(){const flags=this.visualFlags;if((flags?.dialogScene||flags?.dialogBox)&&this.putSince(this.hooks?.state?.hookSource))this.hooks.emit({type:'dialogScene',visible:true,box:false,reason:'page typed'});}
  lineOnPage(){return require('./engine-body.cjs').standing(this.hooks)||this.placement?.lineOnPage?.()===true;}
  /* the answer to the probe's question about a click: a line put on its page after it is what changed the picture (openedScene) */
  scenePage(message){if(this.lineSince(message.inputAt))return {type:'dialogSceneLine'};/* a small box the game put into its picture: only where the text is */if(message.over&&(this.placement?.textUnder?.(message.over)!==true||this.optionsIn(message.over,message.inputAt)))return null;
    if(this.lineOnPage())return {type:'scenePage',inputAt:message.inputAt};
    /* 2026-12-25 (YU-RIS): an engine that places its lines and never says that one left. The line it placed last stands until the next one */
    const placed=this.placement?.placedAlone?.();return !placed?null:placed>=message.inputAt?{type:'dialogSceneLine'}:{type:'scenePage',inputAt:message.inputAt};}
  /* the small box is the options that click brought (or nobody knows where those are): they stand beside the line, no page over it */
  optionsIn(over,inputAt){const c=this.hooks?.state?.hookChoices,w=c?.sw||this.placement?.client?.[0],h=c?.sh||this.placement?.client?.[1];
    return !!c?.items?.length&&!(c.at<inputAt)&&c.items.some(i=>!(i.x1>i.x0&&i.y1>i.y0&&w>0&&h>0)||i.x0<(over[0]+over[2])*w&&i.x1>over[0]*w&&i.y0<(over[1]+over[3])*h&&i.y1>over[1]*h);}
  staleScene(message){return message.type==='dialogScene'&&(this.hooks?.windowKnown===true&&message.page!==true||message.visible===false&&message.box===true&&message.page!==true&&this.hooks?.textBoxKnown===true||this.openedScene(message)||this.backlogObserver?.staleScene?.(message)===true);}
  preview(value) { if(this.stopped)return; /* 2026-11-16 Alt+T (user video, 死に逝く君、館に芽吹く憎悪): the route (hookProfile) belongs to HookControl; a page snapshot taken before the embed was restored sent 'read' back and switched embedding off */this.previewPreferences=cleanGal({...value,...this.hookPrefs(),hookProfile:this.preferences.hookProfile,hookHideNames:this.preferences.hookHideNames===true});this.send({type:'configure',...this.previewPreferences});this.hooks.configure(this.previewPreferences,this.state);this.compositor?.configure(this.previewPreferences,this.state);this.placement?.configure(this.previewPreferences,this.state);this.styleSync.configure(this.previewPreferences,this.state); }
  /* the Alt+T menu closed: its unsaved values are dropped, the saved preferences (the host's own state) apply again */
  endPreview() { if(this.stopped)return; if(!this.previewPreferences)return;this.previewPreferences=null;this.send({type:'configure',...this.preferences});this.hooks.configure(this.preferences,this.state);this.compositor?.configure(this.preferences,this.state);this.placement?.configure(this.preferences,this.state);this.styleSync.configure(this.preferences,this.state); }
  bind(hwnd, settings) {
    if(this.stopped)return;
    this.pending={hwnd:String(hwnd),settings:cleanGal({...settings,...this.hookPrefs(),hookProfile:this.preferences.hookProfile})};
    this.send({type:'bind',hwnd,settings:this.pending.settings});
  }
  disableBinding(){
    this.cancelRebind(true);
    if(this.state?.bound&&this.state.gameProcessId)this.retiredWindow={pid:Number(this.state.gameProcessId),started:String(this.state.gameStarted||'')};
    this.selecting=false;
    this.unbinding=true;
    this.pending=null;
  }
  send(message) { if(this.stopped&&message?.type!=='quit')return;
    /* which page of the game was known here when the line was told of: the two can cross (native/GameSceneProbe.cs Crossed) */
    if(message?.type==='dialogSceneLine'&&this.sceneTold)message={...message,scene:this.sceneTold};
    const type=message?.type,job=this.rebinding;
    if(type==='quit'||type==='unbind')this.disableBinding();
    // The bridge keeps watching the selected game in both display modes.
    else if((type==='toggleMode'||type==='toggleCover')&&job)this.stopWindowPoll();
    else if(['expectExecutable','bind'].includes(type)||
            type==='configure'&&this.preferences.hookProfile==='off'){
      if(job)this.cancelRebind(true);
      if(type==='bind'||type==='expectExecutable'){
        this.selecting=type==='expectExecutable'&&!!(this.unbinding||this.retiredWindow);
        this.unbinding=false;
        if(type==='bind')this.retiredWindow=null;else this.pending=null;
        if(this.process&&windowFailed(this.state))this.state.error='';
      }
    }
    if(type==='bindProcess'&&(this.unbinding||!this.retiredWindow?.resume&&retiredOwner(this.retiredWindow,message.pid,message.started)))return;
    if(type==='bindProcess'&&job){
      if(Number(message.pid)!==job.pid||message.started&&String(message.started)!==job.started)this.cancelRebind(true);
      else if(!message.started)return;
    }
    if(message?.type==='configure')message=require('./scan-area.cjs').apply(message,this.hooks?.flowPage||undefined,this.state?.processName); if (this.process?.stdin.writable) this.process.stdin.write(JSON.stringify(message)+'\n'); }
  scriptReplacement() {
    return this.state?.bound && this.preferences.hookHide !== false &&
      this.controller?.plan !== 'off' && !(this.controller?.styleCalibration && this.controller.styleManual);
  }
  // A whitespace-only source is the embed's own replacement read back on a redraw (BGI writes spaces), never a line:
  // passing it on blanks the Japanese while the previous translation stays. '' keeps its meaning (text cleared).
  namedArt(message){
    if(this.scriptArtPid&&this.scriptArtPid===this.state.gameProcessId)return;
    this.hooks.trace?.('named art '+(message.visible?message.image:'cleared'));
    this.onEvent(message);
  }
  /* text the picture scan or an engine read off the game's screen (type artText) */
  pictureText(message){
    if(!this.state.gameProcessId)return;
    if(message.source==='image'){
      this.namedArt(message);
      return;
    }
    if(message.source==='engine'&&message.role==='menu'){this.onEvent(message);return;}
    if(this.hooks.sayaOcrGroup(message))return;
    /* the dialogue the game draws itself while its places are read off the picture (core/layout-learn.cjs): nothing of MeguLit's over it, a translation neither */
    if(message.source==='ocr'&&message.visible===true&&this.hooks.gameDrawsText?.(message.text)){this.onEvent({type:'artText',source:'ocr',id:message.id,visible:false});return;}
    if(this.preferences?.artText===true&&message.once!==true){
      const preset=require('./art-filter.cjs').presetArt(message,this.hooks.profile?.draw);
      if(preset){this.onEvent(preset);return;}
    }
    if(this.preferences?.artText===true&&message.once!==true)this.onEvent(message);
    this.hooks.ocrLine(message);
  }
  hookEvent(message){if(this.stopped)return;
    if(withholdsLines(this)&&message.hookSource!==null)return;
    if(message.hookSource===null&&message.hookActive===false&&(message.hookRecovering||message.hookGaveUp)){
      clearTimeout(this.choiceWait);this.captureChoices=null;
      if(this.visualFlags)this.visualFlags.skip=false;
      if(this.placement?.on){
        this.placement.stop();
        this.placement.configure(this.previewPreferences||this.preferences,this.state);
      }
    }
    if(message.type==='hookArtScene'){
      const pages=this.hooks.profile?.draw?.artPages;
      if(!pages?.length||!this.state.gameProcessId)return;
      this.scriptArtPid=this.state.gameProcessId;
      const asset=message.image.toLowerCase().replace(/(?:_j)?(?:\.png)?$/,'');
      const page=pages.find(p=>p.scene===asset||p.name.replace(/_j\.png$/,'')===asset);
      this.onEvent({type:'artText',source:'image',id:'seed-picture',visible:!!page,image:page?.name||null});
      return;
    }
    this.visualEvent?.(message);if(message.gameProfile&&typeof message.gameProfile==='object'&&message.gameProfile!==this.profile){this.profile=message.gameProfile;if(this.placement)this.placement.profile=message.gameProfile;}if(message.type==='hookTextPos'){if(message.color||message.style)this.styleSync?.evidence();this.placement?.hook(message);}if(message.type==='hookCharRects'&&message.color)this.styleSync?.evidence(); /* the engine side read its own glyph pixels: the window sampler stays off */if(message.type==='hookGpuPage'){this.placement?.page(message,{replaced:this.hooks?.originalReplaced?.()===true});return;}if(message.type==='hookOptionRow'||message.type==='hookButtons'||message.type==='hookWindowShut'){this.placement?.hook(message);return;}if(message.type==='hookGlyphExtra')this.placement?.extras(this.hooks.state?.hookGlyphExtras);if(message.type==='hookGlyphDots'||message.type==='hookCharRects'||message.type==='hookTextMarks'){this.compositor?.hook(message,this.hooks.state?.hookGlyphDots);this.placement?.hook(message);if(message.type==='hookGlyphDots'){if(this.placement?.on)this.locateHost?.onTable(this.hooks.state?.hookGlyphDots);this.placement?.glyph(this.hooks.state?.hookGlyphDots,this.hooks.sadisticPage && this.scriptReplacement() ? this.hooks.sadisticPage : null);}};if (this.hooks.sadisticPage && typeof message.hookSource === 'string') {
      if (message.hookSource && this.scriptReplacement()) {
        this.placement?.scriptRow(message.hookSource, this.hooks.sadisticPage,
          message.hookSequence, confirm => this.scriptReplacement() ? this.rawFrame(confirm) : null);
      } else this.placement?.endScriptRow();
    }
    if(typeof message.hookSource==='string'&&message.hookSource&&!message.hookSource.trim()){message={...message};delete message.hookSource;}if(message.type==='lineStyleSample'){this.styleSync?.evidence();this.onEvent(message);return;}if(message.type==='hookTextEffects'){/* core's count of lines the text effect broke (hook-native textEffectsJudge): read mode as galTextEffects */this.onEvent(message);return;}if(message.type==='hookTextPos'||message.type==='hookPageLine'||message.type==='hookPage'||message.type==='hookDialog'||message.type==='hookFont'||message.type==='hookGameUi'||message.type==='hookDrawUi'||message.type==='artText'||message.type==='hookPatchTranslation'){this.onEvent(message);return;}if(message.hookActive===false){message={...message,hookVisualVerified:false,hookCheckState:this.controller?.running?'waiting':'stopped'};this.send({type:'hookVerifyCancel'});}
    if(message.hookSourceColors?.length)message={...message,hookSourceColors:this.styleSync.inlineColors(message.hookSourceColors,message.hookSource)};
    // Tag each live line read/unread (shown before in this game) so the reader can use the game's read-text colour.
    if(message.hookActive!==false&&typeof message.hookSource==='string'&&message.hookSource.trim()&&message.hookSourceOrigin!=='history'){const read=this.styleSync.readLine(message.hookSource);if(typeof message.hookSourceRead==='boolean')message={...message,hookSourceReadOrigin:'engine'};else if(typeof read==='boolean')message={...message,hookSourceRead:false,hookSourceReadOrigin:read?'megulit-history-ignored':'megulit-history'};} /* E407: MeguLit's own cross-run history is not the game's read flag (user: new game, unread lines in the read colour); only an engine-reported flag paints read, unknown = unread */
    // The game's own ruby readings, remembered per work: the page uses them for furigana and speech.
    if(typeof message.hookSource==='string'&&message.hookSource.trim()){const key=this.styleSync?.profileKey;if(this.gameRuby)message={...message,hookRubyDict:Array.isArray(message.hookSourceRuby)&&message.hookSourceRuby.length?this.gameRuby.learn(key,message.hookSourceRuby):this.gameRuby.dict(key)};}
    this.state={...this.state,...message};if(this.controller?.styleCalibration&&this.controller.styleIdentity!==String(this.state.gameProcessId||'')+'|'+String(this.state.gameStarted||''))this.controller.finishStyleSync(false,true);this.onEvent(message);/* the game's own line on screen (the hide was not on when it came): core/overlay-placement.cjs sourceShown tells the reader */if(typeof message.hookSource==='string'&&'hookSourceShownByGame' in message)this.placement?.sourceShown(message.hookSource,message.hookSourceShownByGame===true);if(typeof message.hookSource==='string'&&message.hookSourceOrigin!=='history')this.placement?.lineCame(message.hookSource);
    // A script-confirmed pixel reading cannot establish that the native stream hid a line
    // or that the calibration preview can be dismissed.
    if((message.hookSourceEngine==='saya-page-ocr'&&message.hookSourceOrigin==='ocr')||message.hookSourceOrigin==='naninovel-ui')return;
    if(!this.hooks.streamProbe&&!this.hooks.state?.hookRecovering&&((Array.isArray(message.hookThreads)&&message.hookThreads.length)||Object.prototype.hasOwnProperty.call(message,'hookFramework')||message.hookReselectState==='recovered'))this.controller.apply();if(message.hookActive===true&&typeof message.hookSource==='string'&&!message.hookRecovering){if(message.hookSourceOrigin!=='history')this.rememberLine(message.hookSource);if(!this.visualPaused&&!this.hooks.skipKey&&!this.hooks.skipBurst?.held&&!message.hookSourcePreview&&message.hookSourceOrigin!=='history')this.controller.source(message.hookSource,message.hookSequence);this.styleSync.observe(message.hookSource,message.hookSourceRead,message.hookSourceEngine,message);this.styleSync.lineStyle(message.hookSource,message.hookSourceOrigin!=='history',this.hooks.enabled===true&&this.hooks.preflight!==true);if(this.controller.styleAwaitLive&&message.hookSourceOrigin!=='history'&&this.hooks.enabled){this.controller.styleAwaitLive=false;this.onEvent({gameStylePreview:false});}}}
  /* Launcher-style games (a settings window first, then the game window in the same process): when the bound window goes
     away while its process lives on, bind that process again every 1.5 s for 20 s so its next main window is taken. Also
     called when the compositor sees its window close (the reader may still report the old window as bound). */
  rebindProcess(force=false){
    if(!this.process||this.rebinding||this.stopped||this.unbinding)return;
    const pid=Number(this.state.gameProcessId),started=String(this.state.gameStarted||''),hwnd=String(this.state.gameHwnd||'');
    if(!Number.isSafeInteger(pid)||pid<=0||!/^\d{10,20}$/.test(started)||!this.canRebind()||!this.canPollWindow())return;
    try{process.kill(pid,0);}catch{return;}
    const job=this.rebinding={pid,started};
    let n=0;
    const again=()=>{
      if(this.rebinding!==job)return;
      if(!this.canRebind()||Number(this.state.gameProcessId)!==pid||String(this.state.gameStarted)!==started||
         (this.state.bound===true&&(!force||String(this.state.gameHwnd||'')!==hwnd))){this.cancelRebind();return;}
      try{process.kill(pid,0);}catch{this.cancelRebind(true);return;}
      if(!this.canPollWindow()||++n>MAX_WINDOW_POLLS){
        // Only the PID poll expires. The live bridge still watches the saved
        // executable. Keep the owner until its window appears so stale text
        // stays hidden and the confirmed window requests a fresh line.
        this.stopWindowPoll();
        return;
      }
      this.send({type:'bindProcess',pid:String(pid),started});
      if(this.rebinding===job){job.timer=setTimeout(again,WINDOW_POLL_MS);job.timer.unref?.();}
    };
    job.timer=setTimeout(again,FIRST_WINDOW_POLL_MS);job.timer.unref?.();
  }
  canRebind(){
    return !this.stopped&&!this.unbinding&&!this.retiredWindow&&!windowFailed(this.state)&&this.preferences.bindEnabled&&this.preferences.hookProfile!=='off';
  }
  canPollWindow(){
    return this.preferences.interfaceMode==='translation'&&this.state.interfaceMode!=='normal'&&this.state.coverEnabled!==false;
  }
  stopWindowPoll(){
    // A compositor probe can finish while the original window is still bound.
    if(this.state.bound){this.cancelRebind();return;}
    clearTimeout(this.rebinding.timer);
    this.rebinding.timer=null;
  }
  cancelRebind(retire=false){
    clearTimeout(this.rebinding?.timer);
    // A binding already in the pipe may arrive after unbind, even after the next launch request.
    if(retire&&this.rebinding){
      const {pid,started}=this.rebinding;
      this.retiredWindow={pid,started};
    }
    this.rebinding=null;
  }
  windowFailure(){
    this.cancelRebind();
    this.send({type:'unbind'});
    this.notify({type:'error',bound:false,error:'OTHER'},true);
  }
  withdrawWindowLine(){
    const h=this.hooks;
    h.retireLine();
    h.notify({hookActive:false,hookSource:null,hookSpeaker:'',hookSourcePreview:false,hookChoices:null,hookPlacedChoices:false,
      receivedText:false,hookRecovering:true});
  }
  acceptWindowMessage(m){
    const job=this.rebinding;
    if(m.type==='hotkey'||m.type==='bindHotkey')return true; // Menu and manual selection still work on a live helper.
    if(windowFailed(this.state))return false;
    // Bind and its subsequent mode change travel in order. Never let an older
    // reply (even for the same PID and birth) satisfy a fresh selection.
    if(m.windowRequest!==undefined&&m.windowRequest!==this.windowRequest)return false;
    if(m.bound===true||m.type==='bound'&&m.processName){
      if(this.pending&&String(m.gameHwnd)!==this.pending.hwnd)return false;
      if(this.unbinding)return false;
      if(this.retiredWindow){
        if(!m.gameProcessId||!m.processName)return false;
        if(retiredOwner(this.retiredWindow,m.gameProcessId,m.gameStarted)&&!this.retiredWindow.resume)return false;
      }
    }
    if(!job)return true;
    if(!this.canRebind()||Number(this.state.gameProcessId)!==job.pid||String(this.state.gameStarted)!==job.started){
      this.cancelRebind();return false;
    }
    // Bind reports the owner even in normal mode (bound=false). Only that
    // named reply can confirm a replacement. InterfaceMode has no identity.
    if(m.type!=='bound'||!m.processName)return m.bound!==true||this.state.bound===true;
    if(Number(m.gameProcessId)!==job.pid||String(m.gameStarted)!==job.started){
      this.windowFailure();return false;
    }
    if(this.state.bound){this.cancelRebind();return true;}
    this.cancelRebind();
    this.withdrawWindowLine();
    this.visualEvent(m);
    this.send({type:'configure',...this.preferences});
    this.notify(m,true);
    this.hooks.requestCurrentLine();
    return false;
  }
  notify(message,transportOnly=false) { if(this.stopped)return;
    const resized=message.type==='layout'&&message.clientWidth>0&&message.clientHeight>0&&
      (message.clientWidth!==this.state.clientWidth||message.clientHeight!==this.state.clientHeight);
    if(this.rebinding){
      if(message.type==='gameClosed')this.cancelRebind(true);
      else if(message.bound===true)this.cancelRebind();
      else if(message.interfaceMode==='normal'||message.coverEnabled===false)this.stopWindowPoll();
    }
    if(message.bound===true)this.unbinding=false;
    // Bind can identify the next owner in normal mode (bound=false). The
    // subsequent mode change only reports bound=true without a PID.
    if(message.type==='bound'&&message.gameProcessId&&message.processName)this.retiredWindow=null;
    const oldBound=this.state.bound,oldCover=this.state.coverEnabled,oldIdentity=this.state.gameStarted;
    message=this.startHide(message);
    this.state={...this.state,...message};
    if(oldBound===true&&message.bound===false&&message.type!=='gameClosed'){
      this.rebindProcess();
      if(this.rebinding||transportOnly){this.withdrawWindowLine();transportOnly=true;}
    }
    if(message.gameStarted&&oldIdentity&&message.gameStarted!==oldIdentity){this.controller.baseline=false;this.controller.seq++;this.controller.stage='waiting';this.hooks.preflight=!['read','off'].includes(this.preferences.hookProfile)&&(this.preferences.hookFast===false||this.controller.autoStyleNeedsReveal());this.send({type:'hookVerifyCancel'});}
    // The bound event carries the executable hash. Restore a confirmed style before the bridge selects its initial route.
    const savedKey = message.bound === true && typeof message.gameStyleKey === 'string' && message.gameStyleKey.toLowerCase();
    if (savedKey && !this.controller.styleCalibration && this.preferences.hookFast !== false &&
        this.preferences.hookHide === true && ['embed','euphoria474'].includes(this.preferences.hookProfile) &&
        this.styleSync.profiles?.[savedKey]?.textSavedAt) this.hooks.preflight = false;
    this.styleSync.configure(this.previewPreferences||this.preferences,this.state);
    const prefs=this.previewPreferences||this.preferences;
    this.hooks.configure(prefs,this.state);
    this.compositor?.configure(prefs,this.state);
    this.placement?.configure(prefs,this.state);
    {const size=this.state.layout?.clientWidth?this.state.layout:this.state;this.hooks.textPath?.setClient?.(size.clientWidth,size.clientHeight);}
    if(resized&&this.state.bound&&this.hooks.choiceOptions?.length&&!this.state.hookChoices?.buttonGeometry){
      this.captureChoices=null;
      this.hooks.locateChoices(this.hooks.choiceOptions,!!this.state.hookChoices?.scriptGroup);
    }
    if(message.type==='layout'&&message.clientWidth&&message.clientHeight)this.styleSync.resize(message.clientWidth,message.clientHeight); this.onEvent(message);if(!transportOnly&&((typeof message.bound==='boolean'&&oldBound!==message.bound)||(typeof message.coverEnabled==='boolean'&&oldCover!==message.coverEnabled))){this.controller.modeChanged();this.controller.apply();} }
  // Anki: the game's own sound and picture. Lines are remembered with the time they arrived; a card's sentence is cut
  // from its line's start to the next line's start (or now) out of the bridge's in-memory recording of the game.
  setGameAudio(enabled){this.gameAudioWanted=!!enabled;if(!this.voiceDirect)try{this.voiceDirect=this.voicesDirect?.()===true;}catch{}this.send({type:'gameAudio',enabled:this.gameAudioWanted&&!this.voiceDirect});}
  /* 2026-12-31 a line whose own clip is in the game's files (or that has none) is not recorded: voiceSettled (game-voice.cjs)
     says so as it arrives, or a moment later when its script row is still being found. After six such lines in a row, in
     a game whose clips are known to open, the capture stops; the first line that is not settled starts it again. That line began before the capture, so it gets no clip. */
  settleVoice(line,late=false){
    if(typeof this.voiceSettled!=='function')return;
    try{line.settled=this.voiceSettled(line.text)===true;}catch{}
    if(line.settled){
      this.settledLines=(this.settledLines||0)+1;
      if(!this.voiceDirect&&this.settledLines>=6){try{this.voiceDirect=this.voicesDirect?.()===true;}catch{}if(this.voiceDirect)this.send({type:'gameAudio',enabled:false});}
    }else if(!late)setTimeout(()=>{if(this.lines?.at(-1)===line)this.settleVoice(line,true);},250).unref?.();
    else{
      this.settledLines=0;
      if(this.voiceDirect){this.voiceDirect=false;this.gameAudioSince=Date.now();this.send({type:'gameAudio',enabled:!!this.gameAudioWanted});}
    }
  }
  rememberLine(text){if(typeof text!=='string'||!text.trim())return;const lines=this.lines||(this.lines=[]);if(String(lines.at(-1)?.text||'').replace(/\s+/g,'')===text.replace(/\s+/g,''))return; /* E270: a re-sent line with other breaks is the same line */lines.push({text,at:Date.now()});this.settleVoice(lines.at(-1));this.keepVoice(lines.at(-2));try{this.onLine?.(text);}catch{}/* voice-harvest.cjs: line times for the game's own voice clips */if(lines.length>300)lines.splice(0,lines.length-300);}
  /* E450 runtime source of the game's own voice: when the next line arrives, the clip recorded for the line before it is
     handed to onLineVoice (game-voice.cjs keeps it for that line). Only with the game sound capture on. */
  keepVoice(line){if(!line||line.settled||this.voiceDirect||!this.gameAudioWanted||typeof this.onLineVoice!=='function'||line.voiceKept)return;line.voiceKept=true;const text=line.text;setTimeout(()=>{this.gameMedia(text,Date.now(),false).then(m=>{if(m?.matched&&m.audio?.data)this.onLineVoice(text,m.audio.data);}).catch(()=>{});},300).unref?.();}
  gameMedia(text,now=Date.now(),screenshot=true){const {spoken}=require('./island-source.js'),norm=v=>spoken(String(v||'')).replace(/<[^>]*>/g,'').normalize('NFKC').replace(/\s+/g,'');const lines=this.lines||[],want=norm(text);
   let i=want?lines.findLastIndex(line=>norm(line.text)===want):-1;
   if(i<0&&[...want].length>=6)i=lines.findLastIndex(line=>norm(line.text).endsWith(want));
   // The capture ring holds two minutes. Unmatched text can still take a screenshot,
   // but must not pick up dialogue from an unrelated line in the last few seconds.
   /* E270 (user, ATRI: the game voice was missing on a card): when the game sent the line twice, the clip started at the
      second copy, after the voice had played. Start from the first copy of a run. */
   while(i>0&&norm(lines[i-1].text)===norm(lines[i].text))i--;
   if(i>=0&&now-lines[i].at>=120000)i=-1;
   const from=i>=0?lines[i].at-450:now,to=i>=0?Math.min(lines[i+1]?.at??now,from+30000):now,id=String(++this.mediaSerial||(this.mediaSerial=1));
   return new Promise(resolve=>{const map=this.mediaPending||(this.mediaPending=new Map());const timer=setTimeout(()=>{map.delete(id);resolve(null);},6000);timer.unref?.();
    map.set(id,m=>{clearTimeout(timer);/* E454 keep only the spoken run, not the music after it */let wav=i>=0&&lines[i].at-450>=(this.gameAudioSince||0)&&m.voiced&&m.wav?m.wav:'',whole=null,after=i>=0?to-lines[i].at:0;if(wav){try{const take=wav,t=require('./voice-trim.cjs').trimWav(wav,lines[i].text,{carry:i>0});if(t)wav=t.data?t.data.toString('base64'):'';if(t){after=(t.cut+t.seconds-(t.to||0))*1000;if(t.data)whole={data:take,from:t.from,to:t.to};}}catch{}}resolve({audio:wav?{data:wav,...(whole&&{whole})}:null,screenshot:m.jpeg||null,matched:i>=0,/* nothing more of this line will come: the next one is on, or its voice (or, unvoiced, the line) is some seconds past */settled:i<0||!!lines[i+1]||to-lines[i].at>=30000||after>=(whole?3000:4000),recording:!!m.recording,error:m.audioError||''});});
    this.send({type:'mediaClip',id,from,to,screenshot});});}
  /* the memory Windows can still promise to programs, in MB, asked of the bridge, which runs anyway; null when it cannot say
     (an older bridge, or it has ended) */
  commitFree(){if(!this.tellsMemory||!this.process||this.stopped)return Promise.resolve(null);return new Promise(resolve=>{(this.memoryAsks||=[]).push(resolve);this.send({type:'memory'});});}
  memoryTold(mb){const asks=this.memoryAsks||[];this.memoryAsks=[];for(const resolve of asks)resolve(mb>=0&&mb!==null?mb:null);}
  // Frosted-glass panels: a single frame of the game window only (ToMe's overlay is a separate window, not captured).
  /* 2026-11-12 one clean capture of the game window with its looks score and difference hash (scene-shots.cjs) */
  /* 2026-11-21 runtime sample (owner's screenshot policy): the whole client area, at its own size (kept on this PC) and scaled to a
     long edge of maxEdge px under maxBytes (the copy that may be uploaded); GalWindowBridge GameAudio.ClientShot */
  clientShot({maxEdge=960,maxBytes=150*1024}={}){const id=String(++this.mediaSerial||(this.mediaSerial=1));return new Promise(resolve=>{const map=this.mediaPending||(this.mediaPending=new Map());const timer=setTimeout(()=>{map.delete('c'+id);resolve(null);},5000);timer.unref?.();map.set('c'+id,m=>{clearTimeout(timer);resolve(m.full&&m.small?{full:m.full,small:m.small}:null);});this.send({type:'clientShot',id,maxEdge,maxBytes});});}
  sceneShot(){const id=String(++this.mediaSerial||(this.mediaSerial=1));return new Promise(resolve=>{const map=this.mediaPending||(this.mediaPending=new Map());const timer=setTimeout(()=>{map.delete('s'+id);resolve(null);},5000);timer.unref?.();map.set('s'+id,m=>{clearTimeout(timer);resolve(m.jpeg?{jpeg:m.jpeg,score:Number(m.score)||0,hash:String(m.hash||'')}:null);});this.send({type:'sceneShot',id});});}
  /* 2026-11-13 collected sentence pictures (services/sentence-scenes.cjs): sceneFrame = the whole clean frame as JPEG with the hash of
     its top 62% (asked only while the dialogue box is hidden); sceneProbe = that top hash of the frame on screen now, no picture */
  /* one lossless BGRA frame of the game window: {width,height,data} or null (placement locating, core/glyph-locate-host.cjs) */
  rawFrame(scriptRowConfirm,around){const dir=require('node:path').join(this.layout.cache||require('node:os').tmpdir(),'glyph-locate');try{fs.mkdirSync(dir,{recursive:true});}catch{}const file=require('node:path').join(dir,process.pid+'-'+((this.rawSerial=(this.rawSerial||0)+1)%4)+'.megulit-frame');const id=String(++this.mediaSerial||(this.mediaSerial=1));return new Promise(resolve=>{const map=this.mediaPending||(this.mediaPending=new Map());const timer=setTimeout(()=>{map.delete('r'+id);resolve(null);},5000);timer.unref?.();map.set('r'+id,m=>{clearTimeout(timer);if(!m.ok||!(m.width>0)||!(m.height>0)){resolve(null);return;}try{const data=fs.readFileSync(file);try{fs.unlinkSync(file);}catch{}resolve(data.length===m.width*m.height*4?{width:m.width,height:m.height,clientOrigin:m.clientOrigin,data}:null);}catch{resolve(null);}});this.send({type:'rawFrame',id,file,scriptRowConfirm,...(around&&{around:true})});});}
  sceneFrame(){return this.sceneAsk('sceneFrame','f',m=>m.jpeg&&/^[0-9a-f]{16}$/.test(String(m.topHash||''))?{jpeg:m.jpeg,topHash:String(m.topHash),score:Number(m.score)||0}:null);}
  sceneProbe(settled=false,returnCheck=false){return this.sceneAsk('sceneProbe','p',m=>/^[0-9a-f]{16}$/.test(String(m.topHash||''))?{topHash:String(m.topHash)}:null,
    returnCheck?{returnCheck:true}:settled?{settled:true}:undefined);}
  sceneAsk(type,prefix,shape,options){const id=String(++this.mediaSerial||(this.mediaSerial=1));return new Promise(resolve=>{const map=this.mediaPending||(this.mediaPending=new Map());const timer=setTimeout(()=>{map.delete(prefix+id);resolve(null);},5000);timer.unref?.();map.set(prefix+id,m=>{clearTimeout(timer);resolve(shape(m));});this.send({type,id,...options});});}
  gameFrame(){const now=Date.now(),id=String(++this.mediaSerial||(this.mediaSerial=1));return new Promise(resolve=>{const map=this.mediaPending||(this.mediaPending=new Map());const timer=setTimeout(()=>{map.delete(id);resolve('');},4000);timer.unref?.();map.set(id,m=>{clearTimeout(timer);resolve(m.jpeg||'');});this.send({type:'mediaClip',id,from:now,to:now,screenshot:true});});}
  /* 2026-11-12 art scan (OCR read path, PageLocator.Scan): on while the game is bound and no hook line is current; sent only when it changes */
  // A page can be reported by the engine and by a completed advance. Wait for
  // the burst to settle and let the current page replace the earlier boundary.
  visualEvent(m) {
    let boundary=false;
    if(m.gameProfile||m.type==='bound'&&m.bound){
      const profile=m.gameProfile||this.hooks?.profile;
      const profiles=require('./profiles/index.cjs');
      const engine=profile?.engine&&profiles.loadEngine(profiles.engineId(profile.engine));
      // The engine's ordinary input probes are independent of scene returns.
      this.engineRecovery=engine?.settings?.page?.probeDialogRecovery===true;
      this.sceneRecovery=this.engineRecovery;
      this.recoverHiddenScene=profile?.page?.sceneAspectReturn===true;
      this.backlogObserver=this.recoverHiddenScene&&engine?.menuObserver?engine.menuObserver(this,profile):
       this.recoverHiddenScene&&profile?.page?.sideBacklog===true?engine?.backlogObserver?.(this):null;
      const client=profile?.placement?.dialogueArea?.client;
      this.sceneOptions={...(this.backlogObserver&&{sceneBack:true}),...(profile?.page?.coveredByPage===true&&{coveredByPage:true})};
      if(this.recoverHiddenScene&&client?.[0]>0&&client[1]>0)this.sceneOptions.sceneAspect=client[0]/client[1];
      this.send({type:'captureProfile',recovery:this.sceneRecovery,...this.sceneOptions});
    }
    if(m.bound===false||m.type==='gameClosed'){this.hooks.pageOver=false;this.hooks.pageUp=null;this.backlogObserver=null;this.recoverHiddenScene=false;}
    if(m.type==='bound'||m.bound===false){
      clearTimeout(this.artScanTimer);
      this.visualFlags={};this.visualPaused=this.visualCovered=this.gpuBoxAway=false;this.visualPage=null;this.engineWindow=undefined;
      if(this.controller)this.controller.lastVisualLine=null;
      this.lastCaptureLine=null;boundary=m.bound===true;
    }
    if(m.bound===false||m.type==='bound'){this.choicePanelVisible=false;this.choicePanelTexts=undefined;}
    if(Object.hasOwn(m,'hookChoices')){
      const visible=!!m.hookChoices?.items?.length;
      if(visible!==!!this.choicePanelVisible){
        this.choicePanelVisible=visible;
        /* the same options with no line since: they are what was there before the player's click, not what it brought (GameSceneProbe.Options) */
        const texts=visible?JSON.stringify([this.hooks?.state?.hookSequence,m.hookChoices.items.map(x=>x?.text??x)]):'',again=visible&&texts===this.choicePanelTexts;
        if(visible)this.choicePanelTexts=texts;
        this.send({type:'choicePanel',visible,...(again&&{again:true})});
        /* options found on the picture end the scene the line was away for, as options the engine names do (choiceGroup below) */
        if(visible&&this.visualLooks){this.visualFlags.dialogScene=false;this.visualFlags.dialogBox=false;}
        if(!visible)this.captureChoices=null;
      }
    }
    const flags=this.visualFlags||(this.visualFlags={});
    if(m.type==='readerInput'){
      if(typeof m.skipHeld==='boolean'){if(m.skipHeld&&!flags.skip)this.placement?.skipped?.();flags.skip=m.skipHeld;}
      if(m.complete===true||m.skipHeld===true)require('./glyph-look.cjs').pressed(this.hooks);
      if(m.complete===true){/* a click on a button of the page (a slot to save in) leaves it open */if(!this.hooks.pageCovers?.())this.hooks.pageOver=false;require('./choice-look.cjs').later(this.hooks,false);}
      // A click may only finish the typewriter. An engine page/scene event is
      // authoritative; use advance input only on a picture-only page.
      boundary=m.complete===true&&!this.hooks.lastSource;
    }
    /* the line is shown again on another word than the scene probe's own (its messages carry inputAt): the engine put the page back.
       The probe is told, or it waits on for the picture and drops the player's next input: the backlog then opened under the line and the
       options (2026-12-25, Light.vn; every engine that says when its page is back) */
    /* 2027-01-02 (S22, Softpal, back to the title and on): and when it was the engine's word that hid the line, or the probe compares the line that is set
       again with the picture from before */
    const engineAway=this.hooks?.engineBodyAway!==undefined||this.engineWindow===false||this.gpuBoxAway===true;
    if(m.visible===true&&m.type==='dialogScene'&&m.inputAt===undefined&&(flags.dialogScene||flags.dialogBox||engineAway&&m.reason==='page put back'))this.send({type:'dialogSceneBack',scene:this.sceneTold||0});
    if(m.type==='hookDialog'||m.type==='dialogScene'){
      if(typeof m.visible==='boolean'){
        boundary=m.visible&&(flags[m.type]===true||m.type==='dialogScene'&&flags.dialogBox);
        if(m.type==='dialogScene'&&!m.visible&&!flags.dialogScene&&!flags.dialogBox)this.sceneAwayAt=Date.now();
        flags[m.type]=!m.visible;
        if(m.type==='hookDialog'&&m.engine==='gpu')this.gpuBoxAway=!m.visible;
        /* a page the player opened stands over the line (page.coveredByPage): the lines it draws again are not read (core/hook-native.cjs) */
        if(m.type==='dialogScene'){
          const stands=this.hooks.pageCovers?.()===true;
          this.hooks.pageOver=m.page===true&&!m.visible;
          /* the engine still has the very line on its page that was there when the page opened over it */
          const under=this.hooks.pageOver&&this.lineOnPage?.()?this.placement?.current?.id:undefined;
          this.hooks.pageCovers=under===undefined?null:()=>this.placement?.current?.id===under&&this.lineOnPage();
          /* 2026-12-26 (千恋＊万花（千恋万花）, live: back from the settings page the text box stood empty until the next click). In a calibrated game the page is only a
             changed scene, and its engine never says that a line left. The line it put in its window last is what the player comes back to: the probe looks
             for that picture (lineStands below), and a line the page's sample text took the place of is read again */
          const placed=m.page!==true&&m.box!==true?this.placement?.standingLine?.():null,came=!!placed&&this.sceneLine===placed.id;
          this.sceneLine=!m.visible&&placed?placed.id:null;
          const page=require('./page-line.cjs');page.gone(this.hooks);
          if(under!==undefined)page.over(this.hooks,this.placement.current.text,this.hooks.pageCovers);
          else if(!m.visible&&placed)page.over(this.hooks,placed.text,()=>this.placement?.standingLine?.()?.id===placed.id);
          if(under!==undefined)require('./page-line.cjs').opened(this.hooks,this.placement.current.text,m.inputAt);
          else if(m.visible)require('./page-line.cjs').closed(this.hooks,stands||came);
          else if(placed)require('./page-line.cjs').opened(this.hooks,placed.text,m.inputAt);
        }
        if(m.type==='dialogScene'){flags.dialogBox=!m.visible&&m.box===true;flags.dialogScene=!m.visible&&!flags.dialogBox;this.hooks.sceneAway=flags.dialogScene;/* core/engine-body.cjs comes */}
      }
    }
    /* the engine's own text window is back (core/engine-body.cjs textWindow, or ToMe_DIALOG of its layer): the reader shows the line again, and the scene probe holds the picture
       against the line's own once more (GameSceneProbe.Cover). A page or scene it saw before is over with that, or nobody would look: 2026-12-25, S28:
       through the title into a new game the engine said it three times, and the last time the old line stood over the caption */
    const own=m.type==='hookDialog'&&typeof m.visible==='boolean'&&(m.reason==='window'||m.reason!=='backlog'&&m.engine===this.hooks.profile?.engine&&require('./engine-body.cjs').asked(this.hooks.profile));
    if(own)this.engineWindow=m.visible;
    if(own&&m.visible){require('./page-line.cjs').gone(this.hooks);flags.dialogScene=flags.dialogBox=false;this.hooks.sceneAway=this.hooks.pageOver=false;this.hooks.pageCovers=null;}
    if(m.choiceGroup){flags.dialogScene=false;flags.dialogBox=false;flags.hookDialog=false;}
    /* 2026-12-18 cover mode (euphoria, right click hide/show): the line's own text seen back on the game's picture ends the scene
       probe's box hide, so the captures it paused run again */
    if(m.type==='dialogCover'&&m.visible===true){flags.dialogScene=false;flags.dialogBox=false;}
    if(typeof m.hookSourcePreview==='boolean')flags.burst=m.hookSourcePreview;
    // A fresh dialogue line also ends a scene hide on engines that never send
    // a separate 'visible' transition (Scene.Line resets the native probe).
    if(m.hookActive===true&&m.hookSource?.trim()&&m.hookSourceOrigin!=='history'&&m.hookSourceOrigin!=='ocr'){flags.dialogScene=false;flags.dialogBox=false;}
    if(m.type==='hookPage'&&(m.reset===true||m.same===false)){
      const key=[m.engine,m.line,m.token,m.at].join('|');
      boundary=key!==this.visualPage;
      this.visualPage=key;
    }
    if(typeof m.naninovelMenuOpen==='boolean')flags.fullscreenMenu=m.naninovelMenuOpen;
    const paused=Object.values(flags).some(Boolean);
    const artPages=!!this.hooks.profile?.draw?.artPages?.length;
    /* 2026-12-07 (素晴らしき日々 ～不連続存在～ opening quotes) a game whose pictures carry text while the dialogue box is away for a scene
       (source.ocrScenePages): such a scene is a picture scene too, and its settled pages get the full OCR art scan (capture mode 5) */
    const sceneRead=this.hooks.profile?.source?.ocrScenePages===true;
    const pictureScene=!!flags.dialogScene&&(artPages||sceneRead)&&!flags.skip&&!flags.burst&&!flags.fullscreenMenu;
    const readScene=pictureScene&&sceneRead;
    // A dialogue-only game has no art scan to run. Keep it paused, but
    // leave the scheduled scene comparison available on explicit opt-in.
    const skip=!!(flags.skip||flags.burst||(flags.dialogScene&&!flags.fullscreenMenu&&!pictureScene&&!this.backlogObserver?.probeWhileHidden));
    /* 2026-12-24 (素晴らしき日々: the menu, the backlog out of it, then back: the line never returned, and the game leaves its own text out).
       While the engine says the line still stands on its page (core/engine-body.cjs) a changed picture is something over it, so what the
       player does next may bring it back: the scene probe looks after each input. Everything else stays paused as for any scene.
       2026-12-25 (KiriKiri live, the settings page): so for every engine that says when it cleared its line (core/overlay-placement.cjs enginePage).
       2026-12-31 (CLANNAD PSP, the game's own save page): and for an emulator's line, which nobody says is gone (core/hook-native.cjs guestLineStands) */
    const lineStands=skip&&!flags.skip&&!flags.burst&&(require('./engine-body.cjs').standing(this.hooks)||require('./engine-body.cjs').characters(this.hooks)||this.placement?.enginePage?.()===true||this.hooks?.guestLineStands===true||this.sceneLineStands?.()===true);
    const hiddenBox=!skip&&!!(flags.hookDialog||flags.dialogBox||flags.fullscreenMenu);
    /* the engine says that its text window is away (core/engine-body.cjs textWindow), whatever else is on the screen: a backlog that writes two
       names in a row passed for a group of options, and the return of the line for a new scene.
       2026-12-25 (an OpenGL novel, back to the title and on from there): the GPU layer says so too (hide.gpuFollowText). The page that came
       back was compared with the title and taken for a page of the game over the line, and the sentence after it was not read */
    const covered=this.hooks?.engineBodyAway!==undefined||this.engineWindow===false||this.gpuBoxAway===true;
    /* the scene or the text window went, and options may be what came: the look for them keeps getting pictures (core/choice-look.cjs), except
       under a page of the game the player opened. 2026-12-25 (素晴らしき日々, a save loaded right at its options from the title screen): the way
       from the title to the load page was a new scene, no line ever ended it, and the options were never looked at */
    const lineAway=!!(flags.dialogScene||flags.dialogBox)&&!flags.skip&&!flags.burst&&!flags.hookDialog&&!flags.fullscreenMenu&&this.hooks.pageOver!==true&&require('./engine-body.cjs').asked(this.hooks.profile);
    this.hooks.lineAway=lineAway;
    /* 2027-01-02 (KiriKiri, options that are buttons of a plugin): the game puts its message layer away for them, and the engine says so */
    const looks=lineAway||!flags.skip&&!flags.burst&&!flags.fullscreenMenu&&this.hooks.pageOver!==true&&require('./krkr-choice-page.cjs').looking(this.hooks);
    if(looks!==!!this.visualLooks||covered!==!!this.visualCovered||paused!==!!this.visualPaused||skip!==!!this.visualSkip||lineStands!==!!this.visualLineStands||hiddenBox!==!!this.visualHiddenBox||pictureScene!==!!this.visualPictureScene||readScene!==!!this.visualReadScene){
      this.visualPictureScene=pictureScene;
      this.visualReadScene=readScene;
      this.visualHiddenBox=hiddenBox;
      this.visualSkip=skip;
      this.visualLineStands=lineStands;
      this.visualPaused=paused;
      this.visualCovered=covered;
      this.visualLooks=looks;
      this.send({type:'visualActivity',paused,skip,...(pictureScene&&{pictureScene:true}),...(readScene&&{readScene:true}),...(hiddenBox&&{hiddenBox:true}),...(covered&&{covered:true}),...(lineStands&&{lineStands:true}),...(looks&&{looks:true})});
      clearTimeout(this.artScanTimer);
      if(!paused)boundary=true;
    }
    const pictureBoundary=paused&&!skip&&(pictureScene||hiddenBox&&artPages)&&
      (m.type==='dialogScene'&&m.visible===false||m.type==='hookDialog'&&m.visible===false||m.type==='readerInput'&&m.complete);
    if(this.recoverHiddenScene&&!this.engineRecovery){
      const recovery=!skip&&!!(flags.dialogScene||flags.dialogBox);
      if(recovery!==this.sceneRecovery){
        this.sceneRecovery=recovery;
        this.send({type:'captureProfile',recovery,...this.sceneOptions});
      }
    }
    this.backlogObserver?.(m);
    if(paused&&!pictureBoundary)return;
    if(pictureBoundary)boundary=true;
    const line=m.hookActive===true&&m.hookSource?.trim()&&m.hookSourceOrigin!=='history'&&m.hookSourceOrigin!=='ocr'&&
      !this.hooks?.skipKey&&!this.hooks?.skipBurst?.held?m.hookSource:null;
    if(line&&(line!==this.lastCaptureLine||m.hookSequence!==this.lastCaptureSequence)){
      this.captureChoices=null;this.lastCaptureLine=line;this.lastCaptureSequence=m.hookSequence;
      clearTimeout(this.artScanTimer);
      this.send({type:'visualPage',settled:true});
      require('./choice-look.cjs').later(this.hooks,true);
    }
    if(!boundary)return;
    this.send({type:'visualPage'});
    clearTimeout(this.artScanTimer);
    this.artScanTimer=setTimeout(()=>{
      if((!this.visualPaused||pictureBoundary)&&!this.hooks.skipKey&&!this.hooks.skipBurst?.held)this.artScan(true);
    },700);
    this.artScanTimer.unref?.();
  }
  artScan(boundary=false){if(this.stopped)return;/* 2026-11-19 OCR read lines: the scan also runs with artText off (ocrReadLines, default on), then only after 5 s without a hook line */const art=this.preferences?.artText===true,read=this.preferences?.ocrReadLines!==false;const s=this.state.bound===true&&(art||read)?this.hooks.artScanState(undefined,art?2000:5000):{on:false,dialog:'',speaker:'',band:false};if(boundary&&this.state.bound&&(art||read)&&!s.dialog)s.on=true;
   const pages=this.hooks.profile?.draw?.artPages;
   const scripted=this.scriptArtPid&&this.scriptArtPid===this.state.gameProcessId;
   if(scripted&&!art&&this.hooks.profile.source?.ocrDialogue===false)s.on=false;
   if(!scripted&&boundary&&this.visualPaused&&this.state.bound&&(art||read)&&(pages?.length||this.visualReadScene))s.on=true;
   if(!scripted&&(art||read)&&s.on&&pages?.length){
    s.artPages=pages.map(({name,size,samples})=>({name,size,samples}));
    s.namedOnly=!!this.visualPaused||(!art&&this.hooks.profile.source?.ocrDialogue===false);
   }
   const key=JSON.stringify(s);if(!boundary&&key===this.artScanKey)return;this.artScanKey=key;this.send({type:'artScan',...s});}
  stop() {
    if(this.stopping)return this.stopping;
    this.stopped=true;this.memoryTold(null);this.cancelRebind();clearTimeout(this.artScanTimer);clearTimeout(this.choiceWait);clearTimeout(this.controller?.styleTimer);
    const stops=[()=>this.compositor?.stop(),()=>this.locateHost?.stop(),()=>this.placement?.stop(),()=>this.styleSync?.stop(),()=>this.hooks.stop(),
      ()=>require('./owned-exit.cjs').trackStop(this,this.process,()=>{this.send({type:'quit'});this.process?.stdin.end();})];
    const result=Promise.allSettled(stops.map(async stop=>stop())).then(results=>{const failed=results.find(r=>r.status==='rejected');if(failed)throw failed.reason;this.stopError=null;});
    this.stopping=result;
    result.catch(error=>{this.stopError=error;if(this.stopping===result)this.stopping=null;});
    return result;
  }
}
module.exports = { cleanGal, GalNative, withholdsLines };
