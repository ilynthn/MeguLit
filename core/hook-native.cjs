// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
const cardinalTape=require('./cardinal/tape.cjs');
const floatingBox=require('../web/reader/modules/floating-box.js');
const Profiles=require('./profiles/index.cjs');
const {spansForLine}=require('./source-color-spans.cjs');
const {dialogueQuotes}=require('./translation-format.cjs');
const RenpyAdvSource=require('./renpy-adv-source.cjs');
const EngineLines=require('./engine-lines.cjs'),GlyphLook=require('./glyph-look.cjs'),GpuKnown=require('./gpu-known.cjs'),GlyphLetters=require('./glyph-letters.cjs');
const {parseGlyphPos,fillPlaces}=require('./gpu-glyph-pos.cjs');const {identifierNoise}=require('./text-noise.cjs');const {ChoiceCapture,placeChoices,SYMBOL_OPTION}=require('./choice-capture.cjs');const {DoubleLine}=require('./double-line.cjs');
/* #148 (WHITE ALBUM2, AQUAPLUS: phone lines came as 「<F16「やぁ…」>」): inline engine tags of one ASCII letter (+ up to 3
   digits) wrapped straight around Japanese text are unwrapped for every engine; <R漢字|かな> keeps its base. HTML-like tags
   (<br>, <b>) are never touched: the letter must be followed by non-ASCII text. */
function unwrapTags(text){let s=String(text),prev;do{prev=s;s=s.replace(/<R([^<>|\x00-\x7f][^<>|]*)\|[^<>]*>/g,'$1').replace(/<[A-Za-z]\d{0,3}(?=[^\x00-\x7f])([^<>]*)>/g,'$1');}while(s!==prev);return s;}
/* A Unity text setter's stream: a PC game's IL2CPP/Mono hook (…:JIT:UNITY), or a Switch game's setter the emulator hook found in the
   guest's IL2CPP records (native/megulithook/YuzuEngine.cpp names it "Unity:<class>.<method>"; its code is the emulator's …:JIT:YUZU).
   Both carry the same TextMeshPro / uGUI rich text, ruby and typewriter steps, so both get the same clean-up. */
function unityStream(sourceName,code){code=String(code||'');return code.endsWith(':JIT:UNITY')||code.endsWith(':JIT:YUZU')&&/^Unity:[A-Za-z_]\w*\.\w+$/.test(String(sourceName||''));}
/* #1248 rich-text markup (TextMeshPro <space=…>, <voffset>, <size>, <color>, <sprite>, uGUI tags) leaves every stream before the reader,
   the translator and the dedup keys see it, whatever the engine (core/rich-text.cjs); small-size ruby after kanji goes with it */
/* name: the game's program (BGI), code: the hook's code; unity: a Unity setter's text (unityStream) */
function cleanSource(text,name='',code='',capture=null,collapseTypewriter=true,unity=code.endsWith(':JIT:UNITY')){
 text=String(text??'');
 if(text.includes('<')){
  if(unity||/<size=/i.test(text))text=require('./unity-source.cjs').rubySize(text);
  const rich=require('./rich-text.cjs');
  text=text.replace(/<ruby[^>]*>(.*?)<\/ruby>/gis,'$1');
  /* Leaf's own wait and size tags, on their own or around the words: 『<W7>Ｗ<W7>Ｈ, <F16…> (services/original-engines/aquaplus.cjs) */
  text=text.replace(/<[WF]\d{1,3}([^<>\n]*)>/g,'$1');
  if(capture){
   capture.colorSource=rich.richTextColors(text);
   text=capture.colorSource.text;
  }else text=unity?rich.stripRichText(text):rich.stripRichTextInJapanese(text);
 }
 text=unwrapTags(text).replace(/\r\n?/g,'\n');
 if(unity&&collapseTypewriter)text=require('./unity-source.cjs').typewriter(text);
 return text.replace(/\x05/g,/^BGI(?:\.exe)?$/i.test(name)?'\n':'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,'');
}
/* A speaker name from a name stream: brackets and control marks stripped; anything that reads like a sentence is not a name. */
function speakerName(raw){const n=String(raw||'').replace(/[\x00-\x1f]/g,'').replace(/^[\s【\[「『(（]+|[\s】\]」』)）:：]+$/gu,'').trim();{const st=LineOnce.nameStack(n);if(st)return st;}if(n.length%2===0&&n.length>=4&&n.slice(0,n.length/2)===n.slice(n.length/2))return speakerName(n.slice(0,n.length/2)); /* a name stream that sends the name twice (時雨時雨) */
 return n&&n.length<=16&&(/^[?？]+$/.test(n)||!/[。、！？!?…]/.test(n))?n:'';}
/* #141 (CLANNAD, v1.4.9-beta.1: speaker names showed up in the text flow). Many engines (RealLive/Siglus, KiriKiri, BGI,
   YU-RIS …) send the name box in the same stream as the line, either as its own string or glued to the front of the line.
   Whatever the engine, a name is split off into the speaker field: 【名前】 / ［名前］ alone or before the line, a name before
   a quote with a line break, ideographic space or colon in between, and – for names already seen – 名前「…」 and a bare
   名前 line. Returns {name,text}; text is '' when the string was only a name. */
/* side-stream text waits this long for the dialogue line of the same moment before it may be art text */const AUX_ART_DELAY_MS=120;/* a name-like side-stream text this soon after a quoted line without a speaker is that line's name (noteAuxName) */const AUX_NAME_LATE_MS=400;/* a side-stream line from further back than this many lines, with no line for this long after it, is a screen of past lines (pastScreenAux) */const PAST_LINE_AGE=30,PAST_SCREEN_MS=800;
/* a line of this many characters (no white space) is a sentence for the glued-LOG rule below; 「うん」 / 「はい」 are not */const GLUED_SENTENCE=6;
/* OCR read lines (2026-11-19): a read group waits this long for the rest of the screen's groups; this many groups at once is a menu or settings page; a hook line this recent is current; the same text again within this long is the same screen */
/* Win32 5 that is not an elevated game: the reader's card and the Alt+T text say so (core/hook-native.cjs retry) */
const HOOK_BLOCKED_NOTICE={
 zh:'MeguLit 被拒绝访问游戏，可能是安全软件拦截了。在安全软件里允许 MeguLit 后会自动接上，不用重开游戏',
 en:'MeguLit was denied access to the game, possibly by security software. Allow MeguLit there and it connects on its own; no need to restart the game.',
 ja:'MeguLit がゲームへのアクセスを拒否されました。セキュリティソフトにブロックされている可能性があります。セキュリティソフトで MeguLit を許可すると自動で接続します。ゲームの再起動は不要です',
};
const HOOK_RETRY_MAX=6,HOOK_ATTACH_GRACE_MS=45000,OCR_LINE_SETTLE_MS=500,OCR_LINE_MAX_BLOCKS=4,OCR_LINE_QUIET_MS=5000,NAME_WAIT_MS=700,OCR_LINE_REPEAT_MS=60000,OCR_LINE_STALE_MS=60000,OCR_LINE_HOLD_MS=6000,OCR_LINE_EMPTY_MS=1500;
const OCR_NOTICE=Symbol('confirmed OCR notice');
/* a run: one game process, its id and start time. Every fact and every profile is kept with the run its producer saw (the bridge's
   for the engine it names, the reader's for the exe hash and the profiles it sets), so they meet whatever the order, and one run's
   never counts for another. */
const runOf=(pid,started)=>Number(pid)+'|'+String(started||'');
const targetOf=t=>t?runOf(t.pid,t.started):'';
/* what a run has learned about its game (HookNative runFact): engine, the engine the hook named; hash, the exe hash step's result
   ('' when it failed) */
/* placesDue: lines, and how long after the last of them */
const NO_PLACES=3,PLACES_LATE_MS=1200,HELD_MS=1200,HELD_KEPT_MS=4000,PAGE_ADDS_MS=900;
/* BGI: this message goes on the page of the one before it, on a row of its own */
const GPU_TELLS=4;
const PAGE_ADD=/^\x05/;
const factsOf=(hook,run)=>hook.runFacts?.get(run)||{};
const readyMissing=(p,f)=>{if(f.ready==='')return String(p?.layers||'').split('+').includes('engine-uncalibrated-ready');if(!f.ready||p?.engine!==f.ready||!Profiles.loadEngine(f.ready)?.uncalibratedReady)return false;const on=String(p.layers||'').split('+');return p.layoutDecides===true||on.includes('engine-uncalibrated')&&!on.includes('engine-uncalibrated-ready');};
/* settled: the bound game's profile, its engine known (the library's, or the one the hook named), and its exe hash step done: the
   profile was made with its hash, or the step failed (no seed or calibration can know the game by its hash then) */
function hashSettled(hook){const p=hook.profile,run=targetOf(hook.target),{hash}=factsOf(hook,run);return !!p&&!!run&&hook.profileRun===run&&(hash===''||!!hash&&p.exeSha256===hash);}
function profileSettled(hook){const e=hook.profile?.engine;return !!e&&e!=='unknown'&&hashSettled(hook);}
const BEHIND_MS=40,SKIP_BURST_GAP_MS=300,SKIP_BURST_SETTLE_MS=400,SKIP_BURST_MAX_HOLD_MS=800;
const QUOTE_OPEN='「『（(',QUOTE_CLOSE='」』）)';
function splitSpeaker(raw,known){const s=String(raw||'');const t=s.replace(/^[\s　]+/,'');if(!t)return {name:'',text:s};
 const kn=n=>!!known&&typeof known.has==='function'&&known.has(n);
 let m=/^[【［\[]([^【】［］\[\]\n]{1,16})[】］\]](?:[\s　]*)([\s\S]*)$/.exec(t);
 if(m){const n=speakerName(m[1]),rest=m[2].trim()?m[2]:'';if(n&&(!rest||/^[「『（(]/.test(rest)||kn(n)))return {name:n,text:rest};}
 m=/^([^\s　「『（(【［\[。、！？!?…]{1,12})(?:[ 　]*\n[\s　]*|　+|[ 　]*[:：][\s　]*)([「『（(][\s\S]*)$/.exec(t);
 if(m){const n=speakerName(m[1]);if(n)return {name:n,text:m[2]};}
 m=/^([^\s　「『（(【［\[。、！？!?…]{1,12})([「『（(][\s\S]*[」』）)])$/.exec(t.trimEnd());
 if(m&&kn(m[1]))return {name:m[1],text:m[2]};
 if(kn(t.trim()))return {name:t.trim(),text:''};
 return {name:'',text:s};}
function scriptSource(text){
 /* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）: 「……うっふ～ん……%f$ハート$;#00ffadd6;♥%r」 was cut at $ハート, the font name of a
    TextRender inline command; those commands only style the text and go first (core/language-tracks.cjs inlineCommands) */
 if(typeof text==='string'&&/[%#]/.test(text))text=require('./language-tracks.cjs').inlineCommands(text);
 /* 2026-12-24 (LOOPERS, Luca System: 「$A0「そうして魔法の力で…」 came to nothing, and the reader kept the line before): a display command in front
    of the line's own text, not a variable the text ends at */
 if(typeof text==='string')text=text.replace(/^(\s*(?:【[^【】]{1,20}】)?)\$[A-Z]\d{1,2}(?=[^\u0000-\u024f])/,'$1');
 // Script VM syntax left in a hooked string (variable references, ％Ａ/＊Ｂ commands); "50％OFF" is ordinary text (E215).
 /* 2026-11-15 (沙耶の唄 「青海$ｰャン」 was cut at the $): a $ before half-width katakana is the line's own text, not a variable */
 const marker=/[【《\[][\$＄]|[%％*＊][A-ZＡ-Ｚ](?![A-Za-zＡ-Ｚａ-ｚ])|[\$＄](?![\uff61-\uff9f])[\p{L}_＿]/u.exec(text);
 return marker?text.slice(0,marker.index).trimEnd():text;
}
const IslandSource=require('./island-source.js');
const LineOnce=require('./line-once.js');const {PageText}=require('./page-text.cjs');const {SentencePieces,PART,joinRuns}=require('./sentence-pieces.cjs');
// Engines whose MeguLit DLL reports each sentence of a full-screen page (hookEngineLine): KiriKiri (E300), Ren'Py (E301),
// and every other engine through the OCR page locator (E306, GalWindowBridge PageLocator.cs).
const PAGE_ENGINES=new Set(['krkr','renpy','ocr']);
// The native hookSource event carries selected-thread dialogue and its history.
const selectedHook = m => m?.type==='hookSource' && (!m.origin||m.origin==='live'||m.origin==='history');
const SCRIPT_PAGE_ROW=Symbol('script page row');
/* 2026-12-22 (TRUE REMEMBRANCE: 「…………」 and 「ガタン、」 stand in no row the offline script reader found, so the lines the game had just
   drawn in its own message layer were dropped and the box stayed empty). A script read offline is never complete; a line the engine
   reports drawing in its message layer is dialogue whether or not the script knows it. Text the script knows as a choice, a name or
   a UI string is still refused. Only where the engine's own report is the line (source.drawnPieces): in every other game a line the
   script does not know is refused as before, unless the selected stream carried it (a system message drawn in the message layer,
   「セーブしました。」, is not dialogue there). */
const DrawnPieces=require('./drawn-pieces.cjs');
const ENGINE_DRAW=Symbol('drawn by the engine message layer');
/* a line taken off the engine's own page (core/engine-body.cjs): the game left it undrawn, so it is dialogue whatever the script file says */
const PAGE_BODY=Object.freeze({pageBody:true});
/* ... and so is a sentence the engine reported with its places (core/engine-lines.cjs). 2027-01-02 (陰キャラブコメ, a Ren'Py game nobody calibrated): with the
   player's name in it the script's own row did not match, and the sentence before it stood in its place */
const drawnBody=(profile,authority)=>authority===PAGE_BODY||EngineLines.own(authority)||authority===ENGINE_DRAW&&Profiles.get(profile,'source.drawnPieces',false)===true;
const MATCHED_WINDOW=Symbol('matched script window');
/* E305 full-screen (NVL) games whose engine reports no line positions or page turns (魔法使いの夜 / WITCH ON THE HOLY NIGHT,
   HuneX, LunaHook typemoon): their lines go out as engine 'nvl', and the reader stacks each one under the last inside
   the calibrated text box, turning the page when the box is full. Keyed by the game's process name. */
/* The window bridge reports Process.ProcessName (no extension): "WoH"; the file name is accepted too. */
const FLOW_PAGE_EXES=/^WoH(?:\.exe)?$/i;
/* E414: a measured page grid belongs to one program (WoH's 27-cell rows); every other page game is laid out in its calibrated box. */
const FLOW_GRIDS=[[/^WoH(?:\.exe)?$/i,'woh']];

// Patch files still contain engine markup. The fill provider has already
// rendered each piece, including any literal text inside a noparse span.
/* the reader's language is Chinese wherever these are asked (scriptAllowed); a line of the game's script in another one is left to the translator */
const scriptLanguages=new WeakMap();
function wrongLanguage(provider,translation,source){
 let seen=scriptLanguages.get(provider);if(!seen)scriptLanguages.set(provider,seen={chinese:0,foreign:0});
 return require('./translation-format.cjs').scriptForeign(translation,source,seen);
}
function patchBody(provider,row,source){
 if(!row||!['exact','high'].includes(row.status)||typeof row.translation!=='string'||wrongLanguage(provider,row.translation,source))return '';
 const text=provider.fill&&(row.machine||row.filled)?row.translation:require('./language-tracks.cjs').engineMarkup(row.translation);
 return text.trim()&&!require('../services/original-text.cjs').japaneseLine(text)?text:'';
}
class HookNative{
 /* E410 (user: WoH's original stayed visible under the overlay). The baseline preflight lets one line through unhidden to
    find where the game draws it; on a full-screen page that line stays on the page, under the overlay, and the page is laid
    out on the game's own grid anyway. A flow page never runs it. */
 /* E414 (user: "做成通用解法"): a game is a page game when its program is listed (WoH) or when its own script says so: the
    script provider knows where pages start and most pages hold more than one line (HuneX tables, multilingual KiriKiri
    [cm]/[l]). Every page rule (page clears, no duplicates, row continuation, no marker/box auto-hide, no preflight) follows. */
 /* E422: the reader's skip key (Ctrl / the game's skip held), for the bridge's skip-burst rule. */
 skipHeld(v){const held=v===true;if(held===this.skipKey)return;if(held&&this.pageQueue?.rest.length){const q=this.pageQueue;this.pageQueue=null;this.source({...q.base,text:q.rest[q.rest.length-1]},q.name);}this.skipKey=held;
  const burst=this.skipBurst;
  if(burst){if(held){clearTimeout(burst.settle);burst.settle=null;}else if(burst.held||this.state.hookSourcePreview)this.settleSkipBurst(burst);}
  if(this.process)this.send({type:'skipHeld',held});
  if(!held)require('./engine-body.cjs').unsaid(this);
  if(!held&&this.emptiedAt&&!this.state.hookChoices)this.lookForChoice(0);/* the skip stopped at a menu */
  if(this.n2systemOwnsText)require('./n2system-draw.cjs').skip(this,held);
  if(require('./engine-body.cjs').asked(this.profile))this.syncSourceHide();}
 /* 2026-11-12 (user, ファタモルガーナの館: "这死馆也没有上一句渐暗"): the script guess (flowGame: many multi-sentence pages) is
    overruled by the engine itself: once its page DLL reports lines (with their real places, box or full page), the game is not laid out as a flow page */
 get flowPage(){const confirmed=this.profile?.page?.presentation;
  if(confirmed==='adv'||confirmed==='nvl')return confirmed==='nvl';
  if(this.higurashiSourceActive())return false; // The game sends actual page boundaries.
  if(confirmed!=='mixed'){const o=this.profile?.page?.flowPage;if(typeof o==='boolean')return o;}const hint=confirmed||this.profile?.vndbLayout;
  if(hint==='adv'||hint==='nvl'){
   if(this.pageMode&&this.pageMode.engine!=='ocr')return false;
   return hint==='nvl';
  }
  if(this._flowPage===true)return true;if(this.pageMode&&this.pageMode.engine!=='ocr')return false;return this.originalText?.flowGame?.()===true;}
 set flowPage(v){this._flowPage=v===true;}
 higurashiSourceActive(){return !!this.higurashiInput&&this.higurashiInput.serial===this.serial;}
 /* 2026-11-12 a KiriKiri page DLL draws the game's own text invisible itself (MeguLitKrkr __megulitKrkrHide): nothing to look at
    before hiding, so the preflight that shows the original first (and stayed in read mode when its check was cancelled) is skipped.
    E472: except while the game style is being calibrated: the probe samples the game's own glyphs, so the game must draw them. */
 get preflight(){const o=this.profile?.hide?.preflight;if(this.aliceDrawn&&!(this.manualStyleWindow>0))return false;return this._preflight===true&&this.flowPage!==true&&((typeof o==='boolean'?o:this.pageMode?.engine!=='krkr')||this.calibrating===true&&(!this.configuredTextTarget||o!==false||this.manualStyleWindow>0));}
 /* E472: the game itself draws the current line invisible (KiriKiri page DLL): calibration has to wait for the next line. */
 get drawsHidden(){const p=this.profile?.hide,o=p?.drawsHidden;return this.enabled===true&&(typeof o==='boolean'?o:this.pageMode?.engine==='krkr'||this.aliceDrawn||/* hidden by the engine side alone, without a look first: so from the first line, before its page DLL is known */p?.preflight===false&&p.engineAlone===true);}
 /* 2026-12-03: this game's hide is a switch that gives the line on screen back as soon as it is paused (hide.pauseShowsLine) */
 get pauseShowsLine(){return this.profile?.hide?.pauseShowsLine===true;}
 /* the engine's own drawing puts this text into the message box in the place of the line before it: the placement host knows, and YU-RIS before its
    characters are placed. Only asked in a game nobody calibrated (page.coveredByPage) */
 /* 2026-12-26 (YU-RIS, cloud runs: a save loaded, its sentence never read) the game asks for a message before it draws any of it
    (native/HookBridge.cs HandWhole), so the box cannot speak for an earlier line yet when it comes. Its first character does */
 boxDrawn(){
  this.nativeLog?.held?.turned?.();this.nativeLog?.glued?.();
  const u=this.underPage;if(!u)return;
  if(this.turnedBox(u.text)){this.underPage=null;this.source(u.m,u.name);}
  else if(this.yurisBody?.serial!==u.serial)this.underPage=null;
 }
 turnedBox(text){return require('./engine-body.cjs').loaded(this)||this.profile?.page?.coveredByPage===true&&(this.pageTurnedTo?.(text)===true||require('./engine-body.cjs').turnedTo(this,text)||!!this.yurisBody&&require('./yuris-draw.cjs').turnedTo(this,text));}
 sact2Hidden(text){const p=this.sact2Paint;return this.enabled===true&&!this.skipKey&&p?.serial===this.serial&&p.line===HookNative.flat(text);}
 set preflight(v){this._preflight=v===true;}
 /* E410: where a flow line sits on the page, from the game's own scripts (null when unknown). */
 flowLayout(text){try{const provider=this.originalText;if(!provider?.flowLayout)return null;const r=this.resolveSource(text);if(!r||r.method==='same-text'/* E520: the place of a repeated line is unknown */||!(r.status==='exact'||r.status==='high'||r.method==='untranslated'))return null;return provider.flowLayout(r.indices)||null;}catch{return null;}}
 constructor(layout,onEvent,spawnHelper=spawn,now=Date.now){this.profile=Profiles.profileFor({});this.layout=typeof layout==='string'?{native:layout,hook:path.join(layout,'hook-runtime')}:layout;this.folder=this.layout.native;this.emit=m=>{this.placesSeen(m);return onEvent(m);};require('./text-sanity.cjs').warmUp();this.spawn=spawnHelper;this.now=now;this.state={hookActive:false,hookAvailable:false,hookThreads:[],processAttached:false,streamSelected:false,receivedText:false,replacementState:'unverified',hookMessage:'Hook 未启用'};this.islandSources=new Map();this.islandDraw=null;this.islandDraws=[];this.islandDelivered=0;this.lastSource="";this.identity="";this.serial=0;this.enabled=false;this.attempt=0;this.retryAt=0;this.watchedAt=now();this.timer=setInterval(()=>this.watch(),1000);this.timer.unref?.();}
 /* 2026-12-23 (euphoria on a test PC: this process stood still for 12 s while a line was drawn; its first tick afterwards found the last
    heartbeat 12 s old and ended a bridge that was working, its heartbeats still unread in the pipe; the line was lost and the original
    came back. A PC that wakes from sleep does the same). Silence only counts while this process listens: by how much its own timer is
    late, it did not. */
 watch(){const now=this.now(),deaf=now-this.watchedAt-1000;this.watchedAt=now;if(deaf>0)this.lastHeartbeat=Math.min(now,this.lastHeartbeat+deaf);this.tick();}
 /* where this hook writes its logs (hook-events.log, engine-draw.log); null when it has no folder. stop() waits for the lines queued there */
 logDir(){return this.layout?.logs||(this.folder?path.join(this.folder,"..","logs"):null);}
 trace(message){try{const file=path.join(this.logDir(),"hook-events.log");require("./log-sink.cjs").append(file,new Date().toISOString()+" "+message+"\n",{rotate:1048576});}catch{}/* 2026-11-21 the live self-check (services/self-check-live.cjs) reads every trace line */try{HookNative.traceTap?.(String(message));}catch{}}
 /* 2026-11-21 layered game profile (core/profiles): kernel <- engine diff <- game diff. Every per-engine / per-game branch of the
    kernel reads this.profile (never the program name); the reader gets the same object as hookState gameProfile. */
 /* run: the game run it is for (runOf), from whoever made it; else the bound game's */
 setProfile(profile,input,run){if(!profile||typeof profile!=='object')return;const before=JSON.stringify(this.bridgeProfile());if(input!==undefined)this.profileInput=input&&typeof input==='object'?input:null;this.profile=require('./owner-tests.cjs').apply(profile,this.ownerTestGrant,{exe:this.profileInput?.exe,engine:profile.engine});this.profileRun=run===undefined?targetOf(this.target):String(run);this.sadisticPage=require('./sadistic-blood-layout.cjs').load(this.profileInput?.exe,this.profile.exeSha256);this.drawSync();this.trace(Profiles.traceLine(this.profile));
  // Script measurements belong to the current session. A new game replaces this evidence even when it has no metrics.
  const folder=this.profileInput?.folder, reader=folder && Profiles.loadEngine(Profiles.engineId(profile.engine))?.dialogueMetrics;
  /* an engine whose hook places text rows in canvas pixels without saying the canvas reads it from the game's files (core/engine-text-rows.cjs) */
  {const id=Profiles.engineId(profile.engine),canvas=id&&Profiles.loadEngine(id)?.canvas;if(typeof canvas==='function')require('./engine-text-rows.cjs').canvasReader(id,canvas);}
  if(this.dialogueMetricFolder!==folder || this.dialogueMetricReader!==reader){
   this.dialogueMetricFolder=folder;this.dialogueMetricReader=reader;
   this.dialogueMetrics=reader ? reader(folder) : null;
  }
  this.notify({gameProfile:this.profile,hookDialogueMetrics:this.dialogueMetrics||null});
  /* HookBridge reads its profile at spawn from MEGULIT_PROFILE, then as a message (native/HookBridge.cs ApplyProfile). */
  const now=this.bridgeProfile();if(this.process&&JSON.stringify(now)!==before)this.send({type:'profile',...now});
  this.catchUp(this.profileRun);}
 setOwnerTestGrant(token){const O=require('./owner-tests.cjs');if(token&&!O.identity(token,this.profileInput?.exe))return false;if(this.ownerTestGrant===token)return;require('./danganronpa-pc-source.cjs').clear(this);this.ownerTestCleanup?.();if(this.ownerTestGrant)O.revoke(this.ownerTestGrant);this.ownerTestGrant=token||null;if(!token)return;const target=this.target;if(!target||!O.bind(token,{pid:target.pid,birth:target.started})){O.revoke(token);this.ownerTestGrant=null;return;}this.ownerTestCleanup=O.onRevoke(token,()=>{this.ownerTestGrant=null;require('./danganronpa-pc-source.cjs').clear(this);this.profile=O.apply(this.profile,null,{});this.enabled=false;this.send({type:'disable',reason:'owner-test-revoked'});this.drawSync();});this.drawSync();}
 /* the part of the profile the bridge reads; keys left at null (kernel rule) are not sent */
 bridgeProfile(){const t=this.profile?.hide?.engineTrial||{},out={};for(const k of ['enabled','unconfirmedLines','clickMs','skipAside'])if(t[k]!==null&&t[k]!==undefined)out[k]=t[k];const profile={engineTrial:out};if(this.profile?.diagnostics?.gpuDrawProbe===false)profile.gpuDrawProbe=false;
  Object.assign(profile,require('./naninovel-ui-source.cjs').bridgeSettings(this.profile));
  if(this.profile?.engine==='bgi'&&this.profile.source?.bgiQuoteSpans===true)profile.bgiQuoteSpans=true;
  /* draw.unityComponents: the NGUI labels the Unity text plugin hides itself; their setter stream is only read */
  {const hides=(Array.isArray(this.profile?.draw?.unityComponents)?this.profile.draw.unityComponents:[]).filter(f=>f==='ngui');if(hides.length)profile.unityPluginHides=hides;}
  if(this.configuredTextTarget)profile.textTarget='unityTmp';
  if(this.nitroplusOwnsText||this.n2systemOwnsText)profile.textTarget='nitroplus';
  /* the observer of the game's own text calls says what the sentence is: the bridge selects no text stream of this game and writes nothing back */
  if(this.aliceOwnsText)profile.textTarget='alicesoft';
  /* asked for and not answered yet: the game is still loading, and a blank written into its strings then names no object (native/HookBridge.cs ScriptStringsHeld) */
  else if(!this.aliceNow?.off&&Profiles.get(this.profile,'draw.aliceText',false)===true&&require('./engine-draw.cjs').settings(this.hookDrawProfile()).aliceText===true)profile.scriptStringsWait=true;
  if(this.profile?.engine==='cmvs'&&this.profile.hide?.gpuBodyRecheck===true)profile.gpuBodyRecheck=true;
  /* 2026-12-06 (WHITE ALBUM2) this game's text never goes through Windows glyph calls: no pass-through trial line (native/HookBridge.cs GlyphAllOk) */
  if(this.profile?.hide?.glyphTrial===false)profile.glyphTrial=false;
  if(this.profile?.hide?.engineAlone===true)profile.engineAlone=true;
  /* the engine reports each line it left undrawn at once: the selected stream's text need not wait 180 ms (native/HookBridge.cs ReaderFlushDelay) */
  if(this.profile?.draw?.engineBody===true)profile.engineBody=true;
  if(this.profile?.hide?.engineOnly===true)profile.engineOnly=true;
  /* 2026-12-22 the bridge's own switches for a game nobody calibrated (core/profiles/defaults.cjs): off unless the profile turns them on */
  if(this.profile?.hide?.engineResync===true)profile.engineResync=true;
  if(this.profile?.hide?.gpuByConvertedText===true)profile.gpuByConvertedText=true;
  for(const key of ['gpuIndexRead','gpuDrawBatches','gpuHoldLine','gpuFollowText','gpuRemember','gpuHoldKnown','gpuInk','gpuPageAdds','gpuTargetMap','twoDotLine'])if(this.profile?.hide?.[key]===true)profile[key]=true;
  if(this.profile?.source?.labelRecheck===true)profile.labelRecheck=true;
  if(this.profile?.choice?.numbered===true)profile.numberedOptions=true;
  if(this.profile?.source?.typedStream===true)profile.typedStream=true;
  for(const key of ['bracketRuby','boxLineWave'])if(this.profile?.source?.[key]===true)profile[key]=true;
  if(this.profile?.draw?.krkrAnyPackage===true)profile.krkrAnyPackage=true;
  if(this.profile?.draw?.krkrStdcall===true)profile.krkrStdcall=true;
  if(this.profile?.draw?.rgssLines===true)profile.rgssLines=true;
  if(this.profile?.hide?.engineRetrial===true)profile.engineRetrial=true;
  if(this.profile?.hide?.engineOpenLine===true)profile.engineOpenLine=true;
  if(this.profile?.page?.scriptWindow===true)profile.scriptWindow=true;
  /* 2026-12-22 HookBridge makes its one-time KiriKiri choices (krkrAnyPackage, krkrStdcall: native/HookBridge.cs KrkrText) only once the
     profile is settled (profileSettled): this game's, its engine known and its exe hash step done, so a seed or a verified calibration
     that knows the game by that hash has had its say */
  if(profileSettled(this))profile.profileSettled=true;
  /* the same without the engine: a game whose engine nobody knows (or names one without a file here) gets this one at least. The hooks every
     string of the program goes through are only read until then (native/HookBridge.cs ScriptStringsHeld) */
  if(hashSettled(this))profile.profileMade=true;
  /* 2026-12-06 (WHITE ALBUM2) a stream's history is not the line on screen right after a live line of the same click (native/HookBridge.cs HistoryCurrent) */
  if(this.profile?.source?.historyAfterLive===false)profile.historyAfterLive=false;
  /* 2026-12-08 emulator guest-string write-back (native/megulithook/GuestText.h), off unless the profile turns it on */
  if(this.profile?.source?.emulatorGuestWrite===true)profile.emulatorGuestWrite=true;
  Object.assign(profile,require('./yuzu-placement.cjs').bridgeSettings(this));
  /* 2026-12-06 the videos this game's seed has a subtitle track for: the bridge reports the script command that plays one (hookCue) */
  {const cues=[...new Set((this.profile?.source?.movieTracks||[]).map(t=>t?.cue).filter(c=>typeof c==='string'&&/^[A-Za-z0-9_.-]{1,40}$/.test(c)))].slice(0,16);if(cues.length)profile.movieCues=cues;}
  /* 2026-11-27 (アイキス3 sexy) the font DLL leaves glyphs after the whole line alone (options in the dialogue font) */if(this.profile?.hide?.glyphAfterLine===true)profile.glyphAfterLine=true;/* 2026-12-15 (engine embed) the hidden line goes back into the engine's string as the hook read it before its filter (native/megulithook/MeguLitBlankMerge.h) */if(this.profile?.hide?.rawBlank===true)profile.rawBlank=true;/* 2026-12-16 an engine with a glyph cache: every glyph of the dialogue font size is drawn blank (native/fontprobe/FontProbe.cpp FONTBLANK) */{const px=this.profile?.hide?.glyphFontBlank;if(Number.isInteger(px)&&px>=6&&px<=200)profile.glyphFontBlank=px;}/* 2026-11-29 the engine's hook text starts with the speaker in these brackets: the GDI hide leaves the name to the game's plate (MeguLitGdiHide.h Brackets) */{const nb=this.profile?.hide?.nameBrackets;if(this.profile?.hide?.nameChannel==='inline'&&typeof nb==='string'&&nb.length===2)profile.nameBrackets=nb;}/* 2026-11-28 (アオイトリ, CMVS) the whole-line sibling of a first-glyph context */if(this.profile?.source?.firstGlyphSiblings===true)profile.firstGlyphSiblings=true;if(this.profile?.source?.firstSentence===true)profile.firstSentence=true;{const sc=this.profile?.source?.stripCodes;if(Array.isArray(sc)&&sc.length)profile.stripCodes=sc.filter(s=>typeof s==='string'&&s&&s.length<=100).slice(0,16);}if(this.sadisticPage)profile.sadisticTrialLayout=true;if(this.profile?.engine==='artemis'&&this.profile?.source?.artemisQuoteSpans===true)profile.artemisQuoteSpans=true;{const skip=this.profile?.source?.autoSelectSkip;if(Array.isArray(skip)&&skip.length)profile.autoSelectSkip=skip.filter(s=>typeof s==='string'&&s&&s.length<=100).slice(0,16);}{const log=this.profile?.source?.logStreamLines;if(Array.isArray(log)&&log.length)profile.logStreamLines=log.filter(s=>typeof s==='string'&&s&&s.length<=100).slice(0,8);}{const keep=this.profile?.source?.keepStream;if(Array.isArray(keep)&&keep.length)profile.keepStream=keep.filter(s=>typeof s==='string'&&s&&s.length<=100).slice(0,8);}{const pieces=this.profile?.source?.embedGlyphPieces;if(Array.isArray(pieces)&&pieces.length)profile.embedGlyphPieces=pieces.filter(s=>typeof s==='string'&&s&&s.length<=100).slice(0,8);}/* 2026-12-08 streams whose hide stays on through a skip burst (native/HookBridge.cs SkipKeepsHidden) */{const keep=this.profile?.hide?.skipHidden;if(Array.isArray(keep)&&keep.length)profile.skipHidden=keep.filter(s=>typeof s==='string'&&s&&s.length<=100).slice(0,8);}
  const include=(key,rule,limit)=>{profile[key]=[...new Set([rule,...(profile[key]||[])])].slice(0,limit);};
  if(this.profile?.engine==='yuris'){
   const d=this.profile.draw;
   // A secondary role must never let generic GDI streams blank the ADV box.
   const yr=Profiles.loadEngine('yuris');
   /* draw.yurisBody: the message stream is hidden by the engine from its first line and placed at the engine's pens (core/yuris-draw.cjs):
      the bridge takes it as the dialogue at that line, and from then on never the font streams (each outline pass, save previews).
      Until the message stream has spoken they stay selectable: a macro script build (0.555) never ends a message with RETURNCODE, and
      YU-RIS2 is all it has (native/HookBridge.cs BodyMessageSpoke) */
   if(d?.yurisMessage===true&&require('./yuris-draw.cjs').profile(this,this.profile).draw.yurisBody===true){
    profile.yurisBody=true;
    include('keepStream','^EmbedYURIS(?:Message|6)$',8);
   }
   /* the hook found this build keeps no positions where they are read and left the layer (core/yuris-draw.cjs): the message hook goes
      with it, and the next line of the streams the game had without it is the dialogue */
   if(d?.yurisMessage!==true&&this.yurisBodyOff&&this.yurisBodyOff===this.identity)include('autoSelectSkip','^EmbedYURISMessage$',16);
   if(d?.yurisBacklog===true&&yr.logLayout(d)||d?.yurisName===true&&yr.nameLayout(d)||
      (d?.yurisChoice===true||d?.yurisMessage===true)&&yr.choiceLayout(d)){
    if(d.yurisMessage!==true)profile.keepGameDialogue=true;
    // These font readers see save previews, log rows and each outline pass before a script stream arrives.
    include('autoSelectSkip','^YU-RIS2?$',16);
    include('keepStream','^EmbedYURIS(?:Message|6)$',8);
   }
  }
  /* draw.engineBody: the stream of the engine's own text layout is the dialogue from its first line (native/HookBridge.cs FirstDialoguePiece) */
  if(require('./engine-body.cjs').asked(this.profile)){
   const B=require('./engine-body.cjs'),own=B.ownStream(this.profile,this),stream=own?B.OWN_STREAM:Profiles.loadEngine(this.profile.engine).bodyStream;
   if(stream)profile.bodyStream=stream;
   const skip=this.profile.hide?.drawsHidden===true&&Profiles.loadEngine(this.profile.engine).bodySkip;
   if(skip)include('autoSelectSkip',skip,16);
   if(own)delete profile.typedStream;/* whole lines */
   if(own)include('autoSelectSkip','^(?!'+stream+'$)',16);
  }
  /* a game with a seed or a calibration keeps the streams it was measured on: the hook of the layer's own stream sits in the game
     whether or not the layer is asked for (native/megulithook/MeguLitBody.h) */
  else if(this.profile?.engine&&Profiles.loadEngine(this.profile.engine)?.bodyStream===require('./engine-body.cjs').OWN_STREAM)include('autoSelectSkip','^'+require('./engine-body.cjs').OWN_STREAM+'$',16);
  if(this.profile?.engine==='catsystem2'){
   const plane=require('./cs2-plane.cjs');
   /* draw.cs2Plane: the bridge takes the text plane's stream as the dialogue at its first line, and no other from then on (the script
      stream runs ahead of the screen, the glyph streams see every plane). A build that left the layer never gets it again */
   if(plane.isOff(this))include('autoSelectSkip','^EmbedCS2Plane$',16);
   else if(this.profile.draw?.cs2Plane===true){profile.cs2Plane=true;include('keepStream','^EmbedCS2Plane$',8);}
  }
  if(this.profile?.engine==='reallive'){
   const d=this.profile.draw;
   if((d?.realliveBacklog===true||d?.sourceHide&3)&&Profiles.loadEngine('reallive').logLayout(d)){
    // The text hook reports the caller's return address. The name window,
    // ruby, menu and page redraws all have the same hook name as the script.
    profile.realliveDialogue=d.engineTable.sites[0]+5;
    if(!(d.sourceHide&1))profile.keepGameDialogue=true;
   }
  }
  if(this.profile?.engine==='nscripter'){
   const ns=require('./profiles/engines/nscripter.cjs'),d=this.profile.draw||{},body=ns.bodyEnabled(d);
   // The title's window menu can be the only stream before the first piece.
   // Also, converting select labels to UTF-8 produces one combined line in
   // the code page streams, even when only choices were requested.
   const log=d.nscripterBacklog===true&&ns.logLayout(d);
   const rows=d.nscripterChoice===true||log;
   if(!body&&rows)profile.keepGameDialogue=true;
   if(body||rows)include('autoSelectSkip','^(?:MultiByteToWideChar|WideCharToMultiByte)$',16);
   if(body||log){
    include('autoSelectSkip','^(?:DrawText(?:Ex)?|(?:Ext)?TextOut)[AW]$',16);
    include('keepStream','^NScripter$',8);
    if(body){
     profile.nscripterBody=true;
     include('skipHidden','^NScripter$',8);
    }
   }
  }
  /* 2026-12-23 (レイジングループ: the load screen's question and slot names became the line at the bottom of the screen, and the question
     went from its own dialog) KEMCO's component gives the line, the name and the choices itself; every other TextMesh is the game's own
     screen, so no generic stream is taken as the dialogue, read or hidden. A stream the user picked stays. */
  if(this.kemcoOwnsText)include('autoSelectSkip','^',16);
  if(this.profile?.engine==='artemis'&&this.profile.source?.artemisIetPages){profile.artemisIetPages=true;if(this.originalText?.artemisIndex){profile.artemisIndex=this.originalText.artemisIndex;profile.artemisOriginalIndex=this.originalText.artemisOriginalIndex;}}
  return profile;}
 /* a game the library knows no engine for: the first page record of an engine text path (krkr -> kirikiri) adds that engine's diff */
 /* run: the bridge's (its messages name the engine), kept as a fact of that run whatever profile is on now. A profile already set for
    the run without an engine is made again; one set later takes the engine from runInput. */
 learnEngine(name,run=this.identity||targetOf(this.target)){try{const id=Profiles.engineId(name);if(!id||!Profiles.loadEngine(id)||factsOf(this,run).engine)return;
  this.runFact(run,'engine',id);}catch{}}
 /* 2026-12-22 one place for what a run learned about its game (factsOf): every profile made for it (the reader's, the self-check's
    layers, the one made here) takes its input through runInput, so none of them drops what another one learned. A fact the run's
    profile does not carry yet makes it again: the live self-check with its layers (services/self-check-live.cjs reprofile), else
    from the profile's input alone. */
 runFact(run,key,value){const before=JSON.stringify(this.bridgeProfile());this.runFacts=this.runFacts||new Map();
  const facts={...factsOf(this,run),[key]:value};this.runFacts.delete(run);this.runFacts.set(run,facts);for(const old of [...this.runFacts.keys()].slice(0,-8))this.runFacts.delete(old);
  if(this.catchUp(run))return;
  const now=this.bridgeProfile();if(this.process&&JSON.stringify(now)!==before)this.send({type:'profile',...now});}
 /* the run's profile made again when it does not carry a fact of the run yet (one set without runInput, or before the fact came).
    An engine name without an engine file of its own (a family the library read off the files) carries no diff: like no name, it gives
    way to the engine the hook named, the same rule as runInput. */
 catchUp(run){const p=this.profile,f=factsOf(this,run);if(this.catching||(this.profileRun??'')!==run||!(f.engine&&!Profiles.loadEngine(p?.engine||'')||f.hash&&p?.exeSha256!==f.hash||readyMissing(p,f)||f.advice===false&&/engine-uncalibrated(?!\+advice-off)/.test(p?.layers||'')||f.noPlaces===true&&!Profiles.placesGivenUp(p)&&Profiles.placesExpected(p)||f.n2systemOff&&p?.draw?.n2systemText===true))return false;
  this.catching=true;try{/* the self-check's own remake can fail (it swallows the error): then the profile is made from the input alone */if(!this.reprofile?.(run)||f.hash&&this.profile?.exeSha256!==f.hash)this.setProfile(Profiles.profileFor(this.runInput(this.profileInput,run)),undefined,run);}finally{this.catching=false;}return true;}
 runInput(input,run){const f=factsOf(this,run),out={...(input||{})};if(f.engine&&!Profiles.loadEngine(Profiles.engineId(out.engine||'')))out.engine=f.engine;if(f.hash)out.exeSha256=f.hash;if(f.ready)out.layoutReady=f.ready;if(f.advice===false)out.advice=false;if(f.noPlaces===true)out.noPlaces=true;if(f.n2systemOff)out.n2systemOff=true;return out;}
 /* the engine side found this build's own text layout (`ToMe_DRAWRUN engine=<e> ready`, core/engine-body.cjs): for a game nobody
    calibrated nothing has to be measured before the hide (the engine file's uncalibratedReady) */
 layoutFound(engine,run=this.identity||targetOf(this.target)){const id=Profiles.engineId(engine);if(!id||factsOf(this,run).ready===id)return;
  const was=this.profile;this.runFact(run,'ready',id);if(this.profile!==was)this.reapplyConfig();}
 layoutLost(engine,run=this.identity||targetOf(this.target)){const id=Profiles.engineId(engine);if(this.layoutOther===engine)this.layoutOther=null;if(!id||factsOf(this,run).ready!==id)return;
  const was=this.profile;this.runFact(run,'ready','');if(this.profile!==was)this.reapplyConfig();}
 /* the result of a run's exe hash step (services/self-check-live.cjs hashStep): the hash, or '' when it could not be made. A failed
    step settles the profile as it is (profileSettled), so HookBridge gets the message that starts KrkrText. */
 exeHashed(key,run){this.runFact(String(run),'hash',/^[0-9a-f]{64}$/.test(String(key||''))?String(key):'');if(Profiles.get(this.profile,'draw.glyphWatch',false)===true||Profiles.get(this.profile,'draw.engineBody',false)===true||Profiles.get(this.profile,'draw.aliceText',false)===true)this.drawSync();}
 static runOf(pid,started){return runOf(pid,started);}
 notify(v){
  // Clears and side streams can bypass emitSource. Metadata belongs to
  // this occurrence of the line, even when the next one has the same text.
  if(this.state.hookColorSpeaker&&'hookSource' in v&&!('hookColorSpeaker' in v))v={...v,hookColorSpeaker:''};
  if(this.state.hookScriptFields&&!('hookScriptFields' in v)&&
    (v.hookActive===false||'hookSource' in v&&(!v.hookSource||v.hookSource!==this.state.hookSource||
     'hookSequence' in v&&v.hookSequence!==this.state.hookSequence)))v={...v,hookScriptFields:null,...(this.state.hookScriptReading&&{hookScriptReading:false})};
  if('hookSource' in v&&!('hookSourceColors' in v)&&this.state.hookSourceColors?.length)v={...v,hookSourceColors:v.hookSource===this.state.hookSource?this.state.hookSourceColors:[]};if(Object.entries(v).every(([k,value])=>this.state[k]===value))return;this.state={...this.state,...v};this.emit({type:'hook',...v});
  if(this.engineDraw&&this.profile?.engine==='spikechunsoft'&&('hookSource' in v||'hookActive' in v||'hookSourceOrigin' in v))require('./spike-draw.cjs').sync(this);
 }
 /* 2026-11-21 (owner, test pack v5 ファタモルガーナの館 03:32:53Z: 「校准当前句」 gave way to measure the original, the measurement was
    cancelled and the hide never came back: the Japanese gone, the original showing, the calibration stuck at 正在测量当前句…).
    Automatic preflight uses the short baseline cap. A player-requested measurement supplies its own bounded window:
    then preflight is off, the hide and the replacement are back (onGiveWayCapped tells the controller to finish). */
 capGiveWay(restart=false){if(this.preflight!==true){clearTimeout(this.giveWayTimer);this.giveWayTimer=null;return;}const limit=this.manualStyleWindow||HookNative.GIVE_WAY_MS;
  if(!restart&&this.giveWayTimer&&this.giveWayLimit===limit)return;
  clearTimeout(this.giveWayTimer);this.giveWayLimit=limit;
  this.giveWayTimer=setTimeout(()=>{this.giveWayTimer=null;if(this.preflight!==true)return;this.preflight=false;this.calibrating=false;try{this.trace('preflight give way capped at '+limit+' ms: hiding and replacement restored');}catch{}try{this.onGiveWayCapped?.();}catch{}if(this.preferences&&this.windowState)this.configure(this.preferences,this.windowState);},limit);this.giveWayTimer?.unref?.();}
 /* 2026-11-21 (engine-draw, Fata v5: #choiceframe and #clearline never reached the game): the game's pid lives in configure()'s window
    state and the target, never in this.state (the hook's notify state); reading this.state.gameProcessId gave 0, so the engine-draw
    control file (%TEMP%\MeguLit\draw\<pid>.txt) was never written */
 /* the profile is this run's; known: its engine is known too (text-paths-launch.cjs resume) */
 profileReady(known){return known?profileSettled(this):!!this.profile&&!!this.target&&this.profileRun===targetOf(this.target);}
 gamePid(){return Number(this.target?.pid||this.windowState?.gameProcessId||this.state?.gameProcessId)||0;}
 resetSourceSession(){
  // Page and OCR history belong to the bound process, even if no HookBridge could start for it.
  this.movies?.stop('the game session ended');this.movies=null;
  if(this.guestPage)require('./yuzu-placement.cjs').reset(this);
  this.guestSettings='';this.guestLine=0;
  clearTimeout(this.ocr?.timer);clearTimeout(this.ocr?.emptyTimer);
  this.ocr=null;this.artScan=null;
  this.pageText=null;
  this.pageSaidSame=false;
  this.hookRecent=[];
  this.recentSources=[];this.wordsDrawn=[];this.storySaid=false;clearTimeout(this.askedName?.timer);this.askedName=null;
  this.loopGuard=null;
  this.pageQueue=null;
  this.advanceTimes=[];
  clearTimeout(this.nativeLog?.timer);
  this.nativeLog=null;
  clearTimeout(this.boxBlink?.timer);
  this.boxBlink=null;this.hiddenLine=null;
  this.engineDialog=undefined;this.scriptStopped=false;this.stoppedLines=[];clearTimeout(this.krkrChoicePage?.timer);this.krkrChoicePage=null;this.krkrLineShown=false;
  this.sact2Paint=null;
  this.unityBox=null;
  this.lastSource='';
  this.lastSourceAt=0;
  /* Codex #1267: a screen of past lines (pending or shown) and a dated-screen recheck belong to the old process too; a hidden line
     is shown again so the next game does not start under it */
  const P=this.pastScreen;this.pastScreen=null;clearTimeout(P?.timer);clearTimeout(this.artRecheck);this.artRecheck=null;this.artDates=0;
  if(P?.hidden)this.emit({type:'hookDialog',engine:'pastlines',visible:true});
  this.reallivePage=null;require('./engine-body.cjs').reset(this);
  this.spikePending=this.spikeVisible=this.spikeRetired=null;
  require('./artemis-dialog-layer.cjs').reset(this);require('./engine-text-rows.cjs').reset(this);require('./engine-log.cjs').reset(this);require('./siglus-draw.cjs').reset(this);
 }
 configure(preferences,state,{restartGiveWay=false}={}){if(this.disposed)return;const namesWas=this.namePlateHideWanted();this.preferences=preferences;if(namesWas!==this.namePlateHideWanted())queueMicrotask(()=>{
   if(this.disposed)return;
   try{this.drawSync();}catch{}
   if(this.glyphNamesRequested)this.setGlyphExtras({names:true});
   if(this.state?.hookSpeaker)this.notify({hookSpeakerPlate:this.speakerPlate(this.state.hookSpeaker)});
  });
  this.windowState=state;this.capGiveWay(restartGiveWay);const pid=Number(state.gameProcessId),hwnd=String(state.gameHwnd||'');this.wanted=(preferences.hookAutoStart||['hook','local'].includes(preferences.maskMode))&&preferences.bindEnabled===true&&preferences.hookProfile!=='off';if(this.nativeRuby&&(this.nativeRuby.pid!==pid||this.nativeRuby.started!==String(state.gameStarted||'')))this.clearNativeRuby();
  const previous=this.target;
  this.target=Number.isSafeInteger(pid)&&pid>0&&/^\d{1,19}$/.test(hwnd)?{pid,hwnd,name:String(state.processName||''),started:String(state.gameStarted||'')}:null;
  if(previous?.pid!==this.target?.pid||previous?.started!==this.target?.started){
   this.resetSourceSession();this.finishStreamProbe('');
   if(this.state.hookRecovering)this.notify({hookRecovering:false,hookSource:null});
   this.gaveUp=null;this.retryAt=0;this.attempt=0;this.deniedAttempt=0;
   if(this.state.hookGaveUp||this.state.hookPermissionNotice||this.state.hookBlockedNotice){
    this.notify({hookPermissionNotice:null,hookBlockedNotice:null,hookGaveUp:false,hookReselectState:''});
   }
  }
  if(this.ownerTestGrant&&(!this.target||!require('./owner-tests.cjs').bind(this.ownerTestGrant,{pid:this.target.pid,birth:this.target.started})))require('./owner-tests.cjs').revoke(this.ownerTestGrant);if(this.profile&&this.gamePid()!==(this.drawPid||0)){this.drawPid=this.gamePid();try{this.drawSync();}catch{}}/* a profile that came before the game's pid writes its control file now */
  if(!this.wanted||!this.target){this.stop(false);return;}if(this.process&&(this.pid!==pid||this.started!==this.target.started))this.stop(false);
  /* E285 (user: Alt+H also switched off the translation the game draws itself): Alt+H hides MeguLit's own layers; the
     game keeps drawing the written-back translation until its own switch is turned off. */
  /* Text architecture: with 文字显示 = compositor the game's own drawing must turn into glyph dots, so replacement is on and the bridge is in dot mode (write-back streams included) */
  /* E610: overlay placement keeps write-back on between calibrations because the engine reports glyph positions. 2026-11-15 (死に逝く君、館に芽吹く憎悪, 1.4.9/1.4.10: 「本次校准未完成」 every time): a calibration measures the game's own pixels, so while one runs (calibrating + preflight) the game must draw its original like any embed stream; placement kept the KiriKiri line invisible and the probe never saw it */const layoutWaits=this.layoutWaits;this.syncGlyphUse();const showOriginal=this.calibrating===true&&this.preflight===true||layoutWaits;/* 2026-11-21 (1.4.22 test, ファタモルガーナの館: read mode lost the Japanese and the render mode flapped custom <-> read) read mode
     (隐藏游戏原文 off: the user's switch, text effects, a read seed or calibration) means the game keeps its own text: MeguLit's own
     text output no longer forces the hide on (it did, whenever the selected stream was not GDI-less, so the KiriKiri page DLL kept
     drawing at opacity 0 and the glyph layer kept blanking while the reader drew the translation only) */
  /* 2026-12-26 (ファタモルガーナの館, first start after an install: the reader page never finished loading, the original was hidden all the
     same and nothing stood in the box for 11 minutes) while the page is not up, or is loading again, nobody draws the line: every engine keeps
     its original, as with Alt+H. The page's ready asks again (services/runtime.cjs readerHealth) */
  const coverOn=state.coverEnabled!==false&&this.readerPageReady?.()!==false;
  const shown=state.bound===true&&coverOn;if(this.process&&shown!==(this.coverTold!==false)){this.coverTold=shown;this.send({type:'cover',on:shown});}
  // A renderer can take over the original only while its cover can draw the replacement.
  const rendererOwnsText=coverOn&&!showOriginal&&(!this.configuredTextTarget||preferences.hookProfile!=='read')&&preferences.hookHide!==false&&
   (this.compositedFn?.()===true||this.ownTextFn?.()===true&&!this.gdilessSelected());
  /* the game never draws MeguLit's translation (owner 2026-12-10): the write-back hides a line only while MeguLit draws it */
  const allowEmbed=preferences.hookProfile!=='read'&&!this.preflight&&!layoutWaits&&coverOn;
  /* 2026-12-19 (owner, 沙耶の唄 with 文字显示 = 阅读窗口: no reader line): an engine-table hide that needs no dialogue stream leaves the line
     to the reader, in the game picture or in the reader window alike; it follows 隐藏游戏原文 and Alt+H, not the 文字显示 choice.
     AliceSoft: only while MeguLit draws in the text's own place. In the reader window or the 悬浮框 the observer goes on reading, and
     hiding is decided as for any other game */
  const inPlace=HookNative.inPlace(preferences);
  const engineTableBody=coverOn&&!showOriginal&&(this.profile?.draw?.engineTable?.engine==='nitroplus'&&Profiles.get(this.profile,'draw.sourceHide',0)>0||this.n2systemOwnsText&&this.n2systemPlaced||this.aliceOwnsText&&inPlace);
  let enabled=state.bound===true&&(rendererOwnsText||allowEmbed||engineTableBody&&preferences.hookHide===true&&preferences.hookAutoStart===true&&!this.streamProbe);/* 2026-11-16 (QQ group, Fate/stay night with a Traditional Chinese patch: neither the game's text nor MeguLit's): the selected stream carries no Japanese the reader can draw, so hiding the game's own line leaves nothing on screen. Every engine: the game keeps its text until a Japanese line comes again (japaneseGuard). */if(this.noJapaneseSource===true&&this.noJapanesePid===pid)enabled=false;
  /* only the layout calibration holds the hide back: an engine that finds its own text layout once it is asked to hide is asked all the
     same (sourceHideWanted). Not asked, it never said where its characters are, and the calibration never gave way to it */
  this.layoutHeld=layoutWaits&&state.bound===true&&coverOn&&!this.preflight&&!(this.noJapaneseSource===true&&this.noJapanesePid===pid)&&preferences.hookHide!==false&&
   (preferences.hookProfile!=='read'||!this.configuredTextTarget&&(this.compositedFn?.()===true||this.ownTextFn?.()===true&&!this.gdilessSelected()));
  const route=this.renderRoute(preferences,enabled);if(this.process&&(enabled!==this.enabled||route!==this.route)){
   // Every engine toggles hiding in place (E215): the bridge only flips its replacement switch. Detaching and
   // re-injecting the same game process on each mode change (calibration, preflight) made the overlay flicker and
   // crashed CLANNAD HD (Siglus) without an error; it also dropped the first line after calibration.
   if(route!==this.route)this.trace('render mode switched in place '+this.route+' -> '+route);else this.trace('replacement '+(enabled?'resumed':'paused')+(this.preflight?' for baseline':''));this.enabled=enabled;this.route=route;this.verified=false;this.notify({hookSpeakerPlate:this.speakerPlate(this.state.hookSpeaker)});if(enabled){this.handedBack=null;this.layoutHideOn();if(this.gameLine)this.layoutHold(true);this.send({type:'enable'});}else{if(layoutWaits)this.handBack();this.send({type:'disable',reason:preferences.hookProfile==='read'?'reader-profile':layoutWaits?'layout-calibration':this.preflight?'reader-preflight':state.bound!==true?'reader-unbound':'cover-disabled'});}
   }
  const needsRenderer=this.profile?.engine==='nscripter'||(this.profile?.engine==='majiro'&&Profiles.loadEngine('majiro').roleMask(this.profile.draw)>0)||
   (this.profile?.engine==='cmvs'&&this.profile.draw?.cmvsBacklog===true);
  // Before the first stream exists, 'read' is also the discovery plan. Only
  // the interpreter's explicitly enabled body can be hidden that early.
  const nscripter=this.profile?.engine==='nscripter';
  const pendingBody=preferences.hookProfile==='read'&&preferences.hookHide===true&&preferences.hookAutoStart===true&&!this.streamProbe&&(
   nscripter&&require('./profiles/engines/nscripter.cjs').pendingBody(this.profile.draw,this.state)||
   /* draw.yurisBody: the message is hidden at its own instruction, before any stream is chosen (core/profiles/engines/yuris.cjs) */
   ['yuris','catsystem2'].includes(this.profile?.engine)&&Profiles.loadEngine(this.profile.engine).pendingBody(this.profile.draw,this.state)||
   engineTableBody);
  // The separate reader window replaces dialogue but cannot draw on buttons or history rows.
  this.nscripterBodyOnly=nscripter&&(preferences.textRenderer==='overlay'||pendingBody);
  const rendererReady=!needsRenderer||(rendererOwnsText||this.nscripterBodyOnly)&&!this.preflight;
  this.hidingWanted=HookNative.nscripterHiding({enabled,hookHide:preferences.hookHide,hookProfile:preferences.hookProfile,showOriginal,rendererReady,pendingBody});
  this.aliceHoldFirst(coverOn&&!(this.manualStyleWindow>0)&&inPlace&&state.bound===true&&preferences.hookHide===true&&preferences.hookAutoStart===true&&!this.streamProbe);
  this.syncEngineHide();
  if(this.process&&this.profile?.engine==='spikechunsoft')require('./spike-draw.cjs').sync(this);
  require('./yuzu-placement.cjs').sync(this);if(!this.process&&this.now()>=this.retryAt)this.start(this.target);this.syncMarker();this.syncGlyphMode();GlyphLook.ready(this);this.syncSourceHide();this.syncLayerRoles();if(this.engineBodyMissed)require('./engine-body.cjs').missed(this);}
 renderRoute(p,enabled){
  if(!this.configuredTextTarget&&!(this.noJapaneseSource&&this.noJapanesePid===this.pid))return enabled?(p?.hookProfile==='embed'?'embed':'custom'):'read';
  return p?.hookProfile==='read'||p?.hookProfile==='off'?'read':p?.hookProfile==='embed'?'embed':'custom';}
 setSourceLanguage(value){/* 'zh!': the library knows this build shows Chinese (contentLanguage); 'zh': only inferred, a Japanese line may overturn it */const language=value==='zh'||value==='zh!'||value==='ja'?value:'';if(language===this.sourceLanguage)return;this.sourceLanguage=language;if(this.process&&language)this.send({type:'sourceLanguage',value:language});}
 syncTextMarks(){if(!this.process||this.marksOn)return;const sel=(this.state.hookThreads||[]).find(t=>t.selected)||(this.state.hookThreads||[]).find(t=>this.selectedId&&t.id===this.selectedId);if(this.compositedFn?.()===true&&!this.textPathActive&&sel&&(this.noDotLines||0)>=2){this.marksOn=true;this.send({type:'textMarks',on:true});this.trace?.('text marks on: stream '+sel.id+(sel.embeddable===true?' (write-back)':' (per-character argument hook in the DLL)')+' gets no glyph dots');}}
 syncGlyphMode(){if(!this.process)return;/* a ③ path for an engine without GDI glyphs (Unity, web) owns this game's text: no glyph dots (its text setters must not wait on the dot pass-through). KiriKiri / Ren'Py keep the dots: lines ③ cannot place (custom message layers) are still hidden as dots and drawn by the compositor instead of being blanked with nothing drawn */const own=this.ownTextFn?.()===true,want='blank'/* 2026-11-21 dot glyphs retired (owner: 打点可以不要了): never asked for, whatever the renderer */,sel=(this.state.hookThreads||[]).find(t=>t.selected)||(this.state.hookThreads||[]).find(t=>this.selectedId&&t.id===this.selectedId),ro=this.readOnly&&this.readOnly.serial===this.serial?this.readOnly:(this.readOnly={serial:this.serial,ids:new Set()});if(sel&&(sel.embeddable!==true||sel.hideOnly===true))ro.ids.add(sel.id);/* hide-only = no write-back either *//* a stream first listed read-only stays so for this game: a GDI hide probe later lists it as clearable, which is no write-back */const blind=want==='dot'&&!!sel&&ro.ids.has(sel.id);if(sel)this.selectedId=sel.id;/* the bridge's own auto-select is remembered too: a later stream list without the flag must not turn blind off */const key=want+'|'+blind+'|'+(sel?sel.id:'')+'|'+this.serial;/* a newly chosen stream gets the mode again: the bridge arms its line reports for the selected stream when the mode arrives */if(this.glyphKey===key)return;this.glyphKey=key;/* dot-blind for a read-only dialogue stream: its text arrives after the glyphs (AdvHD, KiriKiri2 read-only streams), so the glyphs under the dialogue font are dotted without waiting for the line *//* overlay placement (2026-11-14): blank glyphs on every selected stream, write-back ones pass their text through unchanged so the game lays it out itself *//* E610 (DDLC Plus live, beta.43: with overlay placement the TextTypewriterEffect stream passed its text through and waited for GDI glyph blanking; Unity draws its text with its own atlases, so nothing hid the original and no glyph positions came back). A stream of a Unity hook (Mono JIT or IL2CPP) has no GDI glyphs: without the ③ text path it is hidden by write-back like any writable stream. */const gdiless=this.gdilessSelected(sel);/* incr9 2026-11-21: blank on a writable stream = the bridge hides this game's dialogue glyphs (overlay-placement glyphBlanking) */this.glyphBlankWritable=want==='blank'&&!!sel&&sel.embeddable===true&&!blind;this.send({type:'glyphMode',mode:want,all:want==='dot'||own&&!this.textPathActive&&!gdiless,blind});this.trace?.('glyph mode '+want+(blind?' blind':'')+(sel?' stream='+sel.id+(sel.embeddable===true?' writable':' read-only'):' no stream'));}
 tick(){if(this.ownerTestGrant)this.drawSync();
  if(this.process&&this.state.hookRecovering&&!this.streamProbe&&this.recoveryUntil&&this.now()>=this.recoveryUntil){
   this.recoveryUntil=0;this.notify({hookReselectState:'timedOut'});
  }
  if(this.streamProbe?.until&&this.now()>=this.streamProbe.until){this.streamProbe.until=0;this.notify({hookReselectState:'timedOut'});}
  if(!this.disposed&&!this.stopPending&&this.stopError&&this.clearExitedBridgeStop())this.stop(false);
  if(this.gaveUp&&this.target&&this.gaveUp!==this.target.pid+'|'+this.target.started){this.gaveUp=null;this.attempt=0;this.retryAt=0;}/* #468 (寒蝉 rig, 2026-11-20: the bridge waits up to 12 s for the hook loader while it injects and sends nothing; a Unity game busy starting took that long, the 12 s heartbeat ended the bridge mid-handshake, the DLL stayed injected but never connected again and the game hung): until the bridge reports the process attached it gets HOOK_ATTACH_GRACE_MS */if(this.process&&this.now()-this.lastHeartbeat>(this.state.processAttached===true?12000:HOOK_ATTACH_GRACE_MS)){const old=this.process;this.process=null;++this.serial;old.kill();this.retry('Hook 通信无响应');}if(!this.process&&this.wanted&&this.target&&this.now()>=this.retryAt)this.start(this.target);}
 /* the engine's text window state (ToMe_DIALOG); lines held during a moment's hide are dialogue when it comes back */
 /* page.scriptWindow (native/krkrtext/script.inc st.stopTick): the script stands and the message layers get nothing, so what the game draws
    is a settings page's preview or a title, not a line. `ran`: the script went on for a second without a character on the message path; a
    game that draws its story another way spoke in that second, and those lines are taken now. A line already up is not touched */
 scriptState(stopped,ran){this.scriptStopped=stopped;require('./krkr-choice-page.cjs').stopped(this,stopped);const kept=this.stoppedLines||[];this.stoppedLines=[];if(stopped)return;if(ran)for(const x of kept)if(this.now()-x.at<=1300)this.source(x.m,x.name);}
 /* 2026-12-31: a line that came later than those 0.6 s went to the art text for good, also where the window then opened for it. The window back and
    nobody has pressed since that line: it is the one in the box (after a press the box opens for the next one) */
 dialogState(visible){const waited=visible?this.hiddenLine:null;if(visible)this.hiddenLine=null;if(visible&&this.engineDialog!==true)this.engineOpenedAt=this.now();this.engineDialog=visible;this.engineDialogAt=this.now();if(visible&&this.boxBlink){const b=this.boxBlink;this.boxBlink=null;clearTimeout(b.timer);this.trace('line kept as dialogue: the text window was hidden only for a moment');for(const x of b.lines)this.source(x.m,x.name);}else if(waited&&!(this.advanceTimes||[]).some(t=>t>waited.at)){this.trace('the text window is back with the line that came while it was away');this.source(waited.m,waited.name);}}
 // Keep learned page layout across a transport loss, but never join new text
 // to an unconfirmed line, or suppress a fresh redraw as an old duplicate.
 retireLine(){
  clearTimeout(this.skipBurst?.settle);clearTimeout(this.skipBurst?.cap);
  this.skipBurst=null;this.skipKey=false;
  clearTimeout(this.advTextTimer);this.advBeginAt=this.advOwnAt=0;this.advDrawn=null;
  clearTimeout(this.nameLateTimer);this.nameLateTimer=null;this.speaker=null;
  this.selectBatch?.stop();this.clearChoices('bridge disconnected');
  this.lastAuxText=null;this.auxRecent=[];this.writeback=null;
  this.pageReset();this.krkrChars=null;this.islandSources.clear();this.islandDraw=null;this.islandDraws=[];this.islandDelivered=0;
  clearTimeout(this.islandTimer);clearTimeout(this.sourceTimer);clearTimeout(this.sourceDeadline);
  this.sourceDeadline=null;this.pendingSource=null;
  const page=this.pageText;
  this.resetSourceSession();
  if(page){page.recent=[];page.display='';this.pageText=page;}
  this.lastSourceStream='';this.captureBurst?.(false);
 }
 retry(message,code,access={}){
  // The web session outlives the failed bridge. Never leave its current page blank during backoff.
  if(this.enabled)this.send({type:'disable',reason:'bridge-disconnected'});
  this.verified=false;this.enabled=false;
  this.retireLine();
  const disconnected={hookActive:false,processAttached:false,streamSelected:false,receivedText:false,replacementState:'unverified',hookThreads:[],
   hookSource:null,hookSourcePreview:false,hookSourceOrigin:'',hookSpeaker:'',hookScriptId:'',hookChoices:null,hookPlacedChoices:false};
  /* 2026-12-18 (player, 魔法少女ノ魔女裁判: security software held the injection back; the game was never elevated). Access denied (Win32 5)
     is only taken for an elevated game when the bridge saw the game's token elevated and its own not: that cannot change while this game
     runs, so reconnecting stops and the administrator card shows. Any other denial (security software, or elevation that could not be
     read) is not called administrator: the usual reconnect backoff goes on without counting towards giving up (nothing reached the
     game), so a bridge attaches by itself once the security software lets MeguLit in. */
  const denied=code===5&&this.target?.pid===this.pid&&this.target.started===this.started;
  if(denied&&!(access.gameElevated===true&&access.bridgeElevated!==true)){
   this.deniedAttempt=(this.deniedAttempt||0)+1;this.retryAt=this.now()+Math.min(30000,1000*2**Math.min(this.deniedAttempt-1,5));
   this.trace('hook access denied, game elevated='+String(access.gameElevated??'unknown')+'; reconnecting ('+message+')');
   this.notify({...disconnected,hookRecovering:true,hookGaveUp:false,hookReselectState:'accessBlocked',hookBlockedNotice:HOOK_BLOCKED_NOTICE,hookMessage:HOOK_BLOCKED_NOTICE.zh});
   return;
  }
  if(denied){
   const hookPermissionNotice={
    zh:'游戏可能以管理员权限运行，MeguLit 读不到文字。常见原因是 Steam 设置了「以管理员身份运行」。请取消后完全退出 Steam，再重开 Steam 和游戏。也可以右键 MeguLit → 属性 → 兼容性，勾选「以管理员身份运行此程序」',
    en:'MeguLit cannot read the game’s text. A common cause is Steam running the game as administrator. Turn off “Run as administrator” for Steam, fully exit and restart Steam, then reopen the game. Or right-click MeguLit → Properties → Compatibility and check “Run this program as an administrator.”',
    ja:'MeguLit がゲームのテキストを読み取れません。よくある原因は、Steam がゲームを管理者権限で起動したことです。Steam の「管理者として実行」を解除し、Steam を完全に終了してから Steam とゲームを再起動してください。または MeguLit を右クリックし、「プロパティ」→「互換性」で「管理者としてこのプログラムを実行する」にチェックを入れてください',
   };
   this.retryAt=Infinity;this.streamProbe=null;
   this.notify({...disconnected,hookRecovering:false,hookGaveUp:true,hookReselectState:'permissionDenied',hookPermissionNotice,hookBlockedNotice:null,hookMessage:hookPermissionNotice.zh});
   return;
  }
  this.retryAt=this.now()+Math.min(30000,1000*2**Math.min(this.attempt++,5));
  // After the last attach attempt there is no bridge to probe. The same game can still retry on request.
  if(this.attempt>=HOOK_RETRY_MAX&&this.target){
   this.gaveUp=this.target.pid+'|'+this.target.started;this.retryAt=Infinity;this.streamProbe=null;
   this.notify({...disconnected,hookRecovering:false,hookGaveUp:true,hookReselectState:'connectionFailed',hookMessage:'钩子连续 '+this.attempt+' 次没能接上这局游戏，已停止重连，可手动重新选取文本流或关闭隐藏游戏原文'});
   this.trace('hook reconnect given up after '+this.attempt+' attempts ('+message+')');return;
  }
  this.notify({...disconnected,hookRecovering:true,hookMessage:message+'；正在自动重连'});
 }
 start({pid,hwnd,name,started}){if(this.disposed||this.stopPending||this.stopError||this.state.hookPermissionNotice)return;if(!/^[A-Za-z0-9_\-. \u0080-\uffff]{1,100}$/.test(name)||!/^\d{10,20}$/.test(started))return;this.drawSync();
  /* MeguLit was killed while the game ran on: its control file still asks for the hide, and the game would lose its text to a reader that has nothing yet */
  if(this.engineDraw?.pid!==pid)try{require('./engine-draw.cjs').clearLeft(pid);}catch(error){this.trace('left control file '+error.code);}
  // Do not keep re-attaching to a game process that has exited; wait for the window bridge to bind the new one.
  if(this.spawn===spawn)try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH'){this.retryAt=this.now()+3000;this.notify({hookActive:false,processAttached:false,streamSelected:false,receivedText:false,hookMessage:'游戏进程已退出，等待游戏重新启动后自动绑定'});return;}}
  // A HookBridge built while ToMe ran is staged as HookBridge.updated.exe and installed here, before the bridge starts.
  const staged=path.join(this.folder,'HookBridge.updated.exe');if(fs.existsSync(staged))try{fs.copyFileSync(staged,path.join(this.folder,'HookBridge.exe'));fs.unlinkSync(staged);}catch{}
  require('./spike-draw.cjs').start(this,pid);
  if(this.profile?.draw?.spikechunsoftInput===true&&require('./danganronpa-pc-source.cjs').allowed(this)){const draw=this.ensureEngineDraw(pid);draw.transport.flush(draw.cfg,draw.entries);}HookNative.syncShippedHook(this.folder);
  HookNative.fetchRuntimeDump(this.folder);
  const root=this.layout.hook,required=['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'],missing=required.filter(n=>!fs.existsSync(path.join(root,n)));if(missing.length||!fs.existsSync(path.join(this.folder,'HookBridge.exe'))){require('./yui-journal.cjs').mark('hook-components-missing');this.retryAt=this.now()+30000;this.notify({hookMessage:'Hook 组件缺失：'+missing.join('、'),hookAvailable:false});return;}
  this.flowPage=FLOW_PAGE_EXES.test(name);this.flowGridName=(FLOW_GRIDS.find(([re])=>re.test(name))||[])[1]||'';  const identity=pid+"|"+started;if(identity!==this.identity){/* 2026-11-16 (沙耶の唄 restarted: its first line was taken for a LOG replay of the previous run and dropped) the LOG detector's seen lines belong to one game process */if(this.nativeLog){clearTimeout(this.nativeLog.timer);this.nativeLog=null;}this.pageText=null;this.doubles=null;this.glyphColors=null;this.drawnProof=null;this.layoutLearn=null;this.layoutOther='';this.textPathActive=false;this.marksOn=false;this.noDotLines=0;this.lastSource="";this.lastSourceAt=0;this.preferredThread=null;this.remembered=null;this.identity=identity;this.state.hookFramework=null;this.state.hookEmbedPending=false;}this.pid=pid;this.started=started;/* whether MeguLit's layer is on the screen: without it the bridge leaves every line to the game (native/GpuHideLayer.cs CoverOff) */this.coverTold=this.windowState?.bound===true&&this.windowState.coverEnabled!==false&&this.readerPageReady?.()!==false;this.enabled=this.preferences?.hookProfile!=='read'&&!this.preflight&&this.coverTold;this.route=this.renderRoute(this.preferences,this.enabled);this.markerKey='';this.state={...this.state,processAttached:false};/* a new bridge has the attach grace until it reports the process attached */this.lastHeartbeat=this.now();const serial=++this.serial;let child;try{child=this.process=this.spawn(path.join(this.folder,'HookBridge.exe'),[String(pid),hwnd,name,started,...(!this.enabled||this.route==='read'?['--read-only']:this.route==='embed'?['--official-embed']:[])],{cwd:this.folder,windowsHide:true,stdio:['pipe','pipe','ignore'],/* dot mode from the start: the bridge pre-selects the dialogue stream when its hook goes in */env:{...process.env,/* this launch's adapt component hook DLL (services/adapt-components.cjs hookEnv) */...require('../services/adapt-components.cjs').hookEnv(name),MEGULIT_PROFILE:JSON.stringify(this.bridgeProfile()),MEGULIT_COVER_OFF:this.coverTold?'':'1',...(this.sourceLanguage?{MEGULIT_SOURCE_LANGUAGE:this.sourceLanguage}:{}),...require('./glyph-dots.cjs').bridgeEnv(path.join(this.folder,'..')),...(this.compositedFn?.()===true?{MEGULIT_GLYPH_MODE:'dot',MEGULIT_GLYPH_ALL:'1'}:{})}});}
  /* Windows out of memory, or the bridge held back by security software: Node throws here instead of emitting 'error'. This runs from the
     one-second timer, so it ended the service in the middle of a game (#2832, #2891); it is a bridge that did not start, like any other */
  catch(error){if(error.syscall!=='spawn')throw error;this.trace('hook bridge did not start: '+error.message);this.retry('Hook 连接组件无法启动（'+error.code+'）');return;}
  child.stdin.on('error',()=>{});if(this.enabled)this.send({type:'enable'});
  /* HookBridge does not take a MEGULIT_PROFILE longer than 8192 characters (ProfileFromEnv): such a profile goes as a message */
  {const now=this.bridgeProfile();if(JSON.stringify(now).length>8192)this.send({type:'profile',...now});}
  if(this.readerWheelMode)this.send({type:'wheelHold',mode:this.readerWheelMode});
  require('./engine-learned.cjs').offer(this);
  let bridgeError='',bridgeErrorCode=null,bridgeAccess={};
  const failed=()=>{if(serial!==this.serial)return;if(this.guestPage)require('./yuzu-placement.cjs').reset(this);if(this.naninovelMenuOpen){this.naninovelMenuOpen=false;this.menuVisibility(false);}if(this.naninovelOptions)this.clearChoices('choice bridge closed');this.process=null;++this.serial;/* Yui: the bridge stopped on its own while the game still runs (a stop asked by core changes the serial first; a game that exited takes its bridge with it) */try{process.kill(pid,0);require('./yui-journal.cjs').mark('game-hook-stopped');}catch{}this.retry(bridgeError||'Hook 连接停止',bridgeErrorCode,bridgeAccess);};
  child.on('error',failed);
  // The final hookError can still be in stdout when the child emits exit.
  child.on('close',failed);
  const naninovelPanels=new Map(),naninovelMenus=new Set(),streamSelections=new Map();
  createInterface({input:child.stdout}).on('line',this.bridgeLine=line=>{if(serial!==this.serial||line.length>30000)return;this.keepsUp();let m;try{m=JSON.parse(line);}catch{return;}
   // Drain diagnostics after exit, never dialogue from a retired process.
   if((child.exitCode!=null||child.signalCode!=null)&&m?.type!=='hookError')return;
   if(this.state.hookRecovering&&m?.origin==='history')return;
   if(GlyphLook.hold(this,m))return;
   this.lastHeartbeat=this.now();/* Cardinal's tape (core/cardinal/tape.cjs) */cardinalTape.record('hb',m);/* 2026-11-13 replay recording: MEGULIT_HOOK_RECORD=<file.jsonl> keeps every bridge message with its time (validation/hook-replay) */if(process.env.MEGULIT_HOOK_RECORD&&m.type!=='hookHeartbeat')try{fs.appendFileSync(process.env.MEGULIT_HOOK_RECORD,JSON.stringify({t:this.now(),m})+'\n');}catch{}
   // A calibrated dialogue bitmap owns the whole line. ANSI font probes can
   // otherwise publish a second copy or turn the font name into a nameplate.
   if(['hookSource','hookAuxText','hookName','hookPageText'].includes(m.type)&&
      (this.textPath?.formActive||this.engineOwnsText))return;
   // Stamp selected-thread output on arrival so queued copies share its withdrawal state.
   if(m.sourceCode&&selectedHook(m)){
    if(!streamSelections.has(m.sourceCode))streamSelections.set(m.sourceCode,{withdrawn:false,shownSequence:null});
    m.streamSelection=streamSelections.get(m.sourceCode);
   }
   /* the bridge injected this launch's adapt component hook DLL: from now on hook failures count against that package */
   if(m.type==='hookAdaptComponent'){require('../services/adapt-components.cjs').hookLoaded(name,String(m.file||''));return;}
   /* 2026-11-14 Chinese builds draw GBK through ANSI calls: read them with the code page of the game's own script (core/hook-codepage.cjs) */
   if(m.type==='hookProcess'){
    const cp=require('./hook-codepage.cjs').hookCodepage(m.path);
    if(cp!==932){this.trace('hook code page '+cp+' for '+m.path);this.send({type:'codepage',value:cp});}
    this.scriptCodepage=cp;
    if(this.profile?.draw?.engineTable?.engine==='nitroplus')this.syncSourceHide();
    return;
   }
   if(m.type==='hookEngineFeature'&&['naninovel','cs2','siglus'].includes(m.framework)){
    if(m.framework==='siglus'&&this.enabled){this.enabled=false;this.route='read';this.verified=false;this.preferredThread=null;this.send({type:'disable',reason:'script-vm-capture-only'});}
    this.notify({hookFramework:m.framework});return;
   }
   /* E531: an embed-capable hook is inserted; its stream appears with the first dialogue line, so a title menu is not "unsupported" */
   if(m.type==='hookEmbedPending'){
    this.trace('embed hook pending '+String(m.code||'').slice(0,200));
    this.notify({hookEmbedPending:true});
    if(this.profile?.engine==='nscripter'&&this.windowState)this.configure(this.preferences,this.windowState);
    return;
   }
   /* E520: the bridge found this game's remembered dialogue stream (it embedded before): no warm-up, replace from the first line */
   /* signature memory: the remembered hook was relocated by its byte signature (game updated/other build) and inserted before the first line, always on, no switch; a miss is silent and falls back to the existing search */
   if(m.type==='hookSignature'){this.state.hookSignature={found:!!m.found,moved:!!m.moved,module:String(m.module||'').slice(0,100)};this.trace('stream signature '+(m.found?(m.moved?'relocated ':'same place ')+String(m.code||'').slice(0,200):'not found in '+String(m.module||'')));return;}
   /* E610 the bridge left a stream that never carried dialogue: neither the foreign picker nor the stream ranking takes that hook again this run */if(m.type==='hookStreamLeft'){this.streamTo=String(m.to||'');const code=String(m.code||'');/* the text layers of one hook share its code: one left for another of the same hook does not rule that hook out (2026-12-24, every stream of an Artemis game was, and its text stayed) */if(String(m.id||'').split(':')[0]!==String(m.to||'').split(':')[0])(this.leftCodes||(this.leftCodes=new Set())).add(code);if(this.foreignPicked===m.id)this.foreignPicked=null;this.preferredThread=null;this.trace('stream left '+String(m.id||'')+' '+code.slice(0,120));
    // A late profile can withdraw a selection while its text is still waiting on the script or the Unity setter.
    const selection=streamSelections.get(code);
    if((m.reason==='autoSelectSkip'||m.reason==='logStream')&&selection){
     selection.withdrawn=true;streamSelections.delete(code);this.unityBox?.forget(code);
     if(selection.shownSequence===this.state.hookSequence&&this.state.hookSource){
      /* taken back from the reader, so it is not "the current line again" when the engine's own stream brings it (2026-12-25, Light.vn: the first
         line stood there without readings and translation) */
      this.pageText?.reset();
      this.lastSource='';this.lastSourceAt=0;this.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'leave',hookSequence:(this.state.hookSequence||0)+1});
     }
    }
    return;}
   if(m.type==='hookMemory'){this.rememberedAt=Date.now();this.remembered={name:String(m.name||'').slice(0,100),code:String(m.code||'').slice(0,1000),/* 'seed': the bridge found the dialogue stream at its hook from the call site the game's Seed names (HookBridge AnnounceNaninovelStory), not from a stream this PC remembered */origin:m.origin==='seed'?'seed':'memory'};this.trace((this.remembered.origin==='seed'?'stream from the Seed call site ':'stream memory ')+this.remembered.name+' '+this.remembered.code);this.notify({hookRemembered:true});try{this.onRemembered?.(this.remembered);}catch(e){this.trace('remembered error '+(e?.message||e));}return;}
   if(m.type==='hookNaninovelMenu'){
    require('./profiles/engines/naninovel.cjs').menuVisibility(this,naninovelMenus,m);return;
   }
   if(m.type==='hookNaninovelChoice'){require('./naninovel-ui-source.cjs').choice(this,naninovelPanels,m);return;}
   if(m.type==='hookNaninovelUi'){require('./naninovel-ui-source.cjs').receive(this,m);return;}
   if(m.type==='hookEngineLine'&&PAGE_ENGINES.has(m.engine)){this.pageLine(m);return;}
   /* Text architecture ③ (core/text-paths.cjs): a char-rect record from an engine path; hidden only once the game side confirmed it */
   if(m.type==='hookGuestPlace'){require('./yuzu-placement.cjs').receive(this,m);return;}
   if(m.type==='hookChars'){this.charRects(m.line);return;}
   {const Learned=require('./engine-learned.cjs'),text=m.type==='hookLearned'?String(m.text||''):m.type==='hookEngineDraw'?Learned.said(m.line):'';if(text){Learned.keep(this,m.type==='hookLearned'?m.layer:m.engine,text);if(m.type==='hookEngineDraw')require('./engine-body-row.cjs').learned(this,m.engine,text);if(m.type==='hookLearned'&&m.layer==='gpu'&&text==='none')GpuKnown.refuse(this,'the game does not draw there');return;}}
   if(m.type==='hookGpuHide'&&m.state==='hit')GpuKnown.heard(this);
   {const ready=m.type==='hookEngineDraw'&&/ ready(?: stream=(own))?$/.exec(m.line);if(ready){require('./engine-body.cjs').ready(this,m.engine,!!ready[1]);return;}}
   if(m.type==='hookEngineDraw'&&/^ToMe_DRAWRUN engine=[a-z]+ lost$/.test(m.line)){require('./engine-body.cjs').lost(this,m.engine);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='unity'){require('./unity-lines.cjs').receive(this,m.line);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='nitroplus'){require('./nitroplus-draw.cjs').receive(this,m.line);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='n2system'){require('./n2system-draw.cjs').receive(this,m.line);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='spikechunsoft'){require('./spike-draw.cjs').receive(this,m.line);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='reallive'&&!require('./engine-body.cjs').asked(this.profile)){require('./reallive-draw.cjs').receive(this,m.line);return;}
   /* draw.engineBody (native/megulithook/*Body.h): the hidden dialogue's characters at the engine's own places (core/engine-body.cjs) */
   if(m.type==='hookEngineDraw'&&['bgi','majiro','malie','nexas','reallive','softpal','advhd','fvp','nscripter','wolf','livemaker','dxlib','cmvs','ddsystem','lightvn','horkeye','med','qlie','luca','hunex','silky','rugp','gdi','keptglyphs','leaf'].includes(m.engine)){require('./engine-body.cjs').receive(this,m.line);return;}
   /* engine-draw YU-RIS (native/megulithook/YurisBody.h): the hidden message's characters at the engine's own pens (core/yuris-draw.cjs) */
   if(m.type==='hookEngineDraw'&&m.engine==='cs2'){require('./cs2-plane.cjs').receive(this,m.line);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='yuris'){require('./yuris-draw.cjs').receive(this,m.line);return;}
   if(m.type==='hookEngineDraw'&&m.engine==='alicesoft'){if(Profiles.get(this.profile,'draw.aliceText',false)===true)this.aliceDraw(String(m.line||''));return;}
   /* engine-draw MAGES (native/megulithook/MagesDraw.h, HookBridge EngineInfo): the engine's dialogue pages -> ToMe_CHARS, one line per page unit */if(m.type==='hookEngineDraw'&&m.engine==='mages'){this.magesDraw(String(m.line||''));return;}
   /* engine-draw SiglusEngine (native/megulithook/SiglusDraw.h): the runs the engine left undrawn (draw.sourceHide) become placed names, options and backlog rows (core/siglus-draw.cjs) */if(m.type==='hookEngineDraw'&&m.engine==='siglus'){require('./siglus-draw.cjs').receive(this,String(m.line||''));return;}
   if(m.type==='hookGpuPage'){const page=require('./overlay-placement.cjs').parsePage(m.line);/* #299/#307/#311 (Strawberry Nauts, FSN REMASTERED, ライムライト・レモネードジャム): a page the layer never located (gh=0, nothing awake, no places: the game draws its text another way) says nothing about the text window; taking it for 'window gone' hid the reader's line 0.1 s after each line came, so the box and the game's text were both gone */if(page&&!page.awake&&!(page.glyphHeight>0)&&!page.lines.some(l=>l.rects.length)){if(!this.unseenPageNoted){this.unseenPageNoted=true;this.trace?.('gpu page not located (gh=0): window state ignored');}return;}if(page){this.emit(page);/* the page on screen is the engine's own word on whether its text is shown (a wait marker leaving must not hide the reader's page; no page = text window gone, title) */if(page.armed&&(page.lines.some(l=>l.rects.length)||!page.awake)){/* only the reader's layer follows it: engineDialog stays untouched, or the first line of a page, handed over while the old page fades out, was taken for art text (2026-11-15: every page lost its first line) */this.emit({type:'hookDialog',visible:page.awake,engine:'gpupage'});}}return;}
   if(m.type==='hookTextPos'&&m.engine==='pal_sprite_v1'){this.palPosition(m);return;}
   /* 2026-11-12 the engine's own text window state (KiriKiri ToMe_DIALOG): a line arriving while it is hidden is art text */
   /* 2026-12-06 Artemis: what the game's script tags did to a layer; the declared text window's state becomes hookDialog (core/artemis-dialog-layer.cjs) */
   /* an engine hook's own text rows beside the dialogue line (name row, choice labels), their place and whether the engine was handed blanks (core/engine-text-rows.cjs) */
   if(m.type==='hookEngineText'){require('./engine-text-rows.cjs').receive(this,String(m.line||''));return;}
   /* the game's backlog page opened / closed (docs/hide-layers.md "Backlog channel"): the reader's line goes away under it and comes back */
   if(m.type==='hookEngineLog'){require('./engine-log.cjs').receive(this,String(m.line||''));return;}
   /* NScripter: where the text routine starts drawing the next piece (canvas pixels with the canvas size): the reader places that line
      there without calibration, as for any engine that reports its own canvas (web/reader/modules/text-position.js <engine>_adv_v1) */
   if(m.type==='hookNscripterPos'){/* the reader draws the hidden piece cell by cell (core/engine-body.cjs): its first row alone would put it in the wrong size */if(this.ownTextFn?.()===true&&require('./engine-body.cjs').allowed(this))return;const p=HookNative.nscripterPos(m.line);if(p)this.emit({type:'hookTextPos',engine:'nscripter_adv_v1',line:p.line,token:p.line,phase:'begin',x0:p.x0,y0:p.y0,x1:p.x1,y1:p.y1,size:p.size,sw:p.sw,sh:p.sh,count:p.n,at:this.now()});return;}
   if(m.type==='hookArtemisLayer'){require('./artemis-dialog-layer.cjs').receive(this,m);return;}
   if(m.type==='hookArtScene'){this.emit(m);return;}
   /* hide.gpuFollowText: only the reader's layer follows this (as core/artemis-dialog-layer.cjs): engineDialog is left alone, so no line is ever taken for art */
   if(m.type==='hookGpuBox'){if(typeof m.visible==='boolean')this.emit({type:'hookDialog',engine:'gpu',visible:m.visible,settled:true,reason:'window'});return;}
   /* KiriKiri (2026-12-26): the layer of the latest sentence, which the player hides with a click and a game types into before it shows
      it. Only the reader's layer follows it (as core/artemis-dialog-layer.cjs), so no line is ever taken for art over it */
   if(m.type==='hookDialog'&&typeof m.visible==='boolean'&&m.engine!=='krkr')this.dialogState(m.visible);
  if(m.type==='hookScript'&&typeof m.stopped==='boolean'){this.scriptState(m.stopped,m.ran===true);return;}
   if(m.type==='hookDialog'&&m.visible===true&&m.engine==='krkr')require('./krkr-choice-page.cjs').shown(this);
   if(m.type==='hookTextPos'||m.type==='hookPage'||m.type==='hookDialog'||m.type==='hookGameUi'||m.type==='hookFont'||m.type==='hookTextMarks'){this.emit(m);if(m.type==='hookPage')this.islandPage(m);return;}
   /* Translation written back into the game: the bridge holds a dialogue line and asks for its translation. */
   /* 2026-11-14 glyph hide (native/fontprobe/GlyphMatch.h): the engine-agnostic fallback hid the game's own drawing of the line (hit),
      learned the dialogue font (key), or found the engine reuses rasterised glyphs and stopped (cached; the bridge turns the stream back to read-only). */
   if(m.type==='hookGlyphHide'){this.glyphHide(m);return;}
   /* 2026-11-14 glyph dots (docs/text-architecture.md): MODE dot serves one small square per dialogue character; the
      bridge forwards the line and every served dot. They are passed on as hookGlyphDots for the capture compositor and the
      current line's dot table is kept in state (hookGlyphDots: seq, text, dots by index, cached). */
   /* 2026-12-06 the script played a video the game's seed has a subtitle track for (core/movie-track.cjs) */
   if(m.type==='hookCue'){this.movieCue(m);return;}
   if(m.type==='hookWriteback'){
    this.writeback={serial,stream:m.stream,text:cleanSource(m.text).replace(/\s+/g,''),replaced:m.replaced===true,
     at:this.now(),sequence:this.state.hookSequence};
    return;
   }
   if(m.type==='hookGlyphDots'){this.glyphDots(m);this.glyphColorFlush();return;}
   if(m.type==='hookGlyphColor'){this.glyphColor(m);return;}
   /* the engine's own read flag for the sentence at its click wait: passed on as the read state of the current source */
   /* 2026-12-22 HookBridge found a KiriKiri package (native/HookBridge.cs KrkrText): the engine, for a game the library had none for */
   if(m.type==='hookEnginePackage'){this.learnEngine(String(m.engine||''));return;}
   if(m.type==='hookEngineRead'){if(typeof m.read==='boolean')this.emit({hookSourceRead:m.read,hookSourceReadOrigin:'engine'});return;}
   if(m.type==='hookGlyphExtra'){this.glyphExtra(m);return;}
   /* 2026-11-15 layer 4 glyph trace: where the GetGlyphOutline glyphs of the line were drawn (core/gpu-glyph-pos.cjs fills the
      positions of ① records whose space is "-"); the latest is kept in state without a UI broadcast. */
   if(m.type==='hookGlyphPos'&&typeof m.line==='string'&&m.line.length<=40000){const p=parseGlyphPos(m.line);if(p){const dots=this.state.hookGlyphDots;/* ① records without a position (GetGlyphOutline engines) get the traced places; the overlay reads state.hookGlyphDots directly */this.state={...this.state,hookGlyphPos:p,...(dots?{hookGlyphDots:fillPlaces(dots,p)}:{})};this.emit({type:'hookGlyphPos',...p});}return;}
   /* the hide's own hook: with the hide off, the game's draw call put characters on the screen again (MeguLit_DRAWSKIP drawn) */
   if(m.type==='hookGameDrew'){this.hideHookDrew();return;}
   if(m.type==='hookRender'){this.notify({hookDrawCount:Number(m.count)||0,hookDrawAt:Number(m.at)||0});return;}
   if(m.type==='waitMarkerDrawn'){this.emit({type:'waitMarkerDrawn'});return;}
   if(m.type==='waitMarkerStatus'){this.notify({waitMarkerMessage:String(m.message||'').slice(0,300),waitMarkerHookActive:m.active===true});return;}
   if(m.type==='hookSact2Mode'){this.sact2DrawSerial=m.active===true?serial:null;this.sact2Paint=null;return;}
   if(m.type==='hookSact2Paint'){
    if(this.sact2DrawSerial!==serial||!this.enabled||this.skipKey||this.streamProbe||typeof m.text!=='string'||!m.text||m.text.length>128)return;
    this.sact2Paint={serial,line:HookNative.flat(m.text)};
    // Battle balloons and nameless messages can arrive on an auxiliary hook stream.
    if(m.kind==='battle'||m.kind==='narration')this.source({text:m.text,sourceName:'System40',bridgeSerial:serial},name);
    return;
   }
   if(m.type==='hookSource'&&typeof m.text==='string'&&m.text.length<=4000){
    if(this.streamProbe&&(m.streamProbe!==this.streamProbe.id||m.origin==='history'))return;
    if(m.sourceName==='RealLive'&&this.reallivePage)m=require('./reallive-draw.cjs').current(this,m);
    if(!require('./danganronpa-pc-source.cjs').receive(this,m,name))this.sourcePage({...m,bridgeSerial:serial},name);return;}
   // v1.1.4: speaker names from a name-role stream, for every engine that reports one (user: the log showed every line as narration).
   if(m.type==='hookPageText'&&typeof m.text==='string'){this.auxPage(m);return;}if(m.type==='hookAuxText'&&typeof m.text==='string'&&m.text.length<=400){this.auxText(m);return;}
   if(m.type==='hookName'&&typeof m.text==='string'){this.recordSpeaker(m.text);return;}
   if(m.type==='hookEngineLost'){EngineLines.lost(this,m.what==='run'?'run':'line');return;}
   if(m.type==='hookThreads'&&Array.isArray(m.hookThreads)){
   this.updateTextTarget(m.hookThreads);
   const recompiled=this.recompiledStream(m.hookThreads);
   const pending=this.pendingTextTarget;
   if(pending&&!m.hookThreads.some(t=>t.id===pending.id&&!t.selected))this.pendingTextTarget=null;// Unity games create a stream per String-method call site (often 100+); keep the selected and embeddable ones
   // ahead of the cut so a late dialogue stream such as Naninovel's printer is never dropped.
   const rank=t=>(t&&t.selected===true?2:0)+(t&&t.embeddable===true?1:0);this.notify({hookAvailable:true,hookThreads:m.hookThreads.slice().sort((a,b)=>rank(b)-rank(a)).slice(0,100).filter(t=>typeof t.id==='string'&&t.id.length<100).map(t=>({id:t.id,name:String(t.name||'').slice(0,100),code:String(t.code||'').slice(0,1000),sample:String(t.sample||'').slice(0,110),selected:t.selected===true,embeddable:t.embeddable===true,...(t.textTarget===true?{textTarget:true}:{}),...(t.hideTrying===true?{hideTrying:true}:{}),...(t.hideOnly===true?{hideOnly:true}:{}),...(Number(t.drawSkipped)>0?{drawSkipped:Math.floor(Number(t.drawSkipped))}:{})}))});this.layoutGameCheck();if(recompiled)this.followStream(recompiled);this.syncGlyphMode?.();/* the selected stream is a LunaHook engine hook (Ciel): that engine's profile, when the library knew none */{const sel=this.state.hookThreads.find(t=>t.selected),id=sel&&Profiles.engineId(sel.name);if(id&&Profiles.loadEngine(id)?.settings?.hide?.nameChannel)this.learnEngine(sel.name);}if(this.streamProbe)return;this.leaveCheck();if(this.preferredThread&&this.state.hookThreads.some(t=>t.id===this.preferredThread)){const id=this.preferredThread;this.preferredThread=null;this.select(id);}else if(!this.foreignPick()&&!this.scriptStreamPick()){this.unselectedChinese();this.flowStreamCheck();}return;}
   if(m.type==='hookError'){
    bridgeError=require('../services/diagnostics.cjs').scrub(String(m.hookMessage||'').replace(/\s+/g,' ').trim()).slice(0,400);
    bridgeErrorCode=Number.isSafeInteger(m.code)?m.code:null;bridgeAccess={gameElevated:typeof m.gameElevated==='boolean'?m.gameElevated:null,bridgeElevated:typeof m.bridgeElevated==='boolean'?m.bridgeElevated:null};
    require('./yui-journal.cjs').mark('game-hook-failed',{detail:(bridgeErrorCode===null?'':'WIN32_'+bridgeErrorCode+' ')+bridgeError});
    if(bridgeError||bridgeErrorCode!==null)this.trace('hook bridge error'+(bridgeErrorCode===null?'':' (Win32 code='+bridgeErrorCode+')')+': '+bridgeError);
   }
   // While the dialogue bitmap supplies the line, Selected in HookBridge
   // describes only the idle generic hooks. Their two-second heartbeat
   // must not retire the reader's translation between two page turns.
   if(m.type==='hookHeartbeat'&&m.processAttached===true&&(this.nitroplusDraw?.line&&this.nitroplusOwnsText||this.n2systemOwnsText&&this.n2system.shown>0))
    m={...m,hookActive:true,streamSelected:true,receivedText:true};
   /* 2026-12-22 (塩味の夢の中, TyranoScript on NW.js: the generic hook found no stream, its heartbeat said hookActive:false every two
      seconds and the reader dropped the line the page had given) while a web engine's page reads the line (source.textPath) the
      generic hook does not retire it, nor says whether a line came: the page's lines say that (receivedText). What the generic
      hook says of its own stream stays as it says it, so the diagnostics tell who gives the line (review of #2684) */
   if(['hookStatus','hookHeartbeat'].includes(m.type)&&m.processAttached===true&&
     /* 2026-12-23 (レイジングループ: each line went within two seconds) KEMCO's component gives the line, no generic stream is selected */
     (require('./rpgm-source.cjs').owns(this,this.textPath)||this.kemcoOwnsText||
      /* 2026-12-24 (戦国ランス) the same with AliceSoft's observer: it gives the line, LunaHook's streams are left unselected */
      this.aliceOwnsText||
      /* 2026-12-24 (Artemis live) and with a line the engine's own layer reports: its stream was picked again just after the line and said
         that no text had come. A reader page still loading was then given an empty line, and the box stood without a translation.
         2026-12-25 (RPG Maker VX Ace, a cloud run) every engine that tells its lines, not only the two with records in unityLines: the
         reader was told of an inactive source a moment after the line and dropped the sentence, its translation with it */
      this.engineLineStands||EngineLines.speaks(this))){
    m={...m,hookActive:true};if(!EngineLines.away(this))delete m.receivedText;}
   if(['hookStatus','hookError','hookHeartbeat'].includes(m.type)){const value={};for(const k of ['processAttached','streamSelected','receivedText'])if(typeof m[k]==='boolean')value[k]=m[k];if(value.processAttached===true&&this.state.hookBlockedNotice)value.hookBlockedNotice=null;if(this.streamProbe||this.state.hookRecovering)value.receivedText=false;if(typeof m.replacementState==='string')value.replacementState=this.verified&&this.enabled?'user-verified':m.replacementState;if(typeof m.hookActive==='boolean')value.hookActive=m.hookActive;if(m.hookMessage)value.hookMessage=String(m.hookMessage).slice(0,400);if(m.type!=='hookError'&&(value.receivedText??this.state.receivedText)&&(value.processAttached??this.state.processAttached)&&(value.streamSelected??this.state.streamSelected))value.hookMessage='已收到真实游戏台词；'+((value.replacementState||this.state.replacementState)==='user-verified'?'原文隐藏已由用户确认':'原文替换状态请见分阶段诊断');this.notify(value);if(m.type==='hookError')this.retryAt=this.now()+1000;this.syncMarker();}
  });this.notify({hookActive:false,processAttached:false,streamSelected:false,receivedText:false,replacementState:'unverified',hookSource:null,hookRecovering:this.state.hookRecovering===true,hookFramework:this.state.hookFramework||null,hookMessage:'正在连接 LunaHook；等待实际文本流'});
  this.sendStreamProbe();
  // Query the connected stream without changing a manual selection. History
  // alone cannot authenticate a page. Only a fresh source/draw can resume it.
  this.requestCurrentLine();
 }
 requestCurrentLine(){
  if(this.state.hookRecovering&&!this.streamProbe&&!this.state.hookGaveUp){
   this.recoveryUntil=this.now()+30000;
   this.notify({hookReselectState:'waiting'});
   this.rescan();
  }
 }
 // Japanese original for a translated build (services/original-text.cjs). Only an exact or position-confirmed match
 // replaces the captured line; anything else, or any error, keeps the captured text so the dialogue never goes missing.
 /* E285 (user: a Chinese script was imported, yet the game was given DeepSeek's wording): one lookup per line, shared by the
    reader and the text written back into the game, so the matcher's reading position moves once per line. */
 /* Front end -> bridge: MODE dot or blank for the glyph fallback (the compositor switches dots on while it runs). */
 /* ① extra lines (records 4): the name plate and the choices are blanked like the line and reported with their cell
    origins, each under its own id (state.hookGlyphExtras: {[id]:{id,kind:'n'|'o',text,dots}}; a new name replaces the old
    one). setGlyphExtras({names:true}) requests name-stream lines only during explicit replacement; {choices:[...]} pushes the options on
    screen ([] clears them). Off by default: only turn it on when the reader overlay draws names and choices itself. */
 /* locating marks for GetGlyphOutline engines (core/glyph-locate.cjs): on only while the reader captures frames to find them */
 setGlyphMarks(on){this.send({type:'glyphMarks',on:on===true});}
 setGlyphExtras(o={}){
  this.glyphNamesRequested=o.names===true;
  const m={type:'glyphExtras',names:this.glyphNamesRequested&&this.namePlateHideWanted()};
  if(Array.isArray(o.choices))m.choices=o.choices.map(String).filter(t=>t.trim()).slice(0,12);
  this.send(m);
  // Only the font stream is controlled here. Placed engine rows own their own removal, and so do the names a page or component
  // reports (core/web-ui-text.cjs): the game does not draw them, so dropping one here left an empty name plate
  if(!m.names)for(const row of Object.values(this.state.hookGlyphExtras||{})){
   if(row.kind==='n'&&!row.rects&&!require('./web-ui-text.cjs').owns(row.id))this.glyphExtra({type:'hookGlyphExtra',state:'gone',id:row.id});
  }
  if(m.choices&&!m.choices.length&&this.state.hookGlyphExtras){
   const keep={};for(const[k,v]of Object.entries(this.state.hookGlyphExtras))if(v.kind!=='o')keep[k]=v;
   this.state={...this.state,hookGlyphExtras:keep};
  }
 }
 glyphExtra(m){if(!m||!Number.isSafeInteger(m.id))return;
  if(m.state==='line'&&m.kind==='n'&&!this.namePlateHideWanted())return;
  const all={...(this.state.hookGlyphExtras||{})};
  if(m.state==='line'&&(m.kind==='n'||m.kind==='o')&&typeof m.text==='string'){if(m.kind==='n')for(const[k,v]of Object.entries(all))if(v.kind==='n')delete all[k];all[m.id]={id:m.id,kind:m.kind,text:m.text.slice(0,200),dots:[]};const ids=Object.keys(all).map(Number).sort((a,b)=>a-b);while(ids.length>16)delete all[ids.shift()];}
  /* 2026-12-08 an engine that knows where a name or an option stands on its own canvas (the first: Artemis text layers): the text comes
     with one box per character in canvas pixels and the canvas size, OverlayPlacement.extras scales them into the client; 'gone' takes
     the text back. The table and its consumers are the ones the font layer's names and options already use. */
  /* kind b (2026-12-08, docs/hide-layers.md "Backlog channel"): a row of the game's backlog page the engine left undrawn; up to 80 rows, kept apart from the names and options */
  else if(m.state==='placed'&&m.kind==='b'&&typeof m.text==='string'&&Array.isArray(m.rects)&&Array.isArray(m.canvas)){all[m.id]={id:m.id,kind:'b',text:m.text.slice(0,200),dots:[],rects:m.rects.slice(0,200),canvas:m.canvas.slice(0,2),...(Number.isFinite(m.cropTop)&&m.cropTop>0&&m.cropTop<1?{cropTop:m.cropTop}:{})};const rows=Object.values(all).filter(v=>v.kind==='b').map(v=>v.id).sort((a,b)=>a-b);while(rows.length>80)delete all[rows.shift()];}
  else if(m.state==='placed'&&(m.kind==='n'||m.kind==='o')&&typeof m.text==='string'&&Array.isArray(m.rects)&&Array.isArray(m.canvas)){if(m.kind==='n')for(const[k,v]of Object.entries(all))if(v.kind==='n')delete all[k];all[m.id]={id:m.id,kind:m.kind,text:m.text.slice(0,200),dots:[],rects:m.rects.slice(0,200),canvas:m.canvas.slice(0,2),...(m.game===true&&{game:true}),...(m.kind==='o'&&/^#[0-9a-f]{6}$/.test(m.accent)?{accent:m.accent}:{})};const ids=Object.values(all).filter(v=>v.kind!=='b').map(v=>v.id).sort((a,b)=>a-b);while(ids.length>16)delete all[ids.shift()];}
  else if(m.state==='gone'){if(!all[m.id])return;delete all[m.id];}
  else if(m.state==='dots'&&Array.isArray(m.dots)&&all[m.id]){const t={...all[m.id],dots:[...all[m.id].dots]};for(const d of m.dots.slice(0,256))if(d&&Number.isInteger(d.i)&&d.i>=0&&typeof d.ch==='string'&&d.k===t.kind&&!t.dots.some(o=>o.i===d.i))t.dots.push({i:d.i,ch:d.ch.slice(0,2),h:d.h|0,b:d.b|0,a:d.a|0,x:d.x|0,y:d.y|0,s:d.s|0,k:d.k,path:String(m.path||'').slice(0,8),...(d.at&&typeof d.at.space==='string'&&/^(c|g|[mt]\d{1,5}x\d{1,5})$/.test(d.at.space)?{at:{x:d.at.x|0,y:d.at.y|0,space:d.at.space}}:{})});all[m.id]=t;}
  else return;
  if(m.state==='placed'&&Array.isArray(m.center)&&m.center.length===2&&m.center.every(x=>Number.isInteger(x)&&x>0&&x<=8192))all[m.id].center=m.center.slice();
  const named=this.namePlaced();this.state={...this.state,hookGlyphExtras:all};this.emit(m);
  /* a name placed in the game's own name window, or taken back: the reader's plate follows */if(named!==this.namePlaced()&&this.sourceHidesName())this.notify({hookSpeakerPlate:this.speakerPlate(this.state.hookSpeaker)});
  /* 2026-12-08 (ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）, live: the options were blanked and placed, but the game closes its text window
     for a choice, so "no text window" hid the whole reader with them). Options an engine placed on its own canvas are choices on
     screen: the reader stays shown while they are (services/reader.cjs, the same as hookChoices) */
  const placedChoices=Object.values(all).some(v=>v.kind==='o'&&Array.isArray(v.rects))||require('./web-ui-text.cjs').choicesOn(this);
  if(placedChoices!==(this.state.hookPlacedChoices===true))this.notify({hookPlacedChoices:placedChoices});}
 setGlyphMode(mode){this.send({type:'glyphMode',mode:'blank'});/* 2026-11-21 dot glyphs retired: always blank */}
 /* Colour evidence for engines whose dialogue is hidden as blank glyphs or skipped GPU draws (nothing of the game's text is on
    screen): the colour of the draw itself. GDI / GDI+ / Direct2D report the DC text colour or brush per line (src text|gdip|d2d|run,
    matched by the line's seq); the GPU glyph trace reports texel tint x vertex colour (src gpu, the line being traced).
    Pure white or black from a source that never showed anything else may not be the final colour (engines that draw white and tint
    in a shader or on the CPU afterwards): such a value is evidence only once the source has shown two different colours in this
    game session. Any other colour is the game's own choice and counts at once (live ISLAND: every line pale cyan, read or not
    yet reached, and the reader stayed white). The colour is passed on as a lineStyleSample for the line's text, into the reader's
    one pixel slot. */
 glyphColor(m){if(!Number.isSafeInteger(m.seq)||!/^#[0-9a-f]{6}$/i.test(m.color||'')||!(m.alpha>=0&&m.alpha<=255))return;const src=m.src==='gpu'?'gpu':'gdi',G=this.glyphColors||(this.glyphColors={gdi:{seen:new Set(),cur:null},gpu:{seen:new Set(),cur:null}}),S=G[src];
  const color=m.color.toLowerCase(),key=color+'/'+(m.alpha>>4);if(S.seen.size<32)S.seen.add(key);S.cur={seq:m.seq,color,alpha:m.alpha,origin:String(m.src||'').slice(0,8),sent:''};this.glyphColorFlush();}
 glyphColorFlush(){const G=this.glyphColors,d=this.state.hookGlyphDots;if(!G||!d||!d.text)return;
  for(const src of ['gdi','gpu']){const S=G[src],c=S.cur;const plain=/^#(?:f[a-f]){3}$|^#(?:0[0-5]){3}$/.test(c?.color||'');if(!c||plain&&S.seen.size<2||src==='gdi'&&c.seq!==d.seq)continue;const tag=d.seq+'|'+c.color+'|'+c.alpha;if(c.sent===tag)continue;c.sent=tag;
   this.emit({type:'lineStyleSample',text:d.text,style:{fill:c.color,alpha:Math.round(c.alpha/255*1000)/1000},origin:'draw-'+c.origin});return;}}
 glyphDots(m){if(m?.state==='status'&&['paused','live','needs-relaunch','marks-off'].includes(m.status)){this.trace('glyph dots '+m.status);this.notify({hookGlyphDotsStatus:m.status});this.emit(m);return;}if(!m||!['line','dots','cached'].includes(m.state))return;const cur=this.state.hookGlyphDots;
  if(m.state==='cached'){if(cur)this.notify({hookGlyphDots:{...cur,cached:true}});this.emit(m);return;}
  if(!Number.isSafeInteger(m.seq))return;/* ④ text marks: an engine that does not draw its dialogue through GDI never gets dots. In compositor mode, a write-back stream whose last two lines got no dot at all is switched to text marks (the game draws 「・」 per character) */if(m.state==='line'&&cur&&cur.seq!==m.seq){this.noDotLines=(cur.dots||[]).length?0:(this.noDotLines||0)+1;this.syncTextMarks?.();}
  let next=cur&&cur.seq===m.seq?{...cur}:{seq:m.seq,text:'',dots:[],cached:cur?.cached===true};
  /* blind dots (kind b) were drawn before their line arrived: they carry the previous seq and belong to the next line,
     mapped here by reading order (the n-th blind dot of a character = its n-th occurrence after the previous one). */
  const pending=cur&&cur.seq!==m.seq?(cur.dots||[]).filter(d=>d.k==='b'&&d.i<0):[];
  if(m.state==='line'&&typeof m.text==='string'){next.text=m.text.slice(0,2048);if(pending.length){let at=0;const mapped=[];for(const d of pending){const j=next.text.indexOf(d.ch,at);if(j<0)continue;mapped.push({...d,i:j});at=j+1;}next.dots=[...next.dots,...mapped];}}
  else if(pending.length)next.dots=[...pending];
  if(m.state==='dots'&&Array.isArray(m.dots)){const dots=[...next.dots];for(const d of m.dots.slice(0,1024))if(d&&Number.isInteger(d.i)&&typeof d.ch==='string'&&/^[dcprb]$/.test(d.k)&&!dots.some(o=>o.i===d.i&&o.k===d.k&&(d.i>=0||o.ch===d.ch&&o.h===d.h)))dots.push({i:d.i,ch:d.ch.slice(0,2),h:d.h|0,b:d.b|0,a:d.a|0,x:d.x|0,y:d.y|0,s:d.s|0,k:d.k,path:String(m.path||'').slice(0,8),...(d.at&&typeof d.at.space==='string'&&/^(c|g|[mt]\d{1,5}x\d{1,5})$/.test(d.at.space)?{at:{x:d.at.x|0,y:d.at.y|0,space:d.at.space}}:{})});next.dots=dots.slice(0,2048);}
  /* only a position on the screen: a glyph drawn on a small surface of its own (euphoria, 128x128) has coordinates but no place */
  if(this.profile?.placement?.calibrateThenHide===true&&!this.layoutOther){const {frameScale}=require('./glyph-place.cjs'),client=this.layoutClient();if(next.dots.some(d=>d.at&&frameScale(d.at.space,client)))this.layoutNotNeeded('glyph');}
  this.state={...this.state,hookGlyphDots:this.state.hookGlyphPos?fillPlaces(next,this.state.hookGlyphPos):next};
  /* the game rasterised characters of the line it was pushed (source.drawnOnly) */
  if(this.profile?.source?.drawnOnly===true&&next.text&&require('./drawn-proof.cjs').glyphsDraw(next.text,next.dots.filter(d=>/^[dcb]$/.test(d.k)).map(d=>d.i)))this.drawnSeen(next.text,'glyph');
  if(this.handedBack&&next.seq!==this.handedBack.glyphs&&next.text&&require('./drawn-proof.cjs').glyphsDraw(next.text,next.dots.filter(d=>/^[dcb]$/.test(d.k)).map(d=>d.i)))this.gameDrewAgain('glyph');
  this.emit(m);}
 magesDraw(line){require('./mages-draw.cjs').receive(this,line);}
 clearNativeRuby(){const own=this.nativeRuby;if(own)for(const key of own.keys)if(this.sourceRuby?.get(key)===own.pairs)this.sourceRuby.delete(key);this.nativeRuby=null;}
 nativeLineRuby(rec){
  /* unityLines, artemisLines: the engine's own text layer, read in games nobody calibrated (「聖地」 with the game's 「ウタキ」 was shown as 「せいち」) */
  if(rec.engine!=='krkr'&&rec.engine!=='renpy'&&!require('./engine-body.cjs').asked(this.profile)&&!['unityLines','artemisLines','rgssLines'].some(k=>Profiles.get(this.profile,'draw.'+k,false)===true))return;
  this.clearNativeRuby();const pid=this.gamePid();if(!(pid>0)||!rec.text||!rec.ruby?.length)return;
  const pairs=require('./text-paths.cjs').rubyPairs(rec);if(!pairs.length)return;
  const keys=[...new Set([rec.text,rec.text.replace(/\s+/g,''),...(rec.engine==='renpy'?[RenpyAdvSource.textOf(rec)]:[])])],map=this.sourceRuby||(this.sourceRuby=new Map());
  for(const key of keys)map.set(key,pairs);while(map.size>64)map.delete(map.keys().next().value);
  this.nativeRuby={pid,started:String(this.target?.started||''),engine:rec.engine,line:rec.line,keys,pairs};
 }
 /* KAG can draw 【speaker】 and the quote on the very same message layer. Only the
    engine's hidden glyph run proves that the name also went through the hide.
    Cell and ruby offsets count glyphs, excluding row breaks. */
 krkrLine(rec){
  const pid=this.gamePid();
  if(this.krkrChars?.pid!==pid)this.krkrChars={pid,n:0};
  const run=this.krkrChars,K=this.pageState;run.n++;
  if(K&&this.filterHookRedraws(K)&&!rec.text&&rec.line===K.latestLine)K.clear={line:rec.line,at:this.now(),sequence:this.state.hookSequence};
  if(!rec.text&&run.inline?.line!==rec.line)return;
  const prev=run.inline;run.inline=null;
  const sp=splitSpeaker(rec.text,this.knownSpeakers);
  if(sp.name&&sp.text){
   const start=[...rec.text.slice(0,rec.text.indexOf(sp.text)).replace(/\n/g,'')].length;
   /* 2026-12-22 (TRUE REMEMBRANCE: 「＜黒目＞」 stands on the row above its line and was hidden with it): on a page of engine rows the name is a
      row of its own, at the boxes the game drew it on */
   const named=rec.text.slice(0,rec.text.indexOf(sp.text)).replace(/\n/g,'').trim();
   if(rec.hidden&&pid&&named&&rec.rects.length>=start&&Profiles.get(this.profile,'page.engineRows',false)===true&&
      Profiles.get(this.profile,'hide.engineAlone',false)===true)
    rec.nameRow={text:named,rects:rec.rects.slice(0,start).slice(-[...named].length)};
   else if(rec.hidden&&pid)run.inline={line:rec.line,name:sp.name,text:HookNative.flat(sp.text)};
   rec.rects=rec.rects.slice(start);rec.text=sp.text;
   if(rec.ruby)rec.ruby=rec.ruby.filter(([i])=>i>=start).map(([i,n,r])=>[i-start,n,r]);
  }
  if((prev||run.inline)&&this.state.hookSpeaker){
   const plate=this.speakerPlate(this.state.hookSpeaker);
   if(plate!==this.state.hookSpeakerPlate)this.notify({hookSpeakerPlate:plate});
  }
 }
 /* An engine says that a line it leaves undrawn stands on its page: the reader has it from here on. 2026-12-25, three games of two engines with
    their original hidden and nothing in its place: the reader was still away because the last line's wait mark had gone or its text had been
    withdrawn (core/immersion.cjs lineDrawn), or still stood aside for a game that had drawn the line itself while it was being calibrated.
    page.lineAhead / page.rowsAsTyped: the profiles whose page is drawn from what the engine reports */
 lineOnPage(rec){
  if(!rec.hidden||!rec.text)return;
  const left=Profiles.get(this.profile,'page.rowsAsTyped',false)===true,own=left&&rec.engine!=='gpu';
  /* also for the GPU layer: it hides the line it learned the page from, and that line came while the game drew its own */
  if(left&&this.state?.hookGameDraws===true&&!(this.layoutLearn&&rec.engine==='gpu'&&[...rec.text].length<GPU_TELLS)&&require('./engine-body.cjs').lets(this,rec.text))this.layoutHold(false);
  /* 2026-12-25 (Fate/stay night, at every page turn): the GPU layer has the new line on the game's page, and the reader still waited 150 ms and a
     tick for the text window that line stands in. Said after the record itself: the reader's page is the new one by the time it shows */
  if(own||Profiles.get(this.profile,'page.lineAhead',false)===true||rec.engine==='gpu'&&rec.old!==true&&this.gpuLineStands())this.emit({type:'hookPageLine'});
 }
 /* the line the engine says is on its page, until it says that line was cleared (page.reportClear) */
 pageStands(rec){
  if(rec.engine==='gpu'||require('./engine-draw.cjs').routeOf(rec)==='ui')return;
  const pid=this.gamePid?.()||0,on=this.standsOnPage;
  if(rec.text)this.standsOnPage={pid,engine:rec.engine,line:rec.line,text:HookNative.flat(rec.text)};
  else if(on&&on.engine===rec.engine&&on.line===rec.line)this.standsOnPage=null;
 }
 /* the GPU layer has the characters of the reader's line on the game's page and leaves them undrawn (hide.gpuPageAdds) */
 gpuLineStands(){
  const on=this.gpuStands,said=HookNative.flat(this.lastSource);
  return !!on&&!!said&&on.pid===(this.gamePid?.()||0)&&Profiles.get(this.profile,'hide.gpuPageAdds',false)===true&&(on.text.includes(said)||said.includes(on.text));
 }
 /* the whole sentence the characters typed so far begin, from the game's script (services/original-text.cjs begins): its readings are known before its
    characters come. null: no script, or it does not say */
 typedWhole(text){
  const p=this.originalText;if(typeof p?.begins!=='function')return null;
  const typed=HookNative.flat(text),was=this.typedOf;if(!typed)return null;
  if(was?.provider===p&&was.at===p.position?.()&&typed.startsWith(was.from)&&was.hit.text.startsWith(typed))return was.hit;
  let hit=null;try{hit=p.begins(typed);}catch{}
  this.typedOf=hit&&{provider:p,at:p.position?.(),from:typed,hit};return hit;
 }
 /* that line is the one the reader shows */
 lineStands(){
  const on=this.standsOnPage;if(!on||on.pid!==(this.gamePid?.()||0)||Profiles.get(this.profile,'page.reportClear',false)!==true)return false;
  const said=HookNative.flat(this.lastSource);return !!said&&(on.text.includes(said)||said.includes(on.text));
 }
 charRects(raw){const tp=require('./text-paths.cjs'),said=GlyphLetters.record(tp.parseChars(raw),this.profile);if(!said)return;if(require('./engine-draw.cjs').routeOf(said)!=='ui')GlyphLook.comes(this,said);const rec=GlyphLook.dress(this,said);
  /* the characters drawn so far of a sentence still being typed: painted, never read as a line */
  if(rec.engine==='alicesoft')this.aliceLine(rec);
  if(rec.typing){if(rec.hidden&&rec.rects.length){this.lineOnPage(rec);this.emit({...rec,at:this.now()});this.aliceTyped(rec);}return;}
  /* before drawnSeen: that hands over a line held until it is drawn */
  if(rec.engine==='gpu'&&rec.hidden&&rec.text)GpuKnown.heard(this);
  if(rec.engine==='gpu'&&rec.old!==true)this.gpuStands=rec.hidden&&rec.text?{pid:this.gamePid?.()||0,text:HookNative.flat(rec.text)}:null;
  this.drawLog(raw);require('./krkr-choice-page.cjs').receive(this,rec,require('./engine-draw.cjs').routeOf(rec)==='ui');if(require('./engine-draw.cjs').routeOf(rec)!=='ui'){if(rec.text){if(rec.engine!=='gpu')require('./page-line.cjs').drew(this,rec.text);this.drawnSeen(rec.text,rec.engine==='gpu'?'gpu':'engine',rec);if(rec.hidden!==true)this.gameDrewAgain(rec.engine);}else this.drawnProof?.cleared(rec.engine,rec.line);}/* engine-draw (docs/engine-draw-protocol.md): a UI item (name, choice, button, menu, system) is annotated beside its box, never hidden or replaced; a dialogue line may ask for its in-game replacement */if(require('./engine-draw.cjs').routeOf(rec)==='ui'){EngineLines.caption(this,rec);/* a web name / choice the engine layer hid with the line (draw.webUiHide): drawn in place by the reader (core/web-ui-text.cjs) *//* page.lineWithoutWait without draw.roles: the options are the game's own text; the page keeps its translations off them, and each whole one gets its translation beside it */if(rec.engine==='krkr'&&rec.role==='choice'&&Profiles.get(this.profile,'page.lineWithoutWait',false)===true&&Profiles.get(this.profile,'draw.roles',false)!==true){const id=String(rec.id||'').replace(/\.$/,'');this.emit({...rec,id,type:'hookOptionRow'});if(id===String(rec.id||''))this.emit({...rec,type:'hookDrawUi',beside:true});return;}if(!require('./web-ui-text.cjs').receive(this,rec))this.emit({...rec,type:'hookDrawUi'});return;}/* a dialogue line with its boxes; a name plate or a choice says nothing about where the text is *//* the GPU layer matches quads by their number: of a character or two (the first of a typewriter, flushed on its own) any button fits, and that says nothing about the lines */if(rec.rects?.length&&(rec.engine!=='gpu'||[...String(rec.text||'').replace(/\s/g,'')].length>=GPU_TELLS))this.layoutNotNeeded(rec.engine==='gpu'?'gpu':'engine');if(rec.engine==='krkr')this.krkrLine(rec);this.nativeLineRuby(rec);this.engineDrawLine(rec);const gate=this.charGates||(this.charGates=new Map());if(!gate.has(rec.engine))gate.set(rec.engine,new tp.HiddenGate());rec.hidden=gate.get(rec.engine).report(rec)&&rec.hidden;rec.at=this.now();if(!this.textPathActive&&(rec.engine==='unity'||rec.engine==='web')){this.textPathActive=true;this.syncGlyphMode?.();}this.emit(rec);
  this.lineOnPage(rec);this.pageStands(rec);
  if(rec.engine==='renpy')RenpyAdvSource.draw(this,rec);
  EngineLines.receive(this,rec);GlyphLook.seen(this,said);
 }
 /* draw.lookFromPicture (core/glyph-look.cjs): the line that waited for the look is painted with it; a report of the engine that had to wait */
 lookLearned(said){this.emit({...GlyphLook.dress(this,said),at:this.now()});}
 lookAnswer(m){GlyphLook.answer(this,m);}
 replay(m){this.bridgeLine?.(JSON.stringify(m));}
 layoutRun(){return HookNative.runOf(this.pid,this.started);}
 glyphHide(m){if(!m||!['ready','hit','key','cached','watch'].includes(m.state))return;this.layoutGlyph(m);if(m.state==='watch')return;const v={hookGlyphHide:m.state==='key'||m.state==='ready'?(this.state.hookGlyphHide||'learning'):m.state};if(m.state==='ready'&&Number.isFinite(m.version))v.hookGlyphVersion=Number(m.version);if(m.state==='hit'&&typeof m.path==='string')v.hookGlyphPath=m.path.slice(0,16);if(m.state==='key'&&typeof m.face==='string'&&Number.isFinite(m.size))v.hookGlyphFont={face:m.face.slice(0,64),size:Number(m.size)};this.trace('glyph hide '+m.state+(m.path?' '+String(m.path).slice(0,16):'')+(m.size?' '+Number(m.size)+'px':''));this.notify(v);}
 markScriptSource(){try{if(this.state&&!this.state.scriptSource)this.notify({scriptSource:true});}catch{}}
 /* 2026-11-28 per-speaker colours: the speaker the game's script names for this line (services/original-text.cjs withSpeaker), for engines
    whose hook gives the line without its name (アイキス3 sexy, NeXAS: the name plate is a picture). '' when the line is not found exactly or was not resolved yet. */
 /* the colour the script writes this line in (KAG [font color], Artemis {"font", color}), from the same pairing as scriptSpeaker: '' when none */
 scriptColor(text){try{const e=this.originalText&&text?this.sourceCache?.get(String(text).replace(/\s+/g,'')):null,r=e&&e.provider===this.originalText?e.r:null;return r&&(r.status==='exact'||r.status==='high')&&typeof r.color==='string'&&/^#[0-9a-f]{6}$/.test(r.color)?r.color:'';}catch{return '';}}
 scriptSpeaker(text){try{/* only the pairing this line already got (the source check resolves every hooked line first): resolving again here would move the reading position (ファタモルガーナの館 acceptance) */const e=this.originalText&&text?this.sourceCache?.get(String(text).replace(/\s+/g,'')):null,r=e&&e.provider===this.originalText?e.r:null;return r&&(r.status==='exact'||r.status==='high')&&typeof r.speaker==='string'?(this.profile?.engine==='siglus'?require('./siglus-draw.cjs').speaker(this,r.speaker):r.speaker).slice(0,40):'';}catch{return '';}}
 resolveSource(text,verifiedScript=false){const provider=this.originalText;if(!provider||!text||!verifiedScript&&HookNative.nonDialogue(text))return null;const key=String(text).replace(/\s+/g,'');this.sourceCache??=new Map();const from=typeof provider.position==='function'?provider.position():-1,ok=x=>!!x&&(x.status==='exact'||x.status==='high');
   /* 2026-11-21 (pairing self-test read in script order) a pairing is weak when it is a guess (the same words stand in several places and the
   reading position is near none of them) or lies far from the reading position (more than 400 lines ahead or 12 behind, or taken from the lines just read back: 素晴らしき日々 「へ？」
   handed over as へ？ met the one narration へ？ 4655 lines on, while 「へ？」 stood three lines ahead); the form of the line found nearest after the
   reading position goes first (also over a pairing more than 12 lines on: bare あれ？ 250 lines on is not 「あれ？」 the next line) (『むぐっ！』 handed over bare: 「むぐっ！」 further on is another line), the weak pairing is kept only when no form is
   near. The reading state is put back before each form. A line found at the reading position that the table leaves in Japanese is that line:
   no other form is tried for it (「え？」 is not the line え？) */const near=x=>from<0||!Array.isArray(x?.indices)||!x.indices.length||x.method==='position'||x.method==='anchored'||x.indices[0]>=from-12&&x.indices[0]-from<=400,gap=x=>Array.isArray(x?.indices)&&x.indices.length&&from>=0?(x.indices[0]>from?x.indices[0]-from:1e6+from-x.indices[0]):0,weakOf=x=>ok(x)&&provider.save&&(x.method==='guess'||x.method==='near-back'||!near(x)),farOf=x=>weakOf(x)||ok(x)&&provider.save&&gap(x)>12&&gap(x)<1e6;
   /* 2026-11-21 (pairing self-test read in script order: 「ああ――」 #487 got the translation of #131, 「此処」 #244 that of #115): a line found in
   several places is kept only while the reading position is still on it; once another line was read, the same words are looked up again
   at the new position (a line the same everywhere is kept as before; a line found once is kept while it is near the reading position) */if(this.sourceCache.has(key)&&this.sourceCache.get(key).provider===provider){const c=this.sourceCache.get(key).r,at=typeof provider.position==='function'?provider.position():null;if(at==null||c.method==='same-text'||!Array.isArray(c.indices)||c.indices.at(-1)===at||c.method==='unique'&&near(c))return c;}
   const resolve=value=>{
    const separator=provider.kind==='patch'?Profiles.loadEngine(this.profile?.engine)?.patchSeparator?.(value,this.profile.source):undefined;
    /* the parts of one sentence that came piece by piece read as one line, not one row per piece (core/sentence-pieces.cjs) */
    if(separator===undefined&&provider.kind==='patch'&&this.sentencePieces?.inline?.(text)){const r=provider.resolve(value,{separator:PART});return typeof r?.translation==='string'?{...r,translation:joinRuns(r.translation.split(PART))}:r;}
    return separator===undefined?provider.resolve(value):provider.resolve(value,{separator});
   };
   const before=provider.save?.();let r=resolve(text);/* 2026-11-21 (千恋＊万花 中文版 r34: 「？？？　例のイベントって？」 missed the patch while the lines around it paired): the hook line can carry the
   speaker the script keeps apart (？？？ / a name and a full-width space, inside or before the bracket, or 【name】); an unsure match is looked up again without it */
   const located=r?.method==='untranslated'&&Array.isArray(r.indices)&&r.indices.length&&near(r);
   if(!located&&(!ok(r)||farOf(r))){const first=ok(r)?r:null,after=provider.save?.();let weak=null,best=first&&!weakOf(first)?{r:first,state:after}:null;
    for(const v of HookNative.speakerless(text)){if(before!==undefined)provider.load?.(before);const r2=resolve(v);if(!ok(r2)){/* the line found right at the reading position, left in Japanese by the table (素晴らしき日々 「何それ？」 #18679), is that line, not a bare 何それ？ elsewhere */if(r2?.method==='untranslated'&&provider.save&&Array.isArray(r2.indices)&&r2.indices.length&&gap(r2)<=12&&(!best||gap(r2)<gap(best.r)))best={r:r2,state:provider.save?.()};continue;}if(weakOf(r2)){weak??={r:r2,state:provider.save?.()};continue;}if(before===undefined){best={r:r2};break;}if(!best||gap(r2)<gap(best.r))best={r:r2,state:provider.save?.()};}
    if(best){if(best.r!==first&&ok(best.r))this.trace?.('patch matched without the speaker prefix');r=best.r;if(best.state!==undefined)provider.load?.(best.state);}else if(first){r=first;provider.load?.(after);}else if(weak){r=weak.r;provider.load?.(weak.state);}else if(after!==undefined)provider.load?.(after);}
   // Format the matched pair before the push, pull and learning paths consume it. The provider keeps its raw lookup text.
   if(ok(r)){
    const field=provider.kind==='patch'?'translation':'captured';
    const value=dialogueQuotes(r[field],provider.kind==='patch'?text:r.japanese);
    if(value!==r[field])r={...r,[field]:value};
   }
   if(r&&(r.status==='exact'||r.status==='high'))this.sourceCache.set(key,{provider,r});
   if(this.sourceCache.size>200)this.sourceCache.delete(this.sourceCache.keys().next().value);return r;}
 // The script's own translation for a captured line, or '' when the line is not matched with confidence.
 /* 2026-11-13 an OCR row (art text) snapped to the script line it reads, when the game's script is known */
 ocrSnap(text){try{const p=this.originalText;if(!p||typeof p.near!=='function'||this.scriptAllowed?.()===false)return '';const t=p.near(text);return t&&t!==text?t:'';}catch{return '';}}
 officialTranslation(text,role,id){
  if(this.scriptAllowed?.()===false)return '';
  const value=(this.scriptSync||this.menuTranslations)?.officialTranslation?.(text,role,id) ||
   (id==null && role!=='ui' && this.trackPairs?.get(String(text||'').replace(/\s+/g,''))) ||
   (id==null && role!=='ui' && require('./movie-track.cjs').translation(this.profile?.source?.movieTracks,text)) || '';
  return dialogueQuotes(value,text);
 }
 scriptTranslation(text,returned={},role='line'){try{const official=this.officialTranslation?.(text,role);if(official){returned.source='official';return official;}const provider=this.originalText;if(!provider||this.scriptAllowed?.()===false)return '';if(provider.resolveJapanese){const hit=provider.resolveJapanese(text);if(hit.status==='exact'){returned.source='official';return dialogueQuotes(hit.translation,text);}}
  const r=this.resolveSource(text);if(!r||r.status!=='exact'&&r.status!=='high')return '';
  returned.source=r.machine||r.source==='machine'?'machine':r.filled||r.source==='filled'?'filled':provider.kind==='original'?'official':provider.kind==='patch'?'patch':'script';
  if(provider.kind==='patch')return patchBody(provider,r,text).trim();
  const t=r.captured;return typeof t==='string'&&t.trim()&&!wrongLanguage(provider,t,r.japanese||text)&&!require('../services/original-text.cjs').japaneseLine(t)?t.trim():'';}catch{return '';}}
 /* 2026-11-19 a grown line (core/sentence-pieces.cjs) the script cannot cover as a whole (the engine lost a part between two
    pieces): each piece's own script translation, in order, when every piece has one */
 piecedTranslation(text){try{
  const pieces=this.sentencePieces?.piecesOf(text);
  if(!pieces||this.scriptAllowed?.()===false)return null;
  let machine=false;
  const parts=pieces.map(p=>{
   const r=this.resolveSource(String(p).replace(/\n+$/,''));
   const part=patchBody(this.originalText,r,p);
   if(!part)return null;
   if(r.machine||r.filled||r.source==='machine'||r.source==='filled')machine=true;
   return part.trimEnd();
  });
  return parts.every(Boolean)?{text:parts.join(''),n:parts.length,machine}:null;
 }catch{return null;}}
 originalTextFor(text,authority,matched){if(this.scriptSync&&!this.semanticTranslation(text,false,selectedHook(authority)))return text;const provider=this.originalText;if(!provider||!text)return text;try{const r=matched?.scriptPair||this.resolveSource(text);if(!r)return text;
  if(matched&&r.layout)matched.layout=r.layout;
  if(provider.kind==='patch'){
   if(typeof this.emit!=='function'||this.scriptAllowed?.()===false)return text;
   const chinese=patchBody(provider,r,text);
   if(chinese){
    this.trace('patch-text '+r.status+' #'+r.indices[0]);
    if(!r.machine&&!r.filled&&!['machine','filled'].includes(r.source))this.markScriptSource();
    this.emit({type:'hookPatchTranslation',japanese:text,chinese,machine:!!r.machine||r.source==='machine',...(r.filled||r.source==='filled'?{filled:true}:{})});
   }else{
    const pieced=this.piecedTranslation(text);
    if(pieced){this.trace('patch-text pieced from '+pieced.n+' pieces');this.emit({type:'hookPatchTranslation',japanese:text,chinese:pieced.text,machine:pieced.machine});}
   }
   return text;
  }
  if((r.status==='exact'||r.status==='high')&&r.japanese&&!r.alreadyJapanese){this.trace('original-text '+r.status+' '+r.method+' #'+r.indices[0]);
   /* The patched line is the translation group's own Chinese for this Japanese line (user, 2026-11-09: zero-latency
      bilingual from an existing 汉化). Hand the pair to the reader before the line itself, so its translation is ready. */
   this.markScriptSource();if(typeof r.captured==='string'&&r.captured.trim()&&!wrongLanguage(provider,r.captured,r.japanese)&&typeof this.emit==='function'&&this.scriptAllowed?.()!==false)this.emit({type:'hookPatchTranslation',japanese:r.japanese,chinese:r.captured});
   return r.japanese;}if(r.status!=='none')this.trace('original-text kept '+r.status+' '+r.method);}catch(error){this.trace('original-text error '+(error?.message||error));}return text;}
 /* E294 (user: a friend's Steam CLANNAD was read as Japanese while the game showed Simplified Chinese, furigana and all):
    three lines in a row with no kana and several characters no Japanese font has (际 无 尽 这 们) mean the game is
    running a Chinese script; the status says so once, so the user restores Japanese instead of reading Chinese. */
 /* 2026-11-13 a line without any Japanese (the game set to English, French, ...): its Japanese line from the script's own
    parallel language tables when the engine has them (any engine whose scene reader offers foreign(), e.g. DDLC Plus). */
 /* 2026-11-13 openings in a localized build (Summer Pockets Steam Chinese: the poem is a picture of the Chinese table text): an
    OCR group in another language gives back its Japanese table line, matched loosely (OCR slips, no punctuation) */
 foreignArt(text,id){try{const p=this.originalText;if(!p||typeof p.foreign!=='function'||this.scriptAllowed?.()===false)return '';/* one item read again (a better OCR read) keeps its line: the sequence must not move on */const memo=this.foreignArtMemo||(this.foreignArtMemo=new Map());if(id!=null&&memo.has(id))return memo.get(id);const r=p.foreign(String(text||''),{fuzzy:true}),ja=r&&r!==text?r:'';if(id!=null){memo.set(id,ja);if(memo.size>100)memo.delete(memo.keys().next().value);}return ja;}catch{return '';}}
 foreignArtReady(){const p=this.originalText;return !!p&&typeof p.foreign==='function'&&this.scriptAllowed?.()!==false;}
 foreignJapanese(text,opt){try{const t=String(text||'').trim();if(!t||/[\u3040-\u30ff\u4e00-\u9fff]/.test(t)||!/[A-Za-z\u00c0-\u024f\uac00-\ud7af]{2}/.test(t))return '';const p=this.originalText;if(!p||typeof p.foreign!=='function')return '';const ja=p.foreign(t,opt);if(ja){this.trace('foreign line -> japanese');if(this.state?.sourceForeign)this.notify({sourceForeign:false});return ja;}return '';}catch{return '';}}
 /* 2026-12-14 沙耶の唄（沙耶之歌）with its Japanese files back (owner log 09:31): the bridge took the first stream with four kana,
    MultiByteToWideChar carrying the font name 「ＭＳ Ｐゴシック」 on every page, and kept it; the story came only on other streams
    (aux), and the font stream's own page-by-page names kept the bridge from ever leaving it. A game whose seed sets
    source.scriptStreamPick has its script as the judge: a stream whose samples are two different lines of the running script
    (exactly, spaces and punctuation aside) takes the selection from a stream that never gave one. Names play no part: the same
    hooks come back as UserHookNN in a later run. A stream the player chose is kept. */
 // A selection asks the bridge for another list. During a fast-forward
 // those lists keep reselecting discarded source streams ahead of the
 // drawing records, including the first paint of the next choice.
 scriptStreamPick(){try{if(this.profile?.source?.scriptStreamPick!==true||this.engineOwnsText)return false;
  const line=this.originalText?.scriptLine,threads=this.state?.hookThreads||[];if(typeof line!=='function'||!threads.length)return false;
  const current=threads.find(t=>t.selected)?.id||'';if(current&&current===this.manualThread)return false;
  const seen=this.scriptSamples||(this.scriptSamples=new Map());
  /* the bridge cuts a sample at 100 characters and adds …: a cut sample is no whole line */
  const lines=t=>{let e=seen.get(t.id);if(!e)seen.set(t.id,e={sample:null,lines:new Set()});const s=String(t.sample||'');
   if(s!==e.sample){e.sample=s;const hit=s&&!(s.length>100&&s.endsWith('…'))&&line(s);if(hit)e.lines.add(hit);}return e.lines.size;};
  let best=null;for(const t of threads){const n=lines(t);if(t.id!==current&&n>=2&&(!best||n>best.n))best={id:t.id,n};}
  const own=threads.find(t=>t.id===current);if(!best||own&&lines(own))return false;
  this.trace('script stream pick id='+best.id+' lines='+best.n+(current?' (was '+current+')':''));this.select(best.id);return true;}catch{return false;}}
 /* 2026-11-13 (DDLC Plus in English: the hook was attached but no dialogue stream was selected, the reader stayed empty):
    the native picker scores samples by Japanese characters, so a game set to another language never gets a pick. When
    nothing is selected and the scene reader can map a stream's sample back to Japanese (foreign()), that stream is the
    dialogue stream; the most mapped samples win, each stream is tried once per run. */
 foreignPick(){try{const threads=this.state?.hookThreads||[];if(!threads.length)return false;
  const p=this.originalText;if(!p||typeof p.foreign!=='function')return false;const tried=this.foreignTried||(this.foreignTried=new Set());
  /* 2026-11-13 (DDLC Plus live: the pick landed on the boot screen's "Press HELP key" and "Skip Intro" streams and stayed
     there; the BIOS screen even maps to more Japanese than one dialogue line): a stream picked this way is only
     provisional. Dialogue is the stream that keeps changing: each stream counts how many different samples mapped back
     to Japanese (cached per sample), and a prose stream (at most 3 rows, one of 5+ words; BIOS dumps and menus are not)
     with at least two such samples, more than the picked one, takes over; it must be writable when the picked one was. A stream the player chose is never touched. */
  const current=threads.find(t=>t.selected)?.id||'';if(current&&current===this.manualThread)return false;/* E610 (DDLC Plus live: the remembered TextTypewriterEffect stream is a plugin hook inserted ~2 s after the setters; the picker took an English OS label stream first): while a remembered stream has not shown up, for up to 20 s, nothing is picked */if(this.remembered?.code&&!threads.some(t=>t.code===this.remembered.code)&&Date.now()-(this.rememberedAt||0)<20000)return false;const left=this.leftCodes||new Set();/* E609 (DDLC Plus in Japanese: a stream of English OS labels that maps to the table must not take the selection from the stream that carries the Japanese story) */const curSample=String(threads.find(t=>t.selected)?.sample||'');if(current&&/[぀-ヿ]/.test(curSample)&&(curSample.match(/[぀-ヿ一-鿿]/g)||[]).length>=8)return false;const mine=current||this.foreignPicked||'';
  const cache=this.foreignScores||(this.foreignScores=new Map());const score=t=>{const sample=String(t.sample||'');const c=cache.get(t.id);if(c&&c.sample===sample)return c;let n=0;for(const x of sample.split(/\n+/))if(x.trim()){const ja=this.foreignJapanese(x,{prefix:true});if(ja)n+=ja.length;}const e={sample,n,changes:(c?.changes||0)+(n?1:0)};cache.set(t.id,e);return e;};
  let best=null;for(const t of threads){if(t.id===mine||tried.has(t.id)||!t.sample||left.has(t.code))continue;const s=score(t);if(!s.n)continue;const rows=String(t.sample).split(/\n+/).filter(x=>x.trim());const long=rows.length<=3&&rows.some(x=>/[a-zÀ-ɏ]{2,}[,;]?\s+[a-zÀ-ɏ]{2,}[,;]?\s+[a-zÀ-ɏ]{2,}/i.test(x)&&x.trim().split(/\s+/).length>=5)&&(t.embeddable===true||!threads.find(x=>x.id===mine)?.embeddable);if(mine&&!long)continue;const better=!best||(mine?(s.changes>best.changes||(s.changes===best.changes&&s.n>best.n)):s.n>best.n);if(better)best={id:t.id,n:s.n,changes:s.changes,long};}
  if(!best)return false;if(mine){const own=threads.find(t=>t.id===mine);const o=own?score(own):{changes:0};/* E501 (live DDLC Plus beta.24: 「Skip Intro」 stayed in the reader and the first story line was lost): while the picked stream is a short label (no prose row), the first sample that is a full sentence (5+ words ending in . ! ? … or a quote) is enough to take over */const ownProse=!!own&&String(own.sample||'').split(/\n+/).some(x=>x.trim().split(/\s+/).length>=5);const sentence=String(threads.find(t=>t.id===best.id)?.sample||'').split(/\n+/).some(x=>x.trim().split(/\s+/).length>=5&&/[.!?…"”]\s*$/.test(x.trim()));if(!best.long||best.changes<(ownProse||!sentence?2:1)||(ownProse&&best.changes<=o.changes))return false;}
  tried.add(best.id);if(mine)tried.add(mine);this.foreignPicked=best.id;this.trace('foreign stream pick id='+best.id+' mapped='+best.n+(mine?' (was '+mine+')':''));this.select(best.id);return true;}catch{return false;}}
 /* Japanese text that was decoded as GBK, decoded back: '' when it is not that (an unmapped character, no kana after). */
 static sjisAsGbk(text){try{if(!HookNative.gbk){const dec=new TextDecoder('gbk'),map=new Map();for(let a=0x81;a<=0xfe;a++)for(let b=0x40;b<=0xfe;b++){if(b===0x7f)continue;const c=dec.decode(Buffer.from([a,b]));if(c.length===1&&c!=='�'&&!map.has(c))map.set(c,[a,b]);}HookNative.gbk=map;}
  const bytes=[];for(const ch of String(text)){const code=ch.codePointAt(0);if(code<0x80){bytes.push(code);continue;}const pair=HookNative.gbk.get(ch);if(!pair)return '';bytes.push(...pair);}
  const ja=new TextDecoder('shift_jis').decode(Buffer.from(bytes));if(ja.includes('�'))return '';const kana=(ja.match(/[ぁ-ゖァ-ヺ]/g)||[]).length;return kana>=2&&kana>=[...ja].length*.2?ja:'';}catch{return '';}}
 /* 2026-11-14 (月姬 v1.4 / v1.6 Chinese builds: the bridge picks only streams with Japanese, so the Chinese dialogue stream was
    never selected, languageCheck never ran and the reader waited for dialogue with no word why). While nothing is
    selected, a stream whose samples keep changing into Chinese prose (no kana, characters no Japanese font has) raises the
    same Chinese-build notice after three different lines. */
 unselectedChinese(){try{const threads=this.state?.hookThreads||[];if(!threads.length||threads.some(t=>t.selected)||this.state?.sourceChinese||this.japaneseInstall===true||require('./engine-body.cjs').judges(this))return;
  const seen=this.chineseSamples||(this.chineseSamples=new Map());
  for(const t of threads){const x=String(t.sample||'').trim();if(!HookNative.chineseProse(x))continue;let set=seen.get(t.id);if(!set){if(seen.size>50)seen.delete(seen.keys().next().value);set=new Set();seen.set(t.id,set);}set.add(x);
   if(set.size>=3){this.trace('unselected stream '+t.id+' carries Chinese prose');for(const line of [...set].slice(-3))this.languageCheck(line);return;}}}catch{}}
 /* words only Chinese has (language-tracks.cjs foreignLine) and two characters no Japanese code page holds: no name, no short line, no old
    character form of a Japanese text passes for it */
 static surelyChinese(text){const t=String(text||'');return HookNative.chineseProse(t)&&require('./language-tracks.cjs').foreignLine(t)&&
  new Set((t.match(/[一-鿿]/g)||[]).filter(c=>!HookNative.sjis.has(c))).size>=2;}
 static chineseProse(text){const t=String(text||'');if(!t||t.length>400||/[぀-ヿ｡-ﾟ]/.test(t))return false;const han=t.match(/[一-鿿]/g)||[];if(han.length<6)return false;
  if(!HookNative.sjis){const dec=new TextDecoder('shift_jis'),set=new Set();for(let a=0x81;a<=0xfc;a++)for(let b=0x40;b<=0xfc;b++){const c=dec.decode(Buffer.from([a,b]));if(c.length===1&&c!=='�')set.add(c);}HookNative.sjis=set;}
  return han.filter(c=>!HookNative.sjis.has(c)).length>=1&&!HookNative.sjisAsGbk(t);}
 /* never "game hidden, nothing drawn" (2026-11-16): three story-length lines in a row on the selected stream without kana that the script cannot map back to Japanese → stop hiding; the first kana line turns hiding back on */
 japaneseGuard(text,verifiedBody=false){try{const t=String(text||'').replace(/%l[^;%]*;[^%]*%l;/g,'');const letters=(t.match(/[一-鿿㐀-䶿A-Za-zÀ-ɏ가-힯]/g)||[]).length;const kana=/[ぁ-ヺｦ-ﾝ]/.test(t);if(!verifiedBody&&!kana&&letters<6)return;const before=this.noJapaneseSource===true&&this.noJapanesePid===this.pid;
  if(verifiedBody||kana||this.foreignJapanese(t)){this.kanaPid=this.pid;this.kanalessRun=0;if(before){this.noJapaneseSource=false;this.trace(verifiedBody?'verified study dialogue: hiding allowed':'japanese line again: hiding allowed');this.reapplyConfig();}return;}
  /* 2027-01-01 (この青空に約束を― Refine（青空下的约定 Refine）, a release in Chinese only): three lines were hidden, given readings and translated from Chinese to
     Chinese first. A line that is Chinese beyond doubt needs no second one, as long as this game has shown no Japanese: in a Japanese script it is a
     character speaking Chinese, and the count of three holds */
  this.kanalessRun=(this.kanalessRun||0)+1;if((this.kanalessRun>=3||this.kanaPid!==this.pid&&HookNative.surelyChinese(t))&&!before){this.noJapaneseSource=true;this.noJapanesePid=this.pid;this.trace('selected stream has no Japanese: the game keeps its own text');this.reapplyConfig();/* #307/#311: say why, once, with the existing notice (a Chinese patch or a non-Japanese language), when the language checks did not raise one */if(!this.state?.sourceChinese&&!this.state?.sourceForeign){const han=(t.match(/[一-鿿]/g)||[]).length;this.notify(han>=4?{sourceChinese:true,hookMessage:'检测到游戏剧本目前没有日文原文（可能装了汉化补丁），MeguLit 不会隐藏游戏原字。请用「工具 → 汉化版换回日文」切回日文后再开隐藏'}:{sourceForeign:true,hookMessage:'检测到游戏目前显示的不是日文，MeguLit 不会隐藏游戏原字。请在游戏设置或 Steam（游戏属性 → 语言）里切换成日文后继续'});}}}catch{}}
 reapplyConfig(){try{if(this.preferences&&this.windowState)this.configure(this.preferences,this.windowState);}catch{}}
 languageCheck(text){try{const t=String(text||'').replace(/%l[^;%]*;[^%]*%l;/g,'');if(!t.trim())return;
  /* 2026-11-13 (user: DDLC Plus in English showed nothing and said nothing): three story-length lines in a row with no
     Japanese and no Chinese, that the script could not map back to Japanese, raise a notice to switch the game to Japanese */
  {const latin=!/[\u3040-\u30ff\u4e00-\u9fff]/.test(t)&&(t.match(/[A-Za-z\u00c0-\u024f\uac00-\ud7af]/g)||[]).length>=12&&/\s|[\uac00-\ud7af]/.test(t.trim());const mapped=latin&&!!this.foreignJapanese(t);this.foreignRun=latin&&!mapped?(this.foreignRun||0)+1:0;
   if(this.foreignRun>=3&&!this.state?.sourceForeign){this.trace('source looks like a non-Japanese language');this.notify({sourceForeign:true,hookMessage:'检测到游戏目前显示的不是日文（例如英文），MeguLit 需要日文原文。请在游戏自己的设置或 Steam（游戏属性 → 语言）里切换成日文后继续'});}
   else if(/[\u3040-\u30ff]/.test(t)&&this.state?.sourceForeign)this.notify({sourceForeign:false});}
  if(!HookNative.sjis){const dec=new TextDecoder('shift_jis'),set=new Set();for(let a=0x81;a<=0xfc;a++)for(let b=0x40;b<=0xfc;b++){const c=dec.decode(Buffer.from([a,b]));if(c.length===1&&c!=='�')set.add(c);}HookNative.sjis=set;}
  const han=t.match(/[一-鿿]/g)||[],kana=/[぀-ヿ]/.test(t),foreign=han.filter(c=>!HookNative.sjis.has(c)).length;
  /* E347 (user 2026-11-10, Steam 沙耶の唄 with a Chinese patch): Chinese text read as Shift-JIS comes out as kanji mixed
     with half-width katakana (ｹｯｦ) and boxes, which also counts as a Chinese build. */
  const garbled=han.length>=4&&(t.match(/[\uff61-\uff9f\u25a1\ufffd]/g)||[]).length>=3;
  /* 2026-11-14 (ダストマニア・グロテスク under Japanese locale: the first lines came in as 僙乕僽丄儘乕僪…): Shift-JIS read
     with the Chinese code page looks like Chinese but is Japanese, and an install the shared check (japanese-presence.cjs)
     knows to have Japanese is never called a Chinese build. */
  const misread=!kana&&han.length>=4&&!!HookNative.sjisAsGbk(t);
  const chinese=(!kana||garbled)&&han.length>=4&&!misread&&this.japaneseInstall!==true;this.chineseRun=chinese?(this.chineseRun||0)+1:0;this.chineseForeign=chinese?(this.chineseForeign||0)+foreign:0;
  if(this.chineseRun>=3&&(this.chineseForeign>=2||garbled)&&!this.state?.sourceChinese){this.trace('source looks like Simplified Chinese');this.notify({sourceChinese:true,hookMessage:'检测到游戏剧本目前是中文，MeguLit 需要日文原文。请先在游戏设置或 Steam（游戏属性 → 语言）里改成日文；游戏本身不支持日文的话，用「工具 → 汉化版换回日文」；如果游戏目录里没有检测到日文剧本，需要先自行获取日文原版资源，再选「从日文原版导入」，支持直接导入日文原版压缩包，自动恢复成日文'});}
  else if(kana&&this.state?.sourceChinese)this.notify({sourceChinese:false});}catch{}}
 /* E407 choices (every engine): text from the hook's non-dialogue streams is collected (never written back), OCR finds
    each choice's row on screen, and the reader draws ruby and translation over the buttons. Every step is logged to
    hook-events.log under "choice". */
 /* 2026-11-12 (user: art text in the opening and during play must be readable, the game keeps drawing it and MeguLit lays an
    invisible copy and the translation over it): a Japanese line from another stream that is not the current dialogue line
    is looked for on the picture (PageLocator art mode); once per text within 20 s. */
 artCandidate(text){try{const t=this.stripHookAnnotations(String(text||'')).trim(),flat=HookNative.flat(t);if(typeof this.artLocate!=='function'||[...flat].length<2||[...flat].length>60)return;
  /* The effect-frame seed already rejects these draws as choices. The art route must not paint the same
     interleaved glyphs or frame-picture names back over its clean dialogue. Other games keep their policy. */
  if(Profiles.get(this.profile,'choice.dropEffectFrames',false)===true&&Profiles.get(this.profile,'page.pairByDrawn',false)===true){
   if(Profiles.choiceFilters(this.profile).some(r=>r.test(t))||HookNative.interleaved(t,Profiles.get(this.profile,'choice.contentInterleave',false)===true))return;
   if((this.recentSources||[]).some(s=>HookNative.flat(s).includes(flat)))return;
  }
  {const lt=require('./language-tracks.cjs');if(lt.stuttered(t)||lt.soundCaption(t,this.captionOptions()))return;if(lt.typedOut(t))return;}
  /* 2026-11-15 (沙耶の唄: the dialogue stream dropped the game's own noise line, then the art path translated it and drew 「对了对了，这次暑假…」
     over it): a line no one can read is no art text either */
  if(require('./text-sanity.cjs').garbledSource(t,{controls:false})){this.trace('art text unreadable, left to the game '+JSON.stringify(t.slice(0,20)));return;}
  if(!/[぀-ヿ㐀-鿿]/.test(flat)||/[\/:]/.test(t)||/[<>{}\[\]=@]/.test(t))return;
  if(this.lastSource&&(HookNative.flat(this.lastSource).includes(flat)||flat.includes(HookNative.flat(this.lastSource))))return;
  const now=this.now(),seen=this.artSeen||(this.artSeen=new Map());const last=seen.get(flat);if(last!=null&&now-last<20000)return;seen.set(flat,now);if(seen.size>200)seen.delete(seen.keys().next().value);
  this.trace('art text located '+JSON.stringify(t.slice(0,40)));this.artLocate(t);}catch{}}
 /* 2026-11-12 art scan, the OCR read path (user: opening titles, credits, chapter cards bilingual in every game, also when
    no hook stream carries them; ファタモルガーナの館's opening lines are pictures). Wanted while the engine says its text window
    is hidden, or no hook line arrived for 2 s: PageLocator then reads the picture when it changes and sends Japanese rows
    that are not the current dialogue line (dialog, speaker; band = the lower text-box band is skipped while a line is
    current) as artText. OCR only reads; the game keeps drawing the text. */
 sayaOcrGroup(m){
  const {legacyExe,SayaPageOcr}=require('./saya-page-ocr.cjs');
  if(m.source!=='ocr'||m.foreign===true||!legacyExe(this.target?.name))return false;
  (this.sayaOcr??=new SayaPageOcr(this)).update(m);
  return true;
 }
 artScanState(now=this.now(),quiet=2000){this.sayaOcr?.providerReady();const hidden=this.engineDialog===false,line=String(this.lastSource||'').trim(),own=!!line&&(this.ocr?.lastText===line||['saya-page-ocr','saya-script-read'].includes(this.state?.hookSourceEngine)),current=!!line&&!hidden&&!own;
  const on=hidden||!line||own||now-(this.lastSourceAt||0)>quiet;
  return {on,dialog:current?line.slice(0,600):'',speaker:current?String(this.state?.hookSpeaker||'').slice(0,40):'',band:current,foreign:this.foreignArtReady()};}
 /* 2026-11-19 (素晴らしき日々: the opening quotes 「私（あるいはこれを読むあなた）は世界に属さない。」 are pictures, no stream carries them; every
    engine's title cards, chapter cards and picture monologues): a group the art scan read (PageLocator artText, source ocr) is a
    line of its own for the reader: read-only, shown where the reader shows lines, never over the picture, never written to the
    game. Refused: while the dialogue line is on the picture or a hook line is current, four or more groups at once (a menu, a
    settings page with its sample text), logos and OCR noise (art-filter), stacked short rows (a list), unreadable text, a part
    of the hook line, and the same text again within a minute. The line goes through source(), so line-once applies as to any line. */
 ocrLine(m){try{if(this.profile?.source?.ocrDialogue===false)return;/* a video with a subtitle track is playing: its lines come from the track, the picture is not read */if(this.movies?.active)return;if(!m||m.source!=='ocr'||m.foreign===true||m.id==null)return;if(process.env.MEGULIT_HOOK_RECORD)try{fs.appendFileSync(process.env.MEGULIT_HOOK_RECORD,JSON.stringify({t:this.now(),m:{...m,type:'artText'}})+String.fromCharCode(10));}catch{}const O=this.ocr||(this.ocr={shown:new Map(),said:new Map(),done:new Set(),timer:null,lastText:''});
  if(m.visible!==true||typeof m.text!=='string'){O.shown.delete(m.id);this.ocrGroupGone(m.id);return;}
  const area=this.profile?.placement?.speakerArea;
  const split=area&&require('./ocr-vote.cjs').splitPlate(m,area);
  if(split){
   if(!m.once&&!m.dialogSeen)this.recordSpeaker(split.name,true);
   // The same OCR group can gain its first dialogue row on a later scan.
   if(!split.rows.length){O.shown.delete(m.id);return;}
   m={...m,rows:split.rows,text:split.text};
  }
  /* a group is taken once, when its reading has stopped changing (a fade in or out reads as garble); later readings of the same group are ignored */
  const notice=this.profile?.page?.ocrNotice;
  if(O.done.has(m.id)&&(!notice||m.once))return;
  const was=O.shown.get(m.id),now=this.now();
  const rowTexts=Array.isArray(m.rows)&&m.rows.length?m.rows.map(r=>String(r?.text||'')):[m.text];
  O.shown.set(m.id,{id:m.id,text:m.text,observed:m.text,reads:[...(was?.reads||[]),rowTexts].slice(-8),firstSeen:was?.firstSeen??now,rows:Array.isArray(m.rows)?m.rows:[],sw:+m.sw||0,sh:+m.sh||0,dialogSeen:m.dialogSeen===true,others:+m.others||0,once:m.once===true,seenAt:now,changedAt:m.once===true?now-OCR_LINE_SETTLE_MS:was&&was.observed===m.text?was.changedAt:now});/* once: read a single time and already gone (a card that faded within a second): taken at once, under the stricter once rule */
  if(O.current?.notice&&O.current.groups.has(m.id)&&(m.dialogSeen||!notice?.anchors.some(anchor=>HookNative.flat(m.text).includes(anchor))))this.ocrGroupGone(m.id);
  this.ocrSchedule(OCR_LINE_SETTLE_MS);}catch{}}
 /* 2026-12-06 (#1872 WHITE ALBUM2 opening) a video whose lines the seed lists with their times (source.movieTracks): the hook reports
    the script command that plays it, core/movie-track.cjs keeps the clock, and each line is a read-only line of the reader like one
    the art scan read, with the exact text and without reading the picture. */
 movieCue(m){const name=String(m?.cue||'');if(!name)return;
  this.movies??=new (require('./movie-track.cjs').MovieTrack)({tracks:()=>this.profile?.source?.movieTracks,show:line=>this.movieLine(line),clear:why=>this.ocrClear(why),now:()=>this.now(),trace:t=>this.trace(t)});
  if(!this.movies.cue(name))return;
  /* what the art scan read before the video is not on the picture any more */
  if(this.ocr){clearTimeout(this.ocr.timer);this.ocr.shown.clear();}}
 movieLine(line){this.ocr??={shown:new Map(),said:new Map(),done:new Set(),timer:null,lastText:''};this.publishOcrLine(line.ja,[{id:'movie-track'}],null,false,true);}
 /* the player's click, Space or Enter on the game (gal-native readerInput): a track whose video that skips ends */
 movieInput(){this.movies?.input();}
 ocrSchedule(ms){const O=this.ocr;clearTimeout(O.timer);O.timer=setTimeout(()=>this.ocrFlush(),ms);O.timer.unref?.();}
 ocrFlush(){const O=this.ocr;if(!O)return;if(this.movies?.active){O.shown.clear();return;}const now=this.now();
  /* 2026-11-19 (素晴らしき日々, user build: the quotes were refused as 「19 text groups at once」 while the scan read one): a group read once
     is already gone and never gets a hide, so it is dropped once looked at, taken or not; any group not heard of for a minute is gone too */
  const notice=this.profile?.page?.ocrNotice;
  for(const [id,it] of O.shown)if((O.done.has(id)&&(!notice||it.once))||now-(it.seenAt||0)>OCR_LINE_STALE_MS)O.shown.delete(id);
  const visible=[...O.shown.values()];
  const confirmed=this.ocrConfirmedNotice(visible,now);
  const items=visible.filter(it=>!O.done.has(it.id)&&(!confirmed||it.once));
  if(items.length>=OCR_LINE_MAX_BLOCKS){this.trace('ocr lines skipped: '+items.length+' text groups at once (menu or settings page)');for(const it of items)if(it.once){O.done.add(it.id);O.shown.delete(it.id);}return;}
  let wait=0;const take=[];
  for(const it of items){const age=now-it.changedAt;if(age<OCR_LINE_SETTLE_MS){wait=Math.max(wait,OCR_LINE_SETTLE_MS-age);continue;}
   /* 2026-11-21 (ファタモルガーナの館 opening 「聖なるかな」, core/ocr-vote.cjs): a newer group over the same place with more rows is this text still
      fading in: this one is left to it; the group's readings (and its rows, when they are one phrase) vote the text; readings that
      disagree and cannot be voted are not shown (no translation of a misread); a line of the script near the reading replaces it */
   {const V=require('./ocr-vote.cjs');const newer=items.find(o=>o!==it&&!O.done.has(o.id)&&(o.firstSeen||0)>=(it.firstSeen||0)&&V.supersedes(o,it));
    if(newer){O.done.add(it.id);this.trace('ocr line superseded (still fading in) '+JSON.stringify(String(it.text).slice(0,40)));continue;}
    const v=V.vote(it.reads||[[it.text]]);if(!V.confident(it.reads||[[it.text]],v)){O.done.add(it.id);this.trace('ocr line refused (readings disagree) '+JSON.stringify(String(it.text).slice(0,40)));continue;}
    if(v.text&&v.text!==HookNative.flat(it.text)){this.trace('ocr line voted '+JSON.stringify(String(it.text).slice(0,40))+' -> '+JSON.stringify(v.text.slice(0,40)));it.text=v.text;}it.repeated=v.repeated;
    const near=this.ocrSnap(it.text);if(near){this.trace('ocr line snapped to the script '+JSON.stringify(near.slice(0,40)));it.text=near;}}
   O.done.add(it.id);if(O.done.size>400)O.done.delete(O.done.values().next().value);if(it.once)O.shown.delete(it.id);
   const why=this.ocrLineRefused(it,now);if(why){this.trace('ocr line refused ('+why+') '+JSON.stringify(it.text.slice(0,40)));continue;}
   const flat=HookNative.flat(it.text);O.said.set(flat,now);if(O.said.size>200)O.said.delete(O.said.keys().next().value);take.push(it);}
  /* 2026-11-19 (素晴らしき日々, live: the notice screen's three paragraphs came as three lines in 30 ms, the reader kept only the last):
     the groups taken together are one screen, one line, top to bottom */
  /* #1143 (euphoria HD title, live: 「・`最初から始める」「続きから始める」「おまけ」 came as three one-row groups in one flush, each passed alone and
     the three were joined into one line that stayed on screen into the next scene). Short label rows stacked one under the other are a
     menu whether the scan grouped them or not: the art-list rule (art-filter.cjs artList) also judges the groups taken together */
  if(take.length>=2&&take.every(it=>(it.rows||[]).length<=1)&&require('./art-filter.cjs').artList(take.flatMap(it=>it.rows||[]))){this.trace('ocr lines refused (a list across '+take.length+' groups) '+JSON.stringify(take.map(it=>it.text.trim()).join('|').slice(0,60)));take.length=0;}
  if(take.length){const box=take.flatMap(it=>it.rows).reduce((b,r)=>{const x=+r?.x,y=+r?.y,w=+r?.w,h=+r?.h;if(![x,y,w,h].every(Number.isFinite))return b;return b?{x0:Math.min(b.x0,x),y0:Math.min(b.y0,y),x1:Math.max(b.x1,x+w),y1:Math.max(b.y1,y+h)}:{x0:x,y0:y,x1:x+w,y1:y+h};},null);
   const top=it=>Math.min(...it.rows.map(r=>+r?.y).filter(Number.isFinite),Infinity),text=take.slice().sort((a,b)=>top(a)-top(b)).map(it=>it.text.trim()).join(String.fromCharCode(10)),sw=take[0].sw,sh=take[0].sh;
   this.publishOcrLine(text,take,box&&sw&&sh?{...box,sw,sh}:null);}
  if(wait>0)this.ocrSchedule(wait+20);}
 // A known warning image can contain more groups than a menu. Confirm it from
 // separate groups before letting its checked transcript into the reader.
 ocrConfirmedNotice(items,now){
  const notice=this.profile?.page?.ocrNotice;
  if(!notice||this.ocrChoiceRefused())return false;
  const candidates=items.filter(it=>!it.once&&!it.dialogSeen).map(it=>({it,text:HookNative.flat(it.observed)}));
  const matches=notice.anchors.map(anchor=>candidates.filter(group=>group.text.includes(anchor)));
  const groups=[...new Set(matches.flat().map(group=>group.it))];
  if(matches.some(groups=>!groups.length)||groups.length<2)return false;
  const O=this.ocr,text=notice.text;
  if(this.state.hookSource===text||now-(O.said.get(text)??-Infinity)<OCR_LINE_REPEAT_MS)return true;
  const recent=this.lastSource&&this.lastSource!==O.lastText&&this.engineDialog!==false?now-this.lastSourceAt:Infinity;
  const wait=Math.max(OCR_LINE_QUIET_MS-recent,...groups.map(group=>OCR_LINE_SETTLE_MS-(now-group.changedAt)));
  if(wait>0)this.ocrSchedule(wait+20);
  else if(this.publishOcrLine(text,groups,null,true))O.said.set(text,now);
  return true;
 }
 publishOcrLine(text,items,ocrRect,notice=false,movie=false){
  const O=this.ocr,before=this.state?.hookSequence;
  this.trace((movie?'movie track line ':'ocr line ')+JSON.stringify(text.slice(0,40)));O.lastText=text;this.ocrMovie=movie;
  this.source({type:'hookSource',text,origin:'ocr',hookActive:true,...(notice?{[OCR_NOTICE]:true}:{}),...(ocrRect?{ocrRect}:{})},'ocr');
  const groups=new Set(items.filter(it=>!it.once).map(it=>it.id));
  O.current=this.state?.hookSequence!==before&&this.state?.hookSourceOrigin==='ocr'?{groups,sequence:this.state.hookSequence,shownAt:this.now(),notice,movie}:null;
  if(O.current)this.ocrEmptyCheck();
  return !!O.current;
 }
 /* 2026-11-26 (死に逝く君、館に芽吹く憎悪, integration run: the warning screen's notice, read by the art scan, stayed on the title screen
    for the 26 s until the first story line; no hook line, no input, so nothing else could clear it). A line the art scan read
    is on the picture: when every group it was made of has left the picture (the scan's hide after two reads without it), the
    reader is cleared the way leaving the dialogue screen clears it (E530), unless a newer line has replaced it meanwhile. A
    group read only once (a card that faded within a second) gives no hide and keeps its line as before. Any engine. */
 ocrGroupGone(id){const O=this.ocr,C=O?.current;if(!C||!C.groups.delete(id)||C.groups.size)return;this.ocrClear('ocr line gone from the picture');}
 /* #1267 (死に逝く君、館に芽吹く憎悪, live 2026-11-27: the warning page fading out was read once as garble 「にけ異カ′シーノ…含まれオの匍洋音」
    and stayed over the title screen for minutes: a group read once gives no hide, and the title screen read as 0 groups, then as
    a 4-group menu). The art scan's own count says the picture holds no line: no group at all, or a menu's worth of groups (a
    title or settings screen, never taken as a line). While it says so for OCR_LINE_EMPTY_MS, a line the scan read (origin ocr,
    still current) leaves the reader, but only after it was shown OCR_LINE_HOLD_MS, so a card that faded within a second can
    still be read. Hook lines are never touched (their origin is not ocr). */
 artScanCount(groups,foreign=0){if(groups==null){this.artScan=null;clearTimeout(this.ocr?.emptyTimer);return;}const n=(Number(groups)||0)+(Number(foreign)||0),now=this.now(),was=this.artScan;
  const empty=n===0||n>=OCR_LINE_MAX_BLOCKS;
  this.artScan={empty,at:was?.empty===empty?was.at:now,zeroAt:n===0?(was?.zeroAt??now):null};this.ocrEmptyCheck();}
 ocrEmptyCheck(){const O=this.ocr,C=O?.current,S=this.artScan;clearTimeout(O?.emptyTimer);if(O)O.emptyTimer=null;
  const emptyAt=C?.notice?S?.zeroAt:S?.empty?S.at:null;if(!C||C.movie||emptyAt==null)return;
  if(this.state?.hookSequence!==C.sequence||this.state?.hookSourceOrigin!=='ocr'){O.current=null;return;}
  const due=Math.max((C.shownAt||0)+OCR_LINE_HOLD_MS,emptyAt+OCR_LINE_EMPTY_MS),now=this.now();
  if(now>=due){this.ocrClear('ocr line gone: the art scan reads no line on the picture');return;}
  O.emptyTimer=setTimeout(()=>this.ocrEmptyCheck(),due-now);O.emptyTimer.unref?.();}
 ocrClear(why){const O=this.ocr,C=O?.current;if(!C)return;O.current=null;clearTimeout(O.emptyTimer);O.emptyTimer=null;
  if(this.state?.hookSequence!==C.sequence||this.state?.hookSourceOrigin!=='ocr')return;
  this.trace(why);this.pageText?.forget(this.lastSource);this.lastSource='';this.lastSourceAt=0;this.sentencePieces?.reset();
  this.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'leave',hookSequence:(this.state.hookSequence||0)+1,hookMessage:'画面上的文字已消失，已清空阅读器'});}
 static ocrSentence(flat){const t=String(flat||''),n=[...t].length;return n>=12&&/[぀-ヿ]/.test(t)&&(/[。！？!?]/.test(t)||/(ます|ました|ましょう|ません|です|ください)/.test(t));}
 ocrChoiceRefused(rows=[]){
  const choice=this.state?.hookChoices,items=choice?.items||[];
  const options=items.map(item=>HookNative.flat(item?.text)).filter(Boolean);
  if(!options.length)return '';
  if(rows.length&&rows.every(row=>options.some(option=>option===row||[...row].length>=2&&(option.includes(row)||row.includes(option)))))return 'the choice on screen';
  return choice.buttonGeometry||items.some(item=>Number.isFinite(item?.y1)&&item.y1>item.y0)?'a choice is on screen':'';
 }
 ocrLineRefused(it,now){const f=require('./art-filter.cjs'),t=String(it.text||'').trim(),flat=HookNative.flat(t),n=[...flat].length,O=this.ocr,kana=/[぀-ヿ]/.test(flat);
  if(it.dialogSeen)return 'the dialogue line is on the picture';
  /* #1143 (euphoria HD, live: the opening choice オープニングを見る / メインルームへ was located and drawn, then the art scan read the same two
     rows 0.3 s later, took them as a dialogue line and the new line cleared the choice; on the next choice a 3-character misreading of
     the background, 「)第に」, did the same 10 s later). Rows that are the options on screen are the choice itself, and while located
     options are on screen the art scan's text is no new line either (the hook still brings the next line), on every engine */
  {const rows=(it.rows?.length?it.rows.map(r=>String(r?.text||'')):t.split(String.fromCharCode(10))).map(r=>HookNative.flat(r)).filter(Boolean);const choice=this.ocrChoiceRefused(rows);if(choice)return choice;}
  const line=String(this.lastSource||'').trim();if(line&&line!==O.lastText&&this.engineDialog!==false&&now-(this.lastSourceAt||0)<OCR_LINE_QUIET_MS)return 'a hook line is current';
  /* a title or menu screen: three or more rows on the picture that are no Japanese group (START, LOAD, CONFIG, a copyright line) */
  /* 2026-11-21 (owner, STEINS;GATE: 「【フォーントリガー】ボタンで携帯電話を呼び出して、…」 a tutorial over the game's button legend was refused as a menu and never
     translated): a whole Japanese sentence among the other rows is a notice the player reads; it is taken like a line */
  if(it.others>=3&&!HookNative.ocrSentence(flat))return 'a title or menu screen';
  if(it.once&&(!kana||n<4))return 'read once, too short or without kana';
  if(it.once&&n<=12&&it.rows.length===1&&it.sw>0&&it.sh>0&&this.originalText?.ocrSuffix&&this.scriptAllowed?.()!==false){
   const row=it.rows[0],x=(row.x+row.w/2)*100/it.sw,y=(row.y+row.h/2)*100/it.sh;
   const box=require('./scan-area.cjs').area(this.preferences||{},this.flowPage,this.target?.name);
   if(x>=box.scanX&&x<=box.scanX+box.scanWidth&&y>=box.scanY&&y<=box.scanY+box.scanHeight&&this.originalText.ocrSuffix(t))return 'vanished script line ending';
  }
  if(n<2||n>120)return 'length';if(f.artJunk(t,it.rows,it.sh))return 'logo or OCR noise';if(!it.repeated&&f.artList(it.rows))return 'a list'; /* rows of one phrase (a litany fading in) are that phrase, not a list */
  if(require('./text-sanity.cjs').garbledSource(t,{controls:false}))return 'unreadable';
  /* radicals the OCR guesses inside a logo (Novectacle read as 「ノベクタク丿レ」): no word uses them alone */
  if(/[丨丶丿乀乁亅冂冖冫凵勹匚匸卩厂厶廴弋彡彳⺀-⻿⼀-⿟]/u.test(flat))return 'OCR noise';
  /* boxes and frames read as ロ/口, or a few Latin letters among them (ファタ title fading in: 「Dロ,ロ」) */
  {const box=(flat.match(/[ロ口]/gu)||[]).length;if((n<=6&&/[A-Za-zＡ-Ｚａ-ｚ]/.test(flat))||(n<=8&&box*2>=n))return 'OCR noise';}
  /* kanji without kana: a chapter card when large and short, else a logo fragment or a guess (「不連在」 13 px on 963) */
  if(!kana){const tall=Math.max(0,...it.rows.map(r=>+r?.h||0));if(n>8||n<2||(it.sh>0&&tall<it.sh/50))return 'kanji fragment';}
  if(line&&line!==O.lastText){const l=HookNative.flat(line);if(l.includes(flat)||flat.includes(l))return 'part of the hook line';}
  /* #468 (ひぐらしのなく頃に解, Unity NVL: the whole page stays on screen while one hooked line is read, the scan read the page
     after 5 s and its OCR text, 「最高潮」 read as 「最咼潮」, became a line of its own: wrong glyphs, the page read again).
     Text the game's memory already gave always wins: an OCR group whose character pairs are mostly in the hooked lines of
     the last ten minutes is that text read from pixels (OCR errors leave most pairs intact), never a line. Any engine. */
  if(HookNative.hookOverlap(flat,this.hookRecent,now)>=0.5)return 'text the hook already gave';
  const last=O.said.get(flat);if(last!=null&&now-last<OCR_LINE_REPEAT_MS)return 'already shown';return '';}
 /* #468 (ひぐらしのなく頃に解, live 2026-11-20: with the game's text hidden the reader drew one sentence per page; the game keeps every
    sentence of the page until it turns it). The dialogue stream adds one sentence per call and never sends its page again, so the
    page rules (core/page-text.cjs) never knew it was a page game. Another stream of the same game that carries the text box as the
    game holds it (several lines, the current line among them: TMP set_text of the whole page) is that evidence: the game pages,
    and a page that holds the current line but no longer the one before it was turned before this line. Any engine. */
 auxPage(m){try{
  if(!this.pastScreen&&!this.skipKey&&!this.calibrating&&this.profile?.page?.sideBacklog===true&&
     Profiles.loadEngine(this.profile.engine)?.backlogPage?.(this.dialogueHook,m,this.hookRecent||[],HookNative.glued,GLUED_SENTENCE,this.state.hookThreads)){
   this.pastScreen={resumeSource:this.dialogueHook,hidden:true};
   this.clearChoices('game screen of past lines');
   this.emit({type:'hookDialog',engine:'pastlines',visible:false});
   return;
  }
  const P=this.pageText;if(this.higurashiSourceActive()||this.calibrating||!P||typeof m?.text!=='string'||!m.text.includes(String.fromCharCode(10)))return;
  const raw=m.text.replace(/<[^>]*>/g,''),k=HookNative.flat(raw),R=this.hookRecent||[],cur=R.length?R[R.length-1].key:'';if(cur.length<2||!k.includes(cur))return;
  const prev=R.length>=2?R[R.length-2].key:'';
  /* One wrapped sentence (TextRender during calibration) is still ADV. Start a page only when the other stream
     demonstrably retains two distinct dialogue lines. An established page may then report its first new line alone; a declared
     page (page.textPages true) is established from its first line, so its other stream turns it from then on. */
  if(!P.pages){
   if(k===cur)return;
   const dialogue=raw.replace(/【[^】\n]*】/g,''),flatDialogue=HookNative.flat(dialogue);
   if(!flatDialogue.includes(cur))return;
   const rows=dialogue.split('\n').map(HookNative.flat);
   const independentRows=prev&&prev!==cur&&rows.includes(prev)&&rows.includes(cur);
   // A translated row can repeat punctuation from the previous line. Only an entire row proves it in that case.
   const additionalDialogue=flatDialogue.split(cur).some(rest=>/[\u3041-\u309f\u30a1-\u30fa]/.test(rest));
   if(!additionalDialogue&&!independentRows&&(!/[\p{L}\p{N}]/u.test(prev)||!HookNative.retainedPrevious(flatDialogue,prev,cur)))return;
  }
  P.paging=true;P.auxPageAt=this.now();
  if(prev&&prev!==cur&&!k.includes(prev)&&this.pageSaidSame===true&&P.auxResetFor!==cur){P.auxResetFor=cur;this.pageSaidSame=false;this.trace('page turned before this line (the page text no longer holds the line before it)');this.emit({type:'hookPage',engine:'text',reset:true,at:this.now()});}}catch{}}
 scriptPageRedraw(text){const rows=String(text||'').split(String.fromCharCode(10)).map(HookNative.flat).filter(Boolean);if(rows.length<2)return false;const said=new Set([HookNative.flat(this.lastSource),...(this.recentSources||[])].filter(Boolean));return rows.some(r=>said.has(r));}
 /* Exclude every occurrence of the current sentence, including overlapping redraws. A previous sentence must
    survive in a separate gap; a speaker prefix or suffix cannot make a substring into a second sentence. */
 static retainedPrevious(page,previous,current){if(!previous||!current)return false;let end=0;for(let at=page.indexOf(current);at>=0;at=page.indexOf(current,at+1)){if(at>end&&page.slice(end,at).includes(previous))return true;end=Math.max(end,at+current.length);}return page.slice(end).includes(previous);}
 /* share of the character pairs of `flat` found in the hooked lines of the last ten minutes (0 when nothing to compare) */
 static hookOverlap(flat,recent,now){const t=String(flat||'');if([...t].length<4||!Array.isArray(recent))return 0;const hay=recent.filter(r=>now-r.at<600000).map(r=>r.key).join(String.fromCharCode(10));if(!hay)return 0;const ch=[...t];let n=0,hit=0;for(let i=0;i+1<ch.length;i++){n++;if(hay.includes(ch[i]+ch[i+1]))hit++;}return n?hit/n:0;}
 /* 星空鉄道とシロの旅（星空列车与白的旅行）: Utage tags (<dash=2> …) in an Utage game's hook text are read by their one owner, core/utage-text.cjs */
 utageMarkup(m){return this.profile?.source?.utageMarkup===true&&typeof m?.text==='string'&&m.text.includes('<')?{...m,text:require('./utage-text.cjs').utageMarkup(m.text)}:m;}
 /* the dialogue stream is a Switch Unity setter hooked by the emulator's generic scan (unityStream, …:JIT:YUZU) */
 emulatorUnityDialogue(){const c=String(this.dialogueCode||'');return c.endsWith(':JIT:YUZU')&&unityStream(this.dialogueHook,c);}
 auxText(m){{const f=HookNative.flat(m.text);if(f&&m.sourceName!=='Krkr2wcs'){const seen=this.wordsDrawn??=[];seen.push(f);if(seen.length>80)seen.shift();}}m=this.utageMarkup(m);require('./engine-body.cjs').dated(this,m?.text);if(this.sadisticPage&&['TextOutA','NNNhook'].includes(m.sourceName)&&this.sadisticPage.isRedraw(m.text))return;/* #1248 names, choices and side lines carry no rich-text markup either */let text=this.stripHookAnnotations(m.text);if(typeof text==='string'&&text.includes('<'))text=require('./rich-text.cjs').stripRichTextInJapanese(text);/* ライムライト・レモネードジャム（聚光灯下的青柠恋曲）: TextRender's side copy keeps KiriKiri inline commands (%n;あの瞬間の…), so it never matched the line already said and two narration lines went to choice locate */if(typeof text==='string'&&/[%#]/.test(text))text=require('./language-tracks.cjs').inlineCommands(text);if(!text?.trim())return;if(text!==m.text)m={...m,text};/* draw.cs2Plane: the dialogue is the text plane's stream, the select records still come on the script's */if(m.sourceName==='EmbedCS2'&&this.profile?.draw?.cs2Plane===true&&Profiles.get(this.profile,'choice.selectRecords',false)===true&&this.selectRecord(m.text))return;this.auxPage(m);this.noteAuxName(m.text);if(this.pastScreenAux(m.text))return;{const sp=splitSpeaker(m?.text,this.knownSpeakers);if(sp.name&&!sp.text.trim()){/* a name drawn just after a line is that line's (noteAuxName), not the next one's */if(!(this.now()-(this.lastSourceAt||0)<AUX_NAME_LATE_MS))this.speaker={text:sp.name,at:this.now()};this.noteSpeaker(sp.name);return;}}/* 2026-11-15 (沙耶の唄, user: 「ocr遮挡又出来了」): the dialogue hook sends each line on two thread contexts; the one not selected
    came here as aux text, went to the art path and its translation was drawn over the game's own line. A line from the same hook
    as the dialogue stream is dialogue, never art text. */

  /* 2026-12-18 (Switch Unity on yuzu / Eden, no row of its own): one setter is one hook (Unity:TMP_Text.set_text) for every text
     component, split per component and caller; the selected context is the dialogue box, a choice button is another context of the
     same hook (薄桜鬼異聞: 「館の１階を案内してもらう」「館の２階を案内してもらう」). There a same-hook side line goes on to the choice checks,
     never to the art path. Every other stream keeps the rule. */
  const sameHook=!!(m.sourceName&&this.dialogueHook&&String(m.sourceName)===this.dialogueHook),choiceOnly=sameHook&&this.emulatorUnityDialogue();
  if(sameHook&&!choiceOnly){/* nor choice text (user: 「不是选项」) */
   // A second context can draw all the buttons through the same API. Keep
   // dialogue copies out of the ordinary choice detector and the art path.
   if(!this.higurashiSourceActive()&&!this.nativeLog?.active)this.scriptOptionsAfterLine(m.text,true);
   return;
  }
  /* 2026-12-04 (ひぐらしのなく頃に奉 綿流し編, first launch: 「choice locate options=[目覚まし代りは…, ……あれ。, …今日は日曜日…]」) the NVL text box
     redraws its whole page through its own setter. With the script reader on, rows that hold a line the script already gave are that
     page, not options. */
  if(this.higurashiSourceActive()&&this.scriptPageRedraw(m.text)){this.trace('choice aux skipped: the text box redrew the script page');return;}
  if(this.recoverPageAside(m))return;
  /* 2026-12-23 (レイジングループ（人狼村之谜）): the component names its speaker and choices itself; the script's strings beside it
     (「りかこ」 and a piece of the line) were located as a two-option choice */
  if(this.kemcoOwnsText)return;
  if(require('./text-sanity.cjs').fontNames(m.text)){this.trace('choice aux skipped: font names');return;}
  if(EngineLines.past(this,m.text)){this.trace('choice aux skipped: a sentence that was read');return;}
  if(require('./engine-body.cjs').piece(this,m.text)){this.trace('choice aux skipped: a piece of the line being typed');return;}
  this.lastAuxText={text:String(m.text),at:this.now()};if(this.scriptOptionsAfterLine(m.text))return;
  /* 2026-11-15 (死に逝く君、館に芽吹く憎悪: the side stream's 「X　X　」 frame came 4-25 ms before the dialogue stream's line, was located
     as art text and drawn translated next to the subtitle): a side-stream text waits until the dialogue line of that moment
     has arrived, then the usual "part of the current line" check drops it */
  if(!choiceOnly){const t=m.text;const at=setTimeout(()=>this.artCandidate(t),AUX_ART_DELAY_MS);at.unref?.();try{this.textEffectsFrame(m.text);}catch{}}/* 2026-11-19 (千恋＊万花 settings page: 「オオ」「テテ」 went to OCR as options) no choice candidates while the dialogue box is gone for a known reason */if(this.dialogGoneAt&&Date.now()-this.dialogGoneAt>=800){this.trace('choice aux skipped: dialogue box gone');return;}const C=this.choice||(this.choice=this.newChoiceCapture());if(/^SiglusEngine[234]$/.test(m.sourceName||''))C.noteSiglusFrame(m.text);const added=C.add(m.text,this.lastSource,this.speaker?.text);
  /* a game that writes everything again in every picture sends the same texts back all the time: one record each */
  const told=this.auxTold||(this.auxTold=[]),again=told.includes(m.text);if(!again&&told.push(m.text)>12)told.shift();
  if(added.length||!again)this.trace('choice aux '+String(m.sourceName||'').slice(0,40)+' role='+(m.role??'')+' added='+JSON.stringify(added)+' text='+JSON.stringify(String(m.text).slice(0,80)));
  /* #1143 (euphoria HD, every engine): the stream taken as the dialogue drew the options of a choice screen together, other streams drew
     them apart; the "line" is the options: it is taken back from the reader and the pieces go to the choice detector */
  {const now=this.now();this.auxRecent=(this.auxRecent||[]).filter(x=>now-x.at<800);this.auxRecent.push({text:String(m.text),at:now});
   if(!added.length&&this.lastSource&&now-(this.lastSourceAt||0)<800){/* 2026-12-25 (RPG Maker VX: a sentence of two rows, each row drawn by other streams too, left the page while the game still showed it): the engine
      reports the options of this game apart, and this line as the one on its page */const frame=this.lineStands()?null:ChoiceCapture.frameOf(this.lastSource,this.auxRecent.map(x=>x.text));
    if(frame){this.trace('choice frame taken back from the dialogue '+JSON.stringify(frame));C.lines=C.lines.filter(l=>l!==HookNative.flat(this.lastSource).replace(/\s+/g,''));C.dialogue='';this.lastSource='';this.lastSourceAt=0;
     this.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'choice-frame',hookSequence:(this.state.hookSequence||0)+1});
     for(const p of frame)added.push(...C.add(p,'',''));}}}
  if(!added.length)return;clearTimeout(this.choiceTimer);this.choiceTimer=setTimeout(()=>this.requestChoices(0),450);this.choiceTimer.unref?.();}
 /* 2026-11-21 (ファタモルガーナの館 r30: 「choice locate options=["お声が聞けて","かったです","か良ったか良でっす…"]」): a text effect's interleaved frame and a piece
    of the dialogue line are not options. Interleaved: one pair of characters three times or more, or few distinct characters for its length */
 /* 2026-11-21: lines drawn hidden at once are options only when laid out like options: two or more rows one under the other, centred on one
    middle (or one left edge and similar widths), evenly spaced, and not in the box the last dialogue line was drawn in */
 static choiceShape(items,dialog){
  const bb=items.map(i=>{const r=(i.rects||[]).filter(v=>Array.isArray(v)&&v[2]>0&&v[3]>0);if(!r.length)return null;const x0=Math.min(...r.map(v=>v[0])),y0=Math.min(...r.map(v=>v[1])),x1=Math.max(...r.map(v=>v[0]+v[2])),y1=Math.max(...r.map(v=>v[1]+v[3]));return {x0,y0,x1,y1,w:x1-x0,h:y1-y0,cx:(x0+x1)/2};});
  if(bb.length<2||bb.some(b=>!b))return false;
  bb.sort((a,b)=>a.y0-b.y0);const g=Math.max(...bb.map(b=>b.h));
  for(let i=1;i<bb.length;i++)if(bb[i].y0<bb[i-1].y1-g*.2)return false;
  const cxs=bb.map(b=>b.cx),wmax=Math.max(...bb.map(b=>b.w));
  const centred=Math.max(...cxs)-Math.min(...cxs)<=Math.max(g,wmax*.08);
  const left=Math.max(...bb.map(b=>b.x0))-Math.min(...bb.map(b=>b.x0))<=g*.5&&Math.min(...bb.map(b=>b.w))/wmax>=.6;
  if(!centred&&!left)return false;
  if(bb.length>=3){const gaps=bb.slice(1).map((b,i)=>b.y0-bb[i].y0);if(Math.max(...gaps)-Math.min(...gaps)>g*.6)return false;}
  if(Array.isArray(dialog)&&dialog.length){const d=dialog.filter(v=>Array.isArray(v)&&v[2]>0);if(d.length){const D={x0:Math.min(...d.map(v=>v[0])),y0:Math.min(...d.map(v=>v[1]))-g,x1:Math.max(...d.map(v=>v[0]+v[2])),y1:Math.max(...d.map(v=>v[1]+v[3]))+g*2.5};if(bb.some(b=>b.x0<D.x1&&D.x0<b.x1&&b.y0<D.y1&&D.y0<b.y1))return false;}}
  return true;}
 /* 2026-11-21 (pairing self-test over every patched game): a script line that is no dialogue never pairs and is not counted: comments
    (■…■), engine variables and commands (@…, Bustshot, backlay, motion_stop, %D$vl1; on their own), and bare labels without kana or
    sentence marks (タイトル-like UI words are kept apart by the caller's repeat count) */
 static nonDialogue(text){const t=String(text||'').trim();if(!t)return true;
  if(/^■.*■$/.test(t)||/^[@＠#＃;；]/.test(t)||/^\/\/[^぀-ヿ]*$/.test(t))return true; /* a // comment, never 「/////っ！！」 */
  const ascii=(t.match(/[A-Za-z_$]/g)||[]).length;if(/\b(?:Bustshot|Sprite|backlay|motion_\w+|playse|playbgm|wait|jump|call|layopt|trans|image|eval)\b/i.test(t)&&ascii>=t.length*.3)return true;
  if((t.match(/[!-\/:-@\[-`{-~]/g)||[]).length>=12)return true; /* a font sample row (DDLC: !"#%&'()*+,-./0123456789:;<=>\u2026) */
  if(!/[\u3040-\u30ff\u4e00-\u9fff]/.test(t))return !/[「『（]/.test(t)&&!/[。！？!?…ー〜～]/.test(t)&&t.length<=24;
  if(/が表示されていません|翻訳不要|未使用|ダミー/.test(t))return true;
  return false;}
 static speakerless(text){const t=String(text||'').trim(),out=[];const add=v=>{v=v.trim();if(v&&v!==t&&!out.includes(v))out.push(v);};
  add(t.replace(/^【[^】]{1,16}】\s*/,''));const name='(?:[？?]{2,}|[一-龯々ァ-ヶー・]{2,8})'; /* one character is no name (素晴らしき日々: 「マ　で？　マジ…」, a line with gaps) */add(t.replace(new RegExp('^([「『（])'+name+'[\\s　]+'),'$1'));add(t.replace(new RegExp('^'+name+'[\\s　]*(?=[「『])'),''));
  /* the other way round: the script keeps an unknown speaker inside the line (千恋＊万花: 「？？？　例のイベントって？」, 7 of 54584 lines) while the
     hook gives the line without it (the name plate took ？？？; r34 seq 37 came as 11 characters) */
  if(/^[「『]/.test(t)&&!/^[「『][？?]{2,}/.test(t)){add(t[0]+'？？？　'+t.slice(1));add(t[0]+'？？　'+t.slice(1));}
  /* a line handed over without its brackets (the bracket drawn apart, or cut by the source) is the script's 「…」 / 『…』 line */
  /* ruby / effect markup the script does not keep, and digits or letters the source gives half-width where the script has them full-width */
  {const plain=t.replace(/[｜|]([^《\[｜|]+)[《\[][^》\]]*[》\]]/g,'$1').replace(/《[^》]*》/g,'').replace(/\[[^\]]*\]/g,'');if(plain!==t){add(plain);for(const v of HookNative.speakerless(plain))add(v);}
   const full=t.replace(/(%[0-9A-Za-z]*;)|[0-9A-Za-z]/g,(c,tag)=>tag||String.fromCharCode(c.charCodeAt(0)+0xFEE0));if(full!==t)add(full);} /* engine tags (KiriKiri %84; …%;) stay as written */
  if(t){add('「'+t+'」');add('『'+t+'』');} /* also around a line that has its own inner brackets: 『「…」\n「…」』, 「「のわっ」」 */
  for(const v of out.slice())add(v.replace(/^[「『]/,'').replace(/[」』]$/,''));return out;}
 /* 2026-11-21 (ファタモルガーナの館 22:52:53: the only option 「……おはよう………………」 was taken for an effect frame by its ellipses, choice filtered 3 -> 1):
    only content characters count, punctuation and symbols repeat in any line */
 /* "ToMe_NSCRIPTER_POS line= x0= y0= x1= y1= size= n= canvas=WxH" (native/megulithook/NScripterText.h) -> numbers, or null when anything is off */
 /* nscripterHide (NScripter source no-draw) follows the user's own switch only: 隐藏游戏原文 on, not read mode, no calibration measuring
    the original, and the reader bound and replacing. Allowing embedded translation is no reason to hide (core review 2026-12-08:
    with 隐藏游戏原文 off, allowEmbed still made `enabled` true and the game's text stayed undrawn) */
 static nscripterHiding({enabled,hookHide,hookProfile,showOriginal,rendererReady=true,pendingBody=false}={}){
  return enabled===true&&rendererReady===true&&hookHide!==false&&(hookProfile!=='read'||pendingBody)&&showOriginal!==true;
 }
 static nscripterPos(line){const m=/^ToMe_NSCRIPTER_POS line=(\d{1,9}) x0=(\d{1,4}) y0=(\d{1,4}) x1=(\d{1,4}) y1=(\d{1,4}) size=(\d{1,3}) n=(\d{1,5}) canvas=(\d{3,4})x(\d{3,4})$/.exec(String(line||''));if(!m)return null;
  const [l,x0,y0,x1,y1,size,n,sw,sh]=m.slice(1).map(Number);return l>0&&x0<=x1&&y0<y1&&x1<=sw&&y0<sh&&size>0&&size<=256?{line:l,x0,y0,x1,y1,size,n,sw,sh}:null;}
 static interleaved(t,content=true){const a=[...(content?HookNative.content(t):HookNative.flat(t))];if(a.length<8)return false;if(new Set(a).size/a.length<.55)return true;const m=new Map();for(let i=0;i+1<a.length;i++){const g=a[i]+a[i+1];m.set(g,(m.get(g)||0)+1);if(m.get(g)>=3)return true;}return false;}
 choiceFilter(options){if(!Array.isArray(options))return options;const said=[this.lastSource,...(this.recentSources||[])].map(x=>HookNative.flat(x)).filter(Boolean);const drop=Profiles.choiceFilters(this.profile);const fx=Profiles.get(this.profile,'choice.dropEffectFrames',false)===true;const kept=options.filter(o=>{const f=HookNative.flat(o);if(!f)return false;if(drop.some(r=>r.test(String(o))))return false;/* 9b3ff9b1's effect-frame and dialogue-piece checks only where the game diff asks for them (choice.dropEffectFrames): in the kernel they kept ATRI's glued options from OCR */if(!fx)return true;if(HookNative.interleaved(f,Profiles.get(this.profile,'choice.contentInterleave',false)===true))return false;return !said.some(x=>x!==f&&x.includes(f));});if(kept.length!==options.length)this.trace('choice options filtered '+options.length+' -> '+kept.length);/* 2026-11-21 (ATRI choice replay red since 9b3ff9b1): options() hands over one candidate on purpose when the frame came twice in one string (「AB AB」, OCR cuts it at the rows); the filter keeps that single candidate */return kept.length>=2||options.length===1&&kept.length===1?kept:null;}
 /* the line is the options of a choice, typed into the message window (core/script-line-sync.cjs isChoiceText): the reader lets a click on them pick */
 lineChoices(text){return this.scriptSync||this.state.hookLineChoices?{hookLineChoices:this.scriptSync?.isChoiceText?.(text)===true}:{};}
 /* choice.scriptOptionsAfterLine (core/profiles/defaults.cjs): the options of the script's choice group after the current line, read
    from a side copy of the page, go to the choice layer as that group */
 /* source.arrowSoundCaptions (core/profiles/defaults.cjs) for LineOnce.stripStageNotes / language-tracks soundCaption */
 captionOptions(){return {arrowCaptions:Profiles.get(this.profile,'source.arrowSoundCaptions',false)===true};}
 scriptOptionsAfterLine(text,sameHook=false){if(!this.scriptSync||Profiles.get(this.profile,'choice.scriptOptionsAfterLine',false)!==true)return false;
  const group=this.scriptSync.optionsAfter(text);if(!group)return false;const options=group.options.map(o=>o.text);
  if(sameHook){
   const flat=HookNative.flat(text);
   if(!group.id||flat!==HookNative.flat(options.join(''))||flat===HookNative.flat(this.lastSource)||
      require('./script-line-sync.cjs').isBody(this.scriptSync.find(text,true)?.row)||
      this.scriptSync.choiceGroup(options)?.id!==group.id||
      this.choiceFilter(options)?.length!==options.length)return false;
  }
  /* a side text gives its choice once: the line after the player picked must not bring it back */if(this.lastAuxText?.text===text)this.lastAuxText=null;
  this.trace('choice options after the script line '+JSON.stringify(options));this.requestChoices(0,false,null,{options,display:options,group});return true;}
 /* the engine emptied the window of a line its script puts a choice right after: the choice is up, whether its options are text or pictures
    (素晴らしき日々: pictures, no text of theirs is ever drawn). The labels are the script's; where they stand is still looked for */
 pageEmptied(){this.emptiedAt=this.now();if(!this.skipBurst?.held)this.choiceAfterPage();/* a skipped line: once it is delivered (flushSkipBurst) */}
 choiceAfterPage(){
  const group=this.scriptSync?.choiceAfterLine();if(!group){this.lookForChoice(0);return;}
  const options=group.options.map(o=>o.text);
  this.trace('choice after the page '+JSON.stringify(options));this.requestChoices(0,false,null,{options,display:options,group});
 }
 /* the page is gone, no line follows, and the script does not say which options are offered now (each on a condition, or a jump back to
    an earlier menu): the labels of the menus near this line are looked for on the picture, and only the ones found are drawn */
 lookForChoice(round){
  clearTimeout(this.choiceSearch?.timer);const at=this.emptiedAt,search=this.choiceSearch={round};
  search.timer=setTimeout(()=>{
   const options=this.scriptSync?.optionsNearby?.()||[];
   if(!at||this.emptiedAt!==at||this.skipKey||this.skipBurst?.held||this.state.hookChoices||typeof this.locateChoices!=='function'){this.choiceSearch=null;return;}
   if(options.length<2){require('./choice-look.cjs').look(this,false,true);this.choiceSearch=null;return;}
   this.trace('choice looked for round='+round+' '+JSON.stringify(options));
   this.choice||=this.newChoiceCapture();this.choiceOptions=this.choiceDisplayOptions=options;this.choiceScriptItems=null;
   this.locateChoices(options,false);
  },require('./engine-body.cjs').asked(this.profile)?[350,1500,4000][round]:[900,2000,4000][round]);search.timer.unref?.();
 }
 requestChoices(round,resetButtons=false,buttons=null,scriptPanel=null){if(this.state.hookChoices?.buttonGeometry&&!resetButtons)return;
  if(this.engineOptions)return;/* the engine said which options are up and where (core/engine-text-rows.cjs offer): nothing to look for */
  const options=scriptPanel?.display||this.naninovelOptions||this.choiceFilter(round>0&&this.choiceOptions?this.choiceOptions:this.choice?.options());
  if(!options){this.trace('choice candidates too few n='+(this.choice?.items.length||0));return;}
  const scriptGroup=scriptPanel?.group||this.scriptSync?.choiceGroup(options);
  if(this.scriptSync&&!scriptGroup&&!scriptPanel){
   if(this.naninovelOptions&&this.state.hookChoices?.scriptGroup)this.clearChoices('panel outside script choices');
   return;
  }
  const group=scriptPanel?.options||(scriptGroup?scriptGroup.options.map(o=>o.text):this.naninovelOptions||this.originalText?.choiceGroupAfter?.(this.lastSource,options));
  const confirmed=!!group&&this.choiceReaderAllowed?.()!==false;
  if(this.state.hookChoices?.scriptGroup&&!confirmed){
   if(this.choiceReaderAllowed?.()===false)this.clearChoices('reader disabled');
   return;
  }
  const next=group||options;
  const displayed=scriptPanel?.display||(scriptGroup?this.scriptSync.displayOptions(scriptGroup,options):next);
  // Keep the instruction attached to its ordered label as geometry arrives.
  // A button measured first need not be the first option in the script.
  const scriptItems=confirmed&&this.profile?.source?.scriptReading&&scriptGroup
   ? scriptGroup.options.map(({text,target,targetKind})=>({text,choiceGroup:scriptGroup.id,
     ...(target!=null&&{target}),...(targetKind&&{targetKind})})) : null;
  const groupChanged=this.choiceScriptItems?.[0]?.choiceGroup!==scriptItems?.[0]?.choiceGroup;
  this.semanticPartialLabels=confirmed&&scriptGroup?.partial?
   new Set(scriptGroup.options.filter(option=>option.observedOnly).map(option=>HookNative.flat(option.text))):null;
  if(!buttons&&!resetButtons&&!groupChanged&&confirmed===!!this.state.hookChoices?.scriptGroup&&
     this.choiceOptions?.length===next.length&&next.every((text,i)=>text===this.choiceOptions[i]&&displayed[i]===this.choiceDisplayOptions[i]))return;
  this.choiceOptions=next;this.choiceDisplayOptions=displayed;this.choiceScriptItems=scriptItems;this.choiceRound=round;
  if(buttons&&confirmed){
   const remaining=buttons.slice();
   const items=group.map((text,i)=>{
    const index=remaining.findIndex(button=>button.text===this.choiceDisplayOptions[i]);
    const button=index<0?null:remaining.splice(index,1)[0];
    return {...scriptItems?.[i],text,box:button?.box,...(button&&button.text!==text&&{displayText:button.text})};
   });
   clearTimeout(this.choiceTimer);
   (this.choice||(this.choice=this.newChoiceCapture())).active=true;
   this.notify({hookChoices:{items,buttonGeometry:true,scriptGroup:true,at:this.now()}});
   return;
  }
  if(typeof this.locateChoices!=='function'){this.trace('choice locate unavailable');return;}
  const shown=this.state.hookChoices;
  const panelChanged=(scriptPanel||scriptGroup||this.naninovelOptions)&&shown?.scriptGroup&&
   (resetButtons||groupChanged||shown.items.length!==group.length||group.some((text,i)=>shown.items[i].text!==text));
  if(confirmed&&(!shown?.scriptGroup||panelChanged)){
   (this.choice||(this.choice=this.newChoiceCapture())).active=true;
   this.trace('choice group confirmed, awaiting native rectangles');
   this.notify({hookChoices:{items:scriptItems||group.map(text=>({text})),geometryPending:true,scriptGroup:true,at:this.now()}});
  }
  this.trace('choice locate round='+round+' options='+JSON.stringify(this.choiceOptions));
  this.locateChoices(this.choiceDisplayOptions,!!group);
 }
 choiceBoxes(m){m=require('./choice-look.cjs').plates(this,m);if(m.look===true){require('./choice-look.cjs').found(this,m);return;}if(process.env.MEGULIT_HOOK_RECORD)try{fs.appendFileSync(process.env.MEGULIT_HOOK_RECORD,JSON.stringify({t:this.now(),m:{...m,type:'hookChoiceBoxes'}})+'\n');}catch{}const n=v=>Number.isFinite(Number(v))?Math.round(Number(v)):0,items=(Array.isArray(m.items)?m.items:[]).filter(i=>i&&typeof i.text==='string').slice(0,12).map(i=>({text:i.text.slice(0,320),x0:n(i.x0),y0:n(i.y0),x1:n(i.x1),y1:n(i.y1),/* the option's own box, when the engine said it (OverlayPlacement.ownRow) */...(Array.isArray(i.row)&&i.row.length===4&&i.row.every(Number.isFinite)?{row:i.row.map(n)}:{}),...(i.doubt===true&&{doubt:true})}));
  this.trace('choice ocr '+String(m.status||'')+' found='+items.length+' boxes='+JSON.stringify(items.map(i=>[i.text,i.x0,i.y0,i.x1,i.y1]))+' missed='+JSON.stringify(m.missed||[])+' screen='+m.sw+'x'+m.sh+' rows='+JSON.stringify(m.rows||[]));
  if(!this.choiceOptions||this.state.hookChoices?.buttonGeometry)return;
  /* 2026-12-25 (cloud run, NScripter: readings and translations of the options went 4 s after they came): the answer to a search on the picture
     (serial) that began before the engine said which options are up and where. The engine knows better, whatever the picture showed */
  if(m.serial!==undefined&&this.engineOptions)return;
  const scriptGroup=this.state.hookChoices?.scriptGroup===true;
  if(scriptGroup){
   // Only replace the detached labels with measured rectangles for this entire group.
   const measured=new Set();
   const remaining=items.filter(i=>{
    const position=[i.x0,i.y0,i.x1,i.y1].join(',');
    if(i.x1<=i.x0||i.y1<=i.y0||measured.has(position))return false;
    measured.add(position);return true;
   });
   const ordered=this.choiceOptions.map((text,index)=>{
    const displayed=this.choiceDisplayOptions?.[index]||text;
    const i=remaining.findIndex(box=>box.text===displayed||box.text===text);
    /* the game's caption is not the option itself (a Chinese build restored to Japanese): the overlay shows the option beside it */
    return i<0?null:{...this.choiceScriptItems?.[index],...remaining.splice(i,1)[0],text,...(displayed!==text&&{displayText:displayed})};
   });
   const missingSymbols=this.profile?.source?.artemisIetPages&&ordered.some(Boolean)&&ordered.every((box,i)=>
    box||SYMBOL_OPTION.test(this.choiceOptions[i])&&m.missed?.includes(this.choiceDisplayOptions[i]));
   if(!(this.naninovelOptions?ordered.some(Boolean):ordered.every(Boolean)||missingSymbols)||!(m.sw>0&&m.sh>0)){
    if(!this.state.hookChoices.geometryPending&&!items.length&&m.status==='miss'&&(this.choiceDisplayOptions||this.choiceOptions).every(text=>m.missed?.includes(text)))this.clearChoices('choices no longer on screen');
    return;
   }
   items.splice(0,items.length,...ordered.filter(Boolean));
  }else{const fixed=placeChoices(items,this.choiceOptions,Array.isArray(m.missed)?m.missed.map(String):[],this.choice?.order);if(fixed.length!==items.length)this.trace('choice placed '+JSON.stringify(fixed.map(i=>[i.text,i.x0,i.y0,i.x1,i.y1])));items.splice(0,items.length,...fixed);}
  if(items.length&&!this.naninovelOptions&&!this.engineOptions&&require('./engine-body.cjs').slots(this)){this.clearChoices('names on the save or load page');return;}
  if(items.length&&!this.naninovelOptions&&!this.engineOptions&&require('./engine-body.cjs').backlog(this,items)){this.clearChoices('lines of the game\'s backlog');return;}
  /* 2026-11-13 one box is enough when every other option is only ellipses (nothing to read or translate there) */
  if(items.length>=2||items.length===1&&(this.naninovelOptions||this.engineOptions)||items.length===1&&this.choiceOptions.length>=2&&(m.missed||[]).length>0&&(m.missed||[]).every(s=>SYMBOL_OPTION.test(String(s)))){this.choice.active=true;this.notify({hookChoices:{items,...(scriptGroup&&{scriptGroup:true}),...(m.drawn===true&&{drawn:true}),...(Array.isArray(m.texts)&&m.texts.length&&items.every(i=>i.row)&&{texts:m.texts}),...(typeof m.shades==='string'&&{shades:m.shades}),sw:n(m.sw),sh:n(m.sh),at:this.now(),/* options on screen OCR could not box (ellipsis rows): the reader keeps clear of them */unboxed:Math.max(0,this.choiceOptions.length-items.length)}});
  }
  else if(this.choice?.active)this.clearChoices('choices no longer on screen');
  else if(this.choiceSearch?.round<2)this.lookForChoice(this.choiceSearch.round+1);/* the menu may still be fading in */}
 /* 2026-11-13 the choice detector also knows the names learned from bare name lines (CLANNAD 「朋也」) */newChoiceCapture(){const C=new ChoiceCapture(()=>this.now());C.extraNames=()=>this.knownSpeakers||[];return C;}
 clearChoices(why,keep=0,line=''){this.choiceLooked=false;this.naninovelOptions=null;this.engineOptions=null;this.semanticPartialLabels=null;clearTimeout(this.choiceTimer);const shown=!!this.choice?.active||!!this.state.hookChoices;this.choice?.reset(keep,line);this.choiceOptions=null;this.choiceDisplayOptions=null;this.choiceScriptItems=null;/* 2026-11-13 candidates that came with the line itself are asked for again */if(keep&&this.choice?.items.length){this.choiceTimer=setTimeout(()=>this.requestChoices(0),450);this.choiceTimer.unref?.();}if(!shown)return;this.trace('choice cleared: '+why);this.notify({hookChoices:null});}
 /* E542 (user, CLANNAD HD prologue: one sentence per click, but eight sentences arrived as one line): HookBridge marks an
    output that is exactly several separate engine callbacks with parts (oldest first) and partsAgeMs. Only the first part
    is shown; each advance input of the player (click / Space / Enter in the game, readerInput) shows the next. Inputs made
    after the first callback but before LunaHost flushed the batch already advanced the game, so they are replayed. A
    held skip shows the last part at once. Any new line from the game drops what is left. */
 sourcePage(m,name){
  const H=require('./higurashi-source.cjs');
  if(this.separateTextTarget&&!this.keepsSource(m.sourceName)&&(this.higurashiSourceActive()||!H.legacyScript(m.sourceCode)))return;
  if(m.sourceName===H.SOURCE){
   if(!H.typed(m))return;
   if(m.bridgeSerial!==undefined&&m.bridgeSerial!==this.serial)return;
   if(!this.higurashiSourceActive())this.higurashiInput={serial:this.serial,source:new H.HigurashiSource()};
   const line=this.higurashiInput.source.take(m,this.scriptSync);
   if(!line)return;
   this.dialogueHook=H.SOURCE;this.sourceStream=H.SOURCE;
   this.deliverSource(this.originalTextFor(line.text,m),'live','',0,{...m,higurashiLine:line});return;
  }
  if(this.profile?.source?.artemisIetPages&&m.sourceName==='EmbedArtemis'){
   this.pageQueue=null;
   const panel=this.originalText?.artemisChoices?.(m.text);
   if(panel){this.requestChoices(0,false,null,panel);return;}
   /* 2026-12-05 (ピオフィオーレの晩鐘 -Ricordo- name check: the reader showed the names, the question and 「是否是否」 as one line
      over the dialog's buttons): a packet in which the printer drew no script page piece, and which is no script line, is the
      game's own UI. The game keeps showing it; the reader shows no line for it. */
   if(m.ietPages===0&&!['exact','high'].includes(this.resolveSource(m.text)?.status)){this.trace('IET UI text kept by the game chars='+String(m.text).length);return;}
   this.source(m,name);return;
  }
  const parts=Array.isArray(m.parts)?m.parts.map(p=>String(p||'').trim()).filter(Boolean):[];
  this.pageQueue=null;
  /* separate callbacks, one message: the engine has all of it on the page and waits for no click in between (core/engine-body.cjs below) */
  const flat=HookNative.flat,oneMessage=parts.length>1&&flat(require('./engine-body.cjs').whole(this,parts[0])).startsWith(flat(parts.join('')));
  if(parts.length<2||oneMessage||parts.join('')!==String(m.text).trim()||this.skipKey){this.source(m,name);return;}
  const now=this.now(),age=Math.max(0,Number(m.partsAgeMs)||0),since=now-age;
  const done=(this.advanceTimes||[]).filter(t=>t>=since&&t<=now).length,first=Math.min(done,parts.length-1);
  this.trace('page parts '+parts.length+' shown from '+(first+1));
  const base={...m};delete base.parts;delete base.partsAgeMs;
  this.pageQueue={base,name,rest:parts.slice(first+1)};this.partAt=now;
  this.source({...base,text:parts[first]},name);
 }
 advance(){
  require('./first-line-watch.cjs').pressed(this);
  const now=this.now();this.advanceTimes=(this.advanceTimes||[]).filter(t=>now-t<20000);this.advanceTimes.push(now);
  const q=this.pageQueue;if(!q||!q.rest.length){this.pageQueue=null;return false;}
  /* a double click or key repeat is one advance */if(now-(this.partAt||0)<250)return false;this.partAt=now;
  const next=q.rest.shift();if(!q.rest.length)this.pageQueue=null;
  this.trace('page part advance '+JSON.stringify(next.slice(0,20)));this.source({...q.base,text:next},q.name);return true;
 }
 source(m,name){m=GlyphLetters.source(m,this.profile);if(require('./source-gates.cjs').blocks(this,m,undefined,require))return;/* words of another window of the game */if(require('./engine-body-row.cjs').aside(this,m,()=>this.source(m,name)))return;/* the script went on to a line of its own: the video is over */if(m?.origin!=='ocr')this.movies?.stop('the script went on');m=this.utageMarkup(m);if(m&&/textrender/i.test(String(m.sourceName||'')))this.trSeen=this.gamePid();
  const picture=m.origin==='ocr'&&m.ocrRect&&(this.textPath?.legacyDialogue||this.higurashiSourceActive());
  /* E560 Unity setter streams: typewriter steps and whole NVL pages become the one paragraph the game is on (core/unity-source.cjs) */
  const code=String(m.sourceCode||'');
  if(unityStream(m.sourceName,code)&&!m.unityBoxed&&typeof m.text==='string'){
   const unity=require('./unity-source.cjs');
   if(code.includes(':Naninovel.UI:RevealableText:SetTextValue:')){
    // The printer also identifies Unity before the library has resolved a game profile.
    const profile=this.profile?.engine==='unknown'?Profiles.loadEngine('unity').settings:this.profile;
    if(profile?.source?.inlineColors)m={...m,inlineColorSource:true};
   }
   const capture=m.inlineColorSource&&/<(?:colou?r\b|#)/i.test(m.text)?m:null;
   const clean=!this.skipKey||capture?cleanSource(m.text,name,code,capture,true,true):m.text;
   if(capture)m.text=clean;
   else if(m.inlineColorSource||this.profile?.source?.speakerColors&&code.includes(':TMPro:TMP_Text:set_text:')){
    const spans=this.originalText?.colorSpansFor?.(clean);
    if(spans?.length)m.colorSource={text:clean,spans};
   }
   /* 2026-12-01 制服カノジョ3（制服女友3）: Utage sets the message box, then the name box, and the batch brought both:
      「衣装おっけー！　ウエストぴったりでよかった～」+ゆい became the line 「…よかった～」ゆい. A line the script holds only as a
      speaker name is that name (source.scriptNameLines, the Utage engine layer) */
   let box=clean;
   if(this.profile?.source?.scriptNameLines===true&&this.scriptSync&&box.includes('\n')){
    const lines=box.split('\n'),names=lines.filter(l=>l.trim()&&this.scriptSync.nameOnly(l));
    if(names.length&&names.length<lines.filter(l=>l.trim()).length){this.speaker={text:names.at(-1).trim(),at:this.now()};box=lines.filter(l=>!names.includes(l)).join('\n');}
   }
   if(!this.skipKey){
    this.unityBox??=new unity.UnityBox(()=>this.now(),(line,p)=>this.source({...p.m,text:line,unityBoxed:true},p.name));
    /* 2026-12-01 制服カノジョ3（制服女友3）: 「メイクもばっちり！\n　とびきりの…」 and 「彼女たちは…発信する、\n『制服カノジョプロジェクト』の…」 are one script line each,
       but the second row starts with 　 or 『 and the box kept only it. A box the bound script holds whole (the name box taken off above)
       is that line (source.scriptWholeBox, the Utage engine layer) */
    const reading=this.profile?.source?.scriptReading===true;
    const whole=(reading||this.profile?.source?.scriptWholeBox===true)&&!!this.scriptSync&&box.includes('\n')&&
      (require('./script-line-sync.cjs').isBody(this.scriptSync.find(box)?.row)||reading&&!!this.scriptSync.readingPacket(box));
    this.unityBox.feed(code,box,{m,name},whole);return;
   }
  }
  /* 2026-11-14 (ダストマニア・グロテスク, Chinese patch): Shift-JIS read as GBK (or any Japanese read with the wrong code page:
     Big5, Korean, Western, UTF-8) becomes the Japanese it was (core/text-sanity.cjs).
     The hook gets this text already as UTF-16 (the game converted it with the system code page), so the hook's own code page
     setting cannot help: each stream is judged by its text and locked once it is clearly one or the other. */
  if(m.origin!=='history'&&m.origin!=='ocr'&&require('./engine-body.cjs').offPage(this,m.sourceName,m.text)){this.trace('text of the glyph stream that is not in the message window: not read '+JSON.stringify(String(m.text).slice(0,24)));this.besideWindow={m,name,at:this.now()};return;}
  this.besideWindow=null;
  if(m.sourceName&&m.origin!=='history'){this.dialogueHook=String(m.sourceName);this.dialogueCode=String(m.sourceCode||'');}
  if(m.sourceName==='PyUnicode_Format'){m=RenpyAdvSource.source(this,m,name);if(!m)return;}
  const semanticBody=this.scriptSync && require('./script-line-sync.cjs').isBody(this.scriptSync.find(m.text)?.row);
  if(!semanticBody&&typeof m.text==='string'){const stream=name||m.sourceCode||m.sourceName||'';const fixed=(this.codepage||(this.codepage=new (require('./text-sanity.cjs').StreamCodepage)())).fix(stream,m.text);if(fixed.locked)this.trace('stream locked as '+fixed.pair+' '+JSON.stringify(String(stream).slice(0,60)));if(fixed.unreadable){this.trace('source dropped unreadable ('+this.codepage.mode(stream)+') '+JSON.stringify(m.text.slice(0,20)));return;}if(fixed.repaired){this.trace('source repaired '+fixed.pair+' '+JSON.stringify(fixed.text.slice(0,20)));m={...m,text:fixed.text};}}
  /* 2026-11-27 (ISLAND live: the three options of a choice came as 「0 com01_selC_1 俺は俺だ」… on the source stream and waited as dialogue
     for a draw that never came) select command records are the choice: offered to the choice detector, never a line (choice.selectRecords) */
  if(typeof m.text==='string'&&m.origin!=='history'&&Profiles.get(this.profile,'choice.selectRecords',false)===true&&this.selectRecord(m.text))return;
  /* 2026-11-12 (ファタモルガーナの館: "……けれど……", drawn large in the middle of the opening, was hidden and shown as a subtitle
     at the bottom): while the engine says its text window is hidden, a line is art text. HookBridge leaves it to the game;
     here it goes to the art layer (invisible readable copy + translation where the game drew it), not to the subtitles. */
  /* 2026-11-19 (ISLAND with its own hook, rig2 live: 「…………はぁ」 arrived 7 ms after the window reported hidden for a sprite change
     and 0.3 s before it was shown again; taken as art text, the line was never shown) a line in the first 0.6 s of a hidden text
     window waits: the window back within that time makes it dialogue, otherwise it is art text as before */
  if(!picture&&!m[OCR_NOTICE]&&this.scriptStopped===true&&this.profile?.page?.scriptWindow===true&&typeof m.text==='string'&&m.text.trim()){(this.stoppedLines||(this.stoppedLines=[])).push({m,name,at:this.now()});if(this.stoppedLines.length>8)this.stoppedLines.shift();this.trace('not a line (the script stands) '+JSON.stringify(m.text.slice(0,40)));return;}
  if(!picture&&!m[OCR_NOTICE]&&this.engineDialog===false&&typeof m.text==='string'&&m.text.trim()&&this.now()-(this.engineDialogAt||0)<600&&!m.boxBlinkTimedOut){const b=this.boxBlink||(this.boxBlink={lines:[],timer:null});if(!b.lines.some(x=>x.m.text===m.text))b.lines.push({m,name});if(!b.timer){const wait=Math.max(1,600-(this.now()-(this.engineDialogAt||0)));b.timer=setTimeout(()=>{if(this.boxBlink!==b)return;this.boxBlink=null;for(const x of b.lines)this.source({...x.m,boxBlinkTimedOut:true},x.name);},wait);b.timer.unref?.();}return;}
  if(!picture&&!m[OCR_NOTICE]&&this.engineDialog===false&&typeof m.text==='string'&&m.text.trim()){const text=this.stripHookAnnotations(m.text);this.hiddenLine={m,name,at:this.now()};this.trace('art text (text window hidden) '+JSON.stringify(text.slice(0,40)));this.artSeen?.delete(HookNative.flat(text.trim()));this.artCandidate(text);return;}
  // The game's own ruby readings ride after the line as \x1d base \x1c reading pairs (ISLAND hook): split them off
  // before anything else sees the text, and attach them when this line is delivered (user, 2026-11-03).
  const sourceRuby=require('./source-ruby.cjs'),extracted=sourceRuby.extractSourceRuby(this.profile?.source?.bracketRuby===true?sourceRuby.bracketRuby(m.text):m.text);let ruby=extracted.ruby;m={...m,text:this.stripHookAnnotations(extracted.text)};
  /* 2026-12-18 薄桜鬼異聞 ベレジンスキーの魔女: a Unity game on a Switch emulator (:JIT:YUZU) colours words with TextMeshPro <color=#…>;
     a title whose diff turns on source.inlineColors keeps them as the reader's colours (the yuzu default strips them as before) */
  if(code.endsWith(':JIT:YUZU')&&this.profile?.source?.inlineColors===true&&!m.colorSource&&typeof m.text==='string'&&/<(?:colou?r\b|#)/i.test(m.text)){
   const colors=require('./rich-text.cjs').richTextColors(m.text);if(colors.spans.length)m={...m,colorSource:colors};
  }
  if(typeof m.text==='string'&&!m.text.trim()&&extracted.text?.trim())return;
  if(this.pageRedraw(this.pageState,m.text)){this.trace('krkr page: hook redraw with the drawn line at its end, skipped chars='+m.text.length);return;}
  /* #1267 live 2026-11-27 (ファタモルガーナの館（海市蜃楼之馆）, first choice: when the hook picked the choice stream, the reader's line became
     「選択肢選択肢……おはよう………………」, the choice frame's label drawn twice and the option). heldChoiceParts drops that composite only once
     the option is a recent choice key, but here the line came 1 ms before the side stream drew the option. A line opening with a
     profile-declared frame label (choice.pageFrames) twice, with more after it, is the game's choice frame, never the dialogue line,
     unless the script holds it exactly. Dialogue never doubles the label (the profile names it). */
  if(this.choiceFrameLine(m.text)){this.trace('choice frame line left to the choice layer '+JSON.stringify(String(m.text).slice(0,30)));return;}
  /* 2026-11-14 a Japanese line that reached us decoded as GBK (no kana, decodes back to kana-rich Shift-JIS) is read as Japanese */
  if(!semanticBody&&typeof m.text==='string'&&!/[ぁ-ゖァ-ヺ]/.test(m.text)){const ja=HookNative.sjisAsGbk(m.text);if(ja){this.trace('Shift-JIS read as GBK, decoded again');m={...m,text:ja};}}
  /* a printf template (wvsprintfA: "%s%s%snone%s%s") is no line: it never reaches the reader and never counts as a line without
     Japanese (japaneseGuard switched hiding off after three of them and on again at the next real line, so the original came back
     and went on every few lines, and the translation took the game's colour while it was back) */
  if(require('./text-sanity.cjs').printfTemplate(m.text)){this.trace('source dropped: printf template '+JSON.stringify(String(m.text).slice(0,20)));return;}
  // The explicit learning pair only changes the guard for a confirmed dialogue
  // field. A font, menu, name or unverified stream still has to pass the old guard.
  if(this.studyBody?.(m.text)===true){
   this.foreignRun=this.chineseRun=this.chineseForeign=0;
   if(this.state?.sourceForeign||this.state?.sourceChinese)this.notify({sourceForeign:false,sourceChinese:false});
   this.japaneseGuard(m.text,true);
  }else if(this.originalText?.kind==='original'){
   const mapped=this.resolveSource(m.text);
   const line=mapped?.status==='exact'&&mapped.japanese||m.text;
   if(!require('./engine-body.cjs').mute(this,line)){this.languageCheck(line);this.japaneseGuard(line);}
  }else if(!require('./engine-body.cjs').mute(this,m.text)){this.languageCheck(m.text);this.japaneseGuard(m.text);}
  /* a line still unreadable after that (mojibake, replacement characters) is never drawn; the game keeps its own text */
  /* 2026-11-15 (沙耶の唄: after such a line the reader kept the previous line's furigana and translation over a page that no longer
     had it): the line on screen is now one MeguLit cannot read, so the reader steps aside (hookLineUnreadable) until the next
     readable line; HookBridge leaves the line to the game (EmbedTextPolicy.Unreadable), nothing hides it. */
  /* 2026-11-15 (user, 沙耶の唄: 「这乱码是原文文本啊」): the monsters' speech is noise in the game's own script (2003 script.pak, official
     Chinese too). On a stream already known as readable Japanese (two kana lines, StreamCodepage 'native') such a line is the
     script's text: delivered, hidden, redrawn in place and translated like every other line. Only replacement characters
     and code-page mojibake stay unreadable there. */
  /* user: 「按照剧本来上遮罩防止误杀」 - a line the game's own script holds exactly is its text, whatever it looks like */
  if(m.sourceName===require('./engine-body.cjs').OWN_STREAM&&typeof m.text==='string')m={...m,text:require('./engine-body.cjs').unfolded(this,m.text)};
  if(typeof m.text==='string'&&m.origin!=='history'&&m.origin!=='ocr'){const text=require('./engine-body.cjs').standingOnly(this,m.text);if(text!==m.text)m={...m,text};}
  let scripted=false;if(typeof m.text==='string'&&this.originalText){try{const r=this.resolveSource(String(m.text).trim());scripted=!!r&&r.status==='exact';}catch{}}
  const pageParts=this.filterHookRedraws()?this.pageScriptParts(m.text):[];
  const authored=semanticBody||pageParts.length===1||pageParts.length>1&&this.pageNvl();
  if(this.nameNotDrawn(m,name,scripted||authored))return;
  /* A wide hook proves decoding, not that a redraw frame is a sentence. Only this opt-in effect-page
     policy applies, and a line verified exactly in the script remains the game's authored dialogue. */
  if(this.originalText&&!scripted&&!authored&&Profiles.get(this.profile,'choice.dropEffectFrames',false)===true&&Profiles.get(this.profile,'page.pairByDrawn',false)===true&&HookNative.interleaved(m.text,Profiles.get(this.profile,'choice.contentInterleave',false)===true)){this.trace('source effect redraw left to the engine');return;}
  /* a wide / UTF-8 hook (LunaHook H W|Q|U|V) hands over the engine's own string: no code-page mojibake, unless the game itself decoded it wrong (EmbedTextPolicy.EngineText, Misdecoded) */
  const engineText=/^H[WQUV]/.test(String(m.sourceCode||''))&&typeof m.text==='string'&&!/\ufffd/.test(m.text)&&!require('./text-sanity.cjs').misdecoded(m.text);
  const scriptNoise=scripted||authored||engineText||typeof m.text==='string'&&this.codepage?.mode(name||m.sourceCode||m.sourceName||'')==='native'&&/[\u3041-\u309f\u30a1-\u30fa]/.test(m.text)&&!/\ufffd/.test(m.text)&&!require('./text-sanity.cjs').repairShiftJisAsGbk(m.text);
  if(!scripted&&require('./text-sanity.cjs').fontNames(m.text)){this.trace('font names, no line');return;}
  if(!scripted&&(require('./text-sanity.cjs').buttonNames(m.text)||require('./text-sanity.cjs').controlNames(m.text))){this.trace('names of buttons, no line');return;}
  if(!scripted&&require('./text-sanity.cjs').fileNames(m.text)){this.trace('names of files, no line');return;}
  if(scriptNoise)this.trace('script noise line kept '+JSON.stringify(String(m.text).slice(0,20)));
  if(!scriptNoise&&require('./text-sanity.cjs').garbledSource(m.text,{controls:false})){this.trace('source dropped unreadable '+JSON.stringify(String(m.text).slice(0,20)));if(!this.lineUnreadable){this.lineUnreadable=true;this.notify({hookLineUnreadable:true});}return;}
  // Multilingual containers keep only the Japanese track (E243); streams that deliver every line several times (or every character doubled) are learned and undone per stream (E215).
  this.repeats=this.repeats||new (require('./repeat-normalizer.cjs').RepeatNormalizer)();
  /* 2026-11-13 (user: DDLC Plus set to English showed nothing): a line in another language is first looked up in the
     game's own parallel language tables (foreignJapanese, original-text.cjs), so the reader gets the Japanese line */
  {const raw=scriptSource(cleanSource(m.text,name,String(m.sourceCode||'')));const ja=this.foreignJapanese(raw);if(ja){m={...m,text:ja};}}
  /* 2026-11-19 (千恋＊万花: 「■自動車（車内／走行）」 in the reader) script stage notes are no dialogue (core/line-once.js) */
  const frame=authored?m.text:require('./language-tracks.cjs').japaneseTrack(LineOnce.stripStageNotes(scriptSource(cleanSource(m.text,name,String(m.sourceCode||''))),this.captionOptions()));
  const stream=String(m.sourceCode||m.sourceName||name||'');this.sourceStream=stream;
  let drawn=frame;
  /* the engine's own record of its page holds this very text: 「…………」 is four characters, not two drawn twice, and no menu's help either
     (a game without a known engine: every line of dots was dropped, and the stream given up for one without whole lines) */
  const onPage=!!require('./engine-body.cjs').current(this,m.text);
  if(!authored&&!onPage){
   drawn=this.repeats.normalize(stream,frame);
   const rc=require('./ruby-copies.cjs').collapse(drawn);if(rc){this.trace('source ruby copies folded ('+rc.copies+')');/* the readings of the folded copies go to the furigana */for(const pair of LineOnce.collapse(drawn).ruby)if(!ruby.some(q=>q[0]===pair[0]))ruby.push(pair);drawn=rc.text;}
  /* E408 one frame holding the line twice (redraw), collapsed only on same-stream evidence.
     2026-11-15 (死に逝く君、館に芽吹く憎悪, Krkr2wcs draws every line twice 「X　X　」): judged on the frame as the stream drew it, before
     the script lookup, with the evidence taken from the frame before repeat-normalizer (core/double-line.cjs). */
   if(typeof drawn==='string'){const dbl=(this.doubles||(this.doubles=new DoubleLine(()=>this.now()))).fix(stream,drawn,this.lastSource,typeof frame==='string'?frame:drawn);if(dbl.collapsed){this.trace('source doubled collapsed ('+dbl.reason+') chars='+drawn.length+'->'+dbl.text.length);drawn=dbl.text;}}
   /* 2026-11-19 (user: 「所有游戏都禁止复读」; 千恋＊万花 「志那都荘まで…」 drawn six times, ruby base and reading alternating): the same
      sentence again in one frame (redraw, base/reading variant, whole run repeated) is one sentence; readings go to the ruby */
   if(typeof drawn==='string'){const once=LineOnce.collapse(drawn,{min:this.doubles?.drawsTwice?.(stream)?0:3});if(once.doubled)this.doubles?.noteDoubled?.(stream);if(once.collapsed){this.trace('source repeat collapsed chars='+drawn.length+'->'+once.text.length);drawn=once.text;for(const pair of once.ruby)if(!ruby.some(q=>q[0]===pair[0]))ruby.push(pair);}}
  }
  /* 2026-11-19 (素晴らしき日々: 「やっぱり……いい女には、」「たばこと」「屋上と」… one sentence the game adds to its box piece by piece) a piece of an open quotation grows the line (core/sentence-pieces.cjs) */const paged=this.addsToPage(m.text),pieces=this.sentencePieces||(this.sentencePieces=new SentencePieces(()=>this.now()));if(paged)this.pageAdds=this.identity;if((!semanticBody||paged||pieces.open(this.sourceStream||'',drawn))&&!this.filterHookRedraws()&&typeof drawn==='string'&&drawn.trim()){const grown=pieces.take(this.sourceStream||'',drawn,this.speaker&&this.now()-this.speaker.at<2500?this.speaker.text:'',this.speaker?.at??Infinity,require('./engine-body.cjs').fresh(this,drawn),paged);this.pageGrown=grown!==drawn&&PAGE_ADD.test(String(m.text||''))?HookNative.flat(grown):'';if(grown!==drawn){this.trace('sentence piece joined chars='+drawn.length+'->'+grown.length);drawn=grown;}}else{this.pageGrown='';if(typeof drawn==='string')pieces.onPage(this.sourceStream||'',drawn);}
  const matched=this.profile?.placement?.scriptLayout?{}:null;
  let text=String(this.originalTextFor(String(drawn??'').replace(/\n+$/,''),m,matched)??'').replace(/\n+$/,'');
  if(matched?.layout)m={...m,[MATCHED_WINDOW]:{text,layout:matched.layout}};
  /* a line the script holds comes without the blank before it, any other with it: where the game draws none, neither has one */
  if(/^　/.test(text)&&(this.layoutFor()?.layout?.flush===true||this.pageGrown&&/^[^\s　]/.test(this.lastSource||'')&&HookNative.flat(text).startsWith(HookNative.flat(this.lastSource))))text=text.replace(/^　+/,'')/* nor has the page's line that grew: with the blank back it was another line, and the first half was typed again (サクラノ詩) */;this.cameIndented=/^[\x05\s]*　/.test(String(m.text||''));
  if(!text.trim())return;
  /* 2026-11-13 multi-language container (サノバウィッチ 日简繁): the game's own Chinese track is this line's official translation */{const zh=require('./language-tracks.cjs').chineseTrack(scriptSource(cleanSource(m.text,name,String(m.sourceCode||''))),text);if(zh){const k=text.replace(/\s+/g,'');(this.trackPairs||(this.trackPairs=new Map())).set(k,zh);if(this.trackPairs.size>4000)this.trackPairs.delete(this.trackPairs.keys().next().value);}}
  /* E320 WITCH ON THE HOLY NIGHT (flow page): its title-screen help ("Change text display speed.Change auto-scroll speed." ...) came through the dialogue hook
     and was read as a story line, and one line once arrived twice in one piece. Text without any Japanese is menu/help text here, and a line made of
     the same sentence twice is that sentence. */
  /* 2026-11-19 (ファタモルガーナの館 live: 「館がある」 read from the picture went back to the art path and was shown nowhere with artText off) a line the art scan read is already a card: it is shown as it is */
  if(this.flowPage&&m.origin!=='ocr'&&!onPage){if(!this.flowStory(text)){
    /* E532 (user: ファタモルガーナの館 opening 「館がある」「聖なるかな」 stayed Japanese only): a short Japanese card with no sentence stop is
       opening/title-card text, not menu help. It goes to the art path (located on the picture, translated in the original's style)
       and the selected stream stays: switching on every card made the streams flip every 2 s and resend the story line. */
    if(HookNative.artCard(text)){this.trace('flow page: title card to art '+JSON.stringify(text.slice(0,40)));this.artCandidate(text);return;}
    this.trace('flow page: not a story line, dropped (menu/help) '+JSON.stringify(text.slice(0,40)));this.flowStreamCheck(true);return;}
   const once=HookNative.undouble(text);if(once!==text){this.trace('flow page: doubled line collapsed chars='+text.length);this.source({...m,text:once},name);return;}}
  /* E282 (user: game ruby first): readings the game's own script gives this line (KiriKiri Z scene files) join the ruby
     the hook delivered; only for a line the script matched, and never twice for one base. */
  if(this.originalText?.kind==='patch'){const r=this.resolveSource(text);if(r&&Array.isArray(r.ruby)&&(r.status==='exact'||r.status==='high'||r.method==='untranslated'))for(const pair of r.ruby)if(!ruby.some(q=>q[0]===pair[0]))ruby.push(pair);}
  // v1.1.5: a line of another language track (Traditional/Simplified Chinese) inside a Japanese stream is not dialogue to read.
  if(!authored){const lt=require('./language-tracks.cjs');if(lt.soundCaption(text,this.captionOptions())||lt.stuttered(text)){this.trace('drop caption/typewriter frame '+JSON.stringify(text.slice(0,40)));return;}if(lt.scriptIdentifier(text)){this.trace('drop script identifier '+JSON.stringify(text.slice(0,40)));return;}if(lt.borrowedCode(text)){this.trace('drop borrowed-code (Chinese patch) line '+JSON.stringify(text.slice(0,40)));if(!this.japaneseStream)this.notify({hookNotice:'这句是汉化补丁的「借码」文字，不是日文原文（常见于汉化版存下的存档）。MeguLit 不会读取它；请从日文原版存的档或新游戏开始',hookNoticeAt:this.now()});return;}if(lt.foreignLine(text)&&this.japaneseStream){this.trace('drop foreign-language line '+JSON.stringify(text.slice(0,40)));return;}}
  if(/[ぁ-ゟァ-ヺ]/u.test(text))this.japaneseStream=true;
  // The game's own LOG/backlog (E215.2, user: hide MeguLit there and do not read it): opening it replays lines read
  // earlier, several within a second. Two or more earlier lines (other than the current one) inside one second mark the
  // LOG: those lines are neither read nor recorded and the reader hides; it returns after 1.5 s without replays or at
  // the first new line. A single repeated line (a script repeating itself) is read as usual.
  {const L=this.nativeLog||(this.nativeLog={seen:new Map(),hits:[],active:false,timer:null}),now=this.now(),key=text.replace(/\s+/g,''),progressWas=L.progressAt;
   /* 2026-11-19 (ISLAND with its own hook: a page relayout sends the page's earlier lines again, 「わお…」 after 「いやっほう…」, a
      whole NVL page after its newest line; 96 false LOGs paused reading and 14 of 20 lines were never shown, also in v1.4.16) the
      LOG is told by evidence, not by any repeat: earlier lines read lately (the last 40) arriving while the story has not moved
      on for 2 s. A line that moves on (new, or the one read after the current line: a new game or a skip through text read
      before) is progress, and so is any line read; earlier lines within 2 s of that are the page being laid out again
      and are read as usual. */
   const recent=L.order||(L.order=[]),c=recent.length-1,at=recent.lastIndexOf(key),seen=L.seen.has(key);
   const anchor=L.lastKey!==undefined?L.lastKey:recent[c],before=recent.lastIndexOf(anchor,anchor===key?-1:recent.length-1),repeatCurrent=c>=0&&at===c,forward=!seen||at<0||repeatCurrent&&!L.active&&!L.held||before>=0&&recent[before+1]===key;
   if(forward&&!repeatCurrent)L.progressAt=now;
   const current=key===String(this.lastSource||'').replace(/\s+/g,''),settled=now-(L.progressAt||0)>=2000;
   /* 2026-12-25 (YU-RIS, Malie, cloud runs: a save loaded, and the box stood empty until the next line) what the message box itself writes where its
    last line stood is the story's: the sentence of a save, said before in this run or a whole page of earlier ones. No page of the game writes there */
   const loaded=this.turnedBox(text);
   const back=this.pageOver===true&&require('./engine-body.cjs').putBack(this,key),here=require('./engine-body.cjs').here(this,text),replay=seen&&!forward&&!back&&!here&&(L.active||settled)&&(!current||L.active||!!L.held);L.hits=L.hits.filter(h=>now-h.at<1000);if(replay&&!L.hits.some(h=>h.key===key))L.hits.push({at:now,key});
   /* a suspected LOG loses nothing: its lines wait in a stash. When the story goes on from the last of them (the line after it in
      history: a new game started again, not a LOG) they are read first, in order; when the LOG closes by itself they go. */
   const stash=L.stash||(L.stash=[]);
   const end=(keep)=>{if(!L.active)return;L.active=false;clearTimeout(L.timer);L.timer=null;if(!keep)stash.length=0;else L.stashAt=this.now();this.trace('native log closed');this.notify({hookNativeLog:false});const under=L.under;L.under=null;if(keep)require('./page-line.cjs').logClosed(this,under);};
   if(stash.length&&!L.active&&now-(L.stashAt||0)>10000)stash.length=0;
   /* 2026-12-08 (live 千恋＊万花, KiriKiri Z + TextRender, 1.4.37: opening the game's backlog showed 「え？　あ、そうでしたね」「そろそろ着きますけど、どこで
      止めますか？」飛び起きた俺は…「お客さんってば」 as ONE new line over the backlog). The backlog decodes its visible entries again in one burst and the
      bridge hands the burst over as a single text: five earlier lines glued together, so no key above matched an earlier line. A text made of
      nothing but lines read lately (the last 40, as above), at least two of them real sentences, arriving while the story has not moved on
      for 2 s (the same evidence as above), is the LOG. Short lines alone (「うん」「はい」) never make one: a new line built of them is read. */
   /* the 2 s without progress keeps a page the game draws again right after its newest line from being taken for the LOG; such a page always
      holds the line read last (or is a part of it). A text of earlier sentences outside it is no page drawn again (live 千恋＊万花 22:43:25Z: a line not in the story
      came 0.4 s before the backlog's entries) */
   /* 2026-12-08 the backlog channel (core/engine-log.cjs; live 千恋＊万花 with draw.backlogSignal: KiriKiri said its backlog page open, then
      the page's decode of older entries came down the dialogue stream and its last line, 「志那都荘まで行って欲しいんですけど」, was read as a new
      line over the page). While an engine says its backlog page is up and no close is pending, a line read before, or earlier lines glued
      together, is that page's text: not read, and the sentence window stays away. A line never read means the story went on (a close the
      engine never said, the game back by another way): the backlog is taken as closed and the line is read */
   /* 2026-12-24 (an AliceSoft backlog, cloud run): the picture says so too (page.coveredByPage, core/gal-native.cjs) where no engine does */
   if((m?.origin||'live')==='live')this.underPage=null;
   if(this.pageOver===true&&(m?.origin||'live')==='live'&&key&&!back&&!loaded&&(L.seen.has(key)||HookNative.gluedLines(key,recent)||/* the save page writes the line's beginning on a slot */this.pageCovers?.()===true)){this.trace('earlier line while a page of the game is over the line: not read '+JSON.stringify(text.slice(0,24)));this.underPage={m,name,text,serial:this.yurisBody?.serial};return;}
   /* 2026-12-25 (Majiro, cloud run: the sample sentence of the settings page became the line): the engine put its text window away with the line on it */
   if((m?.origin||'live')==='live'&&key&&!here&&require('./engine-body.cjs').keeps(this)){this.trace('text while the text window is away with its line: not read '+JSON.stringify(text.slice(0,24)));return;}
   if(this.engineLog?.open&&!this.engineLog.timer&&(m?.origin||'live')==='live'&&key){
    if(L.seen.has(key)||HookNative.gluedLines(key,recent)){this.trace('earlier line while the engine backlog page is open: not read '+JSON.stringify(text.slice(0,24)));return;}
    /* 2026-12-24 (KiriKiri cloud runs: names and rows of the page became the line once it closed): an engine whose own drawing is the line
       (source.drawnPieces) draws the next one when the story goes on; what the stream says meanwhile is the page */
    if(this.krkrChars?.n>0&&this.krkrChars.pid===this.gamePid()&&DrawnPieces.of(this,ENGINE_DRAW)){this.trace('text while the engine backlog page is open: the engine has not drawn it, not read');return;}
    this.trace('new line while the engine backlog page is open: the backlog is taken as closed');require('./engine-log.cjs').reset(this);
   }
   let turned=false;const lastRead=recent.length?recent[recent.length-1]:'',quiet=L.active||now-(progressWas||0)>=2000||!!lastRead&&!key.includes(lastRead)&&!lastRead.includes(key);
   // A longer repetition can itself be the next instruction. Only the
   // same live stream can contradict the glued-text heuristic, never
   // an open log or an earlier replay already waiting for confirmation.
   const nextBody=this.profile?.source?.scriptReading===true&&this.state.hookSourceOrigin==='live'&&
     selectedHook(m)&&m.origin!=='history'&&m.hookActive===true&&m.sourceCode&&m.sourceCode===this.lastSourceStream&&
     !L.active&&!L.held&&!this.engineLog?.open&&this.scriptSync?.nextLiteralBody(this.lastSource,text);
   L.glued=null;
   if(!nextBody&&!loaded&&!L.seen.has(key)&&key.length>=12&&quiet&&HookNative.gluedLines(key,recent,true)&&this.pageTurnedTo?.(text)!==true){
    L.progressAt=progressWas; /* a replay is no progress of the story */
    if(!L.active){L.active=true;L.held=null;L.under=require('./page-line.cjs').logOpened(this,key);this.trace('native log detected (earlier lines glued in one text); reading paused');this.notify({hookNativeLog:true});}
    clearTimeout(L.timer);L.timer=setTimeout(()=>end(true),1500);L.timer.unref?.();
    /* 2026-12-31 「そうだったのか。」「なるほどね。」「そうだったのか。なるほどね。」: its place says that it stands in the message box, so it is a sentence */
    L.glued=()=>{if(this.engineLog?.open||this.pageTurnedTo?.(text)!==true&&!this.turnedBox(text))return;L.glued=null;end(false);this.source(m,name);};return;}
   if(stash.length&&L.bypass!==key){const i=recent.lastIndexOf(stash[stash.length-1].key),j=recent.lastIndexOf(L.lastKey);
    /* lines from well before the last line read (not a LOG, which ends at it) followed by the line after them: the story started again */
    if(i>=0&&j>=0&&i<j-1&&recent[i+1]===key){const lines=stash.splice(0);this.trace('native log was a story restart; '+lines.length+' line(s) read');if(L.active)end(true);this.stashFlush=true;try{for(const x of lines){L.bypass=x.key;L.lastKey=x.key;this.source(x.m,x.name);}}finally{this.stashFlush=false;}L.lastKey=lines.length?lines[lines.length-1].key:L.lastKey;return this.source(m,name);}}
   if(L.bypass===key)L.bypass=null;
   else if(replay&&(L.active||L.hits.length>=2)){if(!L.active){L.active=true;if(L.held){stash.push({...L.held,key:L.heldKey});L.held=null;}this.trace('native log detected; reading paused');this.notify({hookNativeLog:true});}
    /* an emulated game goes back over its sentences in the box itself: the last one stands there, blank, and only the reader can show it */
    const guest=this.guestLineStands;if(guest){const i=stash.findIndex(x=>x.key===key);if(i>=0)stash.splice(i,1);}
    if(!stash.some(x=>x.key===key)){stash.push({m,name,key});if(stash.length>20)stash.shift();}clearTimeout(L.timer);L.timer=setTimeout(()=>{end(true);const x=guest&&this.nativeLog===L&&stash.pop();if(x){stash.length=0;L.bypass=x.key;this.source(x.m,x.name);}},1500);L.timer.unref?.();return;}
   // The first earlier line waits 0.4 s: a LOG sends the next one at once, a script repeating one line does not.
   /* 2026-12-25 (Majiro, cloud run: 「……………………」 said again eight lines later; the page stood empty for the wait): a line the game put into its
      message box in the place of the one it cleared is the story's. It is no proof of progress, so a second one at once still opens the LOG */
   else if(replay&&!(turned=!L.held&&!this.engineLog?.open&&(loaded||this.pageTurnedTo?.(key)===true))){const held=L.held={m,name};L.heldKey=key;const read=()=>{clearTimeout(timer);if(L.held!==held)return;L.held=null;L.bypass=key;this.source(m,name);},timer=setTimeout(read,400);held.turned=()=>{if(L.held!==held||this.engineLog?.open||this.pageTurnedTo?.(key)!==true&&!this.turnedBox(text))return;clearTimeout(timer);L.held=null;this.source(m,name);};timer.unref?.();/* its characters come on the game's page meanwhile (core/engine-body.cjs typing) */L.release=()=>{if(L.held===held&&require('./engine-body.cjs').here(this,text))read();};return;}
   if(!replay){end(false);stash.length=0;}L.lastKey=key;L.progressAt=turned?progressWas:now;if(forward&&!repeatCurrent){recent.push(key);if(recent.length>40)recent.shift();}L.seen.delete(key);L.seen.set(key,now);if(L.seen.size>3000)L.seen.delete(L.seen.keys().next().value);}
  // Scene/chapter keys and asset ids ("10_1", "bg_01.png", "Chapter2") from engine string streams are never dialogue.
  if(identifierNoise(text)){this.trace('drop identifier text '+JSON.stringify(text.slice(0,60)));return;}
  if(this.streamProbe&&m.streamProbe===this.streamProbe.id&&m.origin!=='history')this.finishStreamProbe('recovered');
  if(ruby.length){const map=this.sourceRuby||(this.sourceRuby=new Map());map.set(text,ruby);if(map.size>64)map.delete(map.keys().next().value);}
  if(m.sourceName==='EmbedToMeCS2_DrawPreserve'){if(m.origin==='history'&&this.state.receivedText)return;this.queueIslandSource(text,m.origin,m);return;}
  if(require('./danganronpa-pc-source.cjs').tagged(m)){if(this.pageNvl())return;this.deliverSource(text,m.origin,'',0,m);return;}
  if(picture||require('./unity-il2cpp-source.cjs').tagged(m)){this.deliverSource(text,m.origin,'',0,m);return;}
  if((require('./unity-kemco-source.cjs').isTaggedSource(m)||require('./artemis-session.cjs').isTaggedSource(m))&&this.pageNvl())return;
  if(m.sourceName==='NNNhook'&&Number.isInteger(this.sadisticPage?.row(text))){this.deliverSource(text,m.origin,'',0,m);return;}
  this.locatePage(text,m.origin);
  if(this.pageRoute(text,m.origin,m))return;
  if(!/EmbedToMeCS2_DrawPreserve|EmbedEuphoria474_DrawHide/.test(m.sourceName||'')){this.deliverSource(text,m.origin,'',0,m);return;}
  const pending=this.pendingSource;
  if(pending&&text!==pending.text&&!text.startsWith(pending.text)&&!pending.text.startsWith(text))this.flushSource();
  if(this.pendingSource){if(text.length>=this.pendingSource.text.length)this.pendingSource={text,origin:m.origin,authority:m};return;}
  this.pendingSource={text,origin:m.origin,authority:m};const serial=this.serial;this.sourceTimer=setTimeout(()=>{if(serial===this.serial)this.flushSource();},40);this.sourceTimer.unref?.();
 }
 /* E300 KiriKiri full-screen pages (user: ライムライト・レモネードジャム keeps several paragraphs on screen, each line where the
    game wrapped it). MeguLitKrkr32.dll reports each sentence of a KAG message layer (hookEngineLine): begin at its first
    character, end at its click wait with the box it filled and the text it drew, a newline at every row the game started.
    On a full-screen layer (nvl) each sentence becomes one page line at its own place, as on ISLAND: a new page clears the
    old one at its first character (page line 2n-1), the sentence itself is delivered at its end (page line 2n) with the
    game's own breaks. The hook's text for it (it arrives with the first character) is the original when the drawn text
    differs (blanked or written back by the embed), re-broken at the same rows. Hook lines no page sentence takes within
    1.5 s are dropped while the page is up, and delivered as usual once the game is back in its ADV box (nvl=0), so ADV
    KiriKiri games read exactly as before.
    E301: the same protocol carries Ren'Py (MeguLitRenpy32/64.dll + native/MeguLitRenpy.py, NVL pages); every name
    here takes the engine from the report (PAGE_ENGINES), positions go out as <engine>_screen_v1. */
 /* first: the engine's first line of this run, no page is left behind and the stream row it is drawing came just before
     (2026-12-25, KiriKiri's first sentence: the row was forgotten here, so the whole row stayed instead of the sentence) */
 pageReset(first=false){this.sentencePieces?.reset();if(!first)this.drawnPieces?.reset();if(this.pageState)clearTimeout(this.pageState.timer);this.pageState=null;this.pageMode=null;this.flowMarkerAt=null;RenpyAdvSource.reset(this);}
 pageNvl(){return this.pageMode?.mode==='nvl'&&this.now()-this.pageMode.at<120000;}
 drawSourceToken(raw){
  let text=require('./language-tracks.cjs').japaneseTrack(scriptSource(cleanSource(String(raw||''))));if(!text.trim())return null;
  /* Match the same script-language resolution and speaker split as the source route, without publishing a second line. */
  if(this.originalText&&this.originalText.kind!=='patch'){try{const r=this.resolveSource(text);if((r?.status==='exact'||r?.status==='high')&&r.japanese&&!r.alreadyJapanese)text=r.japanese;}catch{}}
  text=splitSpeaker(text,this.knownSpeakers).text;return text.trim()?IslandSource.token(text):null;
 }
 pageLine(m){
  if(m.phase==='end')this.drawnSeen(m.text,m.engine==='ocr'?'page locator':'page');
  // E320: a flow page (WoH) is laid out by the reader from the text box; the screen OCR locator placed the same lines again (doubles, jumps).
  if(m.engine==='ocr'&&(this.higurashiSourceActive()||this.flowPage||this.sadisticPage?.isRedraw(m.text)))return;
  this.learnEngine(m.engine);
  if(!Number.isSafeInteger(m.line)||m.line<1||!['begin','end'].includes(m.phase))return;
  const now=this.now(),engine=m.engine,K=this.pageState&&this.pageState.engine===engine?this.pageState:(this.pageReset(!this.pageState),this.pageState={engine,lines:new Map(),held:[],timer:null});
  // A normal ADV begin also occurs between overlapping layers. Only an
  // explicit page boundary or active skip retires a pending draw here.
  if(m.phase==='begin'&&(this.skipKey||m.nvl&&m.same===false))clearTimeout(this.advTextTimer);
  const engineLines=engine!=='ocr'&&EngineLines.active(this);
  if(engineLines)RenpyAdvSource.reset(this);else RenpyAdvSource.begin(this,m);
  const pieces=engine==='krkr'?DrawnPieces.of(this,ENGINE_DRAW):null;
  if(pieces&&m.phase==='begin')pieces.begin();
  if(!m.nvl||pieces||engineLines){if(this.pageMode?.mode==='nvl')this.trace(engine+' page mode off');this.pageMode={mode:'adv',engine,at:now};this.releasePageHeld();
   /* E550 ADV sentence: where the engine draws it (canvas pixels, with the canvas size) and its colour, so the reader places and
      paints each line like the game without calibration (web text-position.js, <engine>_adv_v1). */
   if(engine!=='ocr'&&m.sw>0&&m.sh>0){const sourceToken=m.phase==='end'?this.drawSourceToken(m.text):null;this.emit({type:'hookTextPos',engine:engine+'_adv_v1',line:m.line,token:m.line,phase:m.phase,x0:m.x0,y0:m.y0,x1:m.x1,y1:m.y1,size:m.size,sw:m.sw,sh:m.sh,count:m.count,...(sourceToken!==null?{sourceToken}:{}),...(typeof m.color==='string'&&/^#[0-9a-f]{6}$/i.test(m.color)?{color:m.color}:{}),...this.drawnPaint(m.paint,m.size),at:now});}
   /* 2026-11-13 (adapt/krkr-bgi, live 女王蜂の王房 めのう編): the engine line carries the whole sentence it drew, but the text stream
      the hook picked (a name-entry label) said nothing for it, so the reader stayed on 「めのう輝夜」. When no hook source arrived
      while this line was drawn, its drawn text is the line (same-text dedupe in emitSource keeps a late hook copy out). */
   if(pieces&&m.phase==='end'&&pieces.end(m.text,m.same===true))return;
   if(engine!=='ocr'&&!engineLines){if(m.phase==='begin'){this.advBeginAt=now;this.advDrawn=null;}else{const drawn=String(m.text||'').replace(/^\n+|\n+$/g,''),began=this.advBeginAt||now;this.advDrawn={text:drawn,at:now};
    const heard=()=>this.lastSourceAt>=began&&this.lastSourceAt!==this.advOwnAt&&!this.drawnBeyond(this.lastSource);if(drawn.trim()&&!heard()){clearTimeout(this.advTextTimer);this.advTextTimer=setTimeout(()=>{if(heard()||HookNative.flat(this.lastSource)===HookNative.flat(drawn))return;this.trace(engine+' adv line '+m.line+' from the engine draw (stream silent)');this.emitSource(this.originalTextFor(drawn),'live','',0,pieces?ENGINE_DRAW:undefined);this.advOwnAt=this.lastSourceAt;},400);this.advTextTimer.unref?.();}}}
   return;}
  if(this.pageMode?.mode!=='nvl')this.trace(engine+' page mode on');this.pageMode={mode:'nvl',engine,at:now};
  const filtered=this.filterHookRedraws(K);
  let e=K.lines.get(m.line);if(!e){e={line:m.line,same:m.same===true,hookText:'',origin:'live',ended:false,at:now};K.lines.set(m.line,e);if(K.lines.size>64)K.lines.delete(K.lines.keys().next().value);
   if(!e.same&&!filtered)this.emit({type:'hookPage',engine,line:m.line*2-1,same:false,token:0,at:now});}
  if(!e.hookText){const h=K.held.shift();if(h){e.hookText=h.text;e.authority=h.authority;e.origin=h.origin;e.heldAt=h.at;}}
  // OCR reports after the hook line: the first sentence of a page was already delivered as an ordinary line; it is re-read as the page's.
  if(!e.hookText&&engine==='ocr'&&this.lastSource&&HookNative.flat(this.lastSource)===HookNative.flat(String(m.text||'')))e.hookText=this.lastSource;
  if(m.phase!=='end'||e.ended)return;e.ended=true;
  /* 2026-11-21 (ファタモルガーナの館, 22:51:55: page line 10 drew 「私を呼ぶ声が……届いたのだ。」 but took the hook line held before it, 「……けれど……」,
     and the sentence was read twice while the right one was dropped): the hook text is paired by what the line drew, not by order alone.
     A drawn line with kana takes the held hook line whose characters it shows (an effect frame shows them shuffled or repeated); when
     none does, the drawn text is the line and the hook line waits for its own page line (expirePageHeld delivers it if none comes) */
  const own=filtered?this.stripHookAnnotations(String(m.text||'')):String(m.text||'');
  const fx=engine!=='ocr'&&Profiles.get(this.profile,'page.pairByDrawn',false)===true&&this.pagePick(K,e,own)===true;
  const exactDrawn=filtered&&(!/[ぁ-ゟァ-ヺ]/u.test(own)||HookNative.interleaved(own))&&this.pageScriptParts(own).length===1;
  const useDrawn=exactDrawn||filtered&&/[ぁ-ゟァ-ヺ]/u.test(own)&&!HookNative.interleaved(own);
  if(filtered&&!useDrawn&&e.hookText&&(!HookNative.drawnMatch(e.hookText,own)||this.pageScriptParts(e.hookText).length>1)){
   if(!this.pageHeldCovered(K,e.hookText)&&!K.held.some(h=>HookNative.flat(h.text)===HookNative.flat(e.hookText))){
    K.held.unshift({text:e.hookText,origin:e.origin,authority:e.authority,at:e.heldAt??e.at});this.schedulePageHeld();
   }
   this.trace(engine+' page line '+m.line+' unconfirmed hook text ignored');
   return;
  }
  const drawn=useDrawn?own.trim():HookNative.pageText(own,e.hookText);
  const key=HookNative.flat(drawn);
  if(filtered&&key){
   const published=key===HookNative.flat(this.lastSource)||this.hookRecent?.some(line=>line.key===key)||[...K.lines.values()].some(line=>line.sourceText===key);
   // A line number alone does not make queued hook text new. A clean new draw can repeat authored dialogue.
   if(K.recovered?.key===key&&m.line===K.recovered.line||published&&(!useDrawn||m.line<=(K.latestLine||0))||!useDrawn&&this.pageRedraw(K,drawn)){
    this.trace(engine+' page line '+m.line+' replay ignored chars='+key.length);return;
   }
  }
  if(filtered&&useDrawn&&m.line>(K.latestLine||0))this.flushPageBetween(K,e,drawn);
  const text=!drawn||e.hookText&&!useDrawn?drawn:this.originalTextFor(drawn);
  if(!text){this.trace(engine+' page line '+m.line+' had no readable text');return;}
  const token=IslandSource.token(text),line=m.line*2;
  this.emit({type:'hookPage',engine,line,same:e.same,token,at:now});
  this.emit({type:'hookTextPos',engine:engine+'_screen_v1',line,token,x0:m.x0,y0:m.y0,x1:m.x1,y1:m.y1,size:m.size,sw:m.sw,sh:m.sh,count:m.count,...(typeof m.color==='string'&&/^#[0-9a-f]{6}$/i.test(m.color)?{color:m.color}:{}),...this.drawnPaint(m.paint,m.size),at:now});
  const sequence=this.state.hookSequence;
  this.fxNext=fx;try{this.emitSource(text,e.origin==='history'?'live':e.origin,engine,line,e.hookText&&!useDrawn?e.authority:undefined);}finally{this.fxNext=false;}
  if(filtered&&sequence!==this.state.hookSequence){e.sourceText=HookNative.flat(this.lastSource);K.latestLine=Math.max(K.latestLine||0,m.line);}
 }
 /* What the game really drew this line with (any engine path may report it): paint=f:rrggbbaa[,e:rrggbbaa:width][,s:rrggbbaa:dx:dy]
    f = glyph fill and its opacity, e = outline, s = drop shadow, a:1 = the opacity is not settled yet (a fade-in may be running). Missing parts were not drawn; a malformed field is dropped. */
 static paint(v){if(typeof v!=='string'||!v||v.length>120)return null;const out={};
  for(const part of v.split(',')){if(part==='a:1'){out.animated=true;continue;}const a=part.split(':'),m=/^([0-9a-f]{6})([0-9a-f]{2})$/i.exec(a[1]||'');if(!m)return null;const color='#'+m[1].toLowerCase(),alpha=Math.round(parseInt(m[2],16)/255*1000)/1000,n=i=>{const x=Number(a[i]);return Number.isFinite(x)&&Math.abs(x)<=64?x:0;},cast=(x,y,w,l)=>{if(Number(a[l])>0&&alpha>0)out.cast={x,y,width:Math.abs(n(w)),level:Math.min(4096,Number(a[l]))};};
   if(a[0]==='f'&&a.length===2){out.fill=color;out.alpha=alpha;}else if(a[0]==='e'&&a.length<=4){if(alpha>0){out.edge=color;out.edgeAlpha=alpha;out.edgeWidth=Math.abs(n(2));}cast(0,0,2,3);}else if(a[0]==='s'&&a.length<=6){if(alpha>0){out.shadow=color;out.shadowAlpha=alpha;out.shadowX=n(2);out.shadowY=n(3);}cast(n(2),n(3),4,5);}else return null;}
  return out.fill?out:null;}
 static paintField(v){const style=HookNative.paint(v);return style?{style}:{};}
 /* draw.ownFill: the fill is the colour argument of the engine's own draw call, so the reader paints the line in it, black included */
 /* cast: KiriKiri lays one soft copy of the letter under it, `width` px of blur (a cone, normalised) and level/255 times as thick, so a high level
    makes it a solid outline with a soft rim. It goes to the reader in shares of the font size: [x, y, CSS blur of the same spread, copies] */
 drawnPaint(v,size){const field=HookNative.paintField(v);if(!field.style)return field;const own=Profiles.get(this.profile,'draw.ownFill',false)===true,{cast,...style}=field.style;
  if(own){style.own=true;if(cast&&size>0){const em=n=>Math.round(n/size*1000)/1000;style.cast=[em(cast.x),em(cast.y),cast.width?em(.775*(cast.width+1)):0,Math.max(1,Math.min(8,Math.round(cast.level/255*1.3)))];}}
  return {style};}
 // The drawn text keeps the game's rows; the hook's text is the original when they differ (same length: re-broken there).
 static flat(v){return String(v||'').replace(/[ \u3000\r\n]/g,'');}
 static pageText(drawn,hook){const flat=v=>v.replace(/[ \u3000\r\n]/g,''),own=drawn.replace(/^\n+|\n+$/g,'');
  if(hook&&flat(hook)!==flat(own)){const rows=own.split('\n').map(r=>[...r].length),chars=[...hook.replace(/\n/g,'')];if(rows.length<2||rows.reduce((a,b)=>a+b,0)!==chars.length)return hook;
   let at=0;return rows.map(n=>{const r=chars.slice(at,at+n).join('');at+=n;return r;}).join('\n');}
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(own)?own:hook||'';}
 stripHookAnnotations(text){
  if(this.profile?.source?.bracketRuby===true)text=require('./source-ruby.cjs').bracketRuby(text,'$1');
  if(this.profile?.source?.boxLineWave===true&&typeof text==='string')text=text.replace(/└─*┐/g,m=>'～'.repeat(m.length));
  const patterns=Profiles.get(this.profile,'page.hookAnnotationPatterns',[]);
  if(!patterns.length||typeof text!=='string')return text;
  const cleaned=patterns.reduce((value,pattern)=>value.replace(new RegExp(pattern,'gu'),''),text);
  return !cleaned.trim()&&text.trim()&&this.pageScriptParts(text).length===1?text:cleaned;
 }
 filterHookRedraws(page=this.pageState){
  return Profiles.get(this.profile,'page.filterHookRedraws',false)===true&&(!page||page.engine==='krkr');
 }
 pageScriptParts(text){return HookNative.flat(text)?this.originalText?.pageParts?.(text)||[]:[];}
 /* 2026-12-26 (ファタモルガーナの館（海市蜃楼之馆）: 「選択ライン」, 「女中のテーマ…」, the names of its pictures and music, were shown and translated
    as lines on the black opening and back on the title screen): Krkr2wcs hooks the engine's string copy, so it hands over every string,
    drawn or not. What the player sees is in the game's script or goes through a hook of the drawing as well. On the first start the
    script model is there before the original text is (it is still being indexed): either one is a script that is read. A string with neither waits
    this long for a drawing; then it is a name. A short card can be written in its picture: the art scan looks for it there. Asked only of
    a game whose script is read, and once the story runs only where its lines do show up in the drawing. */
 nameNotDrawn(m,name,scripted){
  const text=String(m?.text??''),waiting=this.askedName;
  if(waiting&&!m.drawnAsked){this.askedName=null;clearTimeout(waiting.timer);if(HookNative.flat(waiting.m.text)!==HookNative.flat(text))this.nameVerdict(waiting);}
  if(scripted)this.storySaid=true;
  if(scripted||m.drawnAsked||m.origin==='ocr'||m.sourceName!=='Krkr2wcs'||!this.originalText&&!this.scriptSync?.hasScriptLines||!HookNative.flat(text))return false;
  if(['exact','high'].includes(this.resolveSource(text.trim())?.status)){this.storySaid=true;return false;}
  if(this.wasDrawn(text)||this.storySaid&&(this.recentSources||[]).slice(-8).filter(s=>this.wasDrawn(s)).length<3)return false;
  const held={m,name,serial:this.serial,timer:null};held.timer=setTimeout(()=>{if(this.askedName===held&&held.serial===this.serial){this.askedName=null;this.nameVerdict(held);}},NAME_WAIT_MS);held.timer.unref?.();
  this.askedName=held;return true;
 }
 nameVerdict({m,name}){
  if(this.wasDrawn(m.text)){this.source({...m,drawnAsked:true},name);return;}
  const text=String(m.text).trim(),card=HookNative.artCard(text);this.trace((card?'not drawn, looked for in the picture ':'a name, nothing drew it ')+JSON.stringify(text.slice(0,40)));if(card)this.artCandidate(text);
 }
 /* a hook of the drawing gave these words, whole or a part of them (a line comes in pieces there) */
 wasDrawn(text){const f=HookNative.flat(text);return (this.wordsDrawn||[]).some(d=>d.includes(f)||d.length>=3&&f.includes(d));}
 // A recent A, B, A, B can be a load followed by a genuine advance. Only
 // the selected stream's current successful writeback can challenge a redraw.
 confirmedScriptAdvance(text,origin,m){
  const reply=this.writeback,age=this.now()-reply?.at;
  if((origin||m?.origin||'live')!=='live'||m?.type!=='hookSource'||m.hookActive!==true||m.bridgeSerial!==this.serial||
     !this.enabled||this.preferences?.hookHide===false||!reply?.replaced||reply.serial!==this.serial||
     reply.sequence!==this.state.hookSequence||!(age>=0&&age<=1000))return false;
  if(!m.sourceCode||m.sourceCode!==this.lastSourceStream||!this.lastSource||this.state.hookSource!==this.lastSource||
     !reply.stream||this.selectedId&&this.selectedId!==reply.stream||
     !this.state.hookThreads?.some(t=>t.selected&&t.id===reply.stream&&t.code===m.sourceCode&&t.name===m.sourceName))return false;
  if(reply.text!==cleanSource(text).replace(/\s+/g,'')||this.originalText?.kind!=='patch')return false;
  return this.originalText.pageNext?.(this.lastSource,text)===true;
 }
 flushPageBetween(K,current,next){
  if(!this.lastSource||!this.originalText?.pageBetween)return;
  const pending=[...K.held,...K.lines.values()].filter(h=>(h.text||h.hookText)&&(!h.line||h===current||!h.ended&&h.line<current.line));
  for(const h of pending){
   const packet=h.text||h.hookText,rows=this.originalText.pageBetween(this.lastSource,packet,next);
   if(!rows.length)continue;
   const key=HookNative.flat(packet);
   K.held=K.held.filter(x=>HookNative.flat(x.text)!==key);
   for(const e of K.lines.values())if(e.line<=current.line&&HookNative.flat(e.hookText)===key)e.hookText='';
   this.schedulePageHeld();
   this.trace(K.engine+' page: recovered '+rows.length+' script row(s) before the next native draw');
   for(const text of rows){this.originalTextFor(text);this.emitSource(text,'live',K.engine,0,SCRIPT_PAGE_ROW);}
   return;
  }
 }
 recoverPageAside(m){
  const K=this.pageState,clear=K?.clear,now=this.now(),key=HookNative.flat(m.text);
  if(!clear||!this.filterHookRedraws(K)||clear.sequence!==this.state.hookSequence||now-clear.at>350||m.role!==0||!/^KiriKiri\d+$/i.test(m.sourceName||''))return false;
  if(key.length>24||!/^（?[…‥]{2,}[^（）]+[…‥]{2,}。?）?$/u.test(key)||key===HookNative.flat(this.lastSource)||!this.originalText?.pageNext?.(this.lastSource,m.text))return false;
  if(clear.pending)return clear.pending===key;
  clear.pending=key;
  const timer=setTimeout(()=>{
   if(this.pageState!==K||K.clear!==clear||this.state.hookSequence!==clear.sequence)return;
   this.originalTextFor(m.text);
   this.emitSource(m.text,'live',K.engine);
   if(this.state.hookSequence!==clear.sequence){K.recovered={key,line:clear.line+1};this.trace('krkr page: next script aside recovered from the auxiliary stream chars='+key.length);}
  },110);timer.unref?.();
  return true;
 }
 pageRedraw(K,text){
  if(!this.filterHookRedraws(K)||!K)return false;
  const flat=HookNative.flat(text),bodies=[...K.lines.values()].map(line=>line.sourceText).filter(Boolean);
  const tails=bodies.filter(body=>flat.length>body.length&&flat.endsWith(body));
  if(!tails.length)return false;
  const known=this.pageScriptParts(text);
  if(known.length===1)return false;
  const confirmed=new Set(tails);
  if(known.length>1){
   let suffix='';
   for(let i=known.length-1;i>0;i--){suffix=HookNative.flat(known[i])+suffix;if(confirmed.has(suffix))return true;}
   return false;
  }
  // Without a script match, require a whole earlier draw or a complete aside before the confirmed tail.
  return tails.some(body=>{
   const prefix=flat.slice(0,-body.length);
   return bodies.some(earlier=>prefix.endsWith(earlier))||/（[….。][^（）]*）$/u.test(prefix);
  });
 }
 pageFallbackParts(text){
  const known=this.pageScriptParts(text);
  if(known.length>1)return known;
  if(known.length===1)return [text];
  // Without a script index, only an explicitly closed parenthesized aside supplies a reliable boundary.
  const parts=[];let rest=text.trim();
  while(rest){const aside=/^（[….。][^（）]*）/.exec(rest);if(!aside)break;parts.push(aside[0]);rest=rest.slice(aside[0].length).trimStart();}
  if(rest)parts.push(rest);
  return parts.length>1?parts:[text];
 }
 pageHeldCovered(K,text){
  if(!this.filterHookRedraws(K))return this.heldCovered(text);
  const flat=HookNative.flat(text);
  if(!flat||(this.recentSources||[]).includes(flat))return true;
  // A standalone script row may also occur inside a different line. Require exact equality to suppress its hook copy.
  if(this.pageScriptParts(text).length)return false;
  return this.heldCovered(text);
 }
 deliverHeld(K,h){
  if(this.pageHeldCovered(K,h.text)){this.trace(K.engine+' page: hook line already read, skipped chars='+h.text.length);return;}
  const choices=this.heldChoiceParts(h.text);
  if(choices){this.trace(K.engine+' page: hook line is the choice screen ('+choices.length+' candidate(s)), left to the choice layer chars='+h.text.length);return;}
  const filtered=this.filterHookRedraws(K);
  if(filtered&&this.pageRedraw(K,h.text)){this.trace(K.engine+' page: hook redraw with the drawn line at its end, skipped chars='+h.text.length);return;}
  const lines=filtered?this.pageFallbackParts(h.text):[h.text];
  for(const text of lines){
   if(filtered&&(this.pageHeldCovered(K,text)||this.heldChoiceParts(text)))continue;
   if(filtered)this.originalTextFor(text,h.authority);
   this.trace(K.engine+' page: hook line drawn off the page layer, delivered from the hook text chars='+text.length);
   this.fxNext=true;try{this.deliverSource(text,h.origin,filtered?K.engine:'',0,h.authority);}finally{this.fxNext=false;}
  }
 }
 pageRoute(text,origin,authority){
  if(!this.pageNvl())return false;
  const K=this.pageState,now=this.now(),open=[...K.lines.values()].reverse().find(e=>!e.ended&&!e.hookText&&now-e.at<3000);
  if(this.pageRedraw(K,text)){this.trace(K.engine+' page: hook redraw with the drawn line at its end, skipped chars='+text.length);return true;}
  if(!open&&this.enginePlaced(K,text))return false;
  if(open){open.hookText=text;open.authority=authority;open.origin=origin||'live';open.heldAt=now;return true;}
  K.held.push({text,authority,origin:origin||'live',at:now});if(K.held.length>8)K.held.shift();this.schedulePageHeld();return true;
 }
 /* 2026-12-25 (a KiriKiri page of several paragraphs, live): the picture had shown a full-screen page while the first line was still the
    game's own, so every later hook line waited 5 s to be found there. The game draws them hidden and tells their places itself: the
    placement gave each line 0.65 s after the click, and its hook copy came out of the wait on top of the NEXT line, which then went away
    until the click after. The picture has nothing to say about a line the engine places: such a hook line is read at once, and a line
    read by any path leaves no copy behind */
 enginePlaced(K,text){if(K.engine!=='ocr')return false;const f=HookNative.flat(text);
  return !!f&&(this.placedWait?.has(f)===true||this.state.hookSourceOrigin==='placement'&&HookNative.flat(this.lastSource)===f);}
 takePageHeld(f){const K=this.pageState;if(K?.engine!=='ocr')return null;const same=K.held.filter(h=>HookNative.flat(h.text)===f);
  if(!same.length)return null;K.held=K.held.filter(h=>!same.includes(h));this.schedulePageHeld();return same[0];}
 schedulePageHeld(){const K=this.pageState;if(!K)return;clearTimeout(K.timer);if(!K.held.length)return;const serial=this.serial,wait=Math.max(0,K.held[0].at+this.holdFor(K.engine)-this.now());K.timer=setTimeout(()=>{if(serial===this.serial)this.expirePageHeld();},wait);K.timer.unref?.();}
 /* 2026-11-21 (ファタモルガーナの館: 20 hook lines 「drawn nowhere on the page, dropped」 in 2.5 minutes, about half the story): a hook line no
    page line took is never dropped. One the reader already has (a piece of a delivered line, or a page dump made of delivered lines) goes
    quietly; any other is the game's line drawn off the message layer (a text effect drawn on its own layer, a choice) and is delivered from
    the hook text, counted as an effect line (textEffectsLine). Choice texts glued in one hook line come as one row each */
 expirePageHeld(){
  const K=this.pageState;if(!K)return;
  const now=this.now(),keep=[],wait=this.holdFor(K.engine),nativePage=this.pageNvl()&&K.engine!=='ocr';
  for(const h of K.held){
   if(now-h.at<wait){keep.push(h);continue;}
   if(!nativePage&&!this.filterHookRedraws(K)){this.deliverSource(h.text,h.origin,'',0,h.authority);continue;}
   if(!Profiles.get(this.profile,'page.keepHeld',false)){this.trace(K.engine+' page: hook line drawn nowhere on the page, dropped chars='+h.text.length);continue;}
   this.deliverHeld(K,h);
  }
  K.held=keep;this.schedulePageHeld();
 }
 /* content characters: no spaces, punctuation or symbols (ellipses and brackets say nothing about which line it is) */
 static content(v){return HookNative.flat(v).replace(/[\p{P}\p{S}]/gu,'');}
 /* the drawn text shows the hook line: the same text, one inside the other, or (a text effect: characters shuffled, repeated, fading in) nearly every
    distinct character of the drawn text is in the hook line and most of the hook line's are drawn */
 static drawnMatch(hook,drawn){const a=HookNative.flat(hook),b=HookNative.flat(drawn);if(!a||!b)return false;if(a===b||a.length>=2&&b.includes(a)&&a.length>=b.length*.8||b.length>=2&&a.includes(b)&&b.length>=a.length*.8)return true;
  const x=new Set(HookNative.content(hook)),y=new Set(HookNative.content(drawn));if(x.size<2||y.size<2)return false;let inX=0,inY=0;for(const c of y)if(x.has(c))inX++;for(const c of x)if(y.has(c))inY++;return inX/y.size>=.9&&inY/x.size>=.75;}
 pagePick(K,e,own){if(!/[぀-ヿ]/.test(own))return;/* blank (hidden) or written back (a translation): the hook text stays the line's */
  /* a clean drawn line that holds the hook text and more (the hook line came in pieces: 「…」「…だから……」 for 「……だから……」) is the line itself */
  const whole=h=>{const a=HookNative.flat(h),b=HookNative.flat(own);return b.length>a.length&&b.includes(a)&&!HookNative.interleaved(own);};
  if(e.hookText&&HookNative.drawnMatch(e.hookText,own)){if(whole(e.hookText)){e.hookText='';e.origin='live';return false;}return HookNative.flat(e.hookText)!==HookNative.flat(own);}
  const i=K.held.findIndex(h=>HookNative.drawnMatch(h.text,own));
  if(i>=0){const h=K.held.splice(i,1)[0];if(e.hookText)K.held.unshift({text:e.hookText,origin:e.origin,authority:e.authority,at:e.heldAt||this.now()});if(whole(h.text)){e.hookText='';e.origin='live';this.schedulePageHeld();return false;}e.hookText=h.text;e.authority=h.authority;e.origin=h.origin;this.trace(K.engine+' page line '+e.line+' paired by its drawn text');this.schedulePageHeld();return HookNative.flat(h.text)!==HookNative.flat(own);}
  if(HookNative.interleaved(own))return;/* an effect frame no hook line explains is never the line */
  if(e.hookText){K.held.unshift({text:e.hookText,origin:e.origin,authority:e.authority,at:e.heldAt||this.now()});this.trace(K.engine+' page line '+e.line+' drew another text than the hook line; the drawn text is the line');e.hookText='';e.origin='live';this.schedulePageHeld();}}
 /* a held hook line the reader already has: inside one recent line, or (a page dump) at least 80 % made of recent lines */
 heldCovered(text){const f=HookNative.flat(text),R=(this.recentSources||[]).filter(Boolean);if(!f)return true;if(R.some(r=>r.includes(f)))return true;
  const mark=new Uint8Array(f.length);for(const r of R){if(r.length<4)continue;let at=f.indexOf(r);while(at>=0){mark.fill(1,at,at+r.length);at=f.indexOf(r,at+1);}}let n=0;for(const v of mark)n+=v;return n>=f.length*.8;}
 choiceFrameLine(text){if(typeof text!=='string')return false;const flat=HookNative.flat(text);
  for(const f of Profiles.get(this.profile,'choice.pageFrames',[])){const label=/^\^([^\\[\](){}.*+?|^$]+)\$$/.exec(String(f))?.[1];
   if(!label||!flat.startsWith(label+label)||flat.length<=2*label.length)continue;
   let exact=false;if(this.originalText){try{exact=this.resolveSource(String(text).trim())?.status==='exact';}catch{}}
   return !exact;}
  return false;}
 heldChoiceParts(text){
  const shown=this.choice?.active&&Array.isArray(this.state?.hookChoices?.items)?this.state.hookChoices.items.map(i=>HookNative.flat(i?.text)).filter(Boolean):[];
  const confirmed=HookNative.glued(text,shown);
  if(confirmed)return confirmed;
  // The frame name and its option are also drawn separately before the choice boxes arrive.
  // Only the composite with the repeated, profile-declared frame label is presentation text.
  const frames=Profiles.get(this.profile,'choice.pageFrames',[]);
  if(!frames.length)return null;
  const flat=HookNative.flat(text),recent=this.choiceKeys();
  for(const label of recent){
   if(!frames.includes('^'+label+'$')||!flat.startsWith(label+label))continue;
   const option=flat.slice(2*label.length);
   if(option&&option!==label&&recent.includes(option)){
    const known=this.sourceCache?.get(String(text).replace(/\s+/g,''));
    if(known&&known.provider===this.originalText&&known.r?.status==='exact')return null;
    return [label,option];
   }
  }
  return null;
 }
 choiceKeys(){const C=this.choice;if(!C||!Array.isArray(C.items))return [];const now=this.now();return C.items.filter(x=>now-x.at<5000).map(x=>x.key).filter(k=>k&&k.length>=2);}
 /* 2026-11-21 (ファタモルガーナの館: the reader's own count saw 5-11 % orphans and never switched to read mode, because the lines the text
    effect broke never reached it): core counts each of the game's first 20 lines. A line is an effect line when it came from the hook
    text because no page line drew it, from a hidden placement with no hook line, from a page line that drew it shuffled, or when an
    interleaved effect frame of its characters was drawn within 3 s. Six lines or more and over 30 % effect lines: hookTextEffects once
    (services/reader.cjs: read mode for this exe, as galTextEffects). A game whose lines come clean (千恋＊万花) never gets there */
 textEffectsState(){const pid=this.gamePid();if(!this.fx||this.fx.pid!==pid)this.fx={pid,lines:[],frames:[],sent:false};return this.fx;}
 static frameOf(set,key){if(set.size<3)return false;const k=new Set(key);let n=0;for(const c of set)if(k.has(c))n++;return n/set.size>=.9;}
 textEffectsLine(text,effect){if(Profiles.get(this.profile,'safeMode.effectJudge',false)!==true)return;const F=this.textEffectsState();if(F.sent)return;const key=HookNative.content(text);if(key.length<2)return;const now=this.now();let l=F.lines.find(x=>x.key===key);
  if(!l){if(F.lines.length>=20)return;l={key,at:now,effect:false};F.lines.push(l);}
  if(!effect&&F.frames.some(fr=>now-fr.at<3000&&HookNative.frameOf(fr.set,key)))effect=true;
  if(effect)l.effect=true;this.textEffectsJudge(F,l);}
 textEffectsFrame(text){if(Profiles.get(this.profile,'safeMode.effectJudge',false)!==true||!HookNative.interleaved(text))return;const F=this.textEffectsState();if(F.sent)return;const now=this.now(),set=new Set(HookNative.content(text));F.frames=F.frames.filter(fr=>now-fr.at<3000);F.frames.push({set,at:now});if(F.frames.length>16)F.frames.shift();
  for(const l of F.lines)if(!l.effect&&now-l.at<3000&&HookNative.frameOf(set,l.key)){l.effect=true;this.textEffectsJudge(F,l);}}
 textEffectsJudge(F,l){const n=F.lines.length,e=F.lines.filter(x=>x.effect).length;this.trace('text effects: line '+(l.effect?'effect':'clean')+' '+e+'/'+n);if(F.sent||n<6||e/n<=.3)return;F.sent=true;this.trace('text effects: '+e+' of '+n+' lines broken by the text effect, read mode');this.emit({type:'hookTextEffects',paired:n-e,orphan:e,at:this.now()});}
 /* a text made only of the given pieces glued (each may repeat): the distinct pieces in order, or null */
 static glued(text,keys){const f=HookNative.flat(text),K=[...new Set(keys)].sort((a,b)=>b.length-a.length);if(!f||!K.length)return null;let rest=f;const out=[];for(let k=0;rest&&k<16;k++){const p=K.find(x=>rest.startsWith(x));if(!p)return null;if(!out.includes(p))out.push(p);rest=rest.slice(p.length);}return rest?null:out;}
 /* E306: engines without a page DLL are located on the picture (OCR, PageLocator.cs in GalWindowBridge). Each live hook
    line is sent there (gal-native sets this.locate) unless a native page engine (krkr / renpy) reported in the last
    10 minutes; ISLAND lines never get here. The OCR answer takes up to ~3.5 s, so on an OCR page a held hook line waits
    5 s, and one the picture never showed is delivered as an ordinary line instead of dropped (OCR may simply miss it). */
 locatePage(text,origin){if(this.flowPage||typeof this.locate!=='function'||(origin&&origin!=='live'&&!(origin==='history'&&this.profile?.source?.drawnOnly===true)))return;const P=this.pageState;if(P&&P.engine!=='ocr'&&this.now()-(this.pageMode?.at||0)<600000)return;if(this.originalReplaced(text)){if(!this.locateSkipLogged){this.locateSkipLogged=true;this.trace('ocr page skipped: the game draws the replaced line, not the original');}return;}this.locateSkipLogged=false;try{this.locate(text);}catch{}}
 /* Issue 120/121 (Pal, no engine coordinates): while the selected stream's text is replaced the game never draws the original, so reading the screen for it only misses (34 of 34 lines) and spends four OCR passes a line. The fallback runs on lines where the original is on screen: read-only, the baseline line, a calibration line, or an unhidden profile. */
 /* Pal (issues 120/121): MeguLitHook32 reports each text-sprite transaction (ToMe_TEXTPOS engine=pal_sprite_v1) with an FNV-1a
    token of its drawn text without whitespace, 0 when every glyph is blank (MeguLit hid the line). A transaction is passed on
    only when it is the current hook line: same token, or blank while the original is replaced and about as long. Speaker
    plates and other sprites pair with nothing. A draw may reach MeguLit before its hook line: it waits up to 3 s. The token
    sent on is the hook line's own (the one position calibration pairs samples by). */
 static palKey(text){let h=2166136261;for(const c of String(text||'').replace(/\s+/g,''))for(let i=0;i<c.length;i++)h=Math.imul(h^c.charCodeAt(i),16777619);return h>>>0;}
 static sourceToken(text){let h=2166136261;const t=String(text||'');for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);return h>>>0;}
 palMatches(m,text){if(!text)return false;if(m.token===HookNative.palKey(text))return true;const n=String(text).replace(/\s+/g,'').length;return m.token===0&&this.originalReplaced(text)&&n>0&&m.count>=Math.ceil(n*.5)&&m.count<=n*2+2;}
 palPosition(m){const q=this.palQueue||(this.palQueue=[]),now=this.now();if(this.palMatches(m,this.lastSource)){this.emit({...m,token:HookNative.sourceToken(this.lastSource)});return;}q.push({m,at:now});while(q.length>12||q.length&&now-q[0].at>3000)q.shift();}
 palFlush(){const q=this.palQueue;if(!q?.length)return;const now=this.now(),text=this.lastSource;this.palQueue=[];for(const e of q)if(now-e.at<=3000&&this.palMatches(e.m,text))this.emit({...e.m,token:HookNative.sourceToken(text)});}
 /* incr9 2026-11-21 (owner, 千恋＊万花: short lines showed the translation alone; the game drew nothing and neither did MeguLit): the bridge
    blanks the selected writable stream's glyphs, so the game's line is hidden whether or not a hidden glyph came back yet */
 glyphBlanking(){return this.enabled===true&&this.preferences?.hookHide!==false&&this.glyphBlankWritable===true;}
 /* 2026-12-18 (魔法少女ノ魔女裁判, hook attached mid-game after a security-software block: the line the hook caught first stayed on
    screen as the game drew it, the hide came on 0.1 s later "from the next line", and the reader drew the same line in place over it).
    A live line sent while the bridge is not replacing, with no other hide configured, is on screen as the game drew it, and stays so
    until the next line even when the hide comes on meanwhile. Write-back engines report no per-character draw (hookCharRects) and no
    glyph dots that could say so; this flag goes with the line (hookSourceShownByGame) and core/overlay-placement.cjs tells the reader. */
 sourceShownByGame(origin,preview){
  /* 2027-01-01 (Fate/stay night REMASTERED, first start): a line read off the picture stands on the picture. The reader drew a second one next to it */
  if(origin==='ocr'&&!preview&&this.ocrMovie!==true&&this.profile?.placement?.calibrateThenHide===true)return true;
  if(preview||origin&&origin!=='live')return false;
  if(this.enabled===true&&this.preferences?.hookHide!==false)return false;
  return this.hidingWanted!==true&&!(this.sourceHideWanted()>0);
 }
 /* 2026-11-26 (オルフレール, KiriKiri without KAG): the bridge skips the game's own DrawText of the dialogue at the source (MeguLit_DRAWSKIP, drawSkipped on the selected stream), so a line the glyph layer never saw hidden is not drawn by the game either */
 drawSkipping(){return (this.enabled===true||!!this.handedBack&&this.handedBack.run===this.identity)&&this.preferences?.hookHide!==false&&(this.state?.hookThreads||[]).some(t=>t&&t.selected===true&&Number(t.drawSkipped)>0);}
 originalReplaced(text=this.lastSource){
  if(!this.enabled||this.preferences?.hookHide===false)return false;
  const reply=this.writeback;
  /* a reply about another text (one piece of a line written back in several callbacks) says nothing about this line: the bridge
     reports the joined line's own verdict (native/HookBridge.cs ReportLineWriteback); without one the state below decides */
  if(reply&&reply.serial===this.serial&&(!this.selectedId||this.selectedId===reply.stream)&&reply.text===cleanSource(text).replace(/\s+/g,''))
   return reply.replaced;
  return ['clear-requested','callback-acknowledged','user-verified'].includes(this.state?.replacementState);}
 // "A。A。" (also with the game's leading ideographic spaces) -> "A。"; anything else unchanged.
 static undouble(text){const n=text.replace(/[\s\u3000]/g,'');if(n.length<12||n.length%2||n.slice(0,n.length/2)!==n.slice(n.length/2)||!/[。！？!?」』…―）)]$/.test(n))return text;
  let seen=0;for(let i=0;i<text.length;i++){if(!/[\s\u3000]/.test(text[i])&&++seen===n.length/2)return text.slice(0,i+1);}return text;}
 /* E349 (user, WoH 1.2.7: "不替换也不隐藏也不内嵌", the overlay showed only control hints such as "ボイスを再生します").
    TYPE-MOON's hook point carries two streams with the same hook code: the story text and the title/menu control hints.
    The hint stream appears first (title screen) and the remembered stream is matched by hook code, so the hints were
    selected and the story was neither read, hidden nor replaced. A story line is one the game's own script table has
    (original-text provider); without the table, one with the game's paragraph indent, a quote or sentence-final
    punctuation. A selected stream whose text is not story is switched to the stream that carries story. */
 /* E532 a title card: 2-40 characters of Japanese with kana or kanji, no long katakana run (BGM/effect/resource names such as
    「女中のテーマピアノソロ」), no ASCII words and no control help. A false hit costs nothing: the art path shows it only when OCR
    finds that text on the picture. */
 static artCard(text){const t=String(text||'').replace(/<r[^<>]*>|<\/r>/g,'').replace(/\s+/g,'');const n=[...t].length;return n>=2&&n<=40&&/[぀-ゟ㐀-鿿]/.test(t)&&!/[゠-ヿ]{4,}/.test(t)&&!/[A-Za-z]{2,}/.test(t)&&!HookNative.uiHelp(String(text||''));}
 flowStory(text){const t=String(text||'').replace(/<r[^<>]*>|<\/r>/g,'').trim();if(!t||!/[\u3040-\u30ff\u3400-\u9fff]/.test(t)&&!/^[「『“]/.test(t)||HookNative.uiHelp(String(text||'')))return false;
  /* E353 (offline replay of the whole WoH table): the table only ever says YES. A line it holds is story even when the
     official Chinese left it as it is (names such as 「青子。」); a line it cannot match (spells written <rソウ>[swel]</r>,
     Latin with katakana ruby) falls through to the layout test instead of being dropped. The hint test sees the indent. */
  try{const r=this.originalText?this.resolveSource(t):null;if(r&&(r.status&&r.status!=='none'||r.method==='untranslated'))return true;}catch{}
  return /^[\u3000「『“（(]/.test(String(text||''))||/[。！？!?…」』”）)―]$/.test(t);}
 flowStreamCheck(now=false){if(!this.flowPage||!this.process)return false;const threads=this.state.hookThreads||[],cur=threads.find(t=>t.selected);if(!cur||cur.name===require('./engine-body.cjs').OWN_STREAM||!now&&(!cur.sample||this.flowStory(cur.sample)))return false;
  const next=threads.filter(t=>t.id!==cur.id&&t.sample&&this.flowStory(t.sample)).sort((a,b)=>(b.embeddable===true)-(a.embeddable===true))[0];if(!next)return false;
  if(this.flowSwitchAt&&this.now()-this.flowSwitchAt<2000)return false;this.flowSwitchAt=this.now();this.trace('flow page: selected stream carries menu/help text, switching to '+next.id);this.select(next.id);return true;}
 /* E350 (user, WoH: hovering the top control bar filled the page with its tooltips, run together). Control hints are short
    descriptions ending in ます/します/ません with no sentence stop, no quote and no paragraph indent; a hover over several
    buttons joins them into one string. Such text (each joined piece) is never a story line and never a stream to pick. */
 static uiHelp(text){const t=String(text||'').replace(/<r[^<>]*>|<\/r>/g,'').replace(/\s+$/,'');if(!t||/[「」『』“”。！？!?]/.test(t)||/^[\u3000\s]/.test(t))return false;
  const parts=t.split(/(?<=ます|ません)/).map(p=>p.trim()).filter(Boolean);return parts.length>0&&parts.every(p=>/(?:ます|ません)$/.test(p)&&[...p].length<=32);}
 /* profile page.holdMs (engine/game diff) over the kernel's hold */
 holdFor(engine){const o=this.profile?.page?.holdMs;return Number.isFinite(o)&&o>=0?o:HookNative.holdFor(engine);}
 static holdFor(engine){return engine==='ocr'?5000:1500;}
 releasePageHeld(){const K=this.pageState;if(!K)return;const held=K.held;K.held=[];clearTimeout(K.timer);for(const h of held){if(this.filterHookRedraws(K))this.deliverHeld(K,h);else this.deliverSource(h.text,h.origin,'',0,h.authority);}}
 // A render burst can report several sentences before the host flushes their source frames.
 // Join every native line, in draw order; a later token must never overwrite an earlier unmatched line.
 islandPage(m){
  if(m.engine!=='cs2'||!Number.isSafeInteger(m.token)||m.token<0||m.token>0xffffffff||!Number.isSafeInteger(m.line)||m.line<1||(this.islandDraw&&m.line<=this.islandDraw.line))return;
  this.islandDraw={token:m.token,line:m.line,at:this.now()};this.islandDraws.push(this.islandDraw);
  if(this.islandDraws.length>64)this.islandDraws.shift();
  clearTimeout(this.sourceTimer);clearTimeout(this.sourceDeadline);this.sourceDeadline=null;this.pendingSource=null;this.drainIsland();
 }
 drainIsland(){
  clearTimeout(this.islandTimer);
  while(this.islandDraws.length){const draw=this.islandDraws[0],candidate=this.islandSources.get(draw.token),age=this.now()-draw.at;
   if(!candidate||this.now()-candidate.at>=5000){
    // Ordered delivery keeps a burst's earlier lines (240 ms before a later ready line moves on). The newest draw blocks
    // nothing, so its frame may be later: dropping it at 240 ms hid the original with no ToMe text (Opus 5.5, 2026-11-02).
    const limit=this.islandDraws.length===1?1500:240;
    if(age<limit){const serial=this.serial;this.islandTimer=setTimeout(()=>{if(serial===this.serial)this.drainIsland();},limit-age);this.islandTimer.unref?.();return;}
    this.trace('ISLAND missing source line='+draw.line+' token='+draw.token);this.islandDraws.shift();continue;
   }
   this.islandDraws.shift();if(draw.line<=this.islandDelivered)continue;this.islandDelivered=draw.line;
   this.deliverSource(candidate.text,candidate.origin,'cs2',draw.line,candidate.authority);
  }
 }
 /* one select record (core/select-records.cjs): true when the text is one; a finished batch of two or more options goes to the choice
    detector like a choice stream's frame (one option per row), then to the locate */
 selectRecord(text){const SR=require('./select-records.cjs');const r=SR.parse(this.stripHookAnnotations?this.stripHookAnnotations(text):text);if(!r)return false;
  this.selectBatch=this.selectBatch||new SR.SelectBatch({onChoice:options=>{this.trace('choice select records '+JSON.stringify(options));const C=this.choice||(this.choice=this.newChoiceCapture());
   const added=C.add(options.join(String.fromCharCode(10)),this.lastSource,this.speaker?.text);if(!added.length)return;clearTimeout(this.choiceTimer);this.choiceTimer=setTimeout(()=>this.requestChoices(0),450);this.choiceTimer.unref?.();}});
  this.selectBatch.add(r);return true;}
 queueIslandSource(text,origin,authority){
  const key=IslandSource.token(text);this.islandSources.set(key,{text,origin,authority,at:this.now()});
  if(this.islandSources.size>64)this.islandSources.delete(this.islandSources.keys().next().value);
  if(this.islandDraw){this.drainIsland();return;}
  // Preserve read-only startup capture until the first native draw report is available.
  const serial=this.serial,pending=this.pendingSource;
  if(pending){pending.callbacks=(pending.callbacks||1)+1;if(text===pending.text||pending.text.startsWith(text))return;pending.text=text;pending.origin=origin;pending.authority=authority;}
  else{this.pendingSource={text,origin,authority,callbacks:1};this.sourceDeadline=setTimeout(()=>{if(serial===this.serial)this.flushSource();},240);this.sourceDeadline.unref?.();}
  clearTimeout(this.sourceTimer);this.sourceTimer=setTimeout(()=>{if(serial===this.serial)this.flushSource();},80);this.sourceTimer.unref?.();
 }
 flushSource(){clearTimeout(this.sourceTimer);clearTimeout(this.sourceDeadline);this.sourceDeadline=null;const pending=this.pendingSource;this.pendingSource=null;if(pending){if(pending.callbacks&&this.islandDraw){this.drainIsland();return;}if(pending.callbacks)this.trace('ISLAND source burst settled callbacks='+pending.callbacks+' chars='+pending.text.length);this.deliverSource(pending.text,pending.origin,pending.callbacks?'cs2':'',0,pending.authority);}}
 // Fast-forward / held Ctrl (E215.4, user: after skipping, every skipped line poured into MeguLit). Lines arriving less
 // than 300 ms apart are a skip burst: they are held, each replacing the last, and only the line the game stops on is
 // shown, 400 ms after the burst ends. Native page engines (ISLAND cs2, several lines per page) keep ordered delivery.
 /* E345 the hook engine (MeguLitHook32/64.dll) comes with the runtime pack, which is downloaded once. A newer build shipped
    with MeguLit in native\megulithook\ (YU-RIS embed) replaces the installed one before a game is attached; the old file
    is kept as .previous. A file still loaded by a running game cannot be replaced and is tried again next time. */
 /* 2026-11-13 cold "runtime-dump" pack (docs/runtime-dump-pack.md): fetched in the background the first time a game is
    hooked, no switch and no message; HookBridge injects it as soon as the files are there (also later in the same run).
    Offline or any failure: nothing happens, the next game start tries once more. */
 static fetchRuntimeDump(folder){try{if(HookNative.dumpFetch)return;const packs=require('./runtime-packs.cjs').RuntimePacks.shared(path.dirname(folder));
  if(packs.installed('runtime-dump')||!packs.manifest().packs?.['runtime-dump'])return;HookNative.dumpFetch=packs.ensure('runtime-dump').catch(()=>{}).finally(()=>{HookNative.dumpFetch=null;});}catch{}}
 static syncShippedHook(folder){for(const name of ['MeguLitHook32.dll','MeguLitHook64.dll']){try{
  const src=path.join(folder,'megulithook',name),dst=path.join(folder,'..','runtime','megulithook',name);
  if(!fs.existsSync(src)||!fs.existsSync(path.dirname(dst)))continue;
  const a=fs.statSync(src),b=fs.existsSync(dst)?fs.statSync(dst):null;
  if(b&&a.size===b.size&&fs.readFileSync(src).equals(fs.readFileSync(dst)))continue;
  if(b&&!fs.existsSync(dst+'.previous'))fs.copyFileSync(dst,dst+'.previous');
  fs.copyFileSync(src,dst+'.tmp');fs.renameSync(dst+'.tmp',dst);}catch{}}}
 /* E334 (user 2026-11-10, 女装山脈 with Ctrl held): some engines (YU-RIS) hand over every skipped line as one long text.
    Such a text is cut back to the line the game stopped on: with a script, the shortest ending that is a known script
    line; without one, the part after the last speaker change (name「…). Ordinary long narration is left whole. */
 lastOfMerged(text){
  const s=String(text||'');if(s.length<120)return s;
  // The indexed runtime script distinguishes a final narration from the preceding speaker.
  // Trust only a complete reconstruction, including punctuation, and keep a single authored line whole.
  if(Profiles.get(this.profile,'page.skipMergedTail',0)>0&&this.originalText?.pageParts){
   const rows=this.pageScriptParts(s);
   if(rows.length&&HookNative.flat(rows.join(''))===HookNative.flat(s))return rows.length===1?s:rows.at(-1);
  }
  const cuts=[];const re=/[。！？!?…」』）)―─]+(?=[^。！？!?…」』）)―─])/g;let m;while((m=re.exec(s)))cuts.push(m.index+m[0].length);
  if(cuts.length<3)return s;
  if(this.originalText){for(let i=cuts.length-1;i>=0;i--){const part=s.slice(cuts[i]).trim();if(part.length<2)continue;
   const r=this.resolveSource(part.replace(/^[^「『\s]{1,8}(?=[「『])/,''))||this.resolveSource(part);if(r&&(r.status==='exact'||r.status==='high')){for(let k=i-1;k>=Math.max(0,i-4);k--){const longer=s.slice(cuts[k]).trim(),q=this.resolveSource(longer);if(!q||q.status!=='exact'&&q.status!=='high')break;i=k;}return s.slice(cuts[i]).trim();}}}
  const speakers=[...s.matchAll(/(?:^|[。！？!?…」』])([^\s「」『』。！？!?…]{1,8})[「『]/g)];
  if(speakers.length>=2){const at=speakers[speakers.length-1].index+(/^[。！？!?…」』]/.test(speakers[speakers.length-1][0])?1:0);const tail=s.slice(at).trim();if(tail.length>=2&&tail.length<s.length*.6)return this.mergedTail(tail);}
  return this.mergedTail(s);
 }
 /* #1143 (euphoria HD, Ctrl held: YU-RIS6 handed over 505 characters of narration after one speaker line, no script, one speaker, and
    642 characters whose part after the last speaker was still 205: the reader drew all of it over the screen). page.skipMergedTail
    (engine layer): a merged text, or its part after the last speaker, over twice that many characters keeps its last sentences up to
    that many characters (at least the last one); null = the kernel: it stays as the rules above left it */
 mergedTail(s){const keep=Profiles.get(this.profile,'page.skipMergedTail',null);if(!(Number.isFinite(keep)&&keep>0&&s.length>keep*2))return s;
  const cuts=[];const re=/[。！？!?…」』）)―─]+(?=[^。！？!?…」』）)―─])/g;let m;while((m=re.exec(s)))cuts.push(m.index+m[0].length);if(!cuts.length)return s;
  let i=cuts.length-1;while(i>0&&s.length-cuts[i-1]<=keep)i--;const tail=s.slice(cuts[i]).trim();return tail.length>=2?tail:s;
 }
 /* source.drawnOnly (core/drawn-proof.cjs): a layer saw the game draw this text; the line waiting for it is shown now */
 drawnSeen(text,layer,rec){
  if(this.profile?.source?.drawnOnly!==true||typeof text!=='string'||!text)return;
  const P=this.drawnProof||(this.drawnProof=new (require('./drawn-proof.cjs').DrawnProof)());
  P.saw(text,layer,this.now(),rec?.engine,rec?.line);
  /* 2026-12-24 (a Majiro game nobody calibrated, cloud run): the lines of its backlog were held and the reader stepped aside for them (undrawn). Back on the line, the
     engine drew that line again and its text did not come a second time: neither the game nor the reader showed it */
  if(layer==='engine'&&(this.lineUnreadable||this.asideTimer)&&this.state?.hookSource&&require('./drawn-proof.cjs').covers(HookNative.flat(text),HookNative.flat(this.state.hookSource))){this.keepLine();if(this.lineUnreadable){this.lineUnreadable=false;this.trace('the engine draws the line read last again: the reader is back');this.notify({hookLineUnreadable:false});}}
  const h=P.take(text,layer);if(!h||h.serial!==this.serial)return;
  this.trace('source drawn ('+layer+'): the held line is shown chars='+h.text.length);
  this.deliverSource(h.text,h.origin,'',0,{...h.authority,drawnBy:layer});
 }
 /* true: no layer has seen the game draw this line; it waits, and a line shown before it leaves the reader (the page moved on).
    Not at once: the text comes before its draw on every click (2-25 ms here, up to half a second on a slow machine), and the whole page
    blinked out and back with each line (2026-12-25, recorded at 60 frames/s: 4-7 frames). It leaves once a draw of the new line is overdue */
 undrawn(text,origin,authority){
  const P=this.drawnProof||(this.drawnProof=new (require('./drawn-proof.cjs').DrawnProof)());
  if(P.layerFor(text,this.now())||P.unproven(text)||P.blind)return false;
  P.hold({text,origin,authority,serial:this.serial});
  this.trace('source held: no layer has seen the game draw this line chars='+text.length);
  if(this.state?.hookSource&&HookNative.flat(this.state.hookSource)!==HookNative.flat(text)&&!this.lineUnreadable&&!this.asideTimer)
   this.asideTimer=setTimeout(()=>{this.asideTimer=null;if(P.held&&this.state?.hookSource&&!this.lineUnreadable){this.lineUnreadable=true;this.notify({hookLineUnreadable:true});}},require('./drawn-proof.cjs').DRAW_AFTER_MS);
  return true;
 }
 keepLine(){clearTimeout(this.asideTimer);this.asideTimer=null;}
 /* サクラノ詩: a sentence, and 0.5 s later, without a click, the next one under it. The two are read as one line, for a game nobody calibrated:
    where the picture says the places (layoutFor), the first half is on the reader's page only as part of that line; where the engine reports them
    (core/engine-body.cjs) the rows stand by themselves, and only what came without a click belongs to the line before */
 addsToPage(text){
  if(!PAGE_ADD.test(String(text||'')))return false;
  if(this.layoutFor())return true;
  return require('./engine-body.cjs').allowed(this)&&String(this.profile?.layers||'').split('+').includes('engine-uncalibrated')&&this.now()-(this.lastSourceAt||0)<=PAGE_ADDS_MS;
 }
 /* placement.calibrateThenHide (core/layout-learn.cjs): a game whose lines come with no place on the screen keeps its own text until
    the layout was read off the lines it drew; then the hide comes on and each line is laid out from that layout. Not for a game
    whose engine, GPU layer or glyph layer reports where its characters are (layoutNotNeeded), nor a page game. */
 /* one program that runs many games (placement.layoutPerStream): the game is known by the stream its lines come from; null: none is selected yet */
 layoutGame(){
  if(Profiles.get(this.profile,'placement.layoutPerStream',false)!==true)return '';
  const t=(this.state?.hookThreads||[]).find(t=>t.selected);return t?t.name+'|'+t.code:null;
 }
 /* another game in the same program: its own layout, and the hide as that one says */
 layoutGameCheck(){const old=this.layoutLearn;if(!old||!this.layoutGame())return;const before=old.waits,learn=this.layoutFor();if(learn===old)return;
  this.layoutSync(before);}
 /* a savestate was loaded: the emulator compiles the game's functions again, and the text function that is selected comes back as a second stream with the
    same name, the same guest address and the same split, at another host address. The first one never speaks again (CLANNAD PSP: three lines were read on
    the new stream and thrown away, the reader kept its old line on top of the game's). Returns the new stream's id */
 recompiledStream(threads){
  if(Profiles.get(this.profile,'placement.layoutPerStream',false)!==true)return null;
  const known=this.state?.hookThreads||[],sel=known.find(t=>t.selected),split=id=>String(id).replace(/^[^:]*/,'');
  if(!sel||!/:JIT:/.test(sel.code)||threads.some(t=>t.selected&&t.id!==sel.id))return null;
  return threads.find(t=>t.id!==sel.id&&t.name===sel.name&&t.code===sel.code&&split(t.id)===split(sel.id)&&!known.some(k=>k.id===t.id))?.id||null;
 }
 /* the line that made the stream was drawn by the game before the stream could be hidden: it is the game's (layoutLate) */
 followStream(id){
  this.trace('the emulator compiled the text function again: reading goes on with the new stream');
  if(this.manualThread&&this.manualThread===this.state.hookThreads.find(t=>t.selected)?.id)this.manualThread=id;
  /* the game is back at an earlier place: what was read before says nothing about the lines that come now. An earlier line was taken for the game's own
     backlog or for a page drawn again, and the reader kept its last line on top of it */
  const L=this.nativeLog;if(L){clearTimeout(L.timer);L.held=null;if(L.active){L.active=false;this.notify({hookNativeLog:false});}this.nativeLog=null;}
  this.pageText?.reset();this.hookRecent=[];this.recentSources=[];this.loopGuard=null;this.lastSource='';this.lastSourceAt=0;
  this.select(id);this.layoutLate=this.identity;
 }
 /* the graphics layer knows from an earlier start where this exe's text stands: nothing is to be learned first (core/gpu-known.cjs) */
 gpuKnown(){return GpuKnown.known(this);}
 /* cloud test only: the engine's report of its characters is left out, as in a game no layer knows */
 set emit(fn){this._emit=fn;}
 get emit(){return m=>{if(m?.type==='hookCharRects'&&m.engine!=='layout'&&this.profile?.placement?.calibrateThenHide===true)return;return this._emit?.(m);};}
 layoutFor(){
  /* a page the engine itself reports; what the screen locator took a page or a line for (ocr) is no place to draw at */
  const page=this.pageMode?.mode==='nvl'&&this.pageMode.engine!=='ocr'||this.profile?.page?.flowPage===true
   /* a game known by its program to stack its sentences down one page (FLOW_PAGE_EXES): a line starts wherever the last one ended, so there is no one
      place to learn, and the sentences above are still there with the hide on, which read as a hide that does not work (魔法使いの夜: the original
      came back and the reader's lines went). VNDB's word and the script's page guess (flowPage without _flowPage) say too little for this */
   ||this._flowPage===true&&this.flowPage===true;
  if(this.profile?.placement?.calibrateThenHide!==true||this.layoutOther||this.engineOwnsText||page||this.textPathActive||this.gpuKnown())return null;
  /* the layout file is this exe's (services/self-check-live.cjs binds it once the program's hash is known, for this run of the game) */
  const game=this.layoutGame(),bound=this.layoutStorage?.run===HookNative.runOf(this.pid,this.started)?this.layoutStorage:null;
  let old=this.layoutLearn&&this.layoutLearn.identity===this.identity?this.layoutLearn:null;
  /* the stream was found by its first line, which the game has drawn already: that one is the game's (it stood under the reader's own copy). Whoever asks
     first for the layout of that game sees it, not only layoutGameCheck: with a remembered stream the bridge's answer had configure ask before it */
  if(old&&game&&old.game!==game)this.layoutLate=this.identity;
  if(old&&game&&old.game&&old.game!==game)old=null;
  const store=game===null?null:bound;
  if(old&&(old.store||!store||old.layout||old.state!=='learning')){old.serial=this.serial;if(old.game===null)old.game=game;return old;}
  const {LayoutLearn}=require('./layout-learn.cjs');let stored=null;try{stored=store?.load?.(game)||null;}catch{}
  const learn=this.layoutLearn=new LayoutLearn({stored,glyphs:Profiles.get(this.profile,'placement.learnGlyphs',true),counts:old?.counts||null,save:l=>{try{const now=this.layoutStorage?.run===HookNative.runOf(this.pid,this.started)?this.layoutStorage:null;if(now&&learn.game!==null)now.save?.(l,learn.game);}catch{}},read:t=>{try{this.layoutRead?.(t,!!(this.layoutLearn?.held||this.layoutLearn?.giving));}catch{}},trace:t=>this.trace(t),
   /* said once in the reader (hookNotice) and kept in the settings panel (hookMessage); the display mode stays the player's choice */
   hint:code=>{const text=code==='layoutKept'?'这部游戏的原文藏不住，照常显示；可以点主界面顶栏的「遇到问题？点这里反馈」告诉我们':'台词读到了，但认不出游戏把字写在哪；原文照常显示，注音和译文先放在画面另一头。可以点主界面顶栏的「遇到问题？点这里反馈」告诉我们';this.notify({hookMessage:text,hookNotice:text,hookNoticeFor:'layout',hookNoticeAt:this.now()});}});
  learn.serial=this.serial;learn.identity=this.identity;learn.store=!!store;learn.game=game;if(old?.font)learn.fontIs(...old.font.split('|'));return learn;
 }
 /* a game in an emulator nobody calibrated: its line is blank in the game's own memory and stays so until the next one is drawn, and nothing says that the game
    left it. Back from the game's save page nobody drew the line: the picture is looked at after each input until it is as it was (core/gal-native.cjs lineStands) */
 get guestLineStands(){return this.profile?.placement?.calibrateThenHide===true&&Profiles.get(this.profile,'source.emulatorGuestWrite',false)===true&&!!this.state?.hookSource;}
 get layoutWaits(){const learn=this.layoutFor();return !!learn&&learn.waits===true;}
 layoutClient(){const w=this.windowState,size=w?.layout?.clientWidth?w.layout:w;return size?.clientWidth>0&&size?.clientHeight>0?[size.clientWidth,size.clientHeight]:null;}
 /* before the switch of the hide: what the glyph layer may do with this game's glyphs (HookBridge GlyphUseSet) */
 syncGlyphUse(){if(!this.process)return;const learn=this.layoutFor(),use=learn?.glyphUse||'',waits=!!use&&learn.waits===true,key=this.serial+'|'+use+'|'+waits;if(this.glyphUseSent===key||!use&&!this.glyphUseSent)return;this.glyphUseSent=key;this.send({type:'glyphUse',use,waits});}
 layoutSync(before){const learn=this.layoutLearn;this.syncGlyphUse();if(learn&&!learn.waits&&!learn.proving&&learn.reading){learn.reading=false;try{this.layoutRead?.(null);}catch{}}
  const turns=this.layoutWaits!==before&&this.preferences&&this.windowState;if(!turns)return;
  /* the hide goes off for the next line's check while a hidden one is up (the window was resized): a string blanked in an emulated machine is whole again at
     once, and a game that types it out draws the rest of it. The reader steps beside it */
  if(before===false&&this.lineHidden&&learn&&!learn.giving&&Profiles.get(this.profile,'placement.learnAside',false)===true){this.lineHidden=false;this.layoutHold(true);}
  this.configure(this.preferences,this.windowState);}
 /* the hide comes on: the next lines show whether it reaches the game's text; the line on screen is one the game drew itself, so the
    reader does not draw it over that. Not once the engine side reports the places (the profile no longer calibrates): it leaves out the line
    on screen as well, and nothing would let the reader back in (Light.vn: off and on again, and the line was nowhere) */
 layoutHideOn(){const learn=this.layoutLearn;if(!learn||learn.identity!==this.identity||!this.layoutFor())return;learn.hideOn();if(learn.gameDrew===true)this.layoutHold(true);}
 /* hookGameDraws: the line on screen is the game's own; the reader does not draw it over that (the floating box, which covers it, does) */
 /* 2026-12-25: while nobody knows where that line stands (its place is being learned, or was given up on) its translation is not shown either.
    It used to stand alone at an edge of the picture: over a title card it was half a sentence in a corner */
 /* hookGameLinePlaced: that line's own characters have known places (a game given up on after its layout was read): the reader lays its copy on
    them unpainted, for lookups, readings and the translation (web/reader/modules/gal.js), and the Japanese on screen is the game's alone */
 /* hookGameAside: the line is the game's, nobody knows where it stands, and the profile has the reader shown all the same: at the edge of the
    picture the game does not write at (placement.learnAside). A line the hide took and whose picture is awaited stays away as before */
 /* placement.learnAsideAfter: that many lines came and the layout is still not known (twice as many where some of them were read: it is about to be), or
    the game was given up on: the reader is shown at the edge as well, and stays there until a line has its place. A game learned from its first lines
    never gets there, so its reader comes up once, in place */
 countUnplaced(learn){
  const after=Number(Profiles.get(this.profile,'placement.learnAsideAfter',0))||0;
  if(!after||learn.state==='ready'){this.unplacedRun=null;return;}
  const u=this.unplacedRun?.run===this.identity?this.unplacedRun:this.unplacedRun={run:this.identity,lines:0,aside:false};
  if(u.aside||++u.lines<=after*(learn.layout?2:1)&&learn.state!=='off')return;
  u.aside=true;this.trace('layout: '+u.lines+' lines without a known place ('+learn.state+'); the reader is shown at the edge of the picture');
 }
 layoutHold(on,over=on&&this.state?.hookGameLinePlaced===true){
  const back=this.handedBack?.run===this.identity?this.handedBack:null;if(back){back.hold=on;on=over=false;}
  const aside=on&&!over&&!this.lineHidden&&(Profiles.get(this.profile,'placement.learnAside',false)===true||this.unplacedRun?.aside===true)?(this.layoutLearn?.half==='top'?'bottom':'top'):'',was=this.state?.hookGameAside||'';
  if((this.state?.hookGameDraws===true)!==on||(this.state?.hookGameLinePlaced===true)!==over||was!==aside)this.notify({hookGameDraws:on,...(over||this.state?.hookGameLinePlaced===true?{hookGameLinePlaced:over}:{}),...((aside||was)&&{hookGameAside:aside})});
 }
 /* 2026-12-25 (an old KiriKiri 2 game without KAG): the hide went off so that the game's lines could be read, the reader stepped aside in the
    same moment, and the hook that leaves the text out went on doing so: four lines were on nobody's screen. A hide that is switched off is no
    text drawn. From there until a layer has seen the game draw (the hide's own hook, an engine side, the glyph layer, the picture), the
    reader keeps the line. Not for a line the game drew all along, nor where this game was seen to have its line back at once (layout.returns). */
 handBack(){this.handedBack=this.lineHidden!==true||this.layoutLearn?.layout?.returns===true||!this.skippedAtSource()&&!this.originalBlank(this.lastSource)?null:{run:this.identity,glyphs:this.state?.hookGlyphDots?.seq,hold:false};}
 /* the wait above is for a hook that leaves the game's own drawing out at the source (KiriKiri 2 without KAG, MeguLit_DRAWSKIP: drawSkipped on the
    selected stream). Any other hide gives the line back as soon as it goes off, and a game no layer is seen drawing again would keep the
    reader in front of its own text for the whole run (PR 2720 review: two copies of the Japanese on screen). A line the game was given as
    blanks (BGI) stays blank until the next one comes: the reader keeps that one line (layoutLine) */
 skippedAtSource(){return (this.state?.hookThreads||[]).some(t=>t&&t.selected===true&&Number(t.drawSkipped)>0);}
 /* gameLine: the line on screen is the game's, drawn while the hide was off (Alt+H). The hide comes on for the lines after it: until then the
    reader does not draw over it, as in a calibrated game (layoutHideOn) */
 hideHookDrew(){if(this.enabled!==true)this.gameLine=true;this.gameDrewAgain('hide hook');}
 gameDrewAgain(layer){
  const back=this.handedBack;if(!back)return;this.handedBack=null;if(back.run!==this.identity)return;
  this.trace('layout: the game draws its text again ('+layer+'); the reader steps aside');if(back.hold)this.layoutHold(true);
 }
 /* text read off the picture that is the line the game is drawing, or part of it, however the recognition slipped */
 gameDrawsText(text){
  if(this.state?.hookGameDraws!==true)return false;
  const read=HookNative.flat(text),line=HookNative.flat(this.state.hookSource);if(read.length<2||!line)return false;
  if(line.includes(read)||read.includes(line))return true;
  let same=0;for(let i=0;i+1<read.length;i++)if(line.includes(read.slice(i,i+2)))same++;
  return same*2>=read.length-1;
 }
 /* a layer says that the game did not get to draw this line */
 leftOut(text){return this.skippedAtSource()||this.originalBlank(text);}
 /* the bridge answered this very line with blanks, however the switch stands by now */
 originalBlank(text){const r=this.writeback;return !!r&&r.serial===this.serial&&r.replaced===true&&r.text===cleanSource(text).replace(/\s+/g,'');}
 layoutPlaced(placed,client){
  /* the colour the game's lines were read in (LayoutLearn.inkOf), for a line of which nothing is drawn to measure */
  const ink=this.layoutLearn?.layout?.ink;if(ink){const edge=require('./game-style-sync.cjs').combine.outlineFor({textColor:ink});this.emit({type:'lineStyleSample',text:placed.text,style:{fill:ink,alpha:1,own:true,...(edge&&{edge,edgeAlpha:1})},origin:'layout'});}
  /* the place of a hidden line, as an engine reports one (core/overlay-placement.cjs hookCharRects): one cell per character, client px */
  this.emit({type:'hookCharRects',engine:'layout',line:this.state.hookSequence|0,text:placed.text,rects:placed.cells.map(c=>[c.x,c.y,c.w,c.h]),sw:client[0],sh:client[1],viewport:[0,0,0,0],hidden:true,...(placed.approx&&{approx:true}),...(placed.listed&&{listed:true}),at:this.now()});
 }
 /* 2026-12-24 (an FVP game in the cloud run: its text layout said `ready`, its original was hidden, and not one of 29 lines came with a
    place, so the reader drew them all in its default box). What an engine side or an engine file promises is not a place. NO_PLACES lines
    of dialogue in a row hidden without one place of a character from any layer: this run is a build nobody knows. The game shows its
    text again and is calibrated from its picture (layoutFor). One place seen in the run, and this never happens. */
 placesSeen(m){
  if(!m||this.placed===this.identity)return;
  const at=m.type==='hookCharRects'?m.engine!=='layout'&&m.rects?.length>0&&require('./engine-draw.cjs').routeOf(m)!=='ui':
   /* the GPU layer's page, and the box an engine names for its line (the reader stands on both) */
   m.type==='hookGpuPage'?m.armed===true&&(m.lines||[]).some(l=>l.rects?.some(Boolean)):m.type==='hookTextPos'?m.size>0&&m.sw>0:
   m.type==='hookGlyphDots'&&(this.state?.hookGlyphDots?.dots||[]).some(d=>d.at&&require('./glyph-place.cjs').frameScale(d.at.space,this.layoutClient()));
  if(at)this.placed=this.identity;
 }
 placesDue(text){
  const w=this.placeless?.run===this.identity?this.placeless:this.placeless={run:this.identity,lines:0,last:''};
  if(this.placed===this.identity||w.done||!this.enabled||this.preflight||this.textPathActive||!Profiles.placesExpected(this.profile))return;
  const bare=HookNative.flat(text);if(bare===w.last||bare.length<2||!/[\u3041-\u30fa\u4e00-\u9fff]/.test(bare))return;
  w.last=bare;if(++w.lines<NO_PLACES)return;
  /* the places of a line may come just after its text */
  clearTimeout(this.placeTimer);this.placeTimer=setTimeout(()=>this.placesMissing(w),PLACES_LATE_MS);this.placeTimer.unref?.();
 }
 placesMissing(w){
  if(this.placeless!==w||w.done||w.run!==this.identity||this.placed===w.run||!this.enabled)return;
  w.done=true;const layer=this.layoutOther;this.layoutOther='';
  this.trace('places: '+w.lines+' lines hidden and no layer said where a character is'+(factsOf(this,w.run).ready?' ('+factsOf(this,w.run).ready+' had said ready)':layer?' ('+layer+')':'')+'; the game shows its text again and is calibrated from its picture');
  this.runFact(w.run,'advice',false);this.runFact(w.run,'noPlaces',true);this.reapplyConfig();
 }
 layoutLine(text){
  const late=this.layoutLate===this.identity;this.layoutLate=null;
  this.lineHidden=this.enabled===true&&!this.preflight&&!late;if(this.lineHidden)this.gameLine=false;
  this.placesDue(text);GpuKnown.line(this);
  const learn=this.layoutFor(),client=this.layoutClient();if(!learn||!client){if(!learn)this.unplacedRun=null;this.layoutHold(!learn&&require('./engine-body.cjs').notYet(this));return;}
  /* what the hide left undone on the line before is no matter of this one: it came while the hide was off, so the game draws it. Only a
     hook that skips the game's own draws may go on skipping (KiriKiri 2 without KAG); there the reader waits until the game was seen drawing */
  if(!this.lineHidden&&this.handedBack&&!this.originalBlank(text)&&!this.skippedAtSource()){this.handedBack=null;this.trace('layout: a line came with the hide off: the game draws it');}
  const before=learn.waits||!!this.layoutResume,placed=learn.line(text,{client,hidden:this.lineHidden,bare:this.cameIndented===true&&!/^\s/.test(text)});
  learn.gameDrew=!this.lineHidden;this.countUnplaced(learn);
  if(learn.pending||learn.held)learn.reading=true;
  /* hookProfile is no choice of the player's: `read` is also what a stream that cannot be written back is given */
  /* the player switched the hide off: the game's lines stay the game's. Where the reader stands beside such a line (placement.learnAside) it does so for
     these too: its copy unpainted on the characters where the layout is known, else at the edge. In its own box the translation left the picture (CLANNAD PSP) */
  const wanted=this.preferences?.hookHide!==false,through=Profiles.get(this.profile,'placement.learnAside',false)===true,kept=!wanted&&through;
  const over=!this.lineHidden&&!late&&!this.handedBack&&(wanted||kept)?learn.over(text,client,through):null;
  this.layoutHold(placed?.hold===true||(before||late)&&wanted||kept,!!over);
  /* 2026-12-24 (LOOPERS: a picture takes 0.6 s there, and to see that a line is not on it took ten seconds; the player clicked on, and twelve
     lines were neither the game's nor the reader's): at any time one whole line is on the screen, so the wait for the picture has an end, where a layer says it left this line out.
     No layer says so: the line may well be the game's own (3days（三天）: both stood there on top of each other), and only the picture tells */
  /* 2026-12-25 (Dark Blue: the engine keeps its characters' pictures, the hide did not reach them, the picture took 1.8 s): where the hide most likely
     does not reach, the picture gets longer; where a picture has shown that it does not, only a picture takes the line over */
  clearTimeout(this.layoutHeldTimer);
  if(placed?.hold===true){const run=this.identity,wait=(ms,last)=>{this.layoutHeldTimer=setTimeout(()=>{if(this.identity!==run||this.layoutLearn!==learn||learn.unreached||!this.leftOut(text))return;if(!last&&learn.doubtful)wait(HELD_KEPT_MS-ms,true);else this.layoutDraw(learn.overdue());},ms);this.layoutHeldTimer.unref?.();};wait(HELD_MS,false);}
  if(placed?.cells||over)this.layoutPlaced(placed?.cells?placed:over,client);
  /* an engine that adds to a page with a message of its own (BGI \x05, 0.4 s later): the hide does not come back on between the two, or the
     game would draw the first half and the second would be on nobody's screen */
  const due=before&&!learn.waits&&!this.lineHidden;clearTimeout(this.layoutResume);this.layoutResume=null;
  if(due&&this.pageAdds===this.identity){const run=this.identity;this.layoutResume=setTimeout(()=>{this.layoutResume=null;if(this.identity===run&&this.layoutLearn===learn)this.layoutSync(true);},PAGE_ADDS_MS);this.layoutResume.unref?.();return;}
  this.layoutSync(before);
 }
 /* a held line is drawn */
 layoutDraw(r){if(!r)return;this.layoutHold(false);const client=this.layoutClient();if(r.place&&client)this.layoutPlaced(r.place,client);}
 /* the window bridge's reading of the line the game drew (native/GameTextMask.cs Calibrate) */
 layoutRows(m){
  const learn=this.layoutLearn;if(!learn||learn.serial!==this.serial)return;
  const before=learn.waits;
  const r=learn.rows(m,{font:Number(this.state?.hookGlyphFont?.size)||0});
  /* the learner gave up (no reading fits): no reading will ever say that the game draws again, so nothing is waited for */
  if(learn.state==='off')this.handedBack=null;
  /* a held line: no text of the game in its place, so it is drawn; else it stays the game's */
  if(r&&'place' in r)this.layoutDraw(r);
  if(r?.kept){learn.gameDrew=true;this.lineHidden=false;this.layoutHold(true);}
  /* the hide goes off first, then the picture is read: is the line the game's again */
  /* the reader may have drawn the held line already (overdue): it steps aside while the game may draw it again */
  if(r?.giveBack){this.layoutHold(true);this.layoutSync(before);learn.reading=true;try{this.layoutRead?.(r.giveBack,true);}catch{}return;}
  /* a line that fits is a line the game is drawing (source.drawnOnly, core/drawn-proof.cjs) */
  if(r?.seen){this.drawnSeen?.(r.seen,'layout');this.gameDrewAgain('picture');}
  if(this.state?.hookGameDraws===true)this.layoutHold(true);
  this.layoutSync(before);
 }
 layoutNotNeeded(layer){if(this.profile?.placement?.calibrateThenHide===true)return;/* cloud test only */
  if(require('./engine-body.cjs').ENGINES.has(layer))this.layoutFound(layer);
  /* layoutFound may have given the game a profile that does not calibrate any more: the learning under way ends all the same, or the line it
     held is drawn a second later over the engine's (Dark Blue: three characters of the line in place of the whole one) */
  const calibrates=this.profile?.placement?.calibrateThenHide===true;if(this.layoutOther||!calibrates&&!this.layoutLearn)return;
  const before=this.layoutLearn?this.layoutLearn.waits:false;clearTimeout(this.layoutHeldTimer);if(calibrates)this.layoutOther=layer;
  /* a line still waiting for its picture: what is reported of the line itself decides from here on; an engine side that only says it is ready reports the
     lines after it, so that line stays the game's unless it was left out */
  if(this.layoutLearn?.held&&(!require('./engine-body.cjs').ENGINES.has(layer)||this.leftOut(this.state?.hookSource)))this.layoutHold(false);
  if(this.layoutLearn){this.trace('layout: the '+layer+' layer reports where this game\'s characters are; not calibrated from the picture');try{this.layoutRead?.(null);}catch{}this.layoutLearn=null;}
  if(before&&this.preferences&&this.windowState)this.configure(this.preferences,this.windowState);
 }
 layoutRecheck(){const learn=this.layoutLearn;if(!learn)return;const before=learn.waits;learn.recheck();this.layoutSync(before);}
 layoutGlyph(m){
  const learn=this.layoutFor();if(!learn)return;const before=learn.waits;
  if(m.state==='cached')learn.cached();
  if(m.state==='watch')learn.glyphs(m);
  if(m.state==='key'&&typeof m.face==='string')learn.fontIs(m.face,m.size);
  this.layoutSync(before);
 }
 deliverSource(text,origin,engine='',nativeLine=0,authority){if(require('./source-gates.cjs').blocks(this,authority,origin,require))return;
  /* #1248 last guard: every path into the reader (native line, page route, history, OCR) carries no rich-text markup */if(typeof text==='string'&&text.includes('<')){const bare=require('./rich-text.cjs').stripRichTextInJapanese(text);if(bare!==text){if(!bare.trim())return;text=bare;}}
  {const spoken=EngineLines.spoken(this,text);if(spoken!==text){if(!spoken.trim())return;text=spoken;}}
  if(!engine&&!nativeLine&&(origin||'live')==='live'){const line=require('./engine-body.cjs').whole(this,text);if(line!==text){/* the engine's own record of its page: drawn, and no row of three is half of it */authority={...authority,drawnBy:'engine'};this.trace('the rest of a message: its whole line chars='+text.length+'->'+line.length);text=line;if(require('./engine-body.cjs').onRow(this,line))this.pageGrown=HookNative.flat(line);/* the same sentence going on: no line skipped to */try{this.originalTextFor(text,authority);}catch{}}}
  /* the words of the line are split while it is still on its way, or waits for its draw: its readings come with its characters (services/reader.cjs readAhead) */
  if((origin||'live')==='live'&&!this.skipKey&&typeof text==='string')this.lineComing?.(text);
  if(require('./drawn-proof.cjs').waits(this,origin,engine,nativeLine,authority)&&this.undrawn(text,origin,authority))return;
  this.drawnProof?.release();this.keepLine();
  if(!engine&&!nativeLine&&(origin||'live')==='live'&&selectedHook(authority)&&
     DrawnPieces.of(this,ENGINE_DRAW)?.stream(text,origin,authority,this.krkrChars?.n>0&&this.krkrChars.pid===this.gamePid()))return;
  if(!engine&&!nativeLine&&origin==='history'&&DrawnPieces.of(this,ENGINE_DRAW)?.history())return;
  const now=this.now(),live=!engine&&!nativeLine&&(origin||'live')==='live',S=this.skipBurst||(this.skipBurst={last:0,held:null,settle:null,cap:null,count:0});
  if(!live||this.stashFlush){if(this.stashFlush)S.last=now;this.emitSource(text,origin,engine,nativeLine,authority);return;}
  if(!authority?.higurashiLine){const last=this.lastOfMerged(text);if(last!==text){this.trace('merged skip text: kept the last line of '+text.length+' chars');text=last;/* 2026-11-19 (素晴らしき日々: 「それか、…とか言ってるヤツだ。」 untranslated) the script translation was looked up for the merged text; the kept line is looked up itself */try{this.originalTextFor(text,authority);}catch{}}}
  const gap=now-S.last;S.last=now;
  /* the rest of a page the engine adds to by itself (addsToPage) is no line skipped to: held, its row on the page was taken for a line nobody read
     and went out alone, and the first half lost its readings and translation (サクラノ詩, a slow machine) */
  const added=!!this.pageGrown&&!S.held&&this.pageGrown===HookNative.flat(text);
  if((added||gap>=SKIP_BURST_GAP_MS)&&!this.skipKey){
   if(S.held||this.state.hookSourcePreview)this.captureBurst?.(false);
   if(S.held)this.trace('skip burst settled; skipped='+S.count+' (normal pace)');
   clearTimeout(S.cap);clearTimeout(S.settle);S.cap=S.settle=S.held=null;S.count=0;
   this.emitSource(text,origin,engine,nativeLine,authority);
   if(this.state.hookSourcePreview)this.notify({hookSourcePreview:false});
   return;
  }
  if(!S.count)this.captureBurst?.(true);
  S.count++;S.held={text,origin,authority,sequence:this.state.hookSequence};
  if(!S.cap){
   this.trace('skip burst: holding lines until the game stops');
   const serial=this.serial;
   S.cap=setTimeout(()=>{S.cap=null;if(serial===this.serial)this.flushSkipBurst(S,true);},SKIP_BURST_MAX_HOLD_MS);
   S.cap.unref?.();
  }
  if(!this.skipKey)this.settleSkipBurst(S);
 }
 settleSkipBurst(S){
  clearTimeout(S.settle);
  const serial=this.serial;
  S.settle=setTimeout(()=>{S.settle=null;if(serial===this.serial)this.flushSkipBurst(S,false);},SKIP_BURST_SETTLE_MS);
  S.settle.unref?.();
 }
 flushSkipBurst(S,preview){
  if(!preview)this.captureBurst?.(false);
  if(!preview){clearTimeout(S.cap);S.cap=null;}
  const held=S.held,count=S.count;
  S.held=null;S.count=0;
  if(held&&held.sequence===this.state.hookSequence){
   this.trace('skip burst settled; skipped='+(count-1)+(preview?' (preview)':''));
   this.emitSource(held.text,held.origin,'',0,held.authority,preview);this.burstSequence=this.state.hookSequence;/* may be several skipped lines in one (core/engine-body.cjs unsaid) */
  }
  /* the line may have been shown already as the preview */
  if(!preview&&(held||this.state.hookSourcePreview)&&this.emptiedAt>=S.last)this.choiceAfterPage();
  if(!preview&&this.state.hookSourcePreview)this.notify({hookSourcePreview:false});
 }
 /* E270 (user, ATRI: one line was often typed out twice): games re-send the shown line when the voice ends or the
    window repaints, seconds later (after a long voice) and sometimes with different line breaks. The same line (ignoring
    white space) right after itself is ignored until another line comes; very short lines such as …… keep the old
    650 ms so a script that repeats them still advances. */
 /* The other written form of the last line (kanji / its reading). The next line can look like that too, so the text alone does not
    decide (2026-12-23): a reading the line itself came with, a form already taken for this line (the box drawn again when the voice
    ends), or a form drawn within 650 ms of the line's last drawing, sooner than anyone turns a page */
 readingOfLast(key){
  const last=String(this.lastSource||''),D=this.lastDrawn;if(!last)return false;
  if(D?.forms.has(key)||LineOnce.readingOf(last,key,this.sourceRuby?.get(last)))return true;
  return key.length>=6&&this.now()-(D?.at??this.lastSourceAt??0)<=650&&LineOnce.variant(key,last,(base,reading)=>this.wordReads(base,reading));
 }
 /* 2026-12-31 「それじゃあ俺は東京に行くよ。」, the box drawn again at the end of its voice, 「それじゃあ俺はそこに行くよ。」 at once (autoplay): the second was the
    first one's reading. The dictionary knows how a word is read; what it does not know (a name, one kanji of a verb, a reading in katakana,
    which is the author's own) stays undecided */
 wordReads(base,reading){
  if([...base].length<2||!/^[ぁ-ゖー]+$/.test(reading))return true;
  const same=s=>require('./furigana.js').kana(s).replace(/ぢ/g,'じ').replace(/づ/g,'ず'),known=this.wordReadings(base);
  return !known?.length||known.some(r=>same(r).startsWith(same(reading)));
 }
 wordReadings(word){return require('./jmdict-index.cjs').open()?.readings.get(word);}
 /* 2026-12-25 (KiriKiri, cloud run: the line before last said again, or a save of it loaded, stayed away): the text can come a moment before its boxes. Once those say that the
    message box turned to it, a line that waits in case of a LOG, or was taken for its page drawn again, is read */
 linePlaced(){
  require('./page-line.cjs').placed(this);
  /* text that came before the engine had said where it stands: it is in the message window after all */
  const beside=this.besideWindow;if(beside&&this.now()-beside.at<300&&!require('./engine-body.cjs').offPage(this,beside.m.sourceName,beside.m.text)){this.besideWindow=null;this.source(beside.m,beside.name);}
  this.nativeLog?.held?.turned?.();this.nativeLog?.glued?.();
  const again=this.redrawn;if(!again||this.pageTurnedTo?.(again[0])!==true)return;
  this.redrawn=null;if(this.redrawnLearned&&this.pageText)this.pageText.paging=false;this.trace('page text: the message box turned to it, read '+JSON.stringify(String(again[0]).slice(0,40)));this.emitSource(...again);
 }
 /* the last line was drawn again and not shown again */
 noteRedraw(text){
  const key=LineOnce.key(text),D=this.lastDrawn;if(!key||!D)return;
  if(key!==LineOnce.key(this.lastSource)){if(!this.readingOfLast(key))return;D.forms.add(key);}
  D.at=this.now();
 }
 sameAsLast(text){const k=s=>String(s||'').replace(/\s+/g,''),key=k(text);if(!key)return false;if(key!==k(this.lastSource))return this.readingOfLast(key);const age=this.now()-(this.lastSourceAt||0);/* E408: the same line from another stream (two hooks on one line) within 2.5 s is the same line; from the same stream a short line is a real repeat after 650 ms */return key.length>=6||age<650||!!this.sourceStream&&!!this.lastSourceStream&&this.sourceStream!==this.lastSourceStream&&age<2500;}
 /* E530 (DDLC Plus: the boot prompt "Press HELP key..." stayed in the reader on the main menu): the game left the dialogue
    screen when the stream that sent the shown line has been silent for 12 s while other streams changed to three or more
    different short labels (menu buttons, titles). Clock/number-only samples and prose do not count, so a player reading
    slowly or a ticking UI never clears a real line. The reader is cleared with an empty line; the next real line shows as usual. */
 leaveCheck(){try{const now=this.now(),threads=this.state?.hookThreads||[],L=this.leave||(this.leave={samples:new Map(),labels:new Set(),since:0});
  if(L.since!==this.lastSourceAt){L.since=this.lastSourceAt;L.labels.clear();}
  const selected=threads.find(t=>t.selected)?.id||'';
  for(const t of threads){const sample=String(t.sample||'').trim(),old=L.samples.get(t.id);L.samples.set(t.id,sample);if(t.id===selected||!sample||old===sample)continue;
   for(const row of sample.split(/\n+/)){const x=row.trim();if(HookNative.leaveLabel(x)&&!(this.lastSource&&String(this.lastSource).includes(x)))L.labels.add(x);}}
  if(L.samples.size>300)L.samples.clear();
  /* 2026-11-19 16:57 (user: back from another window the current line was gone until the next one; hook log: "left dialogue screen: stream silent 111s" with three tooltips the pointer crossed on the way back). This verdict is an inference like any screen probe: nothing counts and nothing is decided while the reader's context is frozen (not in front, menu open, settling after the return), and what was collected until then is dropped */if(this.contextFrozen?.()===true){L.labels.clear();return false;}
  /* 2026-12-17 (QQ group, ダンガンロンパ: the hidden original came back while the player was still reading the line; hidden-desktop run: "left dialogue screen: stream silent 13s, labels=["<CLT 4>その巨大な学園は、","<CLT>","dr1_data.wad"]"). Every WideCharToMultiByte call site of this game is a stream, so file names and pieces of the shown line pass for menu labels. Its draw adapter reports the page the game still shows: that is a fact, nothing is inferred while it holds */if(this.profile?.engine==='spikechunsoft'&&require('./spike-draw.cjs').shown(this)){L.labels.clear();return false;}
  /* 2026-12-23 (レイジングループ, learning mode: the line went after 12 s; "stream silent 12s, labels=["チュートリアル","デバッグ実行",...]",
     menu strings the game's other TextMeshes carry). KEMCO's message component reports the page it shows every 100 ms
     (core/unity-kemco-source.cjs), and says it is gone while the game's menu lies over it: 12 s in the menu took the line for good.
     While the component speaks, nothing is inferred. The same for a Unity text component the hook follows (core/engine-lines.cjs) 
     2026-12-25 (KAG3 options page 「どちらへ行こうか。」: question and options went after 12 s of reading them; the "labels" were pieces of the
     options themselves, を見 / 行く / を見に行). The same day NScripter: 13 s on one line,
     and the font names and paths of its code page calls passed for labels. An engine that reports its page's clear has not reported this one */if(EngineLines.standing(this)||this.textPath?.kemco?.speaks===true||this.lineStands()){L.labels.clear();return false;}
  /* 2026-12-26 (YU-RIS in the cloud: back from the game's own log the line was gone until the next one, whenever the look at the log ended 12 s
     after the line had come). The names and rows of the log pass for menu labels, and the engine says that its log is up: the line waits under
     it. The silence is counted from the moment the log was closed */const log=this.engineLog;if(log?.open){L.labels.clear();return false;}const quietSince=Math.max(this.lastSourceAt||0,log?.closedAt||0);
  if(!this.lastSource||!this.lastSourceAt||now-quietSince<12000||L.labels.size<3)return false;/* 2026-11-13 (Summer Pockets: the choice screen is silent too, its menu labels changed): a choice screen OCR still finds is not leaving */if(this.choice?.active)return false;
  this.trace('left dialogue screen: stream silent '+Math.round((now-this.lastSourceAt)/1000)+'s, labels='+JSON.stringify([...L.labels].slice(0,5)));
  /* the reader is empty now, so the line drawn again after it is not "the current line again" (2026-12-25, Wolf RPG: the save menu closed over a line
     and the line stood there without its translation for good) */
  this.pageText?.reset();
  this.lastSource='';this.lastSourceAt=0;this.sentencePieces?.reset();L.labels.clear();this.clearChoices('left dialogue screen');
  this.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'leave',hookSequence:(this.state.hookSequence||0)+1,hookMessage:'游戏离开对话界面，已清空阅读器'});return true;}catch{return false;}}
 /* a menu/title label: letters, at most 24 chars or 4 words, no sentence end. 2026-12-26 (うみねこのなく頃に（海猫鸣泣之时）: 13 s on one line, or the
    game's menu opened and closed over it, and the line was gone; labels=["ＭＳ ゴシック","ＭＳ ゴシックＭＳ ゴシック","arc.nsa"]): the font a program
    sets up and the files it reads go through the code page calls beside its text. Nobody sees them on a menu */
 static leaveLabel(x){const S=require('./text-sanity.cjs');return !!x&&!S.fontNames(x)&&!S.fileNames(x)&&!S.resourceName(x)&&!/^\S+\.[A-Za-z][A-Za-z0-9]{1,3}$/.test(x)&&x.length<=24&&x.split(/\s+/).length<=4&&/[\p{L}]{2,}/u.test(x)&&!/[。．.!?！？…」』"”]\s*$/.test(x);}
 /* 2026-11-19 (rig2 千恋＊万花 bound after the game was already on its title: its TextRender renderers existed before MeguLit's
    script wrapped the class, so no line reported its character boxes and the reader stayed in its own box at the left edge;
    the same since v1.4.16). A game on the TextRender plugin that MeguLit did not start itself and whose dialogue stream gives
    three lines without one character record is told once how to get them. Hiding is left as it is: the game's text stays
    hidden by the other layers, only the place is missing (stepping back would show it under the reader's text). */
 positionsCheck(){const pid=this.gamePid();if(!pid||this.trSeen!==pid||this.launchedPid===pid)return;const P=this.posCheck&&this.posCheck.pid===pid?this.posCheck:(this.posCheck={pid,lines:0,said:false});
  if(P.said||(this.krkrChars?.pid===pid&&this.krkrChars.n>0))return;if(!/krkr|kirikiri|textrender/i.test(String(this.dialogueHook||'')))return;
  if(++P.lines<3)return;P.said=true;this.trace('positions: no character records from the TextRender game after '+P.lines+' lines (started before MeguLit)');
  this.notify({hookNotice:'这款游戏要从 MeguLit 的库启动（或重启游戏）后，文字位置和隐藏才完整',hookNoticeAt:this.now()});}
 /* 2026-11-21 (ファタモルガーナの館: its hook text garbled by the text effects or dropped while the game drew the line hidden): a line the game drew
    hidden that no source line carried within 450 ms is delivered as a source line itself (origin 'placement'), so it is read, given furigana and
    translated like any other; the recent sources are kept for the comparison */
 placedHidden(raw,info){const text=String(raw||'').replace(/\u001f/g,'\n').replace(/\n/g,''),f=HookNative.flat(text);if(!f||f.length<2)return;const covered=g=>(this.recentSources||[]).some(s=>s.includes(g)||g.includes(s)),seen=()=>covered(f);if(seen()){if(Array.isArray(info?.rects)&&info.rects.length)this.lastDialogRects=info.rects;return;}/* 2026-12-22 source.textPath: the page is the line and gives it once typed out; its typewriter's halves are no lines of their own */if(require('./rpgm-source.cjs').owns(this,this.textPath))return;if((this.placedWait||(this.placedWait=new Map())).has(f))return;
  {const held=this.takePageHeld?.(f);if(held){this.deliverSource(held.text,held.origin,'',0,held.authority);return;}}
  const serial=this.serial,t=setTimeout(()=>{this.placedWait.delete(f);if(serial!==this.serial||seen())return;const B=this.hiddenBatch||(this.hiddenBatch={items:[],timer:null});B.items.push({text,rects:info?.rects||null,drawn:String(info?.id||'').startsWith('krkr:'),gone:info?.gone});clearTimeout(B.timer);B.timer=setTimeout(()=>{/* 2026-12-25 (TyranoScript, a line typed for 1.6 s whose source came 0.27 s after the last character): the source can come while the batch waits; what it carried is not delivered again, cut short. 2026-12-25 (Dark Blue, skipped up to its options): a line the game has cleared again by now is not the page either, it was read out over the options */const items=B.items.splice(0).filter(i=>i.gone?.()!==true&&!covered(HookNative.flat(i.text)));if(serial!==this.serial||!items.length)return;const boxed=items.filter(i=>Array.isArray(i.rects)&&i.rects.length);if(items.length>=2&&boxed.length===items.length&&items.every(i=>!HookNative.interleaved?.(i.text,Profiles.get(this.profile,'choice.contentInterleave',false)===true))&&HookNative.choiceShape(items,this.lastDialogRects)){this.trace('placement lines without a source line, taken as '+items.length+' options');try{this.onHiddenChoices?.(items);}catch{}return;}for(const i of items){if(Array.isArray(i.rects)&&i.rects.length)this.lastDialogRects=i.rects;this.trace('placement line without a source line, delivered from the placement chars='+HookNative.flat(i.text).length);/* r34: 4 of the 8 misses were script lines delivered from the placement, which never went through the pairing (no patch-text); they do now */try{this.originalTextFor(i.text);}catch{}this.deliverSource(i.text,'placement','',0,i.drawn&&DrawnPieces.of(this,ENGINE_DRAW)?ENGINE_DRAW:undefined);}},200);B.timer.unref?.();},450);t.unref?.();this.placedWait.set(f,t);if(this.placedWait.size>16){const k=this.placedWait.keys().next().value;clearTimeout(this.placedWait.get(k));this.placedWait.delete(k);}}
 /* what the bridge sent is handled in one turn of the event loop for as long as more of it waits. Past BEHIND_MS no frame has been painted since the turn began: behind */
 keepsUp(){if(!this.turnAt){this.turnAt=performance.now();setImmediate(()=>{this.turnAt=0;this.behind=false;});}this.behind=performance.now()-this.turnAt>BEHIND_MS;}
 giveWay(ms){this.send({type:'engineGiveWay',ms:Math.max(0,Math.min(10000,Number(ms)||3000))});}
 setScriptModel(scripts){
  if(this.state?.hookScriptReading)this.notify({hookScriptReading:false,hookScriptFields:null});
  if(this.semanticPartialLabels||this.choiceScriptItems)this.clearChoices('script menu model changed');
  const model=scripts?new (require('./script-line-sync.cjs').ScriptLineSync)(scripts.scripts||scripts):null;
  // A game may supply menu strings without supplying a script that can identify dialogue.
  this.menuTranslations=model?.officialById.size&&!model.hasScriptLines?model:null;
  this.scriptSync=this.menuTranslations?null:model;
 }
 semanticTranslation(text,choice=false,selectedBody=false){
  if(!this.scriptSync)return !this.semanticPending;
  const {accepts,isBody}=require('./script-line-sync.cjs');
  const row=this.scriptSync.find(text,selectedBody)?.row;
  if(!isBody(row)&&this.semanticPartialLabels?.has(HookNative.flat(text)))return false;
  return accepts(row,choice,selectedBody);
 }
 showScriptOptions(labels){
  const panel=this.scriptSync.readingPanel(labels);
  if(panel)this.requestChoices(0,false,null,panel);
 }
 /* a line known only from the engine's own layout record */
 deliverBody(line){try{this.originalTextFor(line);}catch{}this.deliverSource(line,'placement','',0,PAGE_BODY);}
 /* 2026-12-31 (吉原彼岸花（吉原彼岸花）, KiriKiri): the picked stream said only the first character of each sentence, 「じ」 of 「じっとしていても…」, 0.2 s after
    the engine had drawn it whole. That one character took the sentence's place and was translated. -> the sentence on the screen when this text is
    only its beginning, '' otherwise. A click since then may have brought a new sentence that begins alike.
    With 隐藏游戏原文 off the same stream gave the sentence with a pair of equal characters made one and one character twice (「もたれかった凛は、廓廓の」 for
    「もたれかかった凛は、廓の」), 1.7 s after the right one: a text that differs from the drawn one in such repeats alone is that sentence too */
 drawnBeyond(text){
  const d=this.advDrawn,part=HookNative.flat(text);if(!d||!part||(this.advanceTimes||[]).some(t=>t>d.at))return '';
  const whole=HookNative.flat(d.text),once=s=>s.replace(/(.)\1+/gu,'$1');
  return whole.length>part.length&&whole.startsWith(part)||whole!==part&&once(whole)===once(part)?d.text:'';
 }
 emitSource(text,origin,engine='',nativeLine=0,authority,preview=false){
  if(!engine&&!nativeLine&&!preview&&(origin||'live')==='live'&&authority!==ENGINE_DRAW){
   const drawn=this.drawnBeyond(text);
   if(drawn){if(HookNative.flat(this.lastSource)===HookNative.flat(drawn))return;text=this.originalTextFor(drawn);}
  }
  if(require('./page-line.cjs').waits(this,[text,origin,engine,nativeLine,authority,preview]))return;
  if(!preview&&(origin||'live')==='live')GlyphLook.turn(this,text);
  if(!engine&&!nativeLine&&!preview&&(origin||'live')==='live')for(const line of require('./engine-body.cjs').before(this,text))this.deliverBody(line);
  if(require('./source-gates.cjs').blocks(this,authority,origin,require))return;
  if(engine!=='nitroplus'&&this.nitroplusOwnsText||engine!=='n2system'&&this.n2systemOwnsText)return;
  if(engine!=='alicesoft'&&this.aliceOwnsText)return;
  /* a line the engine left undrawn is on no side of the screen until it is delivered: it does not wait for the script to be read */
  if(this.semanticPending&&!require('./engine-body.cjs').standing(this)){this.semanticHeld=[text,origin,engine,nativeLine,authority,preview];return;}
  const selected=selectedHook(authority);
  const reading=this.scriptSync&&this.profile?.source?.scriptReading===true;
  // Check after any pending model has loaded. A debate setter identifies
  // the displayed words but cannot advance the cursor on a repeated line.
  const sideBody=origin==='naninovel-ui';
  const marker=sideBody&&require('./profiles/engines/naninovel.cjs').debateMarker(authority,text,this.scriptSync);
  const unidentified=!!marker;
  const packet=this.scriptSync&&(reading||selected)&&!unidentified?this.scriptSync.readingPacket(text,!reading):null;
  if(packet){
   if(!packet.source){
    if(packet.panel)this.requestChoices(0,false,null,packet.panel);
    else if(packet.labels.length)this.showScriptOptions(packet.labels);
    this.notify({hookObservationKind:packet.labels.length?'choice':'speaker-name'});
    return;
   }
   text=packet.source;
  }
  const named=packet?.named;
  let row=unidentified?{kind:'dialogue',text,colors:spansForLine(authority.colorSource,text)}
   :this.scriptSync?.observe(text,selected,named,packet?.conflict);
  /* 2026-12-22 a page that reads its own line (source.textPath) shows a message kept over a click wait whole: the script's rows on both sides, joined (ScriptLineSync.continued) */
  const pageLine=(origin==='web'||origin==='rpgm')&&require('./rpgm-source.cjs').owns(this,this.textPath);
  if(!row&&!unidentified&&(origin==='web'||origin==='rpgm'))row=this.scriptSync?.continued(text)||row;
  /* 2026-12-24 (MAMIYA: back from the log or the settings, the sentence stayed the game's own): what such a page has in its message is the
     dialogue, whether or not the script holds it as one row or the cursor is past it */
  if(pageLine&&row&&!require('./script-line-sync.cjs').isBody(row))row=undefined;
  if(this.scriptSync){
   const {accepts,isBody}=require('./script-line-sync.cjs');
   const observedOption=!pageLine&&!isBody(row)&&this.semanticPartialLabels?.has(HookNative.flat(text));
   if(reading&&row?.kind==='choice')this.showScriptOptions([text]);
   if(observedOption||!accepts(row,false,selected||pageLine||drawnBody(this.profile,authority))){
    this.notify({hookObservationKind:row?.kind||(observedOption?'choice':'unknown')});return;
   }
   if(row)text=row.text;
   /* the side copy that holds the options can come before the line itself (a skip burst): looked at again once this line is shown */
   const aux=this.lastAuxText;if(!unidentified&&isBody(row)&&aux&&this.now()-aux.at<3000){const t=setTimeout(()=>this.scriptOptionsAfterLine(aux.text),0);t.unref?.();}
  }
  {const f=HookNative.flat(text);if(f){(this.recentSources||(this.recentSources=[])).push(f);if(this.recentSources.length>24)this.recentSources.shift();this.takePageHeld(f);}}this.positionsCheck?.();
  if(!sideBody)try{this.textPath?.want(origin==='ocr'&&this.textPath.legacyDialogue?'':text)?.catch?.(()=>{});/* the page path has reported the reason */}catch{}
  const scriptStep=authority===SCRIPT_PAGE_ROW,higurashi=authority?.higurashiLine;
  const authored=engine==='nitroplus'&&!!nativeLine||!!row||!!higurashi||scriptStep||this.filterHookRedraws()&&this.pageScriptParts(text).length===1;
  /* E501 every source path (native line, merged batch, skip burst) meets the same frame-dump filter as the aux entries */
  if(!authored){
   if(require('./language-tracks.cjs').stuttered(text)){this.trace('drop typewriter/redraw frame '+JSON.stringify(String(text).slice(0,40)));return;}
  /* last guard before the reader: every path (native line, merged batch, skip burst) draws a sentence once and no stage note */
  /* 2026-11-19 names glued while skipping (謎の男謎の男…美亜美亜) are the last name */{const nm=LineOnce.nameStack(text);if(nm){this.speaker={text:nm,at:this.now()};this.noteSpeaker(nm);this.trace('name stack kept last name '+JSON.stringify(nm));return;}}
  {const bare=LineOnce.stripStageNotes(text,this.captionOptions());if(bare!==text){if(!bare.trim()){this.trace('drop stage note '+JSON.stringify(String(text).slice(0,40)));return;}text=bare;}const once=LineOnce.collapse(text);if(once.collapsed){this.trace('emit repeat collapsed chars='+text.length+'->'+once.text.length);text=once.text;}}
  }
  // The log may close by redrawing the same line. Compare the displayed body
  // before PageText.take drops the redraw, keeping the original for pagination.
  if(authority?.sourceName&&authority.sourceName===this.pastScreen?.resumeSource&&origin!=='history'){
   this.pastScreenAux(row?text:splitSpeaker(text,this.knownSpeakers).text);
  }
  /* 2026-11-20 core/page-text.cjs: the page drawn again is nothing new; the page plus a new part is the new part */
  if(origin!=='ocr'&&engine!=='nitroplus'&&require('./saya-page-ocr.cjs').legacyExe(this.target?.name)){
   if(/^(?:MS\s*P?ゴシック)+$/iu.test(String(text).normalize('NFKC').replace(/\s/g,'')))return;
   if(this.originalText?.sayaPageLine){
    const exact=this.originalText.sayaPageLine(text,true);
    if(!exact)return;
    text=exact;
    if(this.windowState?.bound&&!this.originalReplaced())engine='saya-script-read';
   }
  }
  const paged=!higurashi&&!row&&!sideBody&&!nativeLine&&!scriptStep&&!this.flowPage&&!['saya-page-ocr','saya-script-read'].includes(engine)&&
   /* the engine said that this piece goes on the page of the last one: the page so far is the line, not only its new part */!(this.pageGrown&&this.pageGrown===HookNative.flat(text));
  if(paged){
   const P=this.pageText||(this.pageText=new PageText());
   // An engine can declare a text page without waiting for resends.
   P.declared=Profiles.get(this.profile,'page.textPages',null)===true;
   if(!authored){
    const advance=EngineLines.own(authority)||require('./engine-body.cjs').putBack(this,text)?()=>true:!preview&&this.profile?.page?.recoverScriptAdvance===true?()=>this.confirmedScriptAdvance(text,origin,authority):null;
    let r=P.take(text,this.now(),()=>!!advance?.()||!!require('./engine-body.cjs').current(this,text)||this.pageTurnedTo?.(text)===true,()=>this.turnedBox(text),()=>this.linePlacesTold?.()===true||require('./engine-body.cjs').tellsNew(this.profile));
    /* the engine's line comes back while the reader stands empty (cleared as a left screen while the game's menu lay over it): shown again */
    /* an emulated game's text function was called with it: the box shows it now (CLANNAD PSP, L goes one sentence back) */
    if(r.earlier&&this.guestLineStands)r={text};
    this.redrawn=r.earlier?[text,origin,engine,nativeLine,authority,preview]:null;this.redrawnLearned=r.learned===true;/* until another line comes */
    if(r.drop&&!(EngineLines.own(authority)&&!this.lastSource)){this.noteRedraw(text);this.trace('page text: '+r.drop+' '+JSON.stringify(String(text).slice(0,40)));return;}
    if(r.page){this.trace('page text: new part after '+r.page+' shown lines');text=r.text;}
   }
  }
  this.redrawn=null;
  let packetRuby;
  const stream=authority?.sourceName,layer=stream&&Profiles.loadEngine(this.profile?.engine);
  /* 2026-12-23 (YU-RIS, a script without a name command: 「？？？「おはよう」」) the script's row is the hook's text with the name still in
     front of it: the engine draws only what follows, so the reader's line is that too */
  if(row&&!row.speaker&&require('./script-line-sync.cjs').isBody(row)){
   const sp=layer?.splitSpeaker?.(text,stream);
   if(sp?.name&&sp.text.trim()){this.noteSpeaker(sp.name);row={...row,speaker:sp.name,text:sp.text};text=sp.text;}
  }
  if(!row){
   /* a name the game has just drawn on its own, in front of its quoted line: 男子学生１「お、いいところに！」 */
   /* 2026-12-26 (a BGI game nobody calibrated, cloud run: 「これが──」 on a page of its own, seen only by the game's drawing call): the line the
      engine has on the page was taken for the name in front of the next one, twice, and the reader kept the line before */
   const own=origin==='placement'&&require('./engine-body.cjs').stands(this,text);
   if(own)this.auxNames=(this.auxNames||[]).filter(x=>x.text!==text.trim());
   const drawn=this.auxNameBefore(this.now())?.text;
   const sp=layer?.splitSpeaker?.(text,stream)||splitSpeaker(text,{has:n=>n===drawn||!!this.knownSpeakers?.has(n)});
   if(sp.name&&!(own&&!sp.text.trim())){
    this.speaker={text:sp.name,at:this.now()};this.noteSpeaker(sp.name);
    if(!sp.text.trim()){this.trace('speaker name split from the text flow');return;}
    packetRuby=this.sourceRuby?.get(text);
    text=sp.text;
   }
  }
  const flowed=!engine&&!nativeLine&&this.flowPage;if(flowed)engine='nvl';
  const nextSpeaker=(named||packet?.conflict) && row.text===this.state.hookSource && row.id!==this.state.hookScriptId && row.speaker!==this.state.hookSpeaker;
  const wasUnidentified=this.state.hookSourceOrigin==='naninovel-ui'&&
   require('./profiles/engines/naninovel.cjs').unidentifiedDebate(this.state,this.state.hookSource);
  const takesOverSayaPage=this.state.hookSourceEngine==='saya-page-ocr'&&origin!=='ocr'&&origin!=='history';
  if((origin==='history'&&this.state.receivedText)||(!higurashi&&!nativeLine&&!scriptStep&&!takesOverSayaPage&&!nextSpeaker&&unidentified===wasUnidentified&&this.sameAsLast(text)&&!(this.profile?.placement?.scriptLayout && row?.id && row.id!==this.state.hookScriptId)&&this.state.hookActive&&this.state.receivedText&&!this.state.hookRecovering)){
   if(packet?.labels.length&&origin!=='history')this.showScriptOptions(packet.labels);
   if(origin!=='history')this.noteRedraw(text);
   this.trace('source duplicate ignored chars='+text.length);return;
  }
  // E247 (user: a game settings screen looped its prompts into the text bar): when lines already shown in the last
  // 8 s keep coming back (two or more repeats), the stream is cycling menu/system text; drop it until an unseen line.
  if(!higurashi&&!row&&!nativeLine&&!scriptStep&&(origin||'live')==='live'){const now=this.now(),L=this.loopGuard||(this.loopGuard={seen:[],repeats:[],looping:false});L.seen=L.seen.filter(x=>now-x.at<8000);L.repeats=L.repeats.filter(t=>now-t<8000);
   if(L.seen.some(x=>x.text===text)){L.repeats.push(now);if(L.looping||L.repeats.length>=2){if(!L.looping)this.trace('menu loop detected; repeating lines ignored');L.looping=true;return;}}
   else{if(L.looping)this.trace('menu loop ended');L.looping=false;L.repeats=[];}
   L.seen.push({text,at:now});if(L.seen.length>12)L.seen.shift();}
  /* 2026-11-20 core/page-text.cjs: the rest of a sentence that the last line left open with a comma is shown with it, as one sentence */
  const part=text;
  let continues=row?.continuesFrom && row.continuesFrom===this.state.hookScriptId ? this.lastSource.length : authority?.continues&&text.startsWith(this.lastSource) ? this.lastSource.length : 0;
  /* not when the engine named a new speaker after the last line, nor for an engine whose box holds one sentence (page.textPages false: the box was cleared, the earlier half is gone from the game too), nor when the engine turned the page since (core/engine-body.cjs) */if(paged&&Profiles.get(this.profile,'page.textPages',true)!==false&&!this.filterHookRedraws()&&!(this.speaker&&this.speaker.at>(this.lastSourceAt||0))&&!require('./engine-body.cjs').turned(this,this.lastSource)){const c=this.pageText.continuation(text,this.now());if(c){this.trace('sentence continues the shown line ('+c.continues+' chars before)');text=c.text;continues=c.continues;}}
  if(require('./engine-body.cjs').grown(this,text)&&!continues)continues=this.lastSource.length;
  if(higurashi){
   const before=HookNative.flat(this.lastSource),next=HookNative.flat(text);
   if(higurashi.previous&&before&&HookNative.flat(higurashi.previous).startsWith(before)&&next.startsWith(before)&&next.length>before.length)continues=[...before].length;
   if(!continues)this.emit({type:'hookPage',engine:'text',line:(this.state.hookSequence||0)+1,same:higurashi.samePage&&this.lastSourceStream===this.sourceStream,at:this.now()});
   this.speaker=higurashi.speaker?{text:higurashi.speaker,at:this.now()}:null;
  }
  const gameRead=selected&&(origin||'live')==='live'&&typeof authority.hookSourceRead==='boolean'?authority.hookSourceRead:null;
  const fields=require('./script-line-sync.cjs').scriptFields(row,gameRead,named?null:this.scriptSync);
  if(unidentified)fields[marker]=text;
  const matched=reading&&fields?.text===text;
  let speaker=matched ? (fields.speaker==='unknown'?'':fields.speaker) : row?.speaker||'';
  if(this.scriptSync&&!row&&!preview)this.scriptSync.partialAnchor=null;
  if(!sideBody){
   this.beforeDialogue?.({hookSequence:(this.state.hookSequence||0)+1,hookSource:text,hookSourceOrigin:origin,hookSourceContinues:continues});
   if(!row){
    this.learnBareName(text);
    const recent=this.speaker&&this.now()-this.speaker.at<2500?this.speaker:null;
    // A plate can still show the previous speaker. Prefer a name stream, then the matched script.
    speaker=recent&&!recent.ocr?recent.text:this.scriptSpeaker(text)||recent?.text||'';
   }
   this.speaker=null;
   (this.choice||(this.choice=this.newChoiceCapture())).noteDialogue(text,speaker);
   // Panel events can arrive before the buffered dialogue that precedes the buttons.
   /* an engine that places its options says itself when they leave the screen (engineOptions, AliceSoft's observer): the sentence before
      them may be told after them */
   if(!this.naninovelOptions&&!this.engineOptions&&!this.aliceNow?.choices&&text.replace(/\s+/g,'')!==String(this.lastSource||'').replace(/\s+/g,''))this.clearChoices('new dialogue line',400,text);
  }
  const speakerColors=this.profile?.source?.speakerColors===true;
  let spans=row?(row.colors||[]):spansForLine(authority?.colorSource,text);
  if(speakerColors&&speaker&&!spans.length)spans=this.originalText?.colorSpansFor?.(text,speaker)||[];
  // A printer can send just the rest of an open sentence. Its ranges start at the join.
  if(!row&&authority?.inlineColorSource&&this.lastSource&&text.startsWith(this.lastSource)){
   const offset=this.lastSource.length,tail=text.slice(offset);
   if(tail&&HookNative.flat(tail)===HookNative.flat(authority.text)){
    const added=spansForLine(authority.colorSource,tail);
    spans=[...(this.state.hookSourceColors||[]),...added.map(s=>({...s,start:s.start+offset,end:s.end+offset}))];
   }
  }
  const readState=gameRead!==null?{hookSourceRead:gameRead,hookSourceReadOrigin:'engine'}:
   typeof this.state.hookSourceRead==='boolean'?{hookSourceRead:null,hookSourceReadOrigin:''}:{};
  const readInk=gameRead===true&&/^#[\da-f]{6}$/i.test(authority.hookReadColor||'')?authority.hookReadColor:'';
  const matchedWindow=authority?.[MATCHED_WINDOW];
  const sourceLayout=(this.profile?.placement?.scriptLayout?(row?.layout??(matchedWindow?.text===text?matchedWindow.layout:null)):null)??(this.profile?.placement?.engineBody?this.engineBodyLayout(text):null);
  // A prefix on unclassified live text can key a colour. It cannot
  // establish a name plate or shorten the clickable sentence.
  const colorSpeaker=!speaker&&!authored&&(origin||'live')==='live'?require('../web/reader/modules/speaker-colors.js').nameIn(text):'';
  if(!preview&&origin!=='history'&&origin!=='ocr'){
   this.attempt=0;
   if(this.state.hookRecovering&&!this.streamProbe){this.recoveryUntil=0;this.notify({hookReselectState:'recovered'});}
  }
  if(!preview)require('./page-line.cjs').read(this,[text,origin,engine,nativeLine,authority]);
  this.lastSource=text;this.lastSourceAt=this.now();this.lastDrawn={at:this.lastSourceAt,forms:new Set()};/* YU-RIS draws that came before their line (core/yuris-draw.cjs) */if(this.yurisBody)queueMicrotask(()=>require('./yuris-draw.cjs').source(this));/* #468 the lines the game's own text gave (never an OCR line): an OCR reading of the same page is refused (ocrLineRefused) */if(origin!=='ocr'){const R=this.hookRecent||(this.hookRecent=[]);R.push({key:HookNative.flat(text),at:this.now()});if(R.length>24)R.shift();}if(!sideBody){this.notePastLine(text,origin);if(origin!=='ocr')EngineLines.note(this,text);}this.palFlush?.();this.lastSourceStream=this.sourceStream||'';this.trace('source chars='+text.length+' sequence='+((this.state.hookSequence||0)+1));this.textEffectsLine(text,this.fxNext===true||origin==='placement');if(paged){/* the reader keeps the page's earlier lines above this one while the page stays (web hook-reader.js); never for an engine that declares its text box holds one sentence (page.textPages false; 2026-11-29 Ciel: the scene buffer sent again made the page rules stack six lines) */if(!continues&&this.pageText.pages&&Profiles.get(this.profile,'page.textPages',true)!==false){const same=this.pageText.samePage(this.now());this.pageSaidSame=same;this.emit({type:'hookPage',engine:'text',line:(this.state.hookSequence||0)+1,same,at:this.now()});}this.pageText.shown(part,text,this.now());}
  /* a line that is not the page text's own took the place of the last one: nothing goes on from that one any more */
  else if(!sideBody&&this.pageText)this.pageText.display='';
  this.notify({...(this.lineUnreadable?(this.lineUnreadable=false,{hookLineUnreadable:false}):{}),hookActive:true,...(origin==='ocr'||engine==='saya-page-ocr'?{}:{processAttached:true,streamSelected:true,hookRecovering:false}),hookSource:text,hookSourceLayout:sourceLayout,
   ...(colorSpeaker&&{hookColorSpeaker:colorSpeaker}),
   ...(this.scriptSync||this.state.hookScriptFields?{hookScriptFields:fields}:{}),
   ...(matched||this.state.hookScriptReading?{hookScriptReading:!!matched}:{}),
   ...readState,...(spans.length||this.state.hookSourceColors?.length?{hookSourceColors:spans}:{}),...(preview||this.state.hookSourcePreview?{hookSourcePreview:preview}:{}),hookSpeaker:speaker,...(speakerColors||this.state.hookUseSpeakerColors?{hookUseSpeakerColors:speakerColors}:{}),hookSpeakerPlate:this.speakerPlate(speaker,text),...this.lineChoices(text),hookScriptColor:readInk||(row?(row.color||''):this.scriptColor(text)),...(this.scriptSync&&{hookSourceKind:row?.kind||'unknown',hookObservationKind:row?.kind||'unknown',hookScriptId:row?.id||''}),hookSourceEngine:engine,hookFlowGrid:engine==='nvl'?(this.flowGridName||''):'',...(()=>{const f=engine==='nvl'?this.flowLayout(text):null;/* E410 */return {hookFlowPageStart:f?.pageStart===true,hookFlowRow:f?.row||'',hookSourceIndex:Number.isSafeInteger(f?.index)?f.index:-1};})(),hookSourceContinues:continues,hookSourceLine:nativeLine,hookSourceOrigin:origin||'live',hookSourceShownByGame:this.sourceShownByGame(origin,preview),hookSourceReadings:matched?(Array.isArray(fields.readings)?fields.readings:[]):row?.readings||[],hookSourceRuby:matched?(Array.isArray(fields.ruby)?fields.ruby:[]):row?(row.ruby||[]):packetRuby||this.sourceRuby?.get(text)||[],hookSequence:(this.state.hookSequence||0)+1,receivedText:!!text.trim(),hookMessage:engine==='saya-page-ocr'?'画面文字已匹配原版剧本':origin==='ocr'?'已读取画面文字':text.trim()?'已收到真实游戏台词':'收到空文本信号'});
  if(packet?.labels.length)this.showScriptOptions(packet.labels);
  if(authority?.streamSelection)authority.streamSelection.shownSequence=this.state.hookSequence;
  this.il2cppShown=require('./unity-il2cpp-source.cjs').tagged(authority)?{authority,sequence:this.state.hookSequence}:null;
  /* 2026-12-25 (3days（三天）, first start): VNDB calls that game a full-screen one, so its lines went out as a flow page and nobody asked here who
     draws them: pieces of a sentence and their translations stood across the game's own text until its layout was known. A guess about the page
     says nothing about the drawing: in a game nobody calibrated the question is asked all the same */
  if((!engine||flowed&&String(this.profile?.layers||'').split('+').includes('engine-uncalibrated'))&&!nativeLine&&(origin||'live')==='live')this.layoutLine(text);
 }
 /* #141 (CLANNAD: a bare name sent as its own string, with no brackets, before the 「…」 line). A short name-like line
    followed within 2 s by a quoted line is a name candidate; the second time it happens the name is learned, so from then
    on splitSpeaker moves it to the speaker field. Any engine. */
 learnBareName(text){const now=this.now(),c=this.nameCandidate||this.auxNameBefore(now),bare=String(text||'').trim(),quoted=/^[「『]/.test(bare),named=this.speaker&&now-this.speaker.at<2500;this.nameCandidate=null;this.auxNames=[];this.nameLate=null;
  if(c&&now-c.at<2000&&quoted){if(this.nameHit(c.text)&&!this.speaker)this.speaker={text:c.text,at:now};}
  else if(quoted&&!named)this.nameLate={at:now,sequence:(this.state.hookSequence||0)+1};
  if(bare.length>=1&&bare.length<=8&&speakerName(bare)===bare&&!/[\s　「『（(【［\[。、，,.！？!?…‥・～〜]/.test(bare))this.nameCandidate={text:bare,at:now};}
 /* one more sighting of a name before a quoted line; learned (true) from the second */
 nameHit(name){const N=this.nameHits||(this.nameHits=new Map());const hits=(N.get(name)||0)+1;N.set(name,hits);if(N.size>400)N.delete(N.keys().next().value);if(hits>=2&&!this.knownSpeakers?.has(name)){this.noteSpeaker(name);this.trace('speaker name learned from bare lines');}return !!this.knownSpeakers?.has(name);}
 /* 2026-11-26 (死に逝く君、館に芽吹く憎悪, integration run: every line of the 对话记录 said 旁白). KiriKiri draws the name box on side
    streams (KiriKiri1 / DrawText 「血塗れの男血塗れの男」, KiriKiri2 「男男」) while the dialogue stream sends the line alone, so the
    bare-name learning above, which only looked at the dialogue stream, never saw a name. A short name-like side-stream text (kana
    or kanji, a doubled frame read once) in the 2 s before a quoted line is that line's name candidate; the one most streams drew
    wins, the latest on a tie. The side streams come 15 ms before the line about two times in three and 15 ms after it otherwise
    (hook-events of that run: 191 before, 106 after): names within AUX_NAME_LATE_MS after a quoted line without a speaker belong to
    it and are sent as a late hookSpeaker for the line (the reader's log puts the name on its row), never to the next line. Learned
    on the second appearance like a bare name line, so a menu word never becomes a speaker. Any engine. */
 noteAuxName(raw){const n=speakerName(String(raw||'').trim());if(!n||n.length>8||!/[ぁ-ヺ㐀-鿿々〆]/.test(n)||/[\s　「『（(【［\[。、，,.！？!?…‥・～〜]/.test(n))return;
  const now=this.now(),late=!!this.nameLate&&now-this.nameLate.at<AUX_NAME_LATE_MS,A=(this.auxNames||[]).filter(x=>now-x.at<2000);A.push({text:n,at:now,late});if(A.length>24)A.shift();this.auxNames=A;
  if(late&&!this.nameLateTimer){this.nameLateTimer=setTimeout(()=>{this.nameLateTimer=null;this.resolveLateName();},60);this.nameLateTimer.unref?.();}}
 static pickAuxName(A){const count=new Map();for(const x of A)count.set(x.text,(count.get(x.text)||0)+1);let best=null;for(const x of A)if(!best||count.get(x.text)>=count.get(best.text))best=x;return best;}
 /* the text is exactly some of these lines, one after the other (their keys: no white space), and at least two of them are sentences of
    GLUED_SENTENCE characters or more. `lines` is the short list of lines read lately, so the walk is a few string compares.
    2027-01-01 (うたわれるもの 散りゆく者への子守唄（传颂之物 致逝者的摇篮曲）): 34 「‥」 after lines of 10, 8 and 6 of them were taken for those lines glued
    together, and the box stood empty. Dots and marks alone are no sentence (spoken): any row of them is made of
    shorter ones. With a page of the game known to be up they still count */
 static gluedLines(key,lines,spoken=false){const n=key.length,own=[...new Set(lines)].filter(l=>typeof l==='string'&&l.length>=2&&l.length<=n),long=new Int32Array(n+1).fill(-1);long[0]=0;
  for(let p=0;p<n;p++){if(long[p]<0)continue;for(const line of own){const l=line.length;if(p+l>n||!key.startsWith(line,p))continue;const v=long[p]+(l>=GLUED_SENTENCE&&(!spoken||/[\p{L}\p{N}]/u.test(line))?1:0);if(v>long[p+l])long[p+l]=v;}}
  return long[n]>=2;}
 // A speaker is metadata even while the dialogue is hidden. Only replace
 // a plate by request or when the message hook also blanks the speaker.
 speakerPlate(name,text=this.state?.hookSource){
  if(!String(name||'').trim()||this.enabled!==true||HookNative.keepsName(this.profile))return false;
  const replace=this.namePlateHideWanted();
  const draw=this.profile?.draw;
  const inline=this.krkrChars?.inline;
  const hiddenInline=inline&&this.krkrChars.pid===this.gamePid()&&inline.name===name&&inline.text===HookNative.flat(text);
  if(!replace&&!hiddenInline&&!Profiles.loadEngine(this.profile?.engine)?.combinedMessage?.(draw,this.dialogueHook))return false;
  if(this.route==='embed'&&(!this.sourceHidesName()||this.namePlaced()))return false;
  // These paths deliver the name at its own coordinates (art-text).
  return draw?.hideNames!==true&&draw?.embedAll!==true&&!(replace&&(draw?.renpyNameHide===true||draw?.unityLines===true));
 }
 /* the engine layer said where the game's own name stands and the reader draws it there (glyphExtra 'placed', kind n): the plate above the line would be a second name */
 /* the engine layer really leaves the game's name undrawn: the name bit of draw.sourceHide as it reaches the engine, i.e. only while the user's
    名字牌也换成 MeguLit 的字 is on (core/name-plate.cjs clears the bit otherwise and the game draws its own name: no second name from the reader) */
 sourceHidesName(){return (Profiles.get(this.profile,'draw.sourceHide',0)&2)!==0&&this.namePlateHideWanted()===true;}
 namePlaced(){return Object.values(this.state?.hookGlyphExtras||{}).some(v=>v&&v.kind==='n'&&v.game!==true&&Array.isArray(v.rects));}
 /* A recognized inline channel keeps its own name even on the replacement route. */
 static keepsName(profile){const h=profile?.hide;return h?.nameChannel==='inline'&&typeof h.nameBrackets==='string'&&h.nameBrackets.length===2;}
 auxNameBefore(now){const best=HookNative.pickAuxName((this.auxNames||[]).filter(x=>now-x.at<2000&&!x.late));return best?{text:best.text,at:best.at}:null;}
 resolveLateName(){const L=this.nameLate,A=this.auxNames||[];this.nameLate=null;this.auxNames=A.filter(x=>!x.late);if(!L||(this.state.hookSequence||0)!==L.sequence)return;
  const best=HookNative.pickAuxName(A.filter(x=>x.late));if(!best||!this.nameHit(best.text))return;this.trace('speaker name drawn after its line '+JSON.stringify(best.text));this.notify({hookSpeaker:best.text,hookSpeakerLate:L.sequence,hookSpeakerPlate:this.speakerPlate(best.text)});}
 /* 2026-11-26 (死に逝く君、館に芽吹く憎悪, integration run 12:50:53: the game's LOAD screen kept MeguLit's current line on it, and the
    save slot's preview 「当時、街には多くの人々が溢れていた。」 with its per-glyph pieces became a three-option "choice" that OCR found
    and the reader translated over the slots). The message window stays up under a KAG save screen, so no engine signal comes.
    What the side streams draw there is a line the game gave long before (a save preview, or the game's own backlog): a whole
    line of the dialogue history that is not among the last PAST_LINE_AGE lines, with no dialogue line following it, means the
    game shows its own screen of past lines. Such text and its pieces are never choices or art; the reader's line is hidden
    (hookDialog, followed with immersion off too) until the next dialogue line or until a side stream draws the current line
    again. Skipping never counts. Any engine. */
 notePastLine(text,origin){if(origin==='history'||origin==='leave')return;
  if(this.pastScreen){const p=this.pastScreen;this.pastScreen=null;clearTimeout(p.timer);if(p.hidden){this.trace('game screen of past lines left: next line');this.emit({type:'hookDialog',engine:'pastlines',visible:true});}}
  const k=HookNative.flat(text);if([...k].length<8)return;const H=this.pastLines||(this.pastLines={n:0,at:new Map()});H.n++;H.at.delete(k);H.at.set(k,H.n);if(H.at.size>3000)H.at.delete(H.at.keys().next().value);}
 pastKind(raw){const H=this.pastLines;if(!H||!H.n)return '';const t=String(raw||'');if(t.includes(String.fromCharCode(10)))return '';const k=HookNative.flat(LineOnce.collapse(t).text),n=[...k].length;if(n<6)return '';
  const at=H.at.get(k);if(at!=null)return n>=8&&H.n-at>=PAST_LINE_AGE?'line':'';
  if(n<6)return '';for(const [line,i] of H.at)if(H.n-i>=PAST_LINE_AGE&&line.length>k.length&&line.includes(k))return 'part';return '';}
 /* the art scan read two or more rows with a date (save slots: native PageLocator DateRows) while no line came for 1.5 s: a save or
    load screen; the line comes back when the dates leave the picture (the scan reads none, or stops for a new line) */
 artScreen(m){try{const n=Number(m?.dates)||0,P=this.pastScreen;clearTimeout(this.artRecheck);this.artRecheck=null;
  /* #1267 live 2026-11-27 (死に逝く君, LOAD screen with one slot): one date row is too little to call a save screen, but while a screen
     of past lines is up it is that screen's; when the dates leave the picture the screen is closed and the line comes back */
  this.artDates=n;if(n>=1&&P)P.dates=true;
  if(n===0&&P?.hidden&&P.dates&&P.by!=='dates'){this.pastScreen=null;clearTimeout(P.timer);this.trace('game screen of past lines left: no dates on the picture');this.emit({type:'hookDialog',engine:'pastlines',visible:true});return;}
  if(n>=2){if(P?.hidden||this.skipKey||!this.lastSource)return;
   /* Codex #1267: PageLocator reports the dates only when their count changes, so a screen read within 1.5 s of the last line is
      checked again once that time is up, unless the picture changed (another report) or a line came meanwhile */
   const since=this.now()-(this.lastSourceAt||0);if(since<1500){const at=this.lastSourceAt;this.artRecheck=setTimeout(()=>{this.artRecheck=null;if(this.lastSourceAt===at)this.artScreen(m);},1500-since);this.artRecheck.unref?.();return;}
   if(P)clearTimeout(P.timer);
   this.pastScreen={seq:this.state?.hookSequence,at:this.now(),hidden:true,by:'dates'};this.trace('save or load screen: '+n+' rows with a date, reader line hidden');this.clearChoices?.('save or load screen');this.emit({type:'hookDialog',engine:'pastlines',visible:false});return;}
  if(P?.hidden&&P.by==='dates'){this.pastScreen=null;this.trace('save or load screen left: no dates on the picture');this.emit({type:'hookDialog',engine:'pastlines',visible:true});}}catch{}}
 pastScreenAux(raw){try{
  /* the current line drawn again: the screen of past lines is gone, also while its hide is still pending (Codex #1267: closed within
     PAST_SCREEN_MS, the armed timer would hide the restored dialogue) */
  const P=this.pastScreen;if(P&&this.lastSource&&HookNative.flat(LineOnce.collapse(String(raw||'')).text)===HookNative.flat(this.lastSource)){this.pastScreen=null;clearTimeout(P.timer);
   if(P.hidden){this.trace('game screen of past lines left: the current line is drawn again');this.emit({type:'hookDialog',engine:'pastlines',visible:true});}else this.trace('game screen of past lines closed before the hide: the current line is drawn again');return false;}
  /* nothing the side streams draw on that screen is a choice or art */if(P?.hidden)return true;
  /* #1267 live 2026-11-27 (死に逝く君, LOAD screen with one slot: the preview's last row 「た。」 came 1 ms after the whole line was
     recognised, too short to be a past line of its own, and became a one-option choice and art text): while a screen of past lines
     is pending, a piece of the line that started it is that line too */
  if(P?.line){const k=HookNative.flat(LineOnce.collapse(String(raw||'')).text);if(k&&P.line.includes(k)){this.trace('piece of the past line on a side stream '+JSON.stringify(String(raw).slice(0,40)));return true;}}
  const kind=this.pastKind(raw);if(!kind)return false;
  this.trace('past line on a side stream ('+kind+') '+JSON.stringify(String(raw).slice(0,40)));
  if(kind==='line'&&!this.skipKey&&!P){const seq=this.state?.hookSequence,at=this.now();const S={seq,at,hidden:false,dates:this.artDates>0,line:HookNative.flat(LineOnce.collapse(String(raw||'')).text)};S.timer=setTimeout(()=>{if(this.pastScreen!==S||this.state?.hookSequence!==seq||this.skipKey||(this.lastSourceAt||0)>at)return;S.hidden=true;this.trace('game screen of past lines: reader line hidden');this.clearChoices?.('game screen of past lines');this.emit({type:'hookDialog',engine:'pastlines',visible:false});},PAST_SCREEN_MS);S.timer.unref?.();this.pastScreen=S;}
  return true;}catch{return false;}}
 // Keep OCR names transient. An explicit speaker from the script takes precedence,
 // and a misread plate must not teach the bare-name filter a word for the whole session.
 recordSpeaker(raw,ocr=false){
  const n=speakerName(raw);if(!n)return;
  const at=this.now();
  if(ocr&&this.speaker&&!this.speaker.ocr&&at-this.speaker.at<2500)return;
  this.speaker={text:n,at,ocr};
  if(!ocr)this.noteSpeaker(n);
  this.sentencePieces?.nameAfter(n,at);
 }
 /* #141 names seen in a name stream or split from a line; at most 200 are kept. */
 noteSpeaker(n){const K=this.knownSpeakers||(this.knownSpeakers=new Set());if(!n||n.length>16)return;K.delete(n);K.add(n);if(K.size>200)K.delete(K.values().next().value);}
 markerTarget(v){this.waitTarget=v;this.syncMarker();this.flowMarker(v);}
 /* E323 (user: WoH kept the old page's lines when the game cleared the page). A full-screen page has no clear signal in
    the text hook, but the game's wait marker sits after the newest line and only ever moves DOWN the page; the one time
    it moves up (more than its own height) the game has started a new page. Emitted as the page protocol's turn
    (hookPage same:false); the reader keeps the line that just arrived and drops the rest. */
 flowMarker(v){if(!this.flowPage||!v||v.active!==true||![v.y,v.height].every(Number.isFinite))return;const prev=this.flowMarkerAt;this.flowMarkerAt={y:v.y,height:v.height,at:this.now()};
  if(prev&&prev.y-v.y>Math.max(prev.height,v.height,8)*1.2){this.flowPageLine=(this.flowPageLine||0)+1;this.trace('flow page: wait marker moved up '+(prev.y-v.y)+'px, new page');this.emit({type:'hookPage',engine:'nvl',line:this.flowPageLine,same:false,token:0,at:this.now()});}}
 // The Direct3D9 wait-marker draw hook no longer runs any probing code inside the game (that once crashed a game);
 // it only patches system d3d9.dll functions whose address and bytes match a probe made in a separate process.
 syncMarker(){const v={...(this.waitTarget||{}),type:'waitMarker',active:!!this.waitTarget?.active&&this.enabled&&this.state.hookActive&&this.preferences?.hideWaitMarker===true},key=JSON.stringify(v);if(this.process&&key!==this.markerKey){this.markerKey=key;this.send(v);}}
 confirmReplacement(){if(this.enabled&&this.state.receivedText){this.verified=true;this.notify({replacementState:'user-verified'});}}
 /* E610 a selected stream of a Unity hook (Mono JIT or IL2CPP): its text is drawn from Unity's own atlases, never with GDI glyphs, so no glyph positions or glyph blanking exist for it */
 gdilessSelected(sel){const t=sel||(this.state?.hookThreads||[]).find(x=>x.selected)||(this.state?.hookThreads||[]).find(x=>this.selectedId&&x.id===this.selectedId);return t?.name==='MeguLitHigurashi'||/:JIT:UNITY$|IL2CPP/i.test(String(t?.code||''));}
 updateTextTarget(threads){
  if(this.profile?.hide?.textTarget!=='unityTmp')return;
  const H=require('./higurashi-source.cjs');
  if(threads.some(t=>t.name===H.SOURCE))this.legacyScriptBridge=null;
  else if(threads.some(t=>H.legacyScript(t.code)))this.legacyScriptBridge=this.process;
 }
 get configuredTextTarget(){return this.profile?.hide?.textTarget==='unityTmp';}
 get separateTextTarget(){return this.engineOwnsText||this.configuredTextTarget&&!(this.process&&this.legacyScriptBridge===this.process);}
 keepsSource(name){return this.profile?.source?.keepStream?.some(pattern=>new RegExp(pattern,'u').test(name));}
 select(id,manual){
  const threads=this.state.hookThreads,selected=threads.find(t=>t.selected);
  if(!manual&&selected&&selected.id!==id&&this.keepsSource(selected.name)&&!threads.some(t=>t.id===id&&t.textTarget)){
   this.preferredThread=null;
   return;
  }
  this.verified=false;if(manual)this.manualThread=id;
  if(this.process&&typeof id==='string'&&threads.some(t=>t.id===id)){
   if(!manual&&this.separateTextTarget&&threads.some(t=>t.id===id&&t.textTarget&&!t.selected)){
    const pending=this.pendingTextTarget;
    if(pending?.bridge===this.process&&pending.id===id&&pending.replace===this.enabled)return;
    this.pendingTextTarget={bridge:this.process,id,replace:this.enabled};
   }else this.pendingTextTarget=null;
   this.trace('select id='+id+' replace='+this.enabled);this.selectedId=id;this.send({type:'select',id,replace:this.enabled,...(manual?{manual:true}:{})});
   if(manual&&['yuris','catsystem2'].includes(this.profile?.engine))this.drawSync(); // another stream picked: the message is not hidden ahead (core/yuris-draw.cjs, core/cs2-plane.cjs)
  }else{this.trace('select rejected id='+String(id));this.notify({hookMessage:'文本流尚未就绪，请重新扫描后选择'});}
 }
 rescan(){this.send({type:'rescan'});}
 reprobeText(){
  if(this.disposed||!this.target||this.windowState?.bound!==true)return this.finishStreamProbe('unbound');
  if(!this.wanted)return this.finishStreamProbe('disabled');
  if(this.state.hookPermissionNotice)return this.finishStreamProbe('permissionDenied');
  if(this.streamProbe&&this.now()<this.streamProbe.until)return 'waiting';
  const id=this.streamProbeId=(this.streamProbeId||0)+1;
  this.streamProbe={id,until:this.now()+30000};
  this.preferredThread=null;
  this.manualThread=null;
  this.gaveUp=null;
  this.retryAt=0;
  this.attempt=0;
  this.notify({hookReselectState:'waiting',receivedText:false,hookGaveUp:false});
  this.trace('fresh text stream probe '+id+' gamePid='+this.target.pid);
  if(this.process)this.sendStreamProbe();
  else this.tick();
  return 'waiting';
 }
 sendStreamProbe(){if(this.streamProbe)this.send({type:'probeStreams',id:this.streamProbe.id});}
 finishStreamProbe(state){
  this.streamProbe=null;
  if(state||this.state.hookReselectState)this.notify({hookReselectState:state});
  return state;
 }
 // E246: style sampling pauses the embed replacement so the game draws one original line, then resumes it.
 /* E578 hide probe (live beta38, ダストマニア: a stream that cannot write back left the reader in read mode, so the host never switched it on and the
    generic GDI / glyph hide never ran): while hiding is wanted the selected read-only stream is switched on in the game anyway; the hook
    reports a hidden draw and only then the stream becomes hide-only (hookThreads embeddable+hideOnly) and the normal hide path takes over. */
 probeHide(on){on=on===true;if(!this.process||this.probing===on)return;this.probing=on;this.trace('hide probe '+(on?'on':'off'));this.send({type:'probe',on});this.syncSourceHide();}
 suspendReplacement(on){if(!this.process||!this.enabled)return;if(on&&!this.suspended){this.suspended=true;this.trace('replacement paused for style sampling');this.send({type:'disable',reason:'style-sampling'});}else if(!on&&this.suspended){this.suspended=false;this.trace('replacement resumed after style sampling');this.send({type:'enable'});}}
 /* Text architecture ③ (core/text-paths-launch.cjs): a web / Unity engine path follows the same replacement switch and gets each source line to find the dialogue */
 attachTextPath(p){
  if(p?.kemco)p.onComponent=on=>{this.trace('unity component '+(on?'found: it gives the line, no generic stream is taken':'gone'));if(this.textPath===p&&this.process)this.send({type:'profile',...this.bridgeProfile()});};
  if(this.textPath!==p)this.textPath?.setSurface?.(null);
  require('./web-ui-text.cjs').reset(this);this.textPath=p;try{p.hide(this.enabled===true)?.catch?.(()=>{});p.wheelHold?.(this.readerWheelMode||0);}catch{}this.drawSync();}
 /* engine-draw: the profile's draw.* switches go to the engine paths that read them (web / RPG Maker now, KiriKiri with its next line) */
 drawSync(){if(this.disposed||this.stopPending||this.stopError)return;this.profile=require('./owner-tests.cjs').apply(this.profile,this.ownerTestGrant,{exe:this.profileInput?.exe,engine:this.profile?.engine});const ED=require('./engine-draw.cjs'),drawProfile=this.hookDrawProfile(),cfg=ED.settings(drawProfile);try{this.textPath?.drawConfig?.({...cfg,kemcoSprites:Profiles.get(this.profile,'draw.kemcoSprites',false)===true,...Object.fromEntries(['tyranoBacklog','rpgmBacklog','rpgmMessageOnly','rpgmUiSize','webUiHide','webNameHide','webChoiceHide','webLook'].filter(key=>Profiles.get(this.profile,'draw.'+key,false)===true).map(key=>[key,true])),...(Profiles.get(this.profile,'hide.webMarkStays',false)===true&&{webMarkStays:true}),...(Profiles.get(this.profile,'hide.webRehide',false)===true&&{webRehide:true}),...(Profiles.get(this.profile,'source.textPath',false)===true&&{textPath:true})})?.catch?.(()=>{});}catch{}
  require('./engine-learned.cjs').offer(this);
  // A provider or the user's switch can change the target without
  // changing the resolved profile or restarting the bridge.
  const nitro=this.nitroplusOwnsText||this.n2systemOwnsText?'nitroplus':this.aliceOwnsText?'alicesoft':'';
  if(nitro!==(this.nitroplusBridge||'')){
   this.nitroplusBridge=nitro;
   if(this.process)this.send({type:'profile',...this.bridgeProfile()});
  }
  /* a game whose diff turns draw.* on gets its control file at once (YU-RIS arms its glyph loop hook from it before any line) */
  try{const pid=this.gamePid();if(pid&&(cfg.roles||cfg.clear||cfg.guestNames===true||cfg.embedAll===true||cfg.renpyNameHide||cfg.renpyChoiceHide||cfg.renpyBacklog||cfg.spikechunsoftInput===true||cfg.advhdInput===true||cfg.cmvsInput===true||cfg.majiroMessage===true||cfg.majiroRows>0||cfg.cmvsMessage===true||cfg.cmvsBacklog===true||cfg.softpalMessage===true||cfg.aliceText===true||cfg.fvpInput===true||cfg.minoriInput===true||cfg.unityUiHide===true||cfg.unityLines===true||cfg.rgssLines===true||cfg.unityBacklog===true||cfg.unityChoiceHide===true||cfg.unityNameHide===true||(cfg.unityComponents||[]).length>0||cfg.nscripterText===true||cfg.n2systemText===true||cfg.hideNames===true||cfg.krkrLinkHide===true||cfg.backlogSignal===true||cfg.cs2Plane===true||cfg.yurisMessage===true||cfg.yurisName===true||cfg.yurisChoice===true||cfg.yurisBacklog===true||cfg.realliveBacklog===true||cfg.sourceHide>0||cfg.engineBodyWaits===true||cfg.glyphWatch===true||(cfg.layerRoles||[]).length||(cfg.choiceFrames||[]).length||cfg.yuzuUnity===true||(cfg.yuzuMethods||[]).length))this.ensureEngineDraw(pid);else this.engineDraw?.setProfile(drawProfile);}catch{}}
 send(v){if(v?.type==='enable'&&this.textPath?.formActive)v={type:'disable',reason:'interface-form'};if(v&&(v.type==='enable'||v.type==='disable'))try{this.textPath?.hide(v.type==='enable')?.catch?.(()=>{});}catch{}if(this.process?.stdin.writable)this.process.stdin.write(JSON.stringify(v)+'\n');if(v?.type==='profile')require('./engine-learned.cjs').offer(this);}
 /* engine-draw: one control file per game process (KiriKiri, Ren'Py and the native readers) */
 /* the control file of this game process (every engine DLL that reads draw.* reads it: KiriKiri, Ren'Py, YU-RIS) */
 /* draw.sourceHide (the engine leaves a role's glyphs undrawn at its own glyph function) follows the hide itself: only while MeguLit hides the game's
    text (this.enabled: bound, 隐藏游戏原文 on, no calibration baseline) does the control file ask for it; read mode and a paused hide get the game's own glyphs */
 engineDrawProfile(){let p=this.profile?.draw?.spikechunsoftInput===true&&!require('./danganronpa-pc-source.cjs').allowed(this)?Profiles.apply(this.profile,{draw:{spikechunsoftInput:false}},'private-input-off'):this.profile;
  /* a seed or a calibration may still come in with the exe's hash: nothing is changed in the game before */
  if(Profiles.get(p,'draw.glyphWatch',false)===true&&!hashSettled(this))p=Profiles.apply(p,{draw:{glyphWatch:false}},'exe-unknown-yet');
  {const learned=require('./engine-learned.cjs').lines(this);if(learned.length&&['draw.glyphWatch','draw.engineBody','draw.artemisLines'].some(k=>Profiles.get(p,k,false)===true))p={...p,draw:{...p.draw,learned}};}
  const want=Profiles.get(p,'draw.sourceHide',0);
  if(want>0){const mask=this.sourceHideWanted(p),was=this.sourceHideSent;this.sourceHideSent=mask;
   /* the engine stops leaving the dialogue undrawn: a message it is typing is the game's from here on (core/engine-body.cjs untype) */
   if(was&1&&!(mask&1))require('./engine-body.cjs').untype(this);
   if(!(was&1)&&mask&1){require('./engine-body.cjs').hidesAgain(this);if(this.engineBodyMissed)setImmediate(()=>{if(!this.disposed)require('./engine-body.cjs').missed(this);});}
   if(mask!==want)p=Profiles.apply(p,{draw:{sourceHide:mask}},'source-hide-limited');
   /* the first line after the skip key can reach the engine before the engine has read that the hide is on again: it is then the game's to draw,
      never written back blank (素晴らしき日々: an empty box until the next click) */
   if(this.skipKey===true&&!mask&&require('./engine-body.cjs').asked(this.profile))p={...p,draw:{...p.draw,engineBody:'waits'}};
  }
  const effective=require('./name-plate.cjs').profile(p,this.namePlateHideWanted());
  if(this.siglusDraw)require('./siglus-draw.cjs').retain(this,effective?.draw?.sourceHide||0);
  return effective;}
 /* the roles the engine layer may leave undrawn right now: none while the hide is off (read mode, a calibration baseline, not bound); a choice (4) or a
    backlog row (8) only when MeguLit can draw it in place (the reader draws in the game's place, and this engine's placer knows the game's canvas: the
    backlog rows through the shared backlog channel, docs/hide-layers.md), else the player would see nothing where the options or the backlog are. The
    dialogue (1) and the name (2) need neither: the reader's own line and plate show them */
 /* draw.sourceHideProbe (RealLive): the engine's text stream cannot write back, so the reader stays out until the stream is hide-only, and it only
    becomes hide-only once the engine layer left a line undrawn. While the hide probe runs (probeHide: 隐藏游戏原文 on, the selected stream read-only)
    the dialogue and the name are asked for, so that first hidden line can happen */
 /* draw.n2systemText (N2System, core/n2system-draw.cjs): once the observer in this game process says it found the engine's text blocks, the
    sentence, its characters' places and the hide are the engine's own; until then, and in a build it does not know, the game runs as before */
 get n2systemOwnsText(){const s=this.n2system;return !!s&&s.on===true&&s.pid===this.gamePid()&&Profiles.get(this.profile,'draw.n2systemText',false)===true;}
 /* its text is left out of the game's picture only where MeguLit draws the line in the text's own place: the reader window and 悬浮框 read along
    with the game's text, and so does the game's own fast-forward, which the reader stays out of */
 /* the player wants the game's text hidden, the stream can only be read and nothing hides the text either: the game draws every line */
 get gameKeepsText(){const p=this.preferences;return p?.hookProfile==='read'&&p.hookHide===true&&p.hookAutoStart===true&&this.enabled!==true&&
  this.hidingWanted!==true&&this.preflight!==true&&this.n2systemHide!==true&&!(this.sourceHideWanted()>0);}
 get n2systemPlaced(){return this.ownTextFn?.()===true&&!floatingBox.on(this.preferences);}
 get n2systemFramed(){return this.n2systemOwnsText&&this.ownTextFn?.()===true&&floatingBox.on(this.preferences);}
 get n2systemHide(){return Profiles.get(this.profile,'draw.n2systemText',false)===true&&this.n2systemPlaced&&this.n2system?.skipping!==true;}
 syncEngineHide(){if(this.n2system)require('./n2system-draw.cjs').framed(this);this.engineDraw?.setHiding?.(this.hidingWanted&&this.lookThrough!==true,this.nscripterBodyOnly,this.n2systemHide&&this.lookThrough!==true);}
 /* the engine itself says when its dialogue is on the screen (hookDialog), so the picture is not asked (core/gal-native.cjs dialogScene) */
 get windowKnown(){return this.n2systemOwnsText&&typeof this.n2system.said==='boolean';}
 /* CatSystem2's text plane says when its window opens and closes, the player closing it too (native/megulithook/CS2Plane.h). A picture in
    which only the text box changed is then the hide itself or a box coming back from the backlog, not a closed window. A whole scene that
    changed (a menu over it) is still asked of the picture */
 /* 2026-12-24 (Artemis live): so is a line the engine's own layer reports with its places (core/unity-lines.cjs): it says when that line
    leaves the screen, a window switched off included. The picture took a box that had just faded in for a closed one. */
 /* the window opened after the input the picture's comparison starts from (ms): what changed since is the backlog or the menu going away */
 textBoxOpenedSince(input){return this.textBoxKnown&&input>0&&this.engineOpenedAt>=input;}
 /* 2026-12-25 (BGI live, the box hidden with the game's own button and brought back): so does the message window of an engine that says each time
    it leaves and returns (core/engine-body.cjs windowTold). The picture took the box coming back for the box leaving */
 get textBoxKnown(){return this.profile?.draw?.cs2Plane===true&&this.engineDialog===true||this.engineLineStands||require('./engine-body.cjs').windowTold(this)||require('./artemis-dialog-layer.cjs').known(this);}
 get engineLineStands(){return Profiles.get(this.profile,'source.engineLines',false)===true&&this.unityLines?.pid===this.gamePid?.()&&this.unityLines?.line?.sent.size>0;}
 get engineOwnsText(){return this.nitroplusOwnsText||this.n2systemOwnsText||this.aliceOwnsText;}
 get kemcoOwnsText(){return this.textPath?.kemco?.present===true;}
 get nitroplusOwnsText(){return this.profile?.draw?.engineTable?.engine==='nitroplus'&&(this.sourceHideWanted()&1)!==0;}
 sourceHideWanted(p=this.profile){let mask=Profiles.get(p,'draw.sourceHide',0);if(!(mask>0)||this.lookThrough===true||/* the reader draws no Japanese then: the game does */this.noJapaneseSource===true&&this.noJapanesePid===this.pid)return 0;
  if(p.draw?.engineTable?.engine==='nitroplus'&&!require('./nitroplus-draw.cjs').ready(this,p))return 0;
  /* the reader is away while the skip key is held (core/immersion.cjs skip): the game shows its own fast-forward (いろとりどりのセカイ live: neither drew) */
  if(this.skipKey===true&&require('./engine-body.cjs').asked(p))return 0;
  if(this.enabled!==true){
   if(this.preflight)return 0;
   // Unmeasured RealLive (draw.engineBody): its stream cannot write back and the engine's layer gives the text's places itself, so the
   // first line is asked for before any stream is chosen (that line's first hidden character is what names the stream).
   if((this.hidingWanted===true||this.layoutHeld===true)&&Profiles.get(p,'draw.sourceHideProbe',false)===true&&require('./engine-body.cjs').asked(p))return mask&3;
   // On a measured RealLive name surface the hook supplies the text and its
   // boxes. No dialogue stream or generic glyph probe is needed to place it.
   if(this.probing!==true||Profiles.get(p,'draw.sourceHideProbe',false)!==true)
    return this.hidingWanted===true&&p?.engine==='reallive'&&Profiles.loadEngine('reallive').logLayout(p.draw)?mask&2:0;
   mask&=3;
  }
  /* 2026-12-23 (CLANNAD, 智代アフター with 隐藏游戏原文 switched off: the engine left the line undrawn and the reader, told not to hide, took
     none of it) the engine follows the same answer as the reader. The read plan with the switch on is no read mode (the stream is still being
     found): the engine hides as before. The hide probe asks for its own first hidden line */
  else if(this.preferences?.hookHide===false||this.hidingWanted===false&&this.preferences?.hookProfile!=='read'&&this.probing!==true)return 0;
  /* draw.engineBody: the reader places the dialogue by the game's canvas; not read = the game keeps drawing it */
  if(mask&1&&p?.engine==='siglus'&&p.draw?.engineBody===true&&!require('./siglus-draw.cjs').canPlace(this))return 0;
  if(mask&12&&!(this.ownTextFn?.()===true&&p?.engine==='siglus'&&require('./siglus-draw.cjs').canPlace(this)))mask&=3;return mask;}
 /* the hide switched, or what can be placed changed, since the control file was written (configure, a game start that set enabled after its first drawSync) */
 syncSourceHide(){if(this.nitroplusDraw&&!this.sourceHideWanted())require('./nitroplus-draw.cjs').reset(this);if(this.disposed||!(Profiles.get(this.profile,'draw.sourceHide',0)>0)||this.sourceHideWanted()===this.sourceHideSent)return;this.drawSync();}
 /* draw.layerRoles as the hook gets it (Artemis, native/megulithook/Artemis.cpp): "auto" becomes the layers the engine layer reads out of
    this game's scripts (none when it reads nothing), and name / choice entries go out only while the reader is hiding the game's text:
    the hook blanks whatever layer it is given a role for, so the lines are the switch. probe entries blank nothing and always go out. */
 /* what the engine paths are handed: engineDrawProfile() (the user's name switch applied) with draw.layerRoles resolved below */
 hookDrawProfile(){const p=this.layerRoleProfile(this.engineDrawProfile());if(Profiles.get(p,'draw.aliceText',false)===true)return this.aliceProfile(p);return p?.engine==='spikechunsoft'?require('./spike-draw.cjs').profile(this,p):p?.engine==='mages'?require('./mages-draw.cjs').profile(this,p):p?.engine==='yuris'?require('./yuris-draw.cjs').drawn(this,p):p?.engine==='catsystem2'?require('./cs2-plane.cjs').drawn(this,p):p;}
 /* placement.engineBody: the box of the engine's own text layer this line stands in (core/engine-body-row.cjs), and its character size where the game's scripts gave none */
 engineBodyLayout(text){
  const at=require('./engine-body-row.cjs').layout(this,text,engine=>require('./engine-text-rows.cjs').canvasOf(this,engine));if(!at)return null;
  const {size,...box}=at,width=box.client[0],told=this.state.hookDialogueMetrics;
  if(!this.dialogueMetrics&&(told?.size!==size||told?.width!==width))this.notify({hookDialogueMetrics:{width,size}});
  /* the engine says where each character stands (layoutFound): the line goes there, not into a box at the layer's place */
  return String(this.profile?.layers||'').split('+').includes('engine-uncalibrated-ready')?null:box;
 }
 /* AliceSoft (core/alice-draw.cjs): what the observer is asked for rides on the draw profile, read once a game; aliceReady: the reader
    has its first whole line, so the game's own characters may go (never a hidden sentence with nothing drawn for it) */
 aliceProfile(p){const exe=String(this.profileInput?.exe||'');if(this.aliceCalls?.exe!==exe){const D=require('./alice-draw.cjs'),lines=D.controlLines(exe),captions=lines.length?[...D.choicesOf(exe),...D.talkOf(exe).flat()]:[];this.aliceCalls={exe,lines:[...lines,...D.screenLine(exe,lines),...D.choiceLines(captions)]};}
  const now=this.aliceNow;return {...p,aliceCalls:[...this.aliceCalls.lines,...(now?.recalled||now?.windows.length?now.windows:require('./alice-draw.cjs').recalledLines(require('./engine-learned.cjs').kept(this,'alicesoft')))],aliceReady:now?.ready===true,aliceFirst:this.aliceFirst===true};}
 /* the message windows an earlier start of this exe learned, as soon as the exe is known (core/engine-learned.cjs) */
 aliceRecall(now){const L=require('./engine-learned.cjs');if(now.recalled||!L.storage(this))return;now.recalled=true;const text=L.kept(this,'alicesoft');if(text)now.reader.recall(text);}
 /* what is known of the observer in the game process that runs now: {pid,on,off,ready,windows} */
 get aliceNow(){const pid=this.gamePid?.()||0;return pid&&this.aliceState?.pid===pid?this.aliceState:null;}
 /* the observer of the game's own text calls is at work in this process: it alone says what the sentence is (the text streams of these
    engines carry script names and resource strings). Until it says so, or when it says it cannot, the streams are the source as ever */
 get aliceOwnsText(){const now=this.aliceNow;return now?.on===true&&!now.off&&Profiles.get(this.profile,'draw.aliceText',false)===true;}
 static inPlace(preferences){return preferences?.textRenderer!=='overlay'&&!floatingBox.on(preferences);}
 /* and the reader draws its sentences in the text's own place: every character comes with its box, so nothing is measured on the game's own
    text first (the picture check, the automatic calibration). In a game started again that look fell on its first sentence */
 get aliceDrawn(){return this.aliceOwnsText&&HookNative.inPlace(this.preferences);}
 /* the observer says it is at work with the first sentence, which is being typed by then: that the game's text is to be held (aliceHold)
    is asked for before. In a game started again nothing else had asked, and it typed its first sentence itself, under the reader's */
 aliceHoldFirst(wanted){const first=wanted===true&&Profiles.get(this.profile,'draw.aliceText',false)===true&&!this.aliceNow?.off;
  if(first===(this.aliceFirst===true))return;this.aliceFirst=first;if(this.engineDraw)this.drawSync();}
 aliceDraw(line){
  const pid=this.gamePid?.()||0;
  if(this.aliceState?.pid!==pid){this.aliceState?.reader.reset();this.aliceState=null;const D=require('./alice-draw.cjs'),exe=String(this.profileInput?.exe||''),now={pid,on:false,off:false,ready:false,windows:[],choices:null};
   const off=()=>{if(now.off)return;now.off=true;this.trace('alicesoft observer off, text streams take over');this.aliceSync();};
   now.reader=new D.AliceReader({
    captions:()=>D.choicesOf(exe),talk:()=>D.talkOf(exe),
    /* the page of a game nobody calibrated grows with the game's typing; one with a seed is drawn as it was checked */
    typed:()=>Profiles.get(this.profile,'page.rowsAsTyped',false)===true,
    view:()=>D.viewOf(exe)||[Math.round(Number(this.windowState?.clientWidth)||0),Math.round(Number(this.windowState?.clientHeight)||0)],
    emit:rec=>{if(!now.ready&&/ n=[1-9]/.test(rec)&&!/ role=/.test(rec)){now.ready=true;this.drawSync();}this.charRects(rec);},
    choices:menu=>{now.choices=menu;this.notify({hookChoices:menu&&{...menu,at:this.now()}});},
    buttons:at=>this.emit({type:'hookButtons',...at}),shut:()=>this.emit({type:'hookWindowShut'}),
    say:(text,spans)=>this.emitSource(this.originalTextFor(text),'live','alicesoft',0,spans?.length?{colorSource:{text,spans}}:undefined),
    keep:text=>require('./engine-learned.cjs').keep(this,'alicesoft',text),
    script:()=>D.scriptOf(require('node:path').dirname(exe)),none:off,
    windows:lines=>{now.windows=lines;this.drawSync();}});
   now.stop=off;this.aliceState=now;}
  const now=this.aliceState;
  if(line.startsWith('ToMe_DRAWRUN engine=alicesoft off:'))return now.stop();
  if(!now.on){now.on=true;this.aliceSync();
   /* what a stream gave in the moment before (ランスX: the title's buttons) is not the game's sentence; left there it covers them */
   if(this.state.hookSource)this.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'leave',hookSequence:(this.state.hookSequence||0)+1});}
  this.aliceRecall(now);
  if(!now.off)now.reader.feed(line);
 }
 aliceSync(){this.drawSync();this.reapplyConfig();}
 /* when the sentence in the window began. A picture that changed after a click changed for that sentence when it began after the click: no page of the
    game lies over it (ランス03（兰斯03）, the start pressed a second time: the first sentence went for a second, compared with the title) */
 aliceLine(rec){const now=this.aliceNow;if(now&&(rec.role||'line')==='line'&&rec.text&&now.line?.line!==rec.line)now.line={line:rec.line,at:this.now()};}
 aliceSince(input){return input>0&&this.aliceNow?.line?.at>=input;}
 /* a sentence the script gave the message window is being typed there: that window is on the screen, whatever the picture said a moment ago
    (ランス03（兰斯03）, the first sentence after a change of scene: two seconds of an empty box). Once a sentence, as core/engine-body.cjs comes */
 aliceTyped(rec){const now=this.aliceNow;if(rec.engine!=='alicesoft'||!now||!this.sceneAway||now.came===rec.line||!rec.text.trim())return;
  now.came=rec.line;this.emit({type:'dialogScene',visible:true,box:false,reason:'page typed'});}
 layerRolesHiding(){return this.enabled===true&&this.preferences?.hookHide!==false;}
 layerRoleProfile(profile){const roles=profile?.draw?.layerRoles,backlog=profile?.draw?.artemisBacklog===true;
  const body=profile?.placement?.engineBody===true&&Profiles.loadEngine(Profiles.engineId(profile.engine))?.probesLayers===true;
  if(!Array.isArray(roles)||(!roles.length&&!backlog&&!body))return profile;
  const folder=this.profileInput?.folder,engine=folder&&Profiles.loadEngine(Profiles.engineId(profile.engine)),reader=engine?.layerRoles;
  // The old combined grant only covered IET. Keep it separate from explicit role grants, including on reload.
  if(this.layerRoleFolder!==folder||this.layerRoleReader!==reader){
   this.layerRoleFolder=folder;this.layerRoleReader=reader;this.layerRoleCache=new Map();
  }
  const resolve=(key,fn,allowLua)=>{
   if(!fn)return [];
   if(!this.layerRoleCache.has(key)){
    let read=null;try{read=fn(folder,allowLua);}catch{}
    this.layerRoleCache.set(key,Array.isArray(read)?read:[]);
    this.trace?.('layer roles from the game scripts: '+(this.layerRoleCache.get(key).join(' ')||'none'));
   }
   return this.layerRoleCache.get(key);
  };
  const hiding=this.layerRolesHiding(),out=roles.flatMap(r=>{
   if(r==='auto')return resolve('iet',reader,false);
   if(r==='auto-name'||r==='auto-choice')return resolve('roles',reader,true).filter(layer=>layer.endsWith('='+r.slice(5)));
   if(r==='auto-log')return [];
   return [r];
  }).filter(r=>(hiding||/=probe$/.test(r))&&(!r.endsWith('=log')||profile.draw.artemisBacklog===true));
  if(backlog&&hiding&&engine?.backlogRoles&&!out.some(r=>r.endsWith('=log'))){
   const explicit=roles.includes('auto-log'),logs=resolve(explicit?'log':'iet-log',engine.backlogRoles,explicit);
   if(out.length+logs.length<=16)out.push(...logs);
  }
  if(body&&!out.includes('**=probe')&&out.length<16)out.push('**=probe');/* last: a layer with a role of its own keeps it */
  return out.length===roles.length&&out.every((r,i)=>r===roles[i])?profile:Profiles.apply(profile,{draw:{layerRoles:out}},'layer-roles');}
 syncLayerRoles(){const d=this.profile?.draw;if(!d?.layerRoles?.length&&!d?.artemisBacklog)return;const on=this.layerRolesHiding();if(on===this.layerRolesOn)return;this.layerRolesOn=on;this.drawSync();}
 /* 2026-12-08 (owner) 设置 → 读取与显示「名字牌也换成 MeguLit 的字」: the one switch for every engine's name plate hide (core/name-plate.cjs).
    An engine path that reads a name key outside engineDrawProfile() asks this first */
 namePlateHideWanted(){return require('./name-plate.cjs').wanted(this.preferences);}
 ensureEngineDraw(pid){const ED=require('./engine-draw.cjs'),profile=this.hookDrawProfile();if(!this.engineDraw||this.engineDraw.pid!==pid){this.engineDraw?.stop();this.engineDraw=new ED.EngineDraw({profile,transport:new ED.KrkrTransport(pid),hiding:this.hidingWanted===true,nscripterBodyOnly:this.nscripterBodyOnly,textPlaced:this.n2systemHide});this.engineDraw.pid=pid;}else this.engineDraw.setProfile(profile);return this.engineDraw;}
 /* KiriKiri and Ren'Py read the same control file (%TEMP%\MeguLit\draw\<pid>.txt): a profile that turns draw.* on reaches a process
    bound before the profile came with its next line */
 engineDrawLine(rec){if(rec.engine!=='krkr'&&rec.engine!=='renpy')return;const pid=this.gamePid();if(!pid)return;this.ensureEngineDraw(pid);}
 /* engine-draw: every parsed ToMe_CHARS record, timestamped, in logs/engine-draw.log (its own file: hook-events.log rotates at 1 MB and
    keeps the diagnostics); the probe and the offline diff maker read roles / boxes / emb from it. A record repeated within the last 64 is left out */
 drawLog(raw){try{const seen=this.drawSeen||(this.drawSeen=new Set());if(seen.has(raw))return;seen.add(raw);if(seen.size>64)seen.delete(seen.values().next().value);
  const file=path.join(this.logDir(),'engine-draw.log');require('./log-sink.cjs').append(file,new Date().toISOString()+' '+String(raw).replace(/[\r\n]/g,' ')+'\n',{rotate:4194304});}catch{}}
 /* the reader page says whose the wheel is while the pointer rests there; an engine that reads the wheel past the mouse hook drops it in the game */
 wheelHold(mode){
  this.readerWheelMode=mode===1||mode===2?mode:0;
  try{this.textPath?.wheelHold?.(this.readerWheelMode);}catch{}
  try{this.send({type:'wheelHold',mode:this.readerWheelMode});}catch{}
 }
 static gameProcessGone(pid){
  if(!Number.isSafeInteger(pid)||pid<=0)return false;
  try{process.kill(pid,0);}catch(error){return error.code==='ESRCH';}
  return false;
 }
 clearExitedBridgeStop(){
  const stopped=this.stoppingBridge;
  if(!stopped||!this.ownedStops?.has(stopped.child))return false;
  const {child,pid,started}=stopped;
  // An abnormal bridge exit can leave hooks in a live game. Once both processes are gone,
  // that specific bridge can no longer own hooks and must not block another game session.
  if(child.exitCode==null&&child.signalCode==null)return false;
  const reused=this.target?.pid===pid&&/^\d{10,20}$/.test(this.target.started)&&this.target.started!==started;
  if(!reused&&!HookNative.gameProcessGone(pid))return false;
  this.ownedStops.delete(child);
  this.stoppingBridge=null;
  this.trace('hook stop recovered: previous game and bridge exited gamePid='+pid);
  return true;
 }
 stop(dispose=true){
  clearTimeout(this.advTextTimer);this.advBeginAt=this.advOwnAt=0;this.advDrawn=null;
  if(this.guestPage)require('./yuzu-placement.cjs').reset(this);
  if(this.readerWheelMode)this.wheelHold(0);
  if(this.naninovelMenuOpen){this.naninovelMenuOpen=false;this.menuVisibility(false);}
  if(this.state?.hookChoices?.scriptGroup)this.clearChoices('hook stopped');
  this.sayaOcr?.stop();this.sayaOcr=null;this.nitroplusDraw=null;require('./n2system-draw.cjs').end(this);this.nitroplusRejected=0;this.scriptCodepage=null;
  this.movies?.stop('the hook stopped');
  require('./danganronpa-pc-source.cjs').clear(this);
  let sourceStop;try{sourceStop=this.textPath?.stopIl2CppSource?.();}catch(error){sourceStop=Promise.reject(error);}sourceStop?.catch(()=>{});
  if(this.ownerTestGrant)require('./owner-tests.cjs').revoke(this.ownerTestGrant);this.ownerTestCleanup?.();this.ownerTestCleanup=null;
  this.clearNativeRuby();
  if(dispose){this.disposed=true;this.lastSource='';this.identity='';this.wanted=false;clearInterval(this.timer);}if(this.stopPending)return this.stopPending;
  let resolve,reject;const result=new Promise((yes,no)=>{resolve=yes;reject=no;});this.stopPending=result;result.catch(()=>{});
  const tasks=[],draw=this.engineDraw,old=this.process,attempt=fn=>{try{return Promise.resolve(fn());}catch(error){return Promise.reject(error);}};
  if(sourceStop)tasks.push(sourceStop);
  // Launch can bind the Lua token before Reader's asynchronous profile lookup reaches this hook
  if(this.textPath instanceof require('./artemis-session.cjs').ArtemisSession)tasks.push(attempt(()=>this.textPath.stop()));
  tasks.push(attempt(()=>draw?.stop()).then(()=>{if(this.engineDraw===draw)this.engineDraw=null;}));
  tasks.push(attempt(()=>{this.probing=false;this.keepLine();if(this.lineUnreadable){this.lineUnreadable=false;this.notify({hookLineUnreadable:false});}this.layoutHold(false);if(this.state?.scriptSource)this.notify({scriptSource:false});if(this.state?.embedTranslating)this.notify({embedTranslating:false});clearTimeout(this.skipBurst?.settle);clearTimeout(this.skipBurst?.cap);this.skipBurst=null;this.skipKey=false;if(this.state?.hookSourcePreview)this.notify({hookSourcePreview:false});this.pageReset();this.krkrChars=null;this.islandSources.clear();this.islandDraw=null;this.islandDraws=[];this.islandDelivered=0;clearTimeout(this.islandTimer);clearTimeout(this.sourceTimer);clearTimeout(this.sourceDeadline);this.sourceDeadline=null;this.pendingSource=null;this.verified=false;this.retryAt=0;this.attempt=0;this.markerKey='';this.waitTarget=null;}));
  // Even failed control revocation must request and await the owned helper's shutdown.
  // HookBridge checks game exit and releases the hide layers before its final stdout drain (up to 2 s).
  if(old)this.stoppingBridge={child:old,pid:this.pid,started:this.started};
  tasks.push(attempt(()=>require('./owned-exit.cjs').trackStop(this,old,()=>{try{this.send({type:'quit'});}finally{old.stdin.end();}},{graceMs:8000})).then(()=>{
   this.stoppingBridge=null;
  },error=>{
   if(this.disposed||!this.clearExitedBridgeStop()||this.ownedStops.size)throw error;
  }));
  this.process=null;if(old)++this.serial;this.enabled=false;
  tasks.push(attempt(()=>this.notify({hookActive:false,processAttached:false,streamSelected:false,receivedText:false,replacementState:'disabled',hookSource:null,hookRecovering:false,hookThreads:[],hookDrawCount:0,hookDrawAt:0})));
  /* log lines are written asynchronously (core/log-sink.cjs, never waited on while running): stopped means the lines already queued,
     the shutdown's own included, are on disk, so the caller can read or remove the logs folder (CI: ENOTEMPTY removing it right after stop) */
  const written=()=>{const logs=this.logDir();return logs?require('./log-sink.cjs').settled(logs):Promise.resolve();};
  Promise.allSettled(tasks).then(results=>{this.stopPending=null;const failed=results.find(r=>r.status==='rejected');
   if(failed){
    const error=Error('READER_STOP_INCOMPLETE',{cause:failed.reason});error.code='READER_STOP_INCOMPLETE';
    if(!this.stopError)this.trace?.('hook stop incomplete gamePid='+this.pid+' bridgeExit='+old?.exitCode+' signal='+old?.signalCode+' cause='+String(failed.reason?.message||failed.reason));
    this.stopError=error;written().then(()=>reject(error));
   }else{this.stopError=null;written().then(resolve);}
  });return result;
 }
}
HookNative.GIVE_WAY_MS=2000;
module.exports={FLOW_PAGE_EXES,HookNative,PAGE_ENGINES,cleanSource,unityStream,scriptSource,identifierNoise,splitSpeaker,speakerName};
