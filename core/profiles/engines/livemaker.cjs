// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23: a LiveMaker game without a diff and without a calibration. The message box's characters are left undrawn and the engine side
   says where each one goes (native/megulithook/LiveMakerBody.h, core/engine-body.cjs); choices (characters with a link), name plates and
   the history stay the game's. The text comes from the same place, as its own stream. */
module.exports={engine:'livemaker',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,lookFromPicture:true,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true},
  input:{choicesToGame:true}},/* the options stay the game's; what is drawn over them takes no press */
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
