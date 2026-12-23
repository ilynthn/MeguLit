// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23: an FVP game without a diff and without a calibration. The script puts each line into the backlog and then prints that same
   line: that slot is the dialogue. It keeps the game's layout, its characters are drawn empty and each one's place is read from the slot
   (native/megulithook/FvpBodySig.h, FvpBody.h, core/engine-body.cjs). The name, options, the backlog and menus stay the game's. */
const uncalibrated={
 draw:{sourceHide:1,engineBody:true,placedRubyFit:true},
 hide:{preflight:false,drawsHidden:true,glyphTrial:false,awayWithoutLine:true},
 page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
 source:{labelRecheck:true,joinWraps:true}
};
module.exports={engine:'fvp',bodyStream:'EmbedFVP:1',uncalibrated,settings:{source:{scriptSemantics:true}}};
