// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: a rUGP (age) game without a diff and without a calibration. The message box's characters are left undrawn and the engine side
   says where each one goes (native/megulithook/RugpBody.h, core/engine-body.cjs, docs/engine-rugp-embed.md); choices and the game's log stay
   the game's. The text comes from the same place, as its own stream. */
module.exports={engine:'rugp',bodyStream:'MeguLitBody',settings:{},
 uncalibrated:{/* a proportional font: 24 px letters take 13 to 25 px, and the size the engine side reports is the font's */
  draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true,bodySizeIsFont:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
