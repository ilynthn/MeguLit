// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23: an AdvHD game without a diff and without a calibration. The script says which text layer is the message and which the
   name; both keep the game's layout, their layers draw no character, and each one's place is read from the layer itself
   (native/megulithook/AdvhdBodySig.h, AdvhdBody.h, core/engine-body.cjs). Options, the backlog and other text stay the game's. */
const uncalibrated={
 draw:{sourceHide:3,lookFromPicture:true,engineBody:true,placedRubyFit:true,inkIsText:true,bodySizeIsFont:true},
 hide:{awayWithoutLine:true},
 page:{engineRows:true,reportClear:true,rowContinues:true,engineRowsFit:true,pageVerdict:true},
 source:{labelRecheck:true,joinWraps:true}
};
/* only once the engine side found this build's text layout (core/profiles/index.cjs) */
const uncalibratedReady={hide:{preflight:false,drawsHidden:true,glyphTrial:false}};
module.exports={engine:'advhd',bodyStream:'EmbedWillplusW1|EmbedWillplus3:1',/* the later builds' hook: 1 for the typed message, 0 for a name */uncalibrated,uncalibratedReady,
 windowFiles:()=>['Script.arc'],
 messageWindow:dir=>require('../../../services/original-engines/advhd-window.cjs')(dir),
 settings:{source:{scriptSemantics:true}}};
