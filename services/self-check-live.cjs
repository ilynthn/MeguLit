// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const components=require('./adapt-components.cjs');
/* 2026-11-21 (owner: 游戏差分全自动生成) the live self-check of the running game. One session per bound game
   (services/reader.cjs applyGameProfile): HookNative.trace (hook-events.log) and the reader's own log entries (reader-host.log)
   feed core/self-check.cjs with the thresholds of the game's layered profile (selfCheck.*). Every closed window is written to
   hook-events.log ("selfCheck window=...") and reader-host.log (layoutDiagnostic kind=selfCheck).

   Every exe has its own game diff, keyed by the SHA-256 of the program file (core/auto-profile.cjs exeKey; remembered, so a
   known exe needs no read). The profile's auto layer is, first match wins:
     1 this PC's step-down (the gate saw this exe break here: read mode, whatever anyone else says)
     2 the official diff of this exe (relay, signed by the maintainer)
     3 this PC's calibration
     4 the other players' agreed diff (relay, signed by the relay)
   A calibration or an agreed diff that says read mode is a diagnosis, no layer (diagnosis below).
   This PC calibrates (records its first window) unless an official diff exists or the shared verdict is read mode. A step-down
   is reported with its reason, which puts the exe in the maintainer's repair queue, and asks the automatic probe to run (with
   the runtime sample of services/runtime-sample.cjs). Read mode is never switched here: GalNative.textEffects(true, reason) only shows the hint in Alt+T (owner 2026-11-21). */
const {SelfCheck,traceLine,windowEvidence,reasonText,parseTrace,parseReader}=require('../core/self-check.cjs');
const auto=require('../core/auto-profile.cjs');

const Profiles=require('./adapt-components.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {supersedesGate}=require('../core/profiles/fata-morgana.cjs');
const feed=require('./auto-profile-feed.cjs');
const {RuntimeSample}=require('./runtime-sample.cjs');

let live=null;
function version(root){try{return require('./hook-verdict.cjs').appVersion(root);}catch{return '';}}
/* this copy's engine for the relay's game documents (services/auto-profile-feed.cjs layer): the library's name, else the profile's id */
function copyEngine(s){const e=String(s.input?.engine||'');return e||(s.profile?.engine&&s.profile.engine!=='unknown'?String(s.profile.engine):'');}
function feedEngine(s){const name=copyEngine(s)||engineOf(s);return name&&name!=='unknown'?require('../core/profiles/index.cjs').engineId(name):'';}
function engineOf(s){const h=s.reader.gal?.hooks;return String(h?.pageMode?.engine||s.profile?.engine||'');}
function cardinal(reader,why){setImmediate(()=>{try{require('./cardinal.cjs').kick(reader,why);}catch{}});}
function hookTrace(reader,line){try{reader.gal?.hooks?.trace?.(line);}catch{}}
function readMode(reader,reason){try{const g=reader.gal;if(g&&!g.textEffectsHold)g.textEffects(true,reason);}catch{}}
/* the profile with the chosen layer on top, handed to the kernel */
/* 2026-11-21 (docs/diff-layers.md) the outside layers of this exe for profileFor, stacked, each over the one before:
   shared (the players' agreed diff) <- auto (this PC's calibration) <- official (the maintainer's diff) <- stepDown (this PC's
   gate step-down, always last so a game that broke here can always fall back). choose() still names the deciding one (reason,
   read mode, whether to calibrate). */
/* 2026-12-23 (AGENTS.md: 读模式只能由用户手动开关，自动判断只能记录诊断和显示提示) an automatic verdict that says read mode is a diagnosis:
   this PC's calibration when no hide combination is over the line (core/auto-profile.cjs calibrate), the players' agreed diff when most
   of them failed. It is kept with its reason and shows the hint (choose -> readMode); it is no settings layer and is never "verified".
   Before this it was laid on the profile, and once a later window passed it came back as verified-local, which ends the engine file's
   advice for an uncalibrated game (core/profiles/index.cjs): a game calibrated "read" on its first play lost its in-place display for
   good. A record already on disk is read the same way, its file is not rewritten. The maintainer's signed diff and the gate's step-down
   (the calibration that ran before it, kept on top) are laid on as before. */
const diagnosis=rec=>!!rec&&rec.mode==='read'&&rec.source!=='gate'&&rec.source!=='official';
function admittedStored(s){return auto.calibrationAdmission(s.stored,{thresholds:s.profile?.selfCheck||{}}).eligible?s.stored:null;}
/* the input with what this run learned about the game (core/hook-native.cjs runInput: the engine the hook named, the exe hash) */
function profileInput(s,sh){const hooks=s.reader?.gal?.hooks,out=hooks?.runInput?hooks.runInput(s.input,runOfSession(s)):{...(s.input||{})};for(const k of ['sharedGame','shared','auto','officialGame','official','officialGameRev','officialRev','sharedGameRev','sharedRev','stepDown','match','prints','verifiedLocal','verifiedLocalBase','localThenHide','verifiedTrialRevision','user'])delete out[k];
 if(/^[0-9a-f]{64}$/.test(String(s.key||'')))out.exeSha256=s.key;
 /* the relay's two layers, each official or agreed (services/auto-profile-feed.cjs layer) */
 if(sh){if(sh.torchBound && sh.capabilityStatus)out.verifiedTrialRevision=sh.version?.rev;const put=(p,field)=>{if(!p||!p.settings||diagnosis(p))return;const f=(p.source==='official'?'official':'shared')+field;out[f]=p.settings;
 if(!field&&p.settings.page?.presentation&&(!sh.torchBound||sh.match!=='exe')){
  const page={...p.settings.page};delete page.presentation;out[f]={...p.settings,page};
 }out[f+'Rev']=p.rev|0;};put(sh.game,'Game');put(sh.version,'');if(sh.match)out.match=sh.match;}
 /* the game prints let a built-in seed (The Seed/) find its game by archive / script / VNDB / title */
 if(s.prints)out.prints=s.prints;
 if(s.reviewCandidate && sh===s.shared){
  out.official=s.reviewCandidate.settings;
  out.prints=s.reviewCandidate.prints;
 }
 return out;}
function verifiedLocal(s){const st=s.stored;
 return !!s.script&&st?.source!=='gate'&&!diagnosis(st)&&(st?.verifiedScript===s.script||st?.cold?.verdict==='pass'&&st.cold.measured?.length>0);}
/* the profile input of a library game (its original record: library engine, VNDB, presentation), as the reader binds it
   (services/reader.cjs applyGameProfile) and the launch prepares it (core/text-paths-launch.cjs) */
function gameInput(exe,original,title){const o=original&&typeof original==='object'?original:{},folder=exe?require('node:path').dirname(exe):'';
 let engine=String(o.library?.engine||o.engine||'');if(folder&&(!engine||/^unity$/i.test(engine)))try{
  const detected=require('../core/library.cjs').engineOf(folder)?.name||'';
  if(!engine||/^Unity \(/i.test(detected))engine=detected;
 }catch{}
 let steamAppId='';if(folder)try{steamAppId=require('node:fs').readFileSync(require('node:path').join(folder,'steam_appid.txt'),'utf8').trim().slice(0,12);}catch{}
 const vndb=String(o.vndbManual||o.library?.vndbId||'');
 return {engine,exe,title:String(title||''),folder,steamAppId,vndb,vndbLayoutKey:o.library?.presentation?.key,vndbLayout:vndb&&o.library?.presentation?.vnid===vndb?o.library.presentation.mode:null};}
/* 2026-12-22 (review of #2684: the launch called a TyranoScript game calibrated by its exe "nobody calibrated" and gave it the
   debugging switches) the profile a game will run with, known before it runs: the reader's input with this PC's layers for the exe,
   read as a bound session reads them (loadKey, inputOf). What only the run learns (the engine a hook names) is not in it. */
async function launchProfile(root,exe,{original,title,gameId}={}){const input=gameInput(exe,original,title);
 const s={reader:{root,gameId},exe,input,profile:Profiles.profileFor(input),key:'',stored:null,shared:null};
 let key='';try{key=await auto.exeKey(root,exe);}catch{}if(key)loadKey(s,key);
 return Profiles.profileFor(inputOf(s));}
function inputOf(s){const admitted=admittedStored(s),st=diagnosis(admitted)?null:admitted,sh=feed.forExe(s.shared,s.key,s.input?.exe||s.exe,{pinned:true}),out=profileInput(s,sh);
 /* a verified / owner-ok built-in seed is official: this PC's calibration is not layered under it (its unpinned calibrate.* would
    still say read); the active gate step-down stays last */
 const seedOk=['verified','owner-ok'].includes(s.profile?.seedStatus);
 if(st?.source==='gate'){if(st.settings&&!supersedesGate(out,st))out.stepDown=st.settings;}
 else if(st?.settings&&verifiedLocal(s)){out.verifiedLocal=st.settings;
  /* verified over an engine file's advice for an uncalibrated game (core/auto-profile.cjs record base): it stays over that advice */
  if(st.base==='engine-uncalibrated')out.verifiedLocalBase=st.base;}
 else if(st?.settings&&!seedOk)out.auto=st.settings;
 /* measured while it calibrated, then hid (core/auto-profile.cjs record thenHide) */
 if(st?.thenHide===true&&(out.auto||out.verifiedLocal))out.localThenHide=true;
 if(s.confirmedPresentation)out.confirmedPresentation=s.confirmedPresentation;
 /* the engine switches the player turned on for this exe (游戏详情 → 游戏设置 · 原位显示), read when the exe key was bound */
 if(s.user)out.user=s.user;
 if(s.confirmedPresentation)out.auto={...out.auto,page:{...out.auto?.page,presentation:s.confirmedPresentation}};
 return out;}
function applyLayer(s){try{const p=require('../core/owner-tests.cjs').apply(Profiles.profileFor(inputOf(s)),s.reader.gal?.hooks?.ownerTestGrant,{exe:s.exe,engine:s.profile?.engine});s.profile=p;/* Cardinal's tape keeps the lines this game's rules replay */require('../core/cardinal/tape.cjs').keep(p.cardinal?.lines);s.reader.gal?.setGameProfile?.(p,s.input,runOfSession(s));s.reader.recallFont?.();}catch{}}
/* which layer wins (see above) */
function choose(s){const st=admittedStored(s),sh=feed.forExe(s.shared,s.key,s.input?.exe||s.exe,{pinned:true});
 const gate=st?.source==='gate',superseded=gate&&supersedesGate(profileInput(s,sh),st);
 if(gate&&!superseded)return {from:'local-gate',mode:'read',settings:st.settings,reason:st.reason||''};
 if(st&&verifiedLocal(s))return {from:'local',mode:st.mode,settings:st.settings,reason:st.reason||''};
 if(sh&&sh.source==='official')return {from:'official',mode:sh.mode,settings:sh.settings,reason:sh.mode==='read'?'官方差分：这部游戏只显示译文':''};
 /* 2026-11-21 (1.4.22 test, ファタモルガーナの館: a calibration this PC stored as read mode took the game out of the hide mode the
    owner confirmed) a built-in seed that is verified or owner-ok is official too: this PC's own calibration does not override it
    (the gate's step-down above still does) */
 {const ss=superseded?'owner-ok':s.profile?.seedStatus;if(ss==='verified'||ss==='owner-ok'||ss==='read')return {from:'seed',mode:ss==='read'?'read':'hide',settings:null,reason:ss==='read'?'内置 seed：这部游戏只显示译文':''};}
 if(st)return {from:'local',mode:st.mode,settings:st.settings,reason:st.reason||''};
 if(sh)return {from:'shared',mode:sh.mode,settings:sh.settings,reason:sh.mode==='read'?'多数玩家在这部游戏上自检未过线':''};
 return null;}
function settle(s){const shared=feed.forExe(s.shared,s.key,s.input?.exe||s.exe,{pinned:true});const c=choose(s);const was=s.from;s.layer=c?.settings||null;s.from=c?.from||'';
 if(c&&c.mode==='read')readMode(s.reader,c.reason);
 /* nothing to record when the result is already decided for this exe */
 /* a candidate (the relay found it by the binary or the game, not this exe) does not stop the recording: if the gate refuses it
    the first window is this PC's calibration */
 if((!s.stored||s.stored.source!=='gate')&&(s.from==='seed'||!s.stored&&shared?.exact!==false&&(shared?.source==='official'||shared?.mode==='read'))&&s.check.recording){s.check.recording=null;s.calibrated=true;}
 if(was!==s.from||c)return c;return null;}

/* profile: the game's layered profile without the auto layer; input: its profileFor input */
/* 2026-12-22 the exe hash step of a run (core/hook-native.cjs runOf): it always ends, with the hash or with '' when it cannot be made,
   and its result is the run's whatever happens to this session (started first in start, so a session that fails to start still ends
   it). known: the hash this PC already has; bind: the live session takes the hash before it is the run's fact, so the profile made
   again for it (core/hook-native.cjs runFact) has this session's layers. */
function hashStep(reader,exe,run,known,bind){const done=k=>{try{if(k)bind(k);}catch{}try{reader.gal?.hooks?.exeHashed?.(k||'',run);}catch{}return k||'';};
 if(known)return Promise.resolve(done(known));
 return Promise.resolve().then(()=>auto.exeKey(reader.root,exe)).then(done,()=>done(''));}
const runOfSession=s=>HookNative.runOf(s.pid,s.birth);
function start(reader,exe,profile=null,input=null,options={}){stop();
 const run=HookNative.runOf(reader.gamePid,reader.gameBirth);let known='';try{known=options.key||auto.exeKeySync(reader.root,exe);}catch{}
 let session=null;hashStep(reader,exe,run,known,k=>{if(session&&live===session&&!session.key){bindKey(session,k);applyLayer(session);}});
 profile=profile||Profiles.profileFor({exe});input=input||{exe};
 const s={reader,exe,pid:Number(reader.gamePid),birth:String(reader.gameBirth||''),key:'',input,profile,stored:null,shared:null,layer:null,from:'',calibrated:false,skipFeed:!!options.skipFeed,ver:version(reader.root)};
 if(options.reviewCandidate && options.skipFeed)s.reviewCandidate=options.reviewCandidate;
 /* options.quiet (ms, the reader's own run): a window's work waits until no line came for that long */
 s.quiet=Number(options.quiet)||0;s.waiting=[];
 s.check=new SelfCheck({thresholds:profile.selfCheck||{},record:true,onWindow:r=>s.quiet&&!r.final?whenQuiet(s,r):windowDone(s,r)});
 /* the runtime sample only with the player's consent (runtime-sample.cjs enabled, default off) */
 s.sample=require('./runtime-sample.cjs').enabled(reader.root)?new RuntimeSample({exe,engine:profile.engine,app:s.ver}):null;
 live=s;session=s;
 if(reader.gal?.hooks){reader.gal.hooks.beforeDialogue=message=>{if(live===s)seedBoundary(reader,message);};
  /* the hook learned the engine (core/hook-native.cjs learnEngine): the profile again, with this session's layers */
  reader.gal.hooks.reprofile=run=>{if(live!==s||run!==runOfSession(s))return false;applyLayer(s);return true;};}
 if(known)bindKey(s,known);
 return s;}
/* what this PC holds for the exe key: the player's engine switches, the script print, the stored calibration (admitted or not), the
   relay's layers. Read the same for a bound session (bindKey) and for a launch (launchProfile) */
function loadKey(s,key){const {reader}=s;s.key=key;s.user=require('./engine-options.cjs').layer(reader.root,key);const script=require('./original-text.cjs').contributionScript(reader.root,s.exe,reader.gameId);s.script=script;s.prints={exe:key,script};s.confirmedPresentation=require('./presentation.cjs').read(reader.root,key,script);s.stored=auto.load(reader.root,key,script);
 const admission=auto.calibrationAdmission(s.stored,{thresholds:s.profile?.selfCheck||{}});
 if(!admission.eligible){s.stored=null;s.calibrationPending=admission.missing;}
 s.shared=s.skipFeed?null:feed.layer(feed.cached(reader.root,key),key,{exe:s.exe,script,engine:copyEngine(s)});if(s.shared&&feed.rejected(reader.root,key,s.shared))s.shared=null;
 return admission;}
function bindKey(s,key){const {reader}=s;const admission=loadKey(s,key),script=s.script;
 /* calibrate, then hide: this exe's layout is kept on this PC only (core/auto-profile.cjs layoutStore) */
 {const hooks=reader.gal?.hooks;if(hooks){hooks.layoutStorage={run:runOfSession(s),load:game=>auto.layoutLoad(reader.root,key,game),save:(l,game)=>auto.layoutStore(reader.root,key,l,game)};
   /* and how it paints its letters (core/glyph-look.cjs) */
   hooks.lookStorage={run:runOfSession(s),load:()=>auto.lookLoad(reader.root,key),save:l=>auto.lookStore(reader.root,key,l)};
   /* and what the native layers that know no engine learned about it (core/engine-learned.cjs) */
   hooks.learnedStorage={run:runOfSession(s),load:layer=>auto.learnedLoad(reader.root,key,layer),save:(layer,text)=>auto.learnedStore(reader.root,key,layer,text)};}}
 if(!admission.eligible){hookTrace(reader,'selfCheck calibration pending key='+key+' missing='+admission.missing.join(','));reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'calibrationPending',key,reason:'观测不足，等待重新校准',missing:admission.missing});}
 s.calibrated=!!s.stored;if(s.stored)s.check.recording=null;
 if(s.reviewCandidate){
  const candidate=s.reviewCandidate;
  if(candidate.key!==key)throw Error('LIVE_REVIEW_EXE');
  const version={source:'official',settings:candidate.settings,mode:candidate.mode,rev:candidate.rev};
  s.shared={...version,version,exact:true,match:'exe'};
 }
 if(s.shared?.torchBound&&!s.check.w.lines&&!s.check.windows.length)s.check.t={...s.check.t,...Profiles.profileFor(inputOf(s)).selfCheck};
 const c=settle(s);
 if(s.stored?.source==='gate'&&c?.from!=='local-gate')reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'gateSuperseded',key,previousAt:s.stored.at,layer:c?.from||'none'});
 reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'bound',key,pid:s.pid,birth:s.birth,layer:s.from||'none',mode:c?.mode||'',calibrating:!s.calibrated});
 hookTrace(reader,'selfCheck key='+key+' layer='+(s.from||'none')+(c?' mode='+c.mode:'')+(s.calibrated?'':' calibrating (first '+s.check.t.window+' lines)'));
 /* the relay's copy is refreshed in the background (hot update: a new diff applies at once) */
 /* the relay is asked with every fingerprint (core/game-print.cjs): exe, head, pe, main archive, Steam, VNDB, title, engine */
 if(!s.skipFeed)new Promise(res=>setImmediate(()=>{try{s.prints=require('../core/game-print.cjs').prints(s.exe,{exe:key,script,title:s.input?.title||'',steamAppId:s.input?.steamAppId||'',vndb:s.input?.vndb||'',engine:feedEngine(s)});}catch{s.prints={exe:key,script,engine:feedEngine(s)};}res(s.prints);}))
  .then(prints=>feed.refresh(reader.root,key,{prints,exe:s.exe})).then(v=>{if(live!==s)return;const l=feed.layer(v,key,{exe:s.exe,script,engine:copyEngine(s)});if(l?.torchBound||l?.ordinaryHash||s.shared?.ordinaryHash&&!l){stageSeed(reader.root,key);return;}if(!l||s.shared?.torchBound||feed.cached(reader.root,key)?.torchQuarantined||feed.rejected(reader.root,key,l)||JSON.stringify(l)===JSON.stringify(s.shared))return;s.shared=l;const before=s.from;settle(s);
  if(s.from!==before||s.from==='official'||s.from==='shared'){hookTrace(reader,'selfCheck fetched key='+key+' '+l.source+' match='+l.match+' mode='+l.mode+' layer='+(s.from||'none'));applyLayer(s);}}).catch(()=>{});
 /* a window that closed before the key was known */
 if(s.pending){const r=s.pending;s.pending=null;windowDone(s,r);}}

/* 2027-01-02 (the cloud's games): a window closes with a line that is not on the screen yet, and calibrating, saving and making the profile
   again kept that line back for 80 to 360 ms. A game that never pauses is not waited for longer than QUIET_MAX. */
const QUIET_MAX=20000;
function whenQuiet(s,r){s.waiting.push(r);if(s.waiting.length>1)return;const from=Date.now();
 const look=()=>{const left=Math.min(s.lineAt+s.quiet,from+QUIET_MAX)-Date.now();if(left>0){s.waitTimer=setTimeout(look,left);s.waitTimer.unref?.();return;}judge(s);};
 s.waitTimer=setTimeout(look,s.quiet);s.waitTimer.unref?.();}
function judge(s){clearTimeout(s.waitTimer);for(const r of s.waiting.splice(0))windowDone(s,r);}
function windowDone(s,r){if(live!==s)return;const {reader}=s;
 if(!s.key){s.pending=r;return;}
 hookTrace(reader,traceLine(r));
 reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'window',key:s.key,pid:s.pid,birth:s.birth,...windowEvidence(r),window:r.window,lines:r.lines,pass:r.pass,over:r.over.join(','),layer:s.from||'none',...Object.fromEntries(Object.entries(r.metrics).map(([k,v])=>[k,v==null?-1:v]))});
 if(r.window===1&&s.sample){/* the fingerprints the relay matches diffs by (core/game-print.cjs); the exe hash is known, the rest is small reads */
  let prints=null;try{prints=require('../core/game-print.cjs').prints(s.exe,{exe:s.key,title:s.input?.title||'',steamAppId:s.input?.steamAppId||'',engine:engineOf(s)});}catch{}
  /* the window's verdict decides whether its pictures may leave this PC (runtime-sample.cjs shotPolicy) */
  try{s.sample.save(reader.root,s.key,prints,{pass:r.pass,metrics:r.metrics,thresholds:s.check.t});}catch{}}
 const engine=feedEngine(s);
 /* 2026-11-21 (owner: 非精确命中的下发差分只是候选) a diff the relay found by the binary or the game identity, not this exe: its
    first window decides. Over a threshold: this PC stops using it (remembered until the relay hands out another), falls back to its
    own calibration of this window or read mode, and reports it, so the repair queue gets this exe's version layer */
 if(r.window===1&&s.shared&&s.shared.exact===false&&!r.pass){const l=s.shared;const why='同游戏新版本：下发差分（match='+l.match+'）第一个窗口未过线：'+reasonText(r.over);
  feed.reject(reader.root,s.key,l,why);s.shared=null;hookTrace(reader,'selfCheck candidate refused key='+s.key+' match='+l.match+' over='+r.over.join(','));
  reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'candidateRefused',key:s.key,match:l.match,over:r.over.join(',')});
  const rec={...auto.stepDown(null,{key:s.key,engine,exe:s.exe,version:s.ver,trip:{window:r.window,over:r.over,metrics:r.metrics,reason:why},window:r}),reason:why};
  feed.report(reader.root,rec,{prints:s.prints}).catch(()=>{});try{require('./probe-auto.cjs').kick(reader.root);}catch{}
  settle(s);applyLayer(s);}
 if(!s.calibrated){s.calibrated=true;let res;try{res=auto.calibrate(s.check.recording||[],{thresholds:s.check.t});}catch(e){hookTrace(reader,'selfCheck calibration failed '+String(e?.message||e).slice(0,120));return;}
  const rec=auto.record({key:s.key,engine,exe:s.exe,version:s.ver,source:'calibration',result:res,base:auto.baseOf(s.profile),thenHide:s.profile?.placement?.calibrateThenHide===true});try{auto.store(reader.root,s.key,rec,s.script);}catch{}s.stored=rec;s.check.recording=null;
  hookTrace(reader,'selfCheck calibrated key='+s.key+' mode='+res.mode+' settings='+JSON.stringify(rec.settings)+(res.reason?' reason='+res.reason:''));
  reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'calibrated',key:s.key,mode:res.mode,reason:res.reason||'',cost:res.score.cost});
  settle(s);applyLayer(s);feed.report(reader.root,rec,{prints:s.prints}).catch(()=>{});cardinal(reader,'calibrated');return;}
 /* Cardinal scores the seed once the self-check has its first window (services/cardinal.cjs: background, at most every cardinal.minIntervalMin) */
 if(r.window===1)cardinal(reader,'self-check');
 if(r.pass&&s.from==='local'&&s.script&&s.stored&&!diagnosis(s.stored)&&!verifiedLocal(s)){
  s.stored={...s.stored,verifiedScript:s.script};try{auto.store(reader.root,s.key,s.stored,s.script);}catch{}
 }
 if(r.pass||s.from==='local-gate'||reader.gal?.textEffectsHold||reader.gal?.readHint)return;
 /* under a verified / owner-ok built-in seed the gate steps down only for damage the player sees (lines dropped, the original
    visible, a line drawn twice); a low pairing or a choice count alone is the measurement's own limit on such a game (ファタ's
    opening effects: pair=0.05 while every line was drawn), not a reason to leave the mode the seed was confirmed in */
 if(s.from==='seed'&&!r.over.some(k=>['dropRate','hideVisible','repeatRate'].includes(k))){hookTrace(reader,'selfCheck seed kept key='+s.key+' over='+r.over.join(',')+' (no visible damage)');return;}
 const trip={window:r.window,over:r.over,metrics:r.metrics,reason:reasonText(r.over)};
 const rec=auto.stepDown(s.stored,{key:s.key,engine,exe:s.exe,version:s.ver,trip,window:r});try{auto.store(reader.root,s.key,rec,s.script);}catch{}s.stored=rec;
 hookTrace(reader,'selfCheck step down key='+s.key+' layer='+(s.from||'none')+' -> read: '+trip.reason);
 reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'stepDown',key:s.key,window:r.window,over:r.over.join(','),reason:trip.reason,layer:s.from||'none'});
 settle(s);applyLayer(s);
 /* the repair queue: the report carries the reason; the automatic probe (with the runtime sample) is asked to run */
 feed.report(reader.root,rec,{prints:s.prints}).catch(()=>{});try{require('./probe-auto.cjs').kick(reader.root);}catch{}}

function stop(){const s=live;if(s)judge(s);live=null;if(!s)return null;
 try{if(s.key)s.reader.logVisibility?.({type:'layoutDiagnostic',kind:'selfCheck',what:'sessionEnd',key:s.key,pid:s.pid,birth:s.birth,closedWindows:s.check.windows.length,pendingLines:s.check.w.lines,gameplayAcceptance:'unverified'});}catch{}
 try{s.check.flush();}catch{}return s;}
/* 重新校准: forget this PC's diff, ignore the relay for this run, record the next window again */
function recalibrate(reader){const s=live;const exe=s?.exe||reader.gameExe;if(!exe)return false;const input=s?.input||{exe};const base=Profiles.profileFor(input);const key=s?.key||auto.exeKeySync(reader.root,exe);
 if(key)auto.clear(reader.root,key,s?.script);hookTrace(reader,'selfCheck recalibrate key='+(key||'?'));live=null;const n=start(reader,exe,base,input,{skipFeed:true,key});if(n){n.layer=null;applyLayer(n);}reader.gal?.hooks?.layoutRecheck?.();return true;}
const speakerOf=()=>{try{return String(live?.reader?.gal?.hooks?.state?.hookSpeaker||'');}catch{return '';}};
function sampleEvent(s,e){if(!e||!s.sample||s.sample.done)return;const want=s.sample.event(e,speakerOf());if(want==='shot'){try{const g=s.reader.gal;/* the whole client area: full size for this PC, a small copy that may be uploaded (runtime-sample.cjs) */if(g?.clientShot)g.clientShot().then(m=>{if(m?.full)s.sample.shot(m.full,m.small);}).catch(()=>{});else g?.sceneShot?.().then(m=>{if(m?.jpeg)s.sample.shot(m.jpeg);}).catch(()=>{});}catch{}}}
/* the sample sees each event before the check, so the line that closes the first window is in it */
const feedTrace=line=>{const s=live;if(!s)return;try{const e=parseTrace(line);if(e?.kind==='line')s.lineAt=Date.now();if(s.sample&&!s.sample.done&&!String(line).startsWith('selfCheck'))s.sample.rawTrace(line);if(!e)return;sampleEvent(s,e);s.check.event(e);}catch{}};
const feedReader=msg=>{const s=live;if(!s)return;try{const e=parseReader(msg);if(s.sample&&!s.sample.done&&msg?.type!=='hostFrame'&&msg?.kind!=='selfCheck')s.sample.rawReader(msg);if(!e){if(msg?.kind==='cardinalPair')s.check.reader(msg);return;}sampleEvent(s,e);s.check.event(e);}catch{}};
/* diagnostics: the running game's record + its windows, for info.json */
function diagnostic(){const s=live;if(!s)return null;return auto.diagnostic(s.stored,s.check.windows,s.check.w.lines);}
function setPresentation(root,key,mode){if(live?.key===key&&live.reader.root===root){live.confirmedPresentation=mode;applyLayer(live);}}
function stageSeed(root,key){
 if(live?.reader.root===root&&live.key===key&&!live.skipFeed)live.seedPending=true;
}
function seedBoundary(reader,message){
 const s=live;
 if(!s||s.reader!==reader||!Number.isSafeInteger(message.hookSequence)||typeof message.hookSource!=='string'||
    message.hookSourceContinues||message.hookRecovering||['ocr','history'].includes(message.hookSourceOrigin))return;
 if(message.hookSequence<=(s.seedSequence??-1))return;
 s.seedSequence=message.hookSequence;
 if(!s.seedPending)return;
 const answer=feed.cached(reader.root,s.key);
 const shared=feed.layer(answer,s.key,{exe:s.exe,engine:copyEngine(s)});
 const previousOrdinary=s.shared?.ordinaryHash;
 if(!answer?.torchQuarantined&&!shared?.torchBound&&!shared?.ordinaryHash&&!previousOrdinary)return;
 if(shared&&feed.rejected(reader.root,s.key,shared))return;
 s.seedPending=false;
 const applied=answer?.torchPublication?.hash||shared?.ordinaryHash||shared?.stamp||'revoked';
 if(s.seedApplied===applied)return;
 s.seedApplied=applied;
 const previous=s.profile;
 s.shared=shared;
 settle(s);
 applyLayer(s);
 if(JSON.stringify(previous.selfCheck)!==JSON.stringify(s.profile.selfCheck))
  reader.gal?.hooks?.notify?.({hookNotice:'Seed 已更新，自检窗口参数在下次启动游戏后生效',hookNoticeAt:Date.now()});
}
module.exports={stageSeed,seedBoundary,setPresentation,start,stop,recalibrate,feedTrace,feedReader,diagnostic,current:()=>live,choose,inputOf,gameInput,launchProfile};
