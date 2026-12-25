// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: a QLIE game without a diff and without a calibration. The engine writes each letter into the message's picture once, so
   nothing is blanked where it is written; the picture of the dialogue is not laid on the screen, and the engine side says where each
   letter goes (native/megulithook/QlieBody.h, core/engine-body.cjs, docs/engine-qlie-embed.md); the name plate, choices and the history
   stay the game's. The text comes from the same place, as its own stream. */
module.exports={engine:'qlie',bodyStream:'MeguLitBody',settings:{source:{scriptSemantics:true}},
 uncalibrated:{draw:{sourceHide:1,lookFromPicture:true,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side saw which message is the dialogue (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
