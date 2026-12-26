// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// During native SKIP the selected scenario stream can stop while another
// context of that same hook draws the next several indented narrations.
function sideSample(h){
 const threads=h.state.hookThreads;
 const selected=threads?.find(t=>t.selected);
 if(selected?.name!=='EmbedBGI'||!selected.code||selected.code!==h.lastSourceStream||
    !/^[0-9a-f]+:0:1$/i.test(selected.id)||selected.sample?.trim()!==h.lastSource)return;
 const id=selected.id.slice(0,-1)+'0';
 return threads.find(t=>!t.selected&&t.id===id&&t.code===selected.code&&t.name===selected.name&&typeof t.sample==='string');
}

function skipped(h,line,m){
 if(m.type==='sceneBack'||m.type==='readerInput'&&m.complete){
  const side=m.type==='readerInput'&&sideSample(h);
  line.beforeSkip=side&&{side,sync:h.scriptSync};
  return false;
 }
 const before=line.beforeSkip;
 if(!before||!Array.isArray(m.hookThreads))return false;
 const side=sideSample(h);
 if(side?.id===before.side.id&&side.sample===before.side.sample)return false;
 line.beforeSkip=null;
 if(side?.id!==before.side.id||before.sync!==h.scriptSync)return false;
 const sync=h.scriptSync,row=sync?.currentRow;
 if(!row||row!==sync.rows[sync.position]||row.text!==h.lastSource||h.state.hookSource!==row.text)return false;
 const next=sync.rows[sync.position+1],after=sync.rows[sync.position+2],third=sync.rows[sync.position+3];
 // No recurring text, scene boundaries, substitutions or partial matches.
 if(![row,next,after,third].every((r,i)=>r?.kind==='narration'&&r.index===row.index+i&&
    !r.conditional&&!r.branches?.length&&!r.refs?.length&&sync.byText.get(r.text)?.length===1))return false;
 // A two-line box can be redrawn in one call. Require both following
 // sentences in full and a third entry, even in a truncated stream sample.
 const prefix='　'+next.text+'　'+after.text+'　';
 if(before.side.sample.startsWith(prefix)||!side.sample.startsWith(prefix)||side.sample.includes(row.text))return false;
 const tail=side.sample.slice(prefix.length);
 return tail.startsWith(third.text)||tail.length>1&&tail.endsWith('…')&&third.text.startsWith(tail.slice(0,-1));
}

// Newer hooks also use the name BGI. Only the affected game's Seed opts in.
module.exports={
 engine:'bgi',
 settings:{source:{scriptSemantics:true}},
 windowTold:true,/* the message window's leaving and coming back are the engine's own word (native/megulithook/BgiBody.h LookAtBox), once it has said that it stands */
 bodyStream:'EmbedBGI:1|MeguLitBody',/* the message window; the names, options and menus of the same hook are role 0. The builds of 2007 and 2019 have the layer's own */
 bodySkip:'^(?:BGI|MultiByteToWideChar|WideCharToMultiByte)$',/* with the message window known, not the dialogue: the glyph hook of 2007 blanks the glyphs the backlog and the
  restored line are made of, and a font's name went through the conversions last (2026-12-24) */
 /* no seed and no calibration: the message window's glyphs stay undrawn (names, options and the backlog are drawn another way and stay
    the game's) and the engine says where each one goes (native/megulithook/BgiBody.h); a build it does not know is left alone */
 uncalibrated:{draw:{sourceHide:1,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,halfAddedBelow:true,newestWaits:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine keeps every glyph it drew. The
    font layer blanked the line's characters as the backlog asked for them in its own size, and the backlog went without them (2026-12-24) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}},
 // EmbedBGI can restore a cached picture on BACK without redrawing any
 // text. Compare only the top of the game frame, outside the dialogue box.
 backlogObserver(gal){
  const {hamming}=require('../../../services/scene-shots.cjs');
  const {MATCH}=require('../../../services/sentence-scenes.cjs');
  const h=gal.hooks;
  let line;
  const valid=s=>line===s&&gal.backlogObserver===observe&&!gal.stopped&&
   h.state.hookSequence===s.seq&&h.dialogueHook==='EmbedBGI'&&!h.skipKey&&!h.skipBurst?.held&&!h.calibrating&&
   !gal.visualSkip&&h.pastScreen===s.screen;
  // Only use the hash slot when a sentence save has no picture to attach.
  // Otherwise a save itself can supply the live hash for this exact sentence.
  observe.probe=()=>{
   const s=line;
   if(s&&!s.screen&&valid(s))return hash=>{if(valid(s)&&!s.screen)s.hash=hash;};
  };
  function probe(){
   const accept=observe.probe();
   if(!accept)return;
   line.asked=true;
   gal.sceneProbe(line.probeAt!==undefined).then(frame=>{if(frame?.topHash)accept(frame.topHash);}).catch(()=>{});
  }
  observe.line=(hasPicture,settle)=>{
   if(hasPicture||!line||line.hash||line.asked||line.probeAt!==undefined||gal.visualPaused)return;
   // A growing quote may finish while the background is still moving.
   // Spend its one hash on the first existing report after the scene settles.
   const text=h.state.hookSource;
   if(/[」』]\s*$/u.test(text)&&h.sentencePieces?.piecesOf(text))line.probeAt=h.now()+settle;
   else probe();
  };
  observe.log=()=>{
   if(!h.pastScreen?.hidden||h.pastScreen.resumeSource!=='EmbedBGI')return;
   const s=line;
   return hash=>{if(s?.hash&&valid(s)&&hamming(s.hash,hash)>MATCH)s.log=hash;};
  };
  async function check(s){
   s.pending=false;s.busy=true;
   try{
    const frame=await gal.sceneFrame();
    if(!valid(s)||!frame?.topHash||s.pending)return;
    const hash=frame.topHash;
    if(hamming(s.hash,hash)<=MATCH&&hamming(s.log,hash)>MATCH){
     s.hash=hash;h.pastScreen=null;
     h.trace('game screen of past lines left: dialogue scene restored');
     // The native scene probe can hide this same log independently.
     // Release its hide only after the original scene has been verified.
     if(gal.visualFlags?.dialogScene)h.emit({type:'dialogScene',visible:true,box:false,reason:'backlog return'});
     h.emit({type:'hookDialog',engine:'pastlines',visible:true});
    }
   }catch{}finally{s.busy=false;}
  }
  function observe(m){
   if(gal.visualSkip||h.skipKey||h.skipBurst?.held||h.calibrating||h.dialogueHook!=='EmbedBGI'||m.hookActive===false||
      m.hookRecovering||m.hookChoices?.items?.length){line=null;return;}
   if(m.type==='dialogScene'){
    if(m.box||!line?.screen||!valid(line))line=null;
    return;
   }
   if(m.type==='hookDialog'&&(m.engine!=='pastlines'||m.visible!==false)){
    // A player can read the log again without advancing the sentence.
    line=m.engine==='pastlines'&&m.visible===true&&!h.pastScreen&&line?.screen&&line.hash?
     {seq:line.seq,hash:line.hash,screen:h.pastScreen}:null;
    return;
   }
   if(m.hookSource!==undefined){
    if(line&&m.hookSequence===line.seq)return;
    line=null;
    if(!gal.visualPaused&&m.hookActive&&m.hookSource?.trim()&&Number.isSafeInteger(m.hookSequence)&&
       !['history','ocr'].includes(m.hookSourceOrigin)){
     line={seq:m.hookSequence,screen:h.pastScreen};
    }
    return;
   }
   const input=m.type==='sceneBack'||m.type==='readerInput'&&m.complete===true;
   if(line&&h.profile?.page?.clearSkippedLine===true&&valid(line)&&!h.pastScreen&&!gal.visualPaused&&
      h.state.hookSourceOrigin==='live'&&skipped(h,line,m)){
    h.lastSource='';h.lastSourceAt=0;h.sentencePieces?.reset();
    h.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:'leave',hookSequence:line.seq+1});
    return;
   }
   if(line?.probeAt!==undefined&&!line.hash){
    if(input||gal.visualPaused||!valid(line)){line=null;return;}
    if(!line.asked&&Array.isArray(m.hookThreads)&&h.now()>=line.probeAt)probe();
   }
   if(!line?.hash)return;
   if(m.type==='hookDialog'&&h.pastScreen?.hidden&&h.pastScreen.resumeSource==='EmbedBGI'){
    line.screen=h.pastScreen;
   }else if(line.log&&valid(line)){
    // Input arms one sample on the next existing thread report. Neither
    // a click nor the report itself is evidence that the log closed.
    if(input)line.pending=true;
    if(line.pending&&Array.isArray(m.hookThreads)&&!line.busy){
     check(line);
    }
   }
  }
  return observe;
 },
 // A growing quote can span several voice cues. Preserve authored breaks inside
 // each translation, but don't add a page break between fragments of one line.
 patchSeparator(text,source){
  if(source?.bgiQuoteSpans!==true)return;
  const {open}=require('../../translation-format.cjs').dialogueEdges(text.trim());
  if(open==='「'||open==='『')return '';
 },
 // Without glyph boxes, only a page made of distinct, already displayed
 // sentences is evidence. A single line drawn twice is common during play.
 backlogPage(dialogue,side,recent,glued,minLength,threads){
  if(dialogue==='EmbedBGI'){
   // HookBridge sends a longer multiline batch as hookPageText without
   // a role. A regular auxiliary message still needs the observed role.
   const page=side.type==='hookPageText'&&side.role===undefined;
   if(side.sourceName!==dialogue||!page&&side.role!==0||recent.length<3)return false;
   // EmbedBGI lays out its backlog in reading order, with indented
   // narration and bracketed name plates. A voiced entry above the
   // visible tail may be rendered twice (normal and highlighted).
   // The live box can accumulate any number of sentences. History alone
   // draws newest first, then in reading order. The first pass may only
   // be visible in the role-0 thread sample (truncated at 100 characters).
   const keys=recent.map(r=>r.key),matched=new Set(),seenEntries=new Set();
   const entries=side.text.split(/(?=　|【)/u);
   const selected=threads?.find(t=>t.selected&&t.name===dialogue&&t.id.endsWith(':1'));
   const sample=selected&&threads.find(t=>t.name===dialogue&&t.id===selected.id.slice(0,-1)+'0')?.sample;
   const reverse=[];
   for(let i=entries.length-1;i>=0;i--){
    const body=entries[i].replace(/^【[^】\r\n]{1,16}】/u,'');
    const rows=glued(body,keys);
    if(i===entries.length-1&&rows?.at(-1)!==keys.at(-1))return false;
    // At the turn the first copy can end the reverse pass and the second
    // can start the forward pass. Test that boundary before folding a pair.
    const forwardStart=i;
    const pair=entries[i]===entries[i-1]&&body!==entries[i]&&/^「.+」$/su.test(body);
    if(pair)i--;
    // An earlier voiced sentence can be incomplete in the live stream.
    // Ignore only an identical named pair, never count it as a match.
    if(!rows?.length&&!pair)return false;
    if(rows?.length){
     seenEntries.add(rows.join(''));
     for(const row of rows)if(row.length>=minLength)matched.add(row);
    }
    // A live name plate can also be drawn twice. Collapse the pair for
    // comparison, but require a separate newest-first pass in every case.
    reverse.push(entries[i]);
    if(seenEntries.size>=3&&matched.size>=2){
     const pass=reverse.join('');
     return entries.slice(0,forwardStart).join('').startsWith(pass)||
      !!sample?.startsWith(pass)&&!side.text.startsWith(pass);
    }
   }
   return false;
  }
  if(dialogue!=='BGI'||!['BGI','WideCharToMultiByte','MultiByteToWideChar'].includes(side.sourceName))return false;
  const rows=glued(side.text,recent.map(r=>r.key));
  return rows?.filter(s=>s.length>=minLength).length>=2;
 }
};
