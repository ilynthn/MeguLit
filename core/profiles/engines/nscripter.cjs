// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
function bodyEnabled(draw){return draw?.nscripterBody===true||draw?.nscripterText===true;}
// The engine installs Show before it has any text. HookControl uses the
// discovery plan until that first piece creates the writable scenario stream.
function pendingBody(draw,state){
 return bodyEnabled(draw)&&state.processAttached===true&&state.hookEmbedPending===true&&
  !state.streamSelected&&!state.receivedText;
}
// The interpreter can also use logsp for arbitrary strings. Only the sprite
// identified as the history page in this script is eligible.
function logLayout(draw){
 const t=draw?.engineTable;
 return t?.engine==='nscripter'&&t.show==='29880'&&t.glyph==='2a4b6'&&t.ruby==='20e20'&&t.rubyGlyph==='2121e'
  &&Number.isInteger(t.logSprite)&&t.logSprite>=0&&t.logSprite<1000;
}
/* bodyClears: the observer reports every cleared page (NScripterText.h PageGone) */
module.exports = {engine:'nscripter',bodyClears:true,bodyEnabled,pendingBody,logLayout,
 /* 2026-12-22 a game no seed knows (Moonlight Wedding 1.30): the interpreter's text routine is found by its structure in each build
    (native/megulithook/NScripterTextSig.h; a build where it is not found gets no hook), so such a game reads the dialogue and the
    standard select menu from it. Without this the generic stream picker took the code page conversions and showed the font name
    as the line. */
 uncalibrated:{input:{choicesToGame:true},/* the options are drawn in place, the game's own (blank) ones take the click */
  draw:{nscripterBody:true,nscripterChoice:true,engineBody:true,placedRubyFit:true},hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found where this build draws (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}},
 settings:{source:{scriptSemantics:true},placement:{scriptLayout:true}}};
