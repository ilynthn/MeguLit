// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: a game of whatever engine, without a diff, without a calibration and without an engine file of its own, that rasterises a
   character once and pastes its picture from then on: blanking what it rasterises would leave holes in every later line. The engine side
   finds the paste by what it does (native/megulithook/KeptGlyphs.h, docs/engine-kept-glyphs-embed.md), takes the dialogue off the picture
   the game composes and says where each character goes (core/engine-body.cjs); names, options, menus and the history stay the game's. The
   text goes on coming from the stream the reader has: no bodyStream. */
module.exports={engine:'keptglyphs',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found the paste (core/profiles/index.cjs) */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false}}};
