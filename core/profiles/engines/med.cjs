// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: a MED game (*.med data) without a diff and without a calibration. The page of the message window is left undrawn and the
   engine side says where each letter goes (native/megulithook/MedBody.h, core/engine-body.cjs); the name plate, choices, the history and
   the settings' sample line stay the game's. The text comes from the same place, as its own stream. */
module.exports={engine:'med',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
