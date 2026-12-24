// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: a Silky's game with Unicode scripts, without a diff and without a calibration. The engine draws a message once, one character
   after another from a picture font of its own: the characters of the scenario text are not drawn, and the engine side says where each one
   goes (native/megulithook/SilkyBody.h, core/engine-body.cjs, docs/engine-silky-embed.md); choices, menus and the history stay the game's.
   The text comes from the same place, as its own stream. */
module.exports={engine:'silky',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true,inkIsText:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found the scenario text of this build (core/profiles/index.cjs). engineAlone: the engine side hides from the
    first line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
