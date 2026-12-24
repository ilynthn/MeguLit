// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: a DDSystem game without a diff and without a calibration. The engine rasterises a character once and keeps it, so nothing is
   blanked where it is rasterised (docs/engine-ddsystem-embed.md). The rows of the message are not copied into the message window, and the
   engine side says where each character goes (native/megulithook/DDSystemBody.h, core/engine-body.cjs); choices, the name plate and the
   history stay the game's. The text comes from the same place, as its own stream. */
module.exports={engine:'ddsystem',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's routines (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
