// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-31: a HuneX GGE game (魔法使いの夜（魔法使之夜）, 64-bit) without a diff and without a calibration. The engine writes its messages on a
   page of their own: the page is left out of each frame, and the engine side says where each character goes and what its reading is
   (native/megulithook/HunexBody.h, core/engine-body.cjs, docs/engine-hunex-embed.md). The text comes from the same place, as its own stream. */
module.exports={engine:'hunex',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found the page of this build (core/profiles/index.cjs). flowPage: a program known by its name to stack its lines
    (FLOW_PAGE_EXES) is laid out where the engine says, not on the grid measured for the reader's own pages */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true},page:{flowPage:false}}};
