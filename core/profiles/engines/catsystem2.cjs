// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: CatSystem2 (*.int / cs2). Only keys of core/profiles/defaults.cjs that every CatSystem2 game needs and no other engine
   does; one game's fix goes to its seed. */
module.exports={
 engine:'catsystem2',
 // The draw-preserve stream sends the complete script string, but the
 // actual glyph run and its token begin at ToMeIslandFlow::Spoken.
 splitSpeaker(text,stream){
  if(stream==='EmbedToMeCS2_DrawPreserve')return require('../../island-source.js').split(text);
 },
 windowFiles:dir=>['config/startup.xml','config.int','fes.int',...require('node:fs').readdirSync(dir).filter(n=>/^(?:image\w*\.int|.+\.exe)$/i.test(n)).sort()],
 messageWindow:dir=>require('../../../services/original-engines/catsystem2-window.cjs')(dir),
 settings:{
  source:{scriptSemantics:true},
  /* ISLAND 2026-11-27: the select command's records (「0 com01_selC_1 俺は俺だ」, one per option) come on the source stream; they are the
     choice (core/select-records.cjs), never dialogue */
  choice:{selectRecords:true},
 },
 /* a game nobody calibrated (core/profiles/index.cjs engine-uncalibrated): the message window and the name window its own data
    describe (meswnd.xml, the window's FES script, its HG-3 frames) are where the line and the speaker go from the first line.
    A game whose data does not parse has no area */
 uncalibrated:{
  placement:{messageWindow:true,calibrateThenHide:false},
  /* the line is read and hidden where the message window's text plane is given it, from the first one (core/cs2-plane.cjs): nothing is
     shown first to be checked, and a window that stands empty takes the reader's line with it. A build without such a plane says so
     and the whole layer goes */
  draw:{cs2Plane:true},
  hide:{preflight:false,drawsHidden:true,glyphTrial:false,awayWithoutLine:true,skipHidden:['^EmbedCS2Plane$']},
 },
 /* The hook answers for itself, so the first line can be hidden while the host has chosen no stream yet (as YU-RIS) */
 pendingBody(draw,state){return draw?.cs2Plane===true&&state?.processAttached===true&&!state.streamSelected&&!state.receivedText;},
};
