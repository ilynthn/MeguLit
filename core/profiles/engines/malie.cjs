// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
module.exports={engine:'malie',settings:{source:{scriptSemantics:true}},
 bodyStream:'MeguLitBody',/* what the message window has just put on show; names, options and the backlog are never in it */
 /* no seed and no calibration: the message window's characters stay undrawn and the engine says where each one goes
    (native/megulithook/MalieBody.h, docs/engine-malie-embed.md); a build it does not know is left alone */
 uncalibrated:{draw:{sourceHide:1,sourceHideProbe:true,engineBody:true,placedRubyFit:true},
  hide:{awayWithoutLine:true},
  page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
  source:{labelRecheck:true,joinWraps:true}},
 /* only once the engine side found this build's text layout (core/profiles/index.cjs). engineAlone: the engine side hides from the first
    line, before the text stream was chosen; its other text hooks repeat the line or cut it up, and are not taken */
 uncalibratedReady:{hide:{preflight:false,drawsHidden:true,glyphTrial:false,engineAlone:true}}};
