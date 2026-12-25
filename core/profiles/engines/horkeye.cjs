// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: a HorkEye game without a diff and without a calibration. The message is a string object the engine draws again each frame:
   it and its readings are not drawn, and the engine side says where each character goes (native/megulithook/HorkEyeBody.h,
   core/engine-body.cjs, docs/engine-horkeye-embed.md); everything else stays the game's. The text comes from the same place, as its own
   stream. */
module.exports={engine:'horkeye',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,lookFromPicture:true,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side saw the message drawn (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
