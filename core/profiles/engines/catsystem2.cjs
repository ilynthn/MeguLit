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
 windowFiles:dir=>['config/startup.xml','config.int','fes.int',...require('node:fs').readdirSync(dir).filter(n=>/^(?:image\d*\.int|.+\.exe)$/i.test(n)).sort()],
 messageWindow:dir=>require('../../../services/original-engines/catsystem2-window.cjs')(dir),
 settings:{
  source:{scriptSemantics:true},
  /* ISLAND 2026-11-27: the select command's records (「0 com01_selC_1 俺は俺だ」, one per option) come on the source stream; they are the
     choice (core/select-records.cjs), never dialogue */
  choice:{selectRecords:true},
 },
};
