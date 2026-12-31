// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-21 (owner: 游戏差分全自动生成) the local half of the automatic game diff: first-play calibration and the stored result.
   A game without a stored diff plays its first self-check window (core/self-check.cjs, 20 hook lines) as usual; that window's
   events are the recording. calibrate() enumerates the few tunable keys of a game diff, predicts the six self-check metrics of
   every combination from the recording, and keeps the best one that passes every threshold; when none passes the game plays in
   read mode. Nothing is shown and nothing is re-run on screen: the prediction works on the recording only.

   Tunable keys (the same paths as core/profiles/defaults.cjs, so the stored settings are a game diff layer as is):
     calibrate.positionSource  'engine' | 'glyph' | 'ocr'   where the Japanese line is anchored (only sources the recording measured)
     calibrate.textBox         {x,y,w,h} game client px     the union of the engine's first boxes (derived, not enumerated)
     page.effectFrames         null | true                   repaints of one line are one line (fade / whisper effects)
     choice.filters            kernel | []                   kernel filters vs none
     calibrate.hideMethod      'hide' | 'read'               hide + redraw, or read mode (the fallback)
   Prediction rules (each one is what the kernel does with that key):
     - effectFrames=true: a dropped line that comes with the game's effect frames is kept as one line, but the game paints those
       frames itself, so the line counts as visible original instead (text effects cannot be hidden line by line, 2026-11-21).
     - choice.filters=[]: a filtered choice event is shown in full; when its raw options were effect frames the reader now shows
       garbage options, which counts as a mismatch too.
     - a position source the recording has no sample of is unmeasured and cannot be chosen.
   The stored file (data/config/auto-profiles/<key>.json, schema in docs/auto-profile.md) is newest-wins: a new calibration or a
   gate trip replaces it; 重新校准 deletes it. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),tick=require('./request-cache.cjs');
const {SelfCheck,DEFAULTS,reasonText,effectFrame,windowEvidence}=require('./self-check.cjs');
const SCHEMA=1;
/* only keys and values core/profiles/domains.cjs allows: a stored or uploaded diff is data the kernel already understands */
const cleanSettings=s=>require('./profiles/domains.cjs').clean(s).value;

function dir(root){return path.join(root,'data','config','auto-profiles');}
/* 2026-11-21 (owner: 「key 用 exe 文件哈希（同名不同版本各自一份）」) the key of a game diff is the SHA-256 of the game's program file:
   its 64 hex digits. Two versions of one game (a patch, a Steam update, a Chinese exe) are two diffs; a renamed copy
   of the same file is the same one. Never a path or a title, so it can be uploaded. */
const KEY=/^[0-9a-f]{64}$/;
const keyFor=({hash}={})=>KEY.test(String(hash||'').toLowerCase())?String(hash).toLowerCase():'';
/* the hash of a program file, remembered by path + size + mtime (data/config/exe-hashes.json), so a game start needs no read */
const hashFile=root=>path.join(root,'data','config','exe-hashes.json');
function statKey(executable){try{const s=tick.stat(executable);return s?.isFile()?path.resolve(executable).toLowerCase()+'|'+s.size+'|'+Math.floor(s.mtimeMs):'';}catch{return '';}}
function readHashes(root){try{const v=JSON.parse(fs.readFileSync(hashFile(root),'utf8'));return v&&typeof v==='object'?v:{};}catch{return {};}}
/* 2026-12-08 (perf): exeKeySync runs for every library game on every home request; the file is parsed again only when its
   size or time changed (exeKey's own write drops the parsed copy) */
let known=null;
function knownHashes(root){const file=hashFile(root);const st=tick.stat(file);if(!st)return {};const stamp=st.size+'|'+st.mtimeMs;
 if(known?.file===file&&known.stamp===stamp)return known.value;const value=readHashes(root);known={file,stamp,value};return value;}
function exeKeySync(root,executable){const k=statKey(executable);const h=k&&knownHashes(root)[k];return h?keyFor({hash:h}):'';}
async function exeKey(root,executable){const known=exeKeySync(root,executable);if(known)return known;const k=statKey(executable);if(!k)return '';
 const hash=await new Promise((resolve)=>{const h=crypto.createHash('sha256');fs.createReadStream(executable).on('data',d=>h.update(d)).on('error',()=>resolve('')).on('end',()=>resolve(h.digest('hex')));});if(!hash)return '';
 try{const all=readHashes(root);all[k]=hash;const keys=Object.keys(all);for(const old of keys.slice(0,Math.max(0,keys.length-500)))delete all[old];fs.mkdirSync(path.dirname(hashFile(root)),{recursive:true});const tmp=hashFile(root)+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(all));fs.renameSync(tmp,hashFile(root));known=null;tick.forget('stat',hashFile(root));}catch{}
 return keyFor({hash});}
function recordName(key,script){return key+(/^[a-f0-9]{64}$/.test(script)?'.'+script:'')+'.json';}
function load(root,key,script){if(!key)return null;try{const v=JSON.parse(fs.readFileSync(path.join(dir(root),recordName(key,script)),'utf8').replace(/^﻿/,''));return v&&v.schema===SCHEMA?v:null;}catch{return null;}}
function store(root,key,value,script){if(!key)return;const d=dir(root);fs.mkdirSync(d,{recursive:true});const f=path.join(d,recordName(key,script));fs.writeFileSync(f+'.tmp',JSON.stringify(value,null,2));fs.renameSync(f+'.tmp',f);}
function clear(root,key,script){if(!key)return false;/* one script's record: the layout is the whole exe's, its other scripts still use it */if(!/^[a-f0-9]{64}$/.test(script)){layoutClear(root,key);learnedStore(root,key,null,null);lookStore(root,key,null);}try{fs.unlinkSync(path.join(dir(root),recordName(key,script)));return true;}catch{return false;}}
/* 2026-12-23 calibrate, then hide (placement.calibrateThenHide, core/layout-learn.cjs): where this exe draws its text, read off the
   lines it drew on this PC. Kept beside the calibration record, in a file of its own (<key>.layout.json): the record is replaced
   whole by every calibration and is what a report uploads; the layout is neither. It never leaves this PC (sharing it is the
   maintainer's decision, not taken). Clearing the exe's record drops it too; clearing one script's record does not. */
const LAYOUT='megulit.layout/1';
/* game: one program, many games (an emulator): the text stream the lines come from, a file for each (<key>.<16 hex>.layout.json) */
const layoutFile=(root,key,game)=>path.join(dir(root),key+(game?'.'+crypto.createHash('sha256').update(String(game)).digest('hex').slice(0,16):'')+'.layout.json');
function layoutClear(root,key){layoutStore(root,key,null);let files=[];try{files=fs.readdirSync(dir(root));}catch{}
 for(const f of files)if(f.startsWith(key+'.')&&/^[0-9a-f]{16}\.layout\.json$/.test(f.slice(key.length+1)))try{fs.unlinkSync(path.join(dir(root),f));}catch{}}
const num=v=>typeof v==='number'&&Number.isFinite(v);
function layoutValid(l){return !!l&&typeof l==='object'&&Array.isArray(l.client)&&l.client.length===2&&l.client.every(v=>num(v)&&v>0&&v<=16384)&&
 Array.isArray(l.origin)&&l.origin.length===2&&l.origin.every(v=>num(v)&&Math.abs(v)<=16384)&&num(l.em)&&l.em>=6&&l.em<=400&&num(l.spacing)&&Math.abs(l.spacing)<=40&&
 (l.linePitch==null||num(l.linePitch)&&l.linePitch>0&&l.linePitch<=2000)&&Array.isArray(l.width)&&num(l.width[0])&&(l.width[1]==null||num(l.width[1]))&&
 (l.startRule==null||['hang','pull','none'].includes(l.startRule))&&(l.fonts==null||Array.isArray(l.fonts)&&l.fonts.length<=8&&l.fonts.every(f=>typeof f==='string'&&f.length<=80))&&Number.isInteger(l.seen)&&Number.isInteger(l.wrapped)&&(l.place==null||require('./one-line-place.cjs').placeValid(l.place));}
/* trusted: a layout kept by a build before the checks of core/layout-learn.cjs (its file has no `returns` at all) was hidden from the first
   line with: it still is (no lines held for a check, no give-back, the glyph layer blanks unless this game was seen to keep its glyphs).
   Every file written here has `returns`, so a layout learned now is checked as before. */
function layoutLoad(root,key,game=''){if(!KEY.test(String(key||'')))return null;try{const v=JSON.parse(fs.readFileSync(layoutFile(root,key,game),'utf8'));return v&&v.schema===LAYOUT&&layoutValid(v.layout)?(Object.hasOwn(v.layout,'returns')?v.layout:{...v.layout,trusted:true}):null;}catch{return null;}}
/* how this exe paints its letters (core/glyph-look.cjs), one look for every colour its lines come in: '-' = the engine names none */
const LOOK='megulit.look/1',lookFile=(root,key)=>path.join(dir(root),key+'.look.json');
const lookValid=l=>!!l&&/^[0-9a-f]{6}$/.test(l.fill||'')&&/^(?:[0-9a-f]{6})?$/.test(l.edge??'x')&&['line','shadow','stem'].every(k=>num(l[k])&&l[k]>=0&&l[k]<=1);
const lookMore=l=>({...(num(l.level)&&l.level>0&&l.level<=1?{level:l.level}:{}),...(Array.isArray(l.run)&&l.run.length===2&&l.run.every(c=>/^[0-9a-f]{6}$/.test(c))?{run:l.run.slice()}:{}),...(l.dark===true?{dark:true}:{}),...(num(l.tall?.by)&&l.tall.by>.2&&l.tall.by<2&&/^[ぁ-ヺ一-鿿]{4,12}$/.test(l.tall.of||'')?{tall:{by:l.tall.by,of:l.tall.of,...(num(l.tall.wide)&&l.tall.wide>.2&&l.tall.wide<2?{wide:l.tall.wide}:{})}}:{})});
/* earlier: how bright a line already read is beside the newest one */
const looksOf=v=>({...Object.fromEntries(Object.entries(v&&typeof v==='object'?v:{}).filter(([k,l])=>/^(?:-|[0-9a-f]{6})$/.test(k)&&lookValid(l)).slice(0,16).map(([k,l])=>[k,{fill:l.fill,edge:l.edge,line:l.line,shadow:l.shadow,stem:l.stem,...lookMore(l)}])),...(v?.earlier?.dim>0&&v.earlier.dim<=1?{earlier:{dim:v.earlier.dim}}:{})});
function lookLoad(root,key){if(!KEY.test(String(key||'')))return null;try{const v=JSON.parse(fs.readFileSync(lookFile(root,key),'utf8')),looks=v?.schema===LOOK?looksOf(v.looks):{};return Object.keys(looks).length?looks:null;}catch{return null;}}
function lookStore(root,key,looks){if(!KEY.test(String(key||'')))return false;const f=lookFile(root,key),kept=looksOf(looks);
 try{if(!looks){fs.unlinkSync(f);return true;}if(!Object.keys(kept).length)return false;
  fs.mkdirSync(dir(root),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify({schema:LOOK,key,looks:kept},null,2));fs.renameSync(f+'.tmp',f);return true;}catch{return false;}}
function layoutStore(root,key,layout,game=''){if(!KEY.test(String(key||'')))return false;const f=layoutFile(root,key,game);
 try{if(!layout){fs.unlinkSync(f);return true;}if(!layoutValid(layout))return false;
  const l={client:layout.client.slice(0,2),vertical:layout.vertical===true,origin:layout.origin.slice(0,2),em:layout.em,spacing:layout.spacing,linePitch:layout.linePitch??null,width:[layout.width[0],layout.width[1]??null],startRule:layout.startRule??null,seen:layout.seen,wrapped:layout.wrapped,...(layout.place?{place:{space:layout.place.space,kx:layout.place.kx,ky:layout.place.ky,dx:layout.place.dx,dy:layout.place.dy}}:{}),...(layout.fonts?.length?{fonts:layout.fonts.slice()}:{}),...(/^#[0-9a-f]{6}$/.test(layout.ink||'')?{ink:layout.ink}:{}),...(layout.flush===true?{flush:true}:{}),...(layout.redraws===true?{redraws:true}:{}),...(layout.reaches===false?{reaches:false}:{}),returns:typeof layout.returns==='boolean'?layout.returns:null,...(layout.proved===true?{proved:true}:{}),...(layout.looked===true?{looked:true}:{}),...(layout.trusted===true?{trusted:true}:{})};
  fs.mkdirSync(dir(root),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify({schema:LAYOUT,key,at:new Date().toISOString(),layout:l},null,2));fs.renameSync(f+'.tmp',f);return true;}catch{return false;}}


/* candidates: every combination of the enumerated keys */
function candidates(measuredSources){const out=[];const sources=measuredSources.length?measuredSources:[null];
 for(const positionSource of sources)for(const effectFrames of [null,true])for(const filters of ['kernel','none'])out.push({hideMethod:'hide',positionSource,effectFrames,filters});
 out.push({hideMethod:'read',positionSource:null,effectFrames:null,filters:'kernel'});return out;}

/* predicted window of one candidate: a SelfCheck fed the recording, with the candidate's rules applied to the events */
function predict(recording,cand,thresholds){const sc=new SelfCheck({thresholds,record:false});sc.t.window=1e9;
 if(cand.hideMethod==='read'){/* the original stays and the reader shows only the translation: nothing to hide, drop, place or pick */
  for(const e of recording)if(e.kind==='line')sc.event(e);const r=sc.score();for(const k of Object.keys(r.metrics))r.metrics[k]=k==='choiceMismatch'?0:null;r.over=[];r.pass=true;return r;}
 let lastEffect=-Infinity,lastAux=[];const effectWindow=2500;
 for(const e of recording){
  if(e.kind==='aux'){if(e.texts.some(effectFrame))lastEffect=e.at;lastAux=e;sc.event(e);continue;}
  if(e.kind==='drop'&&cand.effectFrames===true&&Number.isFinite(e.at)&&e.at-lastEffect<=effectWindow){/* kept as one line, painted by the game */sc.event({kind:'line',at:e.at,chars:e.chars,seq:-1});sc.event({kind:'hide',at:e.at,seq:-1e6-sc.w.lines,visible:true});continue;}
  if(e.kind==='choice'&&cand.filters==='none'){const garbage=lastAux&&Number.isFinite(e.at)&&e.at-lastAux.at<=1500&&lastAux.texts?.some(effectFrame);sc.event({...e,shown:garbage?0:e.raw});continue;}
  if(e.kind==='box'&&cand.positionSource&&cand.positionSource!=='engine')continue;
  sc.event(e);}
 return sc.score();}
/* lower is better: each metric as a share of its limit, summed; read mode is always last among passing ones */
function cost(r,t){const m=r.metrics;let c=0;
 if(m.hideVisible!=null)c+=m.hideVisible/t.hideVisible;if(m.dropRate!=null)c+=m.dropRate/t.dropRate;if(m.repeatRate!=null)c+=m.repeatRate/t.repeatRate;
 c+=m.choiceMismatch/Math.max(1,t.choiceMismatch);if(m.positionPx!=null)c+=m.positionPx/(r.positionLimit||t.positionPx);if(m.pairRate!=null)c+=(1-m.pairRate)/(1-t.pairRate);return Math.round(c*1000)/1000;}
function textBox(recording){const b=recording.filter(e=>e.kind==='box');if(b.length<3)return null;const x=Math.min(...b.map(e=>e.x)),y=Math.min(...b.map(e=>e.y)),r=Math.max(...b.map(e=>e.x+e.w)),bt=Math.max(...b.map(e=>e.y+e.h));return {x,y,w:r-x,h:bt-y,client:[b[0].cw,b[0].ch]};}

/* A non-failing window is not proof that hiding worked: absent sensors stay null. Choice coverage is only
   required when choices exist; the ordinary choice mismatch threshold still applies to those events. */
function missingHideObservations(r,t){const missing=[];
 if(r.lines<t.minLines)missing.push('lines');if(!r.drawn)missing.push('drawn');
 for(const k of ['hideVisible','positionPx','pairRate'])if(r.metrics[k]==null&&!(k==='hideVisible'&&unchecked(r)))missing.push(k);
 return missing;}
/* without Japanese OCR on this PC nothing can be read off the picture; a game whose engine reports its own places is judged by those */
const unchecked=r=>r?.noOcr===true&&typeof r.metrics?.positionPx==='number';
const OBSERVATIONS={lines:'正文行数',drawn:'阅读层绘制',hideVisible:'隐藏检测',positionPx:'位置测量',pairRate:'配对测量'};
/* Old records did not store sensor counts. A finite metric records that its original sample minimum was met;
   repeatRate was only produced after reader drawing. Do not demand new fields from a measured old record. */
function calibrationAdmission(rec,{thresholds={}}={}){
 if(!rec||rec.source!=='calibration'||rec.mode!=='hide')return {eligible:true,missing:[]};
 const m=rec.score?.metrics||{},min=Number.isFinite(+thresholds.minLines)?+thresholds.minLines:DEFAULTS.minLines,missing=[];
 if(!Number.isInteger(rec.score?.lines)||rec.score.lines<min)missing.push('lines');
 const ratio=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
 if(!ratio(m.repeatRate))missing.push('drawn');
 if(!ratio(m.hideVisible)&&!unchecked(rec.score))missing.push('hideVisible');
 if(typeof m.positionPx!=='number'||!Number.isFinite(m.positionPx)||m.positionPx<0)missing.push('positionPx');
 if(!ratio(m.pairRate))missing.push('pairRate');
 return {eligible:missing.length===0,missing};}

/* the calibration: returns {mode,settings,score,candidates,reason} */
function calibrate(recording,{thresholds={}}={}){const t={...DEFAULTS};for(const [k,v] of Object.entries(thresholds||{}))if(k in DEFAULTS&&Number.isFinite(+v))t[k]=+v;
 const sources=recording.some(e=>e.kind==='box')?['engine']:[];
 const all=candidates(sources).map(c=>{const r=predict(recording,c,t),missing=c.hideMethod==='hide'?missingHideObservations(r,t):[];return {params:c,metrics:r.metrics,over:r.over,missing,pass:r.pass&&missing.length===0,lines:r.lines,noOcr:r.noOcr,cost:cost(r,t)};});
 const hide=all.filter(c=>c.params.hideMethod==='hide'),passing=hide.filter(c=>c.pass).sort((a,b)=>a.cost-b.cost||changes(a.params)-changes(b.params));
 const best=passing[0]||null,read=all.find(c=>c.params.hideMethod==='read');
 const pick=best||read;const p=pick.params;
 const settings={calibrate:{positionSource:p.positionSource,textBox:textBox(recording),hideMethod:p.hideMethod},page:{effectFrames:p.effectFrames},hide:{textEffectsRead:p.hideMethod==='read'}};
 if(p.filters==='none')settings.choice={filters:[]};/* the kernel reads the anchor from placement.firstLineAnchor; 'engine' is the kernel's own first choice (krkr-state 2026-11-21) */if(p.positionSource==='glyph')settings.placement={firstLineAnchor:'glyph'};else if(p.positionSource==='ocr')settings.placement={firstLineAnchor:'box'};
 const worst=hide.slice().sort((a,b)=>a.cost-b.cost)[0];
 const reason=best?'':[reasonText(worst?.over||[]),worst?.missing.length?'观测不足：'+worst.missing.map(k=>OBSERVATIONS[k]).join('、'):''].filter(Boolean).join('；');
 return {mode:p.hideMethod,settings,score:{metrics:pick.metrics,cost:pick.cost,lines:pick.lines,...(pick.noOcr&&{noOcr:true})},reason,
  candidates:all.sort((a,b)=>a.cost-b.cost).slice(0,8).map(c=>({params:c.params,pass:c.pass,cost:c.cost,over:c.over,missing:c.missing,metrics:c.metrics}))};}
const changes=p=>(p.effectFrames!==null)+(p.filters!=='kernel');

/* the stored record (also the upload payload, see docs/auto-profile.md) */
/* base: the layer the measured run stood on (baseOf). Only 'engine-uncalibrated' is written: a calibration made over an engine file's
   advice for an uncalibrated game (core/profiles/index.cjs) stays over that advice; a record without it (every record of a build before
   the advice) keeps the old rule. Local only: the upload (diagnostic().profile) does not carry it. */
/* thenHide: the measured run calibrated, then hid (placement.calibrateThenHide). A record without it hid from the first line with what
   it measured (core/profiles/index.cjs). Local only, like base. */
function record({key,engine='',exe='',version='',source='calibration',result,gate=null,base='',thenHide=false}){return {schema:SCHEMA,key,engine:String(engine||''),exe:path.win32.basename(String(exe||'')).toLowerCase(),
 version:String(version||''),at:new Date().toISOString(),source,mode:result.mode,reason:result.reason||'',settings:cleanSettings(result.settings),score:result.score,candidates:result.candidates||[],gate,...(base===UNCALIBRATED?{base}:{}),...(thenHide===true?{thenHide:true}:{})};}
const UNCALIBRATED='engine-uncalibrated';
/* a component's own advice (engine-kemco-uncalibrated, core/profiles/index.cjs unityComponent) is the same kind of layer */
const baseOf=profile=>String(profile?.layers||'').split('+').some(l=>/^engine-(?:.+-)?uncalibrated$/.test(l))?UNCALIBRATED:'';
/* a gate trip on a stored hide profile: the same record, stepped down to read mode, with the window that tripped */
function stepDown(prev,{key,engine,exe,version,trip,window}){const base=prev||{settings:{}};return {schema:SCHEMA,key,engine:String(engine||base.engine||''),exe:path.win32.basename(String(exe||base.exe||'')).toLowerCase(),version:String(version||''),
 at:new Date().toISOString(),source:'gate',mode:'read',reason:trip.reason,settings:cleanSettings({...base.settings,calibrate:{...(base.settings?.calibrate||{}),hideMethod:'read'},hide:{...(base.settings?.hide||{}),textEffectsRead:true}}),
 score:{metrics:window?.metrics||trip.metrics,over:trip.over,lines:window?.lines||0},candidates:base.candidates||[],gate:{window:trip.window,over:trip.over,metrics:trip.metrics},previous:prev?{mode:prev.mode,source:prev.source,at:prev.at}:null};}
/* the block the one-click diagnostic adds (info.json autoProfile): only what the server aggregates, no paths */
/* 2026-12-25 what the native layers that know no engine worked out about this exe (core/engine-learned.cjs), <key>.learned.json beside the
   layout: {layer: text}. On this PC only, never uploaded; one layer's text null: that one is gone, layer null: all of it is. */
const LEARNED='megulit.learned/1';
const learnedFile=(root,key)=>path.join(dir(root),key+'.learned.json');
function learnedRead(root,key){try{const v=JSON.parse(fs.readFileSync(learnedFile(root,key),'utf8')),{LAYERS,valid}=require('./engine-learned.cjs');
  return v?.schema===LEARNED&&v.key===key&&v.layers&&typeof v.layers==='object'?Object.fromEntries(LAYERS.filter(l=>Object.hasOwn(v.layers,l)&&valid(v.layers[l])).map(l=>[l,v.layers[l]])):{};}catch{return {};}}
function learnedLoad(root,key,layer){return KEY.test(String(key||''))&&learnedRead(root,key)[layer]||null;}
function learnedStore(root,key,layer,text){if(!KEY.test(String(key||'')))return false;const f=learnedFile(root,key);
 try{const {LAYERS,valid}=require('./engine-learned.cjs'),all=layer===null?{}:learnedRead(root,key);
  if(layer!==null){if(!LAYERS.includes(layer)||text!==null&&!valid(text))return false;if(text===null)delete all[layer];else all[layer]=text;}
  if(!Object.keys(all).length){fs.rmSync(f,{force:true});return true;}
  fs.mkdirSync(dir(root),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify({schema:LEARNED,key,at:new Date().toISOString(),layers:all},null,2));fs.renameSync(f+'.tmp',f);return true;}catch{return false;}}

function diagnostic(rec,windows=[],pendingLines=null){if(!rec&&!windows.length&&pendingLines===null)return null;return {schema:SCHEMA,windowState:windows.length?'scored':pendingLines===null?'noWindowEvidence':'noClosedWindow',pendingLines,gameplayAcceptance:'unverified',profile:rec?{key:rec.key,engine:rec.engine,exe:rec.exe,version:rec.version,at:rec.at,source:rec.source,mode:rec.mode,reason:rec.reason,settings:rec.settings,score:rec.score,gate:rec.gate||null,candidates:(rec.candidates||[]).slice(0,4),...(rec.cold?{cold:rec.cold}:{})}:null,
 windows:windows.slice(-10).map(w=>({window:w.window,lines:w.lines,metrics:w.metrics,over:w.over,pass:w.pass,evidence:windowEvidence(w)}))};}
function list(root){try{return fs.readdirSync(dir(root)).filter(f=>f.endsWith('.json')&&!/\.(?:layout|look|learned)\.json$/.test(f)).map(f=>load(root,f.slice(0,-5))).filter(Boolean);}catch{return [];}}
module.exports={SCHEMA,KEY,dir,keyFor,exeKey,exeKeySync,load,store,clear,list,layoutLoad,layoutStore,lookLoad,lookStore,learnedLoad,learnedStore,candidates,predict,calibrate,calibrationAdmission,record,baseOf,stepDown,diagnostic};
