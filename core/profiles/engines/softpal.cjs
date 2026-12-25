// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23: a Softpal game without a diff and without a calibration. The script's message function says which call of the text routine
   is the dialogue and which the name (native/megulithook/PalMessageSig.h); the dialogue keeps the game's layout, its glyphs are drawn
   blank and each one's place is the text sprite's own (PalBody.h, core/engine-body.cjs). The name follows the user's name switch. */
const uncalibrated={
 draw:{sourceHide:1,engineBody:true,softpalMessage:true,placedRubyFit:true},
 hide:{awayWithoutLine:true},
 page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
 source:{labelRecheck:true,joinWraps:true}
};
/* only once the engine side found this build's text layout (core/profiles/index.cjs) */
const uncalibratedReady={hide:{preflight:false,drawsHidden:true,glyphTrial:false}};
module.exports={engine:'softpal',bodyStream:'Pal:1',bodySkip:'^Pal(?:Sprite|Font)\\w*$',/* with the message call known: the title's menu comes through these before the first line, and is not one */
 settings:{source:{scriptSemantics:true}},uncalibrated,uncalibratedReady};
