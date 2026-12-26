// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* draw.sourceHide / draw.sourceHideProbe (2026-12-08, docs/engine-reallive-embed.md) are not turned on for a game that has its own diff: that
   diff turns them on (sourceHide 3: the dialogue and the speaker's name are left undrawn at the
   engine's one character routine, native/megulithook/RealliveDraw.h; sourceHideProbe true: the mask is also sent while the hide probe runs,
   since RealLive's text stream cannot write back). With the keys off a RealLive game behaves as before. A game nobody
   calibrated gets the `uncalibrated` block below. */
/* Only a measured version can tell the shared history / restore callers apart.
   textBox: surface origin, extent, pitch, first baseline offset, row step.
   nameBox: origin, minimum width, height, pitch and maximum verified width.
   Both colour references and callers are relative to the game image. */
const ints=(a,n,limit=8192)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=limit);
function logLayout(draw){
 const t=draw?.engineTable;
 if(t?.engine!=='reallive'||!ints(t.canvas,2)||!ints(t.textBox,7)||!ints(t.nameBox,6)||
    !ints(t.ink,3,0x7fffffff)||!ints(t.sites,3,0x7fffffff))return false;
 const [w,h]=t.canvas,[x,y,bw,bh,p,first,step]=t.textBox,[a,b,min,nh,q,max]=t.nameBox;
 return w>=320&&h>=240&&x+bw<=w&&y+bh<=h&&p>=8&&p<=128&&bw>=p&&first+p<=bh&&step>=p&&step<=bh&&
  a+max<=w&&b+nh<=h&&q>=8&&q<=128&&min>=q&&max>=min&&(max-min)%q===0&&nh>=q&&
  t.ink[0]>0&&t.ink[0]<t.ink[1]&&t.ink[1]+4===t.ink[2]&&t.sites.every(n=>n>0)&&new Set(t.sites).size===3;
}

// The measured K_NONE callers report a menu, but closing one can restore a
// cached image without emitting a single character. A load repaints the name
// or starts a new page instead. Never answer that repaint with the old line.
function menuObserver(gal,profile){
 if(!(profile.draw?.sourceHide&1)||!logLayout(profile.draw))return null;
 const {hamming}=require('../../../services/scene-shots.cjs');
 const {MATCH}=require('../../../services/sentence-scenes.cjs');
 const {rememberName}=require('../../engine-text-rows.cjs');
 const h=gal.hooks;
 // An animated menu may never settle. Limit capture work per input, not
 // the duration of the transition. Exhaustion never confirms a return.
 const MAX_FRAMES=8;
 observe.probeWhileHidden=true;
 let line,menu=false,backlog=false,retire;
 const valid=s=>s&&line===s&&gal.backlogObserver===observe&&!gal.stopped&&
  h.state.hookSequence===s.seq&&h.hidingWanted&&!h.engineLog?.open&&
  !gal.visualSkip&&!h.skipKey&&!h.skipBurst?.held&&!h.calibrating;
 observe.probe=()=>{
  const s=line;
  if(!menu&&valid(s))return hash=>{if(!menu&&valid(s))s.hash=hash;};
 };
 observe.line=hasPicture=>{
  // A sentence save has first claim on the single per-page hash slot.
  if(hasPicture||!line||line.asked||gal.visualPaused)return;
  const accept=observe.probe();
  if(!accept)return;
  line.asked=true;
  gal.sceneProbe(true).then(frame=>{if(frame?.topHash)accept(frame.topHash);}).catch(()=>{});
 };
 observe.log=()=>{
  if(backlog)return ()=>{};
  if(!menu)return;
  const s=line;
  // Reuse the existing hidden-frame capture. A menu is not a clean picture.
  return hash=>{if(menu&&valid(s)&&s.hash&&hamming(s.hash,hash)>MATCH)s.away=true;};
 };
 async function check(s){
  const attempt=s.pending;
  s.busy=true;
  try{
   const frame=await gal.sceneProbe(false,true);
   if(!menu||!valid(s)||s.pending!==attempt)return;
   // Wait for consecutive reports to agree, even if a single frame
   // during a blend happened to match. A stable menu needs fresh input.
   const hash=frame?.topHash;
   if(!hash||hash!==attempt.last){
    attempt.last=hash;
    if(--attempt.remaining===0)s.pending=null;
    return;
   }
   s.pending=null;
   // The right-click popup differs from the game by just two hash bits.
   if(hash!==s.hash)return;
   menu=false;line=null;
   retire=s.name?.();
   // Keep the reference for another menu on this same line, never its
   // previous away evidence or a pending input.
   line={seq:s.seq,hash:s.hash,name:s.name,asked:true};
   h.dialogState(true);
   h.emit({type:'hookDialog',engine:'reallive',visible:true,reason:'scene-return'});
  }catch{if(s.pending===attempt)s.pending=null;}finally{s.busy=false;}
 }
 function observe(m){
  if(m.type==='hookDialog'&&m.reason!=='scene-return'){
   retire?.();retire=null;
   menu=false;
   if(m.engine==='reallive'&&m.reason==='backlog'){
    backlog=m.visible===false;
    if(line)line={seq:line.seq,hash:line.hash,asked:line.asked,name:backlog?null:rememberName(h,'reallive')};
    return;
   }
   menu=m.engine==='reallive'&&m.visible===false;
   if(!menu||backlog){line=null;return;}
   // Unlike the blinking message sprites on other engines, these callers
   // are menu draws, with the speaker row already removed.
   m.settled=true;
   return;
  }
  if(gal.visualSkip||h.skipKey||h.skipBurst?.held||h.calibrating||m.hookActive===false||
     m.hookRecovering||m.hookChoices?.items?.length||m.type==='dialogScene'||
     m.type==='hookCharRects'||!backlog&&m.type==='hookGlyphExtra'&&m.state==='placed'){
   line=null;return;
  }
  if(m.hookSource!==undefined){
   if(line&&m.hookSequence===line.seq)return;
   line=null;
   if(!gal.visualPaused&&m.hookActive&&m.hookSource?.trim()&&Number.isSafeInteger(m.hookSequence)&&
      !['history','ocr'].includes(m.hookSourceOrigin)){
    line={seq:m.hookSequence,name:rememberName(h,'reallive')};
   }
   return;
  }
  if(!menu||!line?.away||!valid(line))return;
  if(m.type==='sceneBack'||m.type==='readerInput'&&m.complete===true)line.pending={remaining:MAX_FRAMES};
  if(line.pending&&Array.isArray(m.hookThreads)&&!line.busy)check(line);
 }
 return observe;
}
/* 2026-12-23: a RealLive game without a diff and without a calibration. The engine's one character routine leaves the dialogue and the
   live name undrawn, and its own text window says where each character stands (native/megulithook/RealliveBodySig.h finds the window in
   each build; RealliveBody.h, core/engine-body.cjs), so nothing is measured per game. The backlog and the menus stay the game's. The
   text stream cannot write back: the hide is asked for from the start (sourceHideProbe). AVG32, the engine before it, has the same
   profile and its own observer (Avg32BodySig.h, Avg32Body.h). */
const uncalibrated={
 /* engineTable: a game with a calibration whose seed leaves the layout to the engine (ext.engineLayout) no longer names its own text areas;
    with both, the areas win and the game draws every line itself (智代アフター（智代After）, 2026-12-26) */
 draw:{sourceHide:3,sourceHideProbe:true,engineBody:true,placedRubyFit:true,engineTable:null},
 hide:{awayWithoutLine:true},
 page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
 source:{labelRecheck:true,joinWraps:true,typedStream:true}
};
/* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the font layer blanks no glyph of a line the
   engine side leaves out; RealLive asks for the kanji of a page again when it lays it out for the backlog, and kept the blanks */
const uncalibratedReady={hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}};
module.exports = {engine:'reallive',logLayout,menuObserver,bodyStream:'RealLive|avg3216d:1|avg3217d:1',/* every glyph of the game, the save page and the backlog too; the reader's stream only where the engine's own hook did not go in */glyphStreams:/^GetGlyphOutline/,settings:{source:{scriptSemantics:true}},uncalibrated,uncalibratedReady};
