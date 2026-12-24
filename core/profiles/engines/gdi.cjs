// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: a game nobody knows the engine of that has GDI rasterise its text one character at a time, without a diff and without a
   calibration. The engine side finds which of those characters are the typed text and where the game puts them, on the first text of two
   rows it sees; from the next page on they come out empty and the reader draws them there (native/megulithook/GdiGlyphBody.h,
   core/engine-body.cjs, docs/engine-gdi-glyph.md). It says so only then, so `streamFirst`: its text stream is there as soon as the
   engine is named, and is the only one with whole lines, each character once. Everything written from elsewhere in the program (names,
   options, the history) stays the game's. */
module.exports={engine:'gdi',bodyStream:'MeguLitBody',streamFirst:true,sizeIsEm:true,bodyClears:true,settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the places are known (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
