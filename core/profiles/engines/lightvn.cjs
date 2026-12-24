// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: a Light.vn game without a diff and without a calibration. The engine draws every text box again each frame: the characters of
   the dialogue and its readings are not drawn, and the engine side says where each one goes (native/megulithook/LightVnBody.h,
   core/engine-body.cjs, docs/engine-lightvn-embed.md); the name plate, choices and the history stay the game's. The text comes from the
   same place, as its own stream. */
module.exports={engine:'lightvn',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side saw which text box is the dialogue (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
