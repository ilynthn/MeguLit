/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* The web text path's own line (core/text-paths-web.cjs): RPG Maker MV/MZ's Window_Message reports a sentence at its pause (while it types: done:false); a
   TyranoScript message layer reports while it types and says when it is done (done:true). One finished sentence per page line
   number becomes the reader's source; an empty record of that line clears it. Who may deliver: the owner-test grant (RPG Maker), or
   source.textPath (a game nobody calibrated, core/profiles/engines/<engine>.cjs `uncalibrated`). */
const Profiles=require('./profiles/index.cjs');
class RpgmSource{
 constructor(engine='rpgm'){this.engine=engine;this.line=0;this.text='';this.cleared=true;this.owner=Object.freeze({});}
 feed(rec){if(rec.engine!==this.engine||rec.role||!Number.isSafeInteger(rec.line)||rec.line<1)return null;
  if(!rec.text){if(rec.line!==this.line||this.cleared)return null;this.cleared=true;return {engine:this.engine,clear:true,line:rec.line,owner:this.owner};}
  if(this.engine==='web'&&rec.done!==true||rec.done===false)return null;
  if(!rec.rects?.length||rec.line<this.line||rec.line===this.line&&rec.text===this.text&&!this.cleared)return null;
  this.line=rec.line;this.text=rec.text;this.cleared=false;return {engine:this.engine,text:rec.text,line:rec.line,owner:this.owner};
 }
}
/* source.textPath and a page that reads its own line (WebTextPath.ownsLine: a record that knows its sentence) */
function owns(h,s){return !!s&&s.ownsLine===true&&h?.textPath===s&&!s.stopped&&Profiles.get(h.profile,'source.textPath',false)===true;}
/* 2026-12-24 (ハロルドの冒険第1話: the first sentence in the game's own letters, then typed again by the reader): the reader is lowered on the
   title too, before the page has said any sentence. A page whose engine is known will own its first one: its text stays hidden. */
function holds(h,s){return owns(h,s)||!!s?.engineKnown&&h?.textPath===s&&!s.stopped&&Profiles.get(h.profile,'source.textPath',false)===true;}
/* source-gates.cjs: while the page owns the line, no other source (generic hook stream, placement, OCR) replaces it */
function shouldBlock(h,origin){return owns(h,h?.textPath)&&origin!=='web'&&origin!=='rpgm';}
const owned=new WeakMap();
function clear(h,s,m){const old=owned.get(s);
 /* taken while the script was still being read (HookNative.semanticHeld): it gets its number when it goes on */
 if(old&&old.sequence===null){if(h.semanticHeld?.[3]===old.line&&h.semanticHeld[1]===old.engine){if(m&&!(m.terminal===true&&(s.stopped||s.resting))&&m.line!==old.line)return false;h.semanticHeld=null;owned.delete(s);return true;}
  if(h.state?.hookSourceLine===old.line&&h.state.hookSourceOrigin===old.engine)old.sequence=h.state.hookSequence;}
 if(!old||m&&!(m.terminal===true&&(s.stopped||s.resting))&&(m.owner!==old.owner||m.line!==old.line)||h.textPath!==s||h.gamePid?.()!==old.pid||String(h.target?.started)!==old.birth||h.state?.hookSequence!==old.sequence||h.state?.hookSourceEngine!==old.engine||h.state?.hookSourceOrigin!==old.engine)return false;owned.delete(s);h.lastSource='';h.lastSourceAt=0;h.notify({hookSource:'',hookSpeaker:'',hookSourceOrigin:old.engine+'-clear',hookSequence:old.sequence+1});return true;}
function granted(h,m){
 if(m.engine!=='rpgm')return false;
 const O=require('./owner-tests.cjs'),ctx={exe:h.profileInput?.exe,engine:'rpgmaker',capability:'roles'},pid=h.gamePid?.(),birth=String(h.target?.started||'');
 return h.profile?.engine==='rpgmaker'&&h.profile?.draw?.roles===true&&O.privateMode()&&O.allowed(h.ownerTestGrant,ctx)&&O.matches(h.ownerTestGrant,{pid,birth});
}
function deliver(h,s,m){
 if(m?.engine!=='rpgm'&&m?.engine!=='web')return false;if(m.clear)return clear(h,s,m);
 const pid=h.gamePid?.(),birth=String(h.target?.started||'');
 const allowed=granted(h,m)||owns(h,s)&&(m.engine==='web'||h.profile?.draw?.roles===true);
 if(h.textPath!==s||s.stopped||h.disposed||h.stopPending||h.stopError||h.wanted!==true||!allowed){clear(h,s);return false;}
 if(typeof m.text!=='string'||!m.text||m.text.length>4000||!Number.isSafeInteger(m.line)||m.line<1)return false;
 const before=h.state?.hookSequence||0;h.emitSource(m.text,m.engine,m.engine,m.line);const sequence=h.state?.hookSequence;
 if(h.semanticHeld?.[3]===m.line&&h.semanticHeld[1]===m.engine){owned.set(s,{pid,birth,sequence:null,line:m.line,owner:m.owner,engine:m.engine});return true;}
 if(sequence>before&&h.state.hookSourceOrigin===m.engine&&h.state.hookSourceLine===m.line){owned.set(s,{pid,birth,sequence,line:m.line,owner:m.owner,engine:m.engine});return true;}
 return false;
}
/* the page types the sentence it owns, hidden: that is the dialogue on the screen. The reader that stood aside for another picture (the title screen,
   a scene change) comes back with the first character instead of the whole text (as core/engine-body.cjs comes) */
function typing(h,s){if(h.sceneAway&&owns(h,s))h.emit({type:'dialogScene',visible:true,box:false,reason:'page typed'});}
module.exports={typing,RpgmSource,deliver,clear,owns,holds,shouldBlock};
