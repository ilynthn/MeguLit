// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: a Luca System game (Key / VisualArts on Steam) without a diff and without a calibration. The engine draws every row of its text
   again each frame: the rows of the message window are not drawn, and the engine side says where each character goes
   (native/megulithook/LucaBody.h, core/engine-body.cjs, docs/engine-luca-embed.md); the name, choices and the history stay the game's. The text
   comes from the same place, as its own stream. */
module.exports={engine:'luca',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found the message window of this build (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
