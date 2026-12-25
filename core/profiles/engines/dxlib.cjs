// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23: a game on DxLib alone, without a diff and without a calibration. The text it types is the dialogue, left undrawn and placed
   by the engine side (native/megulithook/DxLibBody.h, DxTextLane.h, core/engine-body.cjs); whatever stands there all at once stays the
   game's. The text comes from the same place, as its own stream. */
module.exports={engine:'dxlib',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,lookFromPicture:true,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
